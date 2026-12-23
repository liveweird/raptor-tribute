import { describe, expect, it } from 'vitest';
import { LockstepInputs } from '../src/game/lockstep';
import { startMission } from '../src/sim/director';
import { decodeInput, encodeInput, worldHash } from '../src/sim/replay';
import { STEP, stepSim } from '../src/sim/sim';
import { addPlayer, createWorld, type InputState } from '../src/sim/world';
import { OnlineSession, type OnlineEvent, type WebSocketFactory } from '../src/game/online';

class FakeSocket {
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  sent: unknown[] = [];

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({} as Event);
  }

  receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent);
  }
}

function sessionWithSocket() {
  const socket = new FakeSocket();
  const events: OnlineEvent[] = [];
  const factory: WebSocketFactory = () => socket;
  const session = new OnlineSession('ws://test/ws', (event) => events.push(event), factory);
  return { socket, events, session };
}

describe('OnlineSession', () => {
  it('hosts and joins rooms using the relay protocol', () => {
    const host = sessionWithSocket();
    host.session.host();
    expect(host.events[0]!).toMatchObject({ type: 'status', status: 'connecting' });
    host.socket.open();
    expect(host.socket.sent).toEqual([{ type: 'create' }]);
    host.socket.receive({ type: 'created', code: 'ABC23', role: 'host' });
    expect(host.session.getRole()).toBe('host');
    expect(host.session.getCode()).toBe('ABC23');
    expect(host.events.at(-1)).toMatchObject({ type: 'status', status: 'waiting' });

    const guest = sessionWithSocket();
    guest.session.join('abc23');
    guest.socket.open();
    expect(guest.socket.sent).toEqual([{ type: 'join', code: 'ABC23' }]);
    guest.socket.receive({ type: 'joined', code: 'ABC23', role: 'guest' });
    expect(guest.session.getRole()).toBe('guest');
  });

  it('rejects invalid room codes and mismatched join responses', () => {
    const invalid = sessionWithSocket();
    invalid.session.join('no');
    expect(invalid.events).toEqual([{ type: 'error', message: 'INVALID_ROOM_CODE' }]);

    const guest = sessionWithSocket();
    guest.session.join('ABC23');
    guest.socket.open();
    guest.socket.receive({ type: 'joined', code: 'XYZ45', role: 'guest' });
    expect(guest.events.at(-1)).toEqual({ type: 'error', message: 'INVALID_SERVER_MESSAGE' });
    expect(guest.session.getRole()).toBeNull();
  });

  it('accepts only the expected peer and validates relayed inputs', () => {
    const host = sessionWithSocket();
    host.session.host();
    host.socket.open();
    host.socket.receive({ type: 'created', code: 'ABC23', role: 'host' });

    host.socket.receive({
      type: 'relay',
      from: 'host',
      payload: { type: 'input', step: 2, code: 1 },
    });
    expect(host.events.some((event) => event.type === 'input')).toBe(false);

    host.socket.receive({
      type: 'relay',
      from: 'guest',
      payload: { type: 'input', step: 2, code: 127 },
    });
    expect(host.events.at(-1)).toEqual({ type: 'input', step: 2, seat: 'p2', code: 127 });

    host.socket.receive({
      type: 'relay',
      from: 'guest',
      payload: { type: 'input', step: -1, code: 0 },
    });
    expect(host.events.filter((event) => event.type === 'input')).toHaveLength(1);
  });

  it('relays start and action messages in both directions where appropriate', () => {
    const host = sessionWithSocket();
    host.session.host();
    host.socket.open();
    host.socket.receive({ type: 'created', code: 'ABC23', role: 'host' });
    host.session.sendStart({
      seed: 42,
      difficultyId: 'pilot',
      challengeId: 'standard',
      shipId: 'allrounder',
      loadoutId: 'standard',
    });
    expect(host.socket.sent.at(-1)).toMatchObject({
      type: 'relay',
      payload: { type: 'start' },
    });

    const guest = sessionWithSocket();
    guest.session.join('ABC23');
    guest.socket.open();
    guest.socket.receive({ type: 'joined', code: 'ABC23', role: 'guest' });
    guest.socket.receive({
      type: 'relay',
      from: 'host',
      payload: {
        type: 'start',
        config: {
          seed: 42,
          difficultyId: 'pilot',
          challengeId: 'standard',
          shipId: 'allrounder',
          loadoutId: 'standard',
        },
      },
    });
    expect(guest.events.at(-1)).toMatchObject({ type: 'start' });

    guest.session.sendAction({ type: 'pause', paused: true });
    expect(guest.socket.sent.at(-1)).toEqual({
      type: 'relay',
      payload: {
        type: 'action',
        action: { type: 'pause', paused: true },
      },
    });
    host.socket.receive({
      type: 'relay',
      from: 'guest',
      payload: { type: 'action', action: { type: 'pause', paused: true } },
    });
    expect(host.events.at(-1)).toEqual({
      type: 'action',
      action: { type: 'pause', paused: true },
    });
  });
});

describe('LockstepInputs', () => {
  it('waits for the remote seat and maps host and guest seats correctly', () => {
    const sent: Array<[number, number]> = [];
    const host = new LockstepInputs('host', (step, code) => sent.push([step, code]));
    expect(host.next(4, 1)).toBeNull();
    expect(sent).toEqual([[4, 1]]);
    host.receive(4, 2);
    expect(host.next(4, 1)).toEqual([1, 2]);

    const guest = new LockstepInputs('guest', () => undefined);
    guest.receive(4, 1);
    expect(guest.next(4, 2)).toEqual([1, 2]);
  });

  it('ignores malformed and duplicate remote inputs and resets cleanly', () => {
    const lockstep = new LockstepInputs('host', () => undefined);
    lockstep.receive(-1, 0);
    lockstep.receive(1, 128);
    lockstep.receive(1, 3);
    lockstep.receive(1, 4);
    expect(lockstep.next(1, 1)).toEqual([1, 3]);
    lockstep.reset();
    expect(lockstep.next(2, 1)).toBeNull();
  });

  it('bounds the remote buffer, keeping the earliest steps', () => {
    const lockstep = new LockstepInputs('host', () => undefined);
    for (let step = 0; step < 200; step++) lockstep.receive(step, 7);
    expect(lockstep.next(0, 1)).toEqual([1, 7]);
    expect(lockstep.next(63, 1)).toEqual([1, 7]);
    // Steps past the 64-step window were dropped, not buffered forever.
    expect(lockstep.next(64, 1)).toBeNull();
    expect(lockstep.next(199, 1)).toBeNull();
  });

  it('bounds outstanding sends and re-sends evicted steps', () => {
    const sent: Array<[number, number]> = [];
    const lockstep = new LockstepInputs('host', (step, code) => sent.push([step, code]));
    for (let step = 0; step < 200; step++) expect(lockstep.next(step, 1)).toBeNull();
    expect(sent).toHaveLength(200);

    lockstep.receive(199, 9);
    expect(lockstep.next(199, 1)).toEqual([1, 9]);

    // Step 0 fell out of the send window; asking again re-sends it.
    lockstep.receive(0, 8);
    expect(lockstep.next(0, 1)).toEqual([1, 8]);
    expect(sent.filter(([step]) => step === 0)).toHaveLength(2);
  });

  it('keeps two simulated seats identical with divergent input streams', () => {
    const makeWorld = () => {
      const world = createWorld(42);
      addPlayer(world, 'p1', 'allrounder');
      addPlayer(world, 'p2', 'allrounder');
      startMission(world);
      return world;
    };
    const hostWorld = makeWorld();
    const guestWorld = makeWorld();
    const endpoints: { host?: LockstepInputs; guest?: LockstepInputs } = {};
    const hostInputs = new LockstepInputs('host', (step, code) =>
      endpoints.guest?.receive(step, code),
    );
    const guestInputs = new LockstepInputs('guest', (step, code) =>
      endpoints.host?.receive(step, code),
    );
    endpoints.host = hostInputs;
    endpoints.guest = guestInputs;

    const input = (tick: number, seat: number): InputState =>
      decodeInput(((tick * 17 + seat * 29) % 128) & ~(tick % 3 === 0 ? 1 : 0));

    for (let tick = 0; tick < 180; tick++) {
      const p1 = encodeInput(input(tick, 1));
      const p2 = encodeInput(input(tick, 2));
      let hostPair = hostInputs.next(tick, p1);
      const guestPair = guestInputs.next(tick, p2);
      if (!hostPair) hostPair = hostInputs.next(tick, p1);
      expect(hostPair).toEqual(guestPair);
      if (!hostPair || !guestPair) throw new Error('lockstep stalled');
      const inputs = { p1: decodeInput(hostPair[0]), p2: decodeInput(hostPair[1]) };
      stepSim(hostWorld, STEP, inputs);
      stepSim(guestWorld, STEP, inputs);
      expect(worldHash(guestWorld)).toBe(worldHash(hostWorld));
    }
  });
});
