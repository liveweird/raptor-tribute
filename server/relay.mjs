/* global Buffer, clearInterval, console, process, setInterval */
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_ROOMS = 500;
const MAX_CLIENTS = 1000; // two seats per room, plus lobby/overflow headroom
const HEARTBEAT_MS = 30_000;
// Lockstep legitimately runs at 60 messages/s per client; double that as
// the refill rate and allow a burst for reconnect/catch-up traffic.
const MAX_MESSAGES_PER_SECOND = 120;
const RATE_BURST = 240;

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendError(socket, message) {
  send(socket, { type: 'error', message });
}

function makeCode(rooms) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw new Error('Unable to allocate a room code');
}

/**
 * Create a two-person room relay. The server never sees simulation state:
 * clients exchange only room control messages and small input/action payloads.
 * Limits are injectable so tests can exercise them without 500 rooms or a
 * 30-second heartbeat; production uses the defaults.
 */
export function createRelayServer({
  maxRooms = MAX_ROOMS,
  heartbeatMs = HEARTBEAT_MS,
  maxMessageBytes = MAX_MESSAGE_BYTES,
  maxClients = MAX_CLIENTS,
  maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND,
  rateBurst = RATE_BURST,
} = {}) {
  const rooms = new Map();
  const clients = new Set();
  const states = new WeakMap();

  const server = createServer((request, response) => {
    if (request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    response.writeHead(404);
    response.end();
  });

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: maxMessageBytes,
  });

  const heartbeat = setInterval(() => {
    for (const socket of clients) {
      if (socket.isAlive === false) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  function leaveRoom(socket) {
    const state = states.get(socket);
    const room = state?.room;
    if (!state || !room) return;

    state.room = null;
    state.role = null;
    if (room.host === socket) {
      rooms.delete(room.code);
      if (room.guest) {
        const guestState = states.get(room.guest);
        if (guestState) {
          guestState.room = null;
          guestState.role = null;
        }
        send(room.guest, { type: 'peer-left' });
      }
      return;
    }

    if (room.guest === socket) {
      room.guest = null;
      send(room.host, { type: 'peer-left' });
    }
  }

  wss.on('connection', (socket) => {
    if (clients.size >= maxClients) {
      socket.close(1013, 'SERVER_FULL');
      return;
    }
    clients.add(socket);
    states.set(socket, { room: null, role: null, tokens: rateBurst, lastRefill: Date.now() });
    socket.isAlive = true;
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('error', () => {
      // The close handler performs room cleanup.
    });
    socket.on('close', () => {
      clients.delete(socket);
      leaveRoom(socket);
    });
    socket.on('message', (data) => {
      // Per-socket token bucket: floods are dropped with RATE_LIMITED
      // instead of being parsed and forwarded.
      const state = states.get(socket);
      if (state) {
        const now = Date.now();
        state.tokens = Math.min(
          rateBurst,
          state.tokens + ((now - state.lastRefill) / 1000) * maxMessagesPerSecond,
        );
        state.lastRefill = now;
        if (state.tokens < 1) {
          sendError(socket, 'RATE_LIMITED');
          return;
        }
        state.tokens -= 1;
      }
      const text = data.toString();
      if (Buffer.byteLength(text) > maxMessageBytes) {
        sendError(socket, 'MESSAGE_TOO_LARGE');
        return;
      }

      let message;
      try {
        message = JSON.parse(text);
      } catch {
        sendError(socket, 'INVALID_JSON');
        return;
      }
      if (!message || typeof message !== 'object') {
        sendError(socket, 'INVALID_MESSAGE');
        return;
      }

      if (!state) return;

      if (message.type === 'create') {
        if (state.room) {
          sendError(socket, 'ALREADY_IN_ROOM');
          return;
        }
        if (rooms.size >= maxRooms) {
          sendError(socket, 'ROOM_LIMIT');
          return;
        }
        let code;
        try {
          code = makeCode(rooms);
        } catch {
          sendError(socket, 'ROOM_LIMIT');
          return;
        }
        const room = { code, host: socket, guest: null };
        rooms.set(code, room);
        state.room = room;
        state.role = 'host';
        send(socket, { type: 'created', code, role: 'host' });
        return;
      }

      if (message.type === 'join') {
        if (state.room) {
          sendError(socket, 'ALREADY_IN_ROOM');
          return;
        }
        const code = typeof message.code === 'string' ? message.code.toUpperCase() : '';
        if (!/^[A-HJ-NP-Z2-9]{5}$/.test(code)) {
          sendError(socket, 'ROOM_UNAVAILABLE');
          return;
        }
        const room = rooms.get(code);
        if (!room || room.guest) {
          sendError(socket, 'ROOM_UNAVAILABLE');
          return;
        }
        room.guest = socket;
        state.room = room;
        state.role = 'guest';
        send(socket, { type: 'joined', code, role: 'guest' });
        send(room.host, { type: 'peer-joined' });
        return;
      }

      if (message.type === 'relay') {
        const room = state.room;
        const role = state.role;
        if (!room || !role) {
          sendError(socket, 'NOT_IN_ROOM');
          return;
        }
        const other = role === 'host' ? room.guest : room.host;
        if (!other) {
          sendError(socket, 'WAITING_FOR_PEER');
          return;
        }
        let payloadText;
        try {
          payloadText = JSON.stringify(message.payload);
        } catch {
          sendError(socket, 'INVALID_PAYLOAD');
          return;
        }
        if (payloadText === undefined) {
          sendError(socket, 'INVALID_PAYLOAD');
          return;
        }
        if (Buffer.byteLength(payloadText) > maxMessageBytes) {
          sendError(socket, 'MESSAGE_TOO_LARGE');
          return;
        }
        send(other, { type: 'relay', from: role, payload: message.payload });
      }
    });
  });

  async function listen(port = 0, host = '127.0.0.1') {
    if (server.listening) return;
    await new Promise((resolveListen, rejectListen) => {
      const onError = (error) => rejectListen(error);
      server.once('error', onError);
      server.listen(port, host, () => {
        server.off('error', onError);
        resolveListen();
      });
    });
  }

  async function close() {
    clearInterval(heartbeat);
    for (const socket of clients) socket.terminate();
    clients.clear();
    rooms.clear();
    await new Promise((resolveClose) => wss.close(resolveClose));
    if (server.listening) {
      await new Promise((resolveClose) => server.close(resolveClose));
    }
  }

  return { server, wss, rooms, listen, close };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const relay = createRelayServer();
  const parsedPort = Number.parseInt(process.env.PORT ?? '8080', 10);
  const port = Number.isFinite(parsedPort) ? parsedPort : 8080;
  relay
    .listen(port, process.env.HOST ?? '0.0.0.0')
    .then(() => console.log(`Raptor relay listening on ${port}`))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  const shutdown = () => {
    void relay.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
