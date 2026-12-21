/* global fetch */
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

async function startRelay() {
  relay = createRelayServer();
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
    next() {
      if (queued.length > 0) return Promise.resolve(queued.shift());
      return new Promise((resolve, reject) => {
        waiters.push(resolve);
        socket.once('error', reject);
      });
    },
  };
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
});
