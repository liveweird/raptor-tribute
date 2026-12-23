/* global clearTimeout, fetch, setTimeout */
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createRelayServer } from '../server/relay.mjs';

const openSockets = new Set();
let relay;

afterEach(async () => {
  for (const socket of openSockets) socket.terminate();
  openSockets.clear();
  if (relay) await relay.close();
  relay = undefined;
});

async function startRelay(options = {}) {
  relay = createRelayServer(options);
  await relay.listen(0);
  const address = relay.server.address();
  if (!address || typeof address === 'string') throw new Error('Missing relay address');
  return {
    ws: `ws://127.0.0.1:${address.port}/ws`,
    http: `http://127.0.0.1:${address.port}`,
  };
}

async function connect(url) {
  const socket = new WebSocket(url);
  openSockets.add(socket);
  const queued = [];
  const waiters = [];
  socket.on('message', (data) => {
    const message = JSON.parse(data.toString());
    const waiter = waiters.shift();
    if (waiter) waiter(message);
    else queued.push(message);
  });
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return {
    socket,
    send(message) {
      socket.send(JSON.stringify(message));
    },
    next(timeoutMs = 2000) {
      if (queued.length > 0) return Promise.resolve(queued.shift());
      return new Promise((resolve, reject) => {
        const cleanup = () => {
          clearTimeout(timer);
          socket.off('error', onError);
          const i = waiters.indexOf(deliver);
          if (i >= 0) waiters.splice(i, 1);
        };
        const deliver = (message) => {
          cleanup();
          resolve(message);
        };
        const onError = (error) => {
          cleanup();
          reject(error);
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error('Timed out waiting for a relay message'));
        }, timeoutMs);
        waiters.push(deliver);
        socket.once('error', onError);
      });
    },
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await sleep(10);
  }
}

/** Create a host room and join one guest; returns both clients and the code. */
async function makeRoom(ws) {
  const host = await connect(ws);
  host.send({ type: 'create' });
  const created = await host.next();
  const guest = await connect(ws);
  guest.send({ type: 'join', code: created.code });
  await guest.next();
  await host.next();
  return { host, guest, code: created.code };
}

describe('room relay', () => {
  it('creates a room, joins by code, and relays payloads both ways', async () => {
    const { ws } = await startRelay();
    const host = await connect(ws);
    host.send({ type: 'create' });
    const created = await host.next();
    expect(created).toMatchObject({ type: 'created', role: 'host' });
    expect(created.code).toMatch(/^[A-Z2-9]{5}$/);

    const guest = await connect(ws);
    guest.send({ type: 'join', code: created.code.toLowerCase() });
    expect(await guest.next()).toMatchObject({ type: 'joined', role: 'guest' });
    expect(await host.next()).toMatchObject({ type: 'peer-joined' });

    guest.send({ type: 'relay', payload: { type: 'input', step: 7, input: 31 } });
    expect(await host.next()).toEqual({
      type: 'relay',
      from: 'guest',
      payload: { type: 'input', step: 7, input: 31 },
    });

    host.send({ type: 'relay', payload: { type: 'start', seed: 42 } });
    expect(await guest.next()).toEqual({
      type: 'relay',
      from: 'host',
      payload: { type: 'start', seed: 42 },
    });
  });

  it('rejects a third player and reports a peer disconnect', async () => {
    const { ws } = await startRelay();
    const host = await connect(ws);
    host.send({ type: 'create' });
    const created = await host.next();
    const guest = await connect(ws);
    guest.send({ type: 'join', code: created.code });
    await guest.next();
    await host.next();

    const third = await connect(ws);
    third.send({ type: 'join', code: created.code });
    expect(await third.next()).toEqual({ type: 'error', message: 'ROOM_UNAVAILABLE' });

    guest.socket.close();
    expect(await host.next()).toEqual({ type: 'peer-left' });
  });

  it('exposes a health endpoint and rejects malformed messages', async () => {
    const { ws, http } = await startRelay();
    const response = await fetch(`${http}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, rooms: 0 });

    const client = await connect(ws);
    client.socket.send('{not json');
    expect(await client.next()).toEqual({ type: 'error', message: 'INVALID_JSON' });
    client.send({ type: 'join', code: 'IIIII' });
    expect(await client.next()).toEqual({ type: 'error', message: 'ROOM_UNAVAILABLE' });
  });

  it('rejects a missing relay payload without dropping the connection', async () => {
    const { ws } = await startRelay();
    const host = await connect(ws);
    host.send({ type: 'create' });
    const created = await host.next();
    const guest = await connect(ws);
    guest.send({ type: 'join', code: created.code });
    await guest.next();
    await host.next();

    guest.send({ type: 'relay' });
    expect(await guest.next()).toEqual({ type: 'error', message: 'INVALID_PAYLOAD' });
    guest.send({ type: 'relay', payload: { type: 'input', step: 1, code: 0 } });
    expect(await host.next()).toMatchObject({ type: 'relay', from: 'guest' });
  });

  it('terminates a peer that stops answering pings and frees its seat', async () => {
    const { ws } = await startRelay({ heartbeatMs: 25 });
    const { host, guest, code } = await makeRoom(ws);
    // Server-side sockets, in connection order: host, then guest. Mark the
    // guest dead as if its pong never arrived.
    const serverSockets = [...relay.wss.clients];
    expect(serverSockets).toHaveLength(2);
    serverSockets[1].isAlive = false;

    expect(await host.next()).toEqual({ type: 'peer-left' });
    await waitFor(() => guest.socket.readyState === WebSocket.CLOSED);

    const replacement = await connect(ws);
    replacement.send({ type: 'join', code });
    expect(await replacement.next()).toMatchObject({ type: 'joined', role: 'guest' });
    expect(await host.next()).toMatchObject({ type: 'peer-joined' });
  });

  it('keeps a ponging peer alive across heartbeat ticks', async () => {
    const { ws } = await startRelay({ heartbeatMs: 25 });
    const { host, guest } = await makeRoom(ws);
    await sleep(150);
    guest.send({ type: 'relay', payload: { type: 'input', step: 3, code: 1 } });
    expect(await host.next()).toMatchObject({ type: 'relay', from: 'guest' });
  });

  it('rejects creates past the room limit and frees slots on host leave', async () => {
    const { ws } = await startRelay({ maxRooms: 2 });
    const first = await connect(ws);
    first.send({ type: 'create' });
    await first.next();
    const second = await connect(ws);
    second.send({ type: 'create' });
    await second.next();

    const third = await connect(ws);
    third.send({ type: 'create' });
    expect(await third.next()).toEqual({ type: 'error', message: 'ROOM_LIMIT' });

    first.socket.close();
    await waitFor(() => relay.rooms.size === 1);
    third.send({ type: 'create' });
    expect(await third.next()).toMatchObject({ type: 'created', role: 'host' });
  });

  it('oversized relay payloads close only the sender; the host room survives', async () => {
    // maxPayload enforces the cap at frame level, before the handler runs.
    const { ws } = await startRelay({ maxMessageBytes: 128 });
    const { host, guest } = await makeRoom(ws);
    const closed = new Promise((resolve) => guest.socket.once('close', (code) => resolve(code)));
    guest.send({ type: 'relay', payload: { type: 'input', blob: 'x'.repeat(200) } });
    expect(await closed).toBe(1009);
    expect(await host.next()).toEqual({ type: 'peer-left' });
    host.send({ type: 'create' });
    expect(await host.next()).toEqual({ type: 'error', message: 'ALREADY_IN_ROOM' });
  });

  it('closes connections that exceed maxPayload and stays healthy', async () => {
    const { ws, http } = await startRelay({ maxMessageBytes: 128 });
    const client = await connect(ws);
    const closed = new Promise((resolve) => client.socket.once('close', (code) => resolve(code)));
    client.socket.send('x'.repeat(256));
    expect(await closed).toBe(1009); // WebSocket "message too big"

    const fresh = await connect(ws);
    fresh.send({ type: 'create' });
    expect(await fresh.next()).toMatchObject({ type: 'created' });
    expect((await (await fetch(`${http}/health`)).json()).rooms).toBe(1);
  });

  it('survives a malformed-message flood and stays usable', async () => {
    const { ws } = await startRelay();
    const client = await connect(ws);
    for (let i = 0; i < 20; i++) {
      client.socket.send('{not json');
      expect(await client.next()).toEqual({ type: 'error', message: 'INVALID_JSON' });
    }
    for (const raw of ['42', '"hi"', 'null', 'true']) {
      client.socket.send(raw);
      expect(await client.next()).toEqual({ type: 'error', message: 'INVALID_MESSAGE' });
    }
    client.send({ type: 'create' });
    expect(await client.next()).toMatchObject({ type: 'created', role: 'host' });
  });

  it('rejects out-of-state actions instead of crashing', async () => {
    const { ws } = await startRelay();
    const client = await connect(ws);
    client.send({ type: 'relay', payload: { type: 'input' } });
    expect(await client.next()).toEqual({ type: 'error', message: 'NOT_IN_ROOM' });
    client.send({ type: 'create' });
    await client.next();
    client.send({ type: 'create' });
    expect(await client.next()).toEqual({ type: 'error', message: 'ALREADY_IN_ROOM' });
    client.send({ type: 'relay', payload: { type: 'input' } });
    expect(await client.next()).toEqual({ type: 'error', message: 'WAITING_FOR_PEER' });
    client.send({ type: 'join', code: 'AAAAA' });
    expect(await client.next()).toEqual({ type: 'error', message: 'ALREADY_IN_ROOM' });

    const stranger = await connect(ws);
    stranger.send({ type: 'join', code: 'AAAAA' });
    expect(await stranger.next()).toEqual({ type: 'error', message: 'ROOM_UNAVAILABLE' });
    stranger.send({ type: 'join', code: 'ABC' });
    expect(await stranger.next()).toEqual({ type: 'error', message: 'ROOM_UNAVAILABLE' });
  });

  it('rate-limits a flooding socket and keeps it usable after a pause', async () => {
    const { ws } = await startRelay({ maxMessagesPerSecond: 0, rateBurst: 2 });
    const client = await connect(ws);
    client.send({ type: 'create' });
    expect(await client.next()).toMatchObject({ type: 'created', role: 'host' });
    client.send({ type: 'create' });
    expect(await client.next()).toEqual({ type: 'error', message: 'ALREADY_IN_ROOM' });
    // Burst spent: further messages are dropped without being parsed.
    client.send({ type: 'create' });
    expect(await client.next()).toEqual({ type: 'error', message: 'RATE_LIMITED' });
    client.send({ type: 'relay', payload: { type: 'input' } });
    expect(await client.next()).toEqual({ type: 'error', message: 'RATE_LIMITED' });
  });

  it('refills the rate bucket over time', async () => {
    const { ws } = await startRelay({ maxMessagesPerSecond: 20, rateBurst: 1 });
    const client = await connect(ws);
    client.send({ type: 'create' });
    expect(await client.next()).toMatchObject({ type: 'created', role: 'host' });
    client.send({ type: 'create' });
    expect(await client.next()).toEqual({ type: 'error', message: 'RATE_LIMITED' });
    await new Promise((resolve) => setTimeout(resolve, 120));
    client.send({ type: 'create' });
    expect(await client.next()).toEqual({ type: 'error', message: 'ALREADY_IN_ROOM' });
  });

  it('closes new connections with 1013 past the client cap', async () => {
    const { ws } = await startRelay({ maxClients: 1 });
    const first = await connect(ws);
    const overflow = new WebSocket(ws);
    openSockets.add(overflow);
    const code = await new Promise((resolve, reject) => {
      overflow.once('close', (closeCode) => resolve(closeCode));
      overflow.once('error', reject);
    });
    expect(code).toBe(1013);
    // The seated client is unaffected.
    first.send({ type: 'create' });
    expect(await first.next()).toMatchObject({ type: 'created', role: 'host' });
  });
});
