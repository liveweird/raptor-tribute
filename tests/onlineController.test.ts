import { describe, expect, it, vi } from 'vitest';
import {
  OnlineController,
  type OnlineHooks,
  type RelaySession,
} from '../src/game/onlineController';
import type { OnlineAction, OnlineConfig, OnlineEvent } from '../src/game/online';
import { createWorld } from '../src/sim/world';

const CONFIG: OnlineConfig = {
  seed: 42,
  difficultyId: 'pilot',
  challengeId: 'standard',
  shipId: 'allrounder',
  loadoutId: 'standard',
};

class FakeSession implements RelaySession {
  role: OnlineSessionRole | null = null;
  code: string | null = null;
  closed = false;
  readonly sent: Array<{ kind: string; value: unknown }> = [];

  host(): void {
    this.role = 'host';
  }
  join(code: string): void {
    this.role = 'guest';
    this.code = code.toUpperCase();
  }
  close(): void {
    this.closed = true;
    this.role = null;
  }
  getRole() {
    return this.role;
  }
  getCode() {
    return this.code;
  }
  sendStart(config: OnlineConfig): void {
    this.sent.push({ kind: 'start', value: config });
  }
  sendInput(step: number, code: number): void {
    this.sent.push({ kind: 'input', value: { step, code } });
  }
  sendAction(action: OnlineAction): void {
    this.sent.push({ kind: 'action', value: action });
  }
  sendHash(step: number, hash: string): void {
    this.sent.push({ kind: 'hash', value: { step, hash } });
  }
}

type OnlineSessionRole = 'host' | 'guest';

function setup() {
  const session = new FakeSession();
  let emit: ((event: OnlineEvent) => void) | null = null;
  const hooks: OnlineHooks = {
    onLobbyStatus: vi.fn(),
    onError: vi.fn(),
    onStart: vi.fn(),
    onDesync: vi.fn(),
    onLeave: vi.fn(),
    applyAction: vi.fn(() => true),
    getConfig: () => ({
      difficultyId: CONFIG.difficultyId,
      challengeId: CONFIG.challengeId,
      shipId: CONFIG.shipId,
      loadoutId: CONFIG.loadoutId,
    }),
    stateIsOnline: vi.fn(() => true),
  };
  const controller = new OnlineController(hooks, 'ws://test/ws', (_url, e) => {
    emit = e;
    return session;
  });
  return { controller, session, hooks, emit: (e: OnlineEvent) => emit?.(e) };
}

describe('OnlineController session lifecycle', () => {
  it('host() and join() delegate and track the role', () => {
    const { controller, session } = setup();
    controller.host();
    expect(session.getRole()).toBe('host');
    expect(controller.role).toBe('host');
    controller.close();
    expect(session.closed).toBe(true);
    controller.join('k7q2m');
    expect(session.getRole()).toBe('guest');
    expect(session.getCode()).toBe('K7Q2M');
  });

  it('open() drops a previous session and resets run state', () => {
    const { controller, emit } = setup();
    controller.host();
    emit({ type: 'peer-joined' });
    controller.beginLockstep('host');
    controller.tick = 12;
    controller.open();
    expect(controller.peerReady).toBe(false);
    expect(controller.tick).toBe(0);
    expect(controller.inputs).toBeNull();
  });

  it('hostOrLaunch hosts when no peer is waiting, launches when one is', () => {
    const { controller, session, hooks } = setup();
    controller.hostOrLaunch();
    expect(session.getRole()).toBe('host');
    expect(hooks.onStart).not.toHaveBeenCalled();
    session.role = 'host';
    controller.peerReady = true;
    controller.hostOrLaunch();
    expect(session.sent.some((s) => s.kind === 'start')).toBe(true);
    expect(hooks.onStart).toHaveBeenCalledWith(
      expect.objectContaining({ difficultyId: 'pilot', shipId: 'allrounder' }),
    );
  });

  it('launchHosted without a peer does nothing', () => {
    const { controller, session, hooks } = setup();
    controller.host();
    controller.launchHosted();
    expect(hooks.onStart).not.toHaveBeenCalled();
    expect(session.sent).toHaveLength(0);
  });
});

describe('OnlineController event routing', () => {
  it('waiting status sets peerReady only for guests', () => {
    const { controller, emit, hooks } = setup();
    controller.host();
    emit({ type: 'status', status: 'waiting', code: 'K7Q2M', role: 'host' });
    expect(controller.peerReady).toBe(false);
    expect(hooks.onLobbyStatus).toHaveBeenLastCalledWith('ROOM K7Q2M — WAITING FOR A FRIEND');
    controller.close();
    controller.join('K7Q2M');
    emit({ type: 'status', status: 'waiting', code: 'K7Q2M', role: 'guest' });
    expect(controller.peerReady).toBe(true);
  });

  it('peer-left and closed sessions hand off to onLeave', () => {
    const { controller, emit, hooks } = setup();
    controller.host();
    emit({ type: 'peer-left' });
    expect(hooks.onLeave).toHaveBeenCalledWith('PEER LEFT — RETURNING TO TITLE');
    emit({ type: 'status', status: 'closed' });
    expect(hooks.onLeave).toHaveBeenCalledWith('CONNECTION CLOSED');
  });

  it('guest start is accepted only on the online screen', () => {
    const { controller, emit, hooks } = setup();
    controller.join('K7Q2M');
    emit({ type: 'start', config: CONFIG });
    expect(hooks.onStart).toHaveBeenCalledWith(CONFIG);
    vi.mocked(hooks.stateIsOnline).mockReturnValue(false);
    emit({ type: 'start', config: CONFIG });
    expect(hooks.onStart).toHaveBeenCalledTimes(1);
  });

  it('host ignores start events', () => {
    const { controller, emit, hooks } = setup();
    controller.host();
    emit({ type: 'start', config: CONFIG });
    expect(hooks.onStart).not.toHaveBeenCalled();
  });

  it('input events feed the lockstep buffer', () => {
    const { controller, emit } = setup();
    controller.host();
    controller.beginLockstep('host');
    emit({ type: 'input', step: 0, seat: 'p2', code: 21 });
    expect(controller.inputs?.next(0, 3)).toEqual([3, 21]);
  });

  it('errors route to the onError hook', () => {
    const { controller, emit, hooks } = setup();
    controller.host();
    emit({ type: 'error', message: 'ROOM_LIMIT' });
    expect(hooks.onError).toHaveBeenCalledWith('ROOM_LIMIT');
  });
});

describe('OnlineController arbitration', () => {
  const action: OnlineAction = { type: 'pause', paused: true };

  it('guest requests only send; the host applies and relays', () => {
    const guest = setup();
    guest.controller.join('K7Q2M');
    expect(guest.controller.requestAction(action)).toBe(true);
    expect(guest.hooks.applyAction).not.toHaveBeenCalled();
    expect(guest.session.sent).toEqual([{ kind: 'action', value: action }]);

    const host = setup();
    host.controller.host();
    expect(host.controller.requestAction(action)).toBe(true);
    expect(host.hooks.applyAction).toHaveBeenCalledWith(action);
    expect(host.session.sent).toEqual([{ kind: 'action', value: action }]);
  });

  it('host drops a request it cannot apply', () => {
    const host = setup();
    host.controller.host();
    vi.mocked(host.hooks.applyAction).mockReturnValue(false);
    expect(host.controller.requestAction(action)).toBe(false);
    expect(host.session.sent).toHaveLength(0);
  });

  it('peer actions: host rebroadcasts accepted ones, guests apply only', () => {
    const host = setup();
    host.controller.host();
    host.controller.handlePeerAction(action);
    expect(host.hooks.applyAction).toHaveBeenCalledWith(action);
    expect(host.session.sent).toEqual([{ kind: 'action', value: action }]);
    vi.mocked(host.hooks.applyAction).mockReturnValue(false);
    host.controller.handlePeerAction(action);
    expect(host.session.sent).toHaveLength(1);

    const guest = setup();
    guest.controller.join('K7Q2M');
    guest.controller.handlePeerAction(action);
    expect(guest.hooks.applyAction).toHaveBeenCalledWith(action);
    expect(guest.session.sent).toHaveLength(0);
  });

  it('actions outside a session are rejected', () => {
    const { controller } = setup();
    expect(controller.requestAction(action)).toBe(false);
  });
});

describe('OnlineController hash desync', () => {
  it('reports a mismatch when the remote hash disagrees', () => {
    const { controller, hooks } = setup();
    controller.host();
    controller.beginLockstep('host');
    controller.recordHash(createWorld(1));
    controller.receiveHash(0, 'deadbeef');
    expect(hooks.onDesync).toHaveBeenCalled();
  });

  it('accepts the local hash when it matches', () => {
    const { controller, session, hooks } = setup();
    controller.host();
    controller.beginLockstep('host');
    controller.recordHash(createWorld(1));
    const sentHash = session.sent.find((s) => s.kind === 'hash')?.value as
      { step: number; hash: string } | undefined;
    expect(sentHash).toBeDefined();
    controller.receiveHash(sentHash!.step, sentHash!.hash);
    expect(hooks.onDesync).not.toHaveBeenCalled();
  });
});
