# Relay wire protocol

The online co-op relay is a **dumb pipe**. `server/relay.mjs` never sees
simulation state: it pairs two WebSocket clients into a room and forwards
opaque JSON payloads between them. Determinism, lockstep input exchange,
and shared-command arbitration all live in the clients
(`src/game/online.ts`, `src/game/game.ts`, `src/game/lockstep.ts`).

## Transport

- WebSocket at path `/ws` (JSON text frames only).
- `GET /health` → `200 {"ok": true, "rooms": <count>}`.
- Frames over **16 KiB** are rejected by the `ws` server (`maxPayload`)
  and the connection is closed with code `1009` before any handler runs.
- Heartbeat: the server pings every **30 s**; a client that misses a
  pong is terminated and treated as a disconnect (room cleanup runs).
- At most **500 rooms** (`MAX_ROOMS`); creating beyond the cap fails
  with `ROOM_LIMIT`.
- At most **1000 connected clients** (`MAX_CLIENTS`); a connection
  past the cap is closed immediately with WebSocket code **1013**.
- Per-socket rate limit: a token bucket refilling at **120 msg/s**
  with a **240-message burst** (lockstep legitimately runs at 60/s).
  Messages past the bucket are dropped with a `RATE_LIMITED` error
  instead of being parsed or forwarded.
- All limits are injectable in `createRelayServer` for tests
  (`maxRooms`, `heartbeatMs`, `maxMessageBytes`, `maxClients`,
  `maxMessagesPerSecond`, `rateBurst`); production uses the defaults.
- The production nginx `/ws` proxy uses **3600 s** read/send timeouts:
  the relay heartbeat enforces liveness, so the proxy should not be
  the first to drop an idle-but-alive socket.
- Run locally with `npm run relay` (`PORT`/`HOST` env, default
  `8080`/`0.0.0.0`); the dev server proxies `/ws` to it.

## Rooms

Room codes are **5 characters** from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`
(no `I`, `O`, `0`, `1` — unambiguous by eye). Joining is case-insensitive.

```
client → server   {"type": "create"}
server → host     {"type": "created", "code": "K7Q2M", "role": "host"}

client → server   {"type": "join", "code": "k7q2m"}
server → guest    {"type": "joined", "code": "K7Q2M", "role": "guest"}
server → host     {"type": "peer-joined"}
```

Rules:

- A socket already in a room gets `ALREADY_IN_ROOM` for `create`/`join`.
- Joining a nonexistent, full, or malformed code → `ROOM_UNAVAILABLE`.
- A third socket joining a full room → `ROOM_UNAVAILABLE`.
- Guest disconnects: the room survives; the host gets `peer-left` and a
  replacement guest may join the same code.
- Host disconnects: the room is deleted; the guest gets `peer-left`
  and is dropped from the room.

## Peer relay

Once paired, clients send arbitrary payloads wrapped in a relay
envelope. The server only checks that the sender is in a room, that a
peer exists, and that the payload serializes under the size cap:

```
client → server   {"type": "relay", "payload": <any JSON value>}
server → peer     {"type": "relay", "from": "host" | "guest", "payload": <same value>}
```

`relay` outside a room → `NOT_IN_ROOM`; alone in a room →
`WAITING_FOR_PEER`; an unserializable or oversized payload →
`INVALID_PAYLOAD` / `MESSAGE_TOO_LARGE`.

The client (`OnlineSession`) drops relay frames from the wrong sender,
validates every payload shape before emitting it, and never forwards a
`start` to a host or an input from itself.

## Relay payloads

### `start` — host → guest only

Sent once, when the host launches a run. The guest validates and
re-validates every id against the content registry before starting:

```json
{
  "type": "start",
  "config": {
    "seed": 123456789,
    "difficultyId": "pilot",
    "challengeId": "standard",
    "shipId": "raptor",
    "loadoutId": "standard"
  }
}
```

### `input` — both directions, every lockstep tick

```json
{ "type": "input", "step": 42, "code": 21 }
```

`step` is a run-global tick index (0…1,000,000). `code` is a 7-bit
bitmask of `InputState` (`encodeInput` in `src/sim/replay.ts`):
bit 0 `up`, 1 `down`, 2 `left`, 3 `right`, 4 `fire`, 5 `alt`,
6 `power`. The receiver maps the sender to its seat: host → `p1`,
guest → `p2`. `LockstepInputs` buffers both seats and only steps when
both are present for a tick.

### `action` — shared commands, host-arbitrated

```json
{ "type": "action", "action": { "type": "draft", "id": "cryo_rounds" } }
```

Actions: `draft {id}`, `buy {index}`, `continue`, `pause {paused}`,
`retry`, `shop`, `gameover`.

Arbitration (`Game.requestOnlineAction` / `handleOnlineAction`):

- A **guest** request goes to the host. The host applies it only if it
  is legal in the host's current state (e.g. `buy` only in the shop,
  `draft` only during a draft, `pause` only while playing/paused,
  `retry` only on game over) and, if accepted, **rebroadcasts** it so
  the guest applies the same command. Rejected commands vanish.
- A **host** request applies locally first; if accepted it is sent to
  the guest, which applies it without rebroadcasting.
- Because both clients run the same deterministic sim from the same
  seed and inputs, an accepted command produces identical state on
  both sides.

### `hash` — periodic desync check

```json
{ "type": "hash", "step": 300, "hash": "1a2b3c4d" }
```

Every 60 ticks (1 second of sim time) each client sends its
`worldHash` for the current step. A mismatch makes the receiver leave the session with
`DESYNC — RETURNING TO TITLE` instead of drifting apart silently.

## Errors

Server → client: `{"type": "error", "message": <code>}`. The client
surfaces the code verbatim in the lobby (or as a HUD message once a run
is in flight).

| Code                     | Meaning                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `INVALID_JSON`           | Frame was not parseable JSON                               |
| `INVALID_MESSAGE`        | Parsed value was not a JSON object                         |
| `MESSAGE_TOO_LARGE`      | Frame or relay payload over the 16 KiB cap                 |
| `ALREADY_IN_ROOM`        | `create`/`join` while already seated                       |
| `ROOM_LIMIT`             | `MAX_ROOMS` rooms exist                                    |
| `ROOM_UNAVAILABLE`       | Bad format, unknown code, or room already full             |
| `NOT_IN_ROOM`            | `relay` before `create`/`join`                             |
| `WAITING_FOR_PEER`       | `relay` while alone in a room                              |
| `INVALID_PAYLOAD`        | Relay payload missing or not JSON-serializable             |
| `INVALID_ROOM_CODE`      | Client-side: code fails the format check before connecting |
| `CONNECTION_FAILED`      | Client-side: socket error or factory threw                 |
| `INVALID_SERVER_MESSAGE` | Client-side: server frame failed validation                |
| `MESSAGE_FAILED`         | Client-side: local `send()` threw                          |

## Tests

`tests/relay.test.mjs` covers room lifecycle, relaying, heartbeat
termination, the room cap, oversized frames, and malformed floods
(limits are injectable in `createRelayServer` for these). Client-side
validation and lockstep buffering live in `tests/online.test.ts`.
