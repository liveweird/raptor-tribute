// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/game/game';
import {
  OnlineController,
  type RelaySession,
  type SessionFactory,
} from '../src/game/onlineController';
import type { OnlineAction, OnlineConfig, OnlineEvent } from '../src/game/online';
import { STEP } from '../src/sim/sim';
import type { World } from '../src/sim/world';

// The render layer needs a real WebGL context and the audio layer WebAudio;
// both are presentation only, so fake them and exercise the real
// orchestrator, UI and simulation underneath.
vi.mock('../src/render/renderer', () => ({
  SceneRig: class {
    scene = {};
    camera = {};
    renderer = {};
    applyBiome(): void {}
    setShake(): void {}
    render(): void {}
  },
}));
vi.mock('../src/render/actors', () => ({
  ActorView: class {
    reset(): void {}
    sync(): void {}
    setFlashReduced(): void {}
  },
}));
vi.mock('../src/render/background', () => ({
  Background: class {
    dispose(): void {}
    update(): void {}
  },
}));
vi.mock('../src/render/healthbars', () => ({
  HealthBars: class {
    sync(): void {}
  },
}));
vi.mock('../src/render/pools', () => ({
  BulletPool: class {
    sync(): void {}
  },
}));
vi.mock('../src/render/vfx', () => ({
  Vfx: class {
    setShakeEnabled(): void {}
    setFlashReduced(): void {}
    handleEvents(): void {}
    update(): void {}
    shakeOffset(): { x: number; y: number; z: number } {
      return { x: 0, y: 0, z: 0 };
    }
  },
}));
vi.mock('../src/audio/audio', () => ({
  AudioEngine: class {
    unlock(): void {}
    toggleMute(): boolean {
      return false;
    }
    ui(): void {}
    denied(): void {}
    setBeamHum(): void {}
    setBossMode(): void {}
    startMusic(): void {}
    stopMusic(): void {}
    shot(): void {}
    ricochet(): void {}
    hit(): void {}
    shieldHit(): void {}
    bombDetonate(): void {}
    powerActivate(): void {}
    explosion(): void {}
    pickup(): void {}
    playerHurt(): void {}
    bossPhase(): void {}
  },
}));

interface GameInternals {
  state: string;
  replaySeed: number;
  world: World;
  controller: OnlineController;
  openOnline(): void;
  requestPause(on: boolean): void;
  requestBuy(index: number): void;
  requestContinue(): void;
  requestDraft(id: string): void;
  requestRetry(): void;
  openDraft(): void;
  openShop(): void;
  showGameOver(): void;
  stepPlaying(dt: number): void;
}

const internals = (game: Game): GameInternals => game as unknown as GameInternals;

/** A fake relay session that forwards every send to its linked peer. */
class FakeSession implements RelaySession {
  role: 'host' | 'guest' | null = null;
  code: string | null = null;
  closed = false;
  readonly sent: Array<{ kind: string; value: unknown }> = [];
  emit: ((event: OnlineEvent) => void) | null = null;
  peer: FakeSession | null = null;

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
    this.peer?.emit?.({ type: 'start', config });
  }
  sendInput(step: number, code: number): void {
    this.sent.push({ kind: 'input', value: { step, code } });
    this.peer?.emit?.({
      type: 'input',
      step,
      seat: this.role === 'host' ? 'p1' : 'p2',
      code,
    });
  }
  sendAction(action: OnlineAction): void {
    this.sent.push({ kind: 'action', value: action });
    this.peer?.emit?.({ type: 'action', action });
  }
  sendHash(step: number, hash: string): void {
    this.sent.push({ kind: 'hash', value: { step, hash } });
    this.peer?.emit?.({ type: 'hash', step, hash });
  }
}

class LinkedSessions {
  readonly host = new FakeSession();
  readonly guest = new FakeSession();

  constructor() {
    this.host.peer = this.guest;
    this.guest.peer = this.host;
  }

  factoryFor(session: FakeSession): SessionFactory {
    return (_url, emit) => {
      session.emit = emit;
      return session;
    };
  }
}

function mountGame(link: LinkedSessions, session: FakeSession): Game {
  const container = document.createElement('div');
  document.body.appendChild(container);
  return new Game(container, { createSession: link.factoryFor(session) });
}

/** Host a room, join a guest, and launch: both Games end up playing. */
function launchPair(): { host: Game; guest: Game; link: LinkedSessions } {
  const link = new LinkedSessions();
  const host = mountGame(link, link.host);
  const guest = mountGame(link, link.guest);
  internals(host).openOnline();
  internals(guest).openOnline();
  internals(host).controller.host();
  internals(guest).controller.join('K7Q2M');
  link.host.emit?.({ type: 'peer-joined' });
  internals(host).controller.hostOrLaunch();
  return { host, guest, link };
}

function actions(session: FakeSession): OnlineAction[] {
  return session.sent.filter((s) => s.kind === 'action').map((s) => s.value as OnlineAction);
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('Game-level online launch', () => {
  it('launches both peers into a two-seat run from one host launch', () => {
    const { host, guest } = launchPair();

    expect(internals(host).state).toBe('playing');
    expect(internals(guest).state).toBe('playing');
    expect(internals(host).world.players).toHaveLength(2);
    expect(internals(guest).world.players).toHaveLength(2);
    expect(internals(host).controller.active).toBe(true);
    expect(internals(guest).controller.active).toBe(true);
    expect(internals(host).controller.role).toBe('host');
    expect(internals(guest).controller.role).toBe('guest');
    expect(internals(host).replaySeed).toBe(internals(guest).replaySeed);
  });
});

describe('Game-level host arbitration', () => {
  it('guest pause only sends; the host applies it and rebroadcasts', () => {
    const { host, guest, link } = launchPair();

    internals(guest).requestPause(true);

    // The guest never applies its own request locally.
    expect(actions(link.guest)).toEqual([{ type: 'pause', paused: true }]);
    expect(internals(guest).state).toBe('paused');
    expect(internals(host).state).toBe('paused');
    // The host arbitrated and rebroadcast the accepted command once.
    expect(actions(link.host)).toEqual([{ type: 'pause', paused: true }]);

    internals(guest).requestPause(false);
    expect(internals(host).state).toBe('playing');
    expect(internals(guest).state).toBe('playing');
  });

  it('applies a draft pick on both peers and rejects an unknown id', () => {
    const { host, guest, link } = launchPair();
    for (const game of [host, guest]) {
      internals(game).world.run.draftPending = 1;
      internals(game).world.run.draftOptions = ['overdrive'];
      internals(game).openDraft();
      expect(internals(game).state).toBe('draft');
    }

    internals(guest).requestDraft('overdrive');

    expect(internals(host).world.run.draftLevels.overdrive).toBe(1);
    expect(internals(guest).world.run.draftLevels.overdrive).toBe(1);
    expect(internals(host).state).toBe('playing');
    expect(internals(guest).state).toBe('playing');
    expect(actions(link.host)).toEqual([{ type: 'draft', id: 'overdrive' }]);

    // A second pick of the same id is no longer on offer: host drops it.
    for (const game of [host, guest]) {
      internals(game).world.run.draftPending = 1;
      internals(game).world.run.draftOptions = ['range'];
      internals(game).openDraft();
    }
    internals(guest).requestDraft('overdrive');
    expect(internals(host).state).toBe('draft');
    expect(internals(guest).state).toBe('draft');
    expect(actions(link.host)).toHaveLength(1);
  });

  it('applies a shop buy on both peers and rejects an unaffordable one', () => {
    const { host, guest, link } = launchPair();
    for (const game of [host, guest]) {
      internals(game).world.players[0]!.credits = 1000;
      internals(game).openShop();
      expect(internals(game).state).toBe('shop');
    }

    internals(guest).requestBuy(0);

    for (const game of [host, guest]) {
      expect(internals(game).world.run.upgradeLevels.armor).toBe(1);
      expect(internals(game).world.players[0]!.credits).toBe(850);
    }
    expect(actions(link.host)).toEqual([{ type: 'buy', index: 0 }]);

    for (const game of [host, guest]) internals(game).world.players[0]!.credits = 0;
    internals(guest).requestBuy(1);
    expect(actions(link.host)).toHaveLength(1);
  });

  it('continues to the next mission on both peers from a guest request', () => {
    const { host, guest } = launchPair();
    for (const game of [host, guest]) internals(game).openShop();

    internals(guest).requestContinue();

    for (const game of [host, guest]) {
      expect(internals(game).state).toBe('playing');
      expect(internals(game).world.run.missionIndex).toBe(1);
    }
  });

  it('retries the mission on both peers from a guest request', () => {
    const { host, guest } = launchPair();
    for (const game of [host, guest]) {
      internals(game).world.over = 'gameover';
      internals(game).showGameOver();
      expect(internals(game).state).toBe('gameover');
    }

    internals(guest).requestRetry();

    for (const game of [host, guest]) {
      expect(internals(game).state).toBe('playing');
      expect(internals(game).world.over).toBe('none');
    }
  });
});

describe('Game-level lockstep and desync', () => {
  it('blocks a step until the peer input arrives, then advances both', () => {
    const { host, guest, link } = launchPair();

    internals(guest).stepPlaying(STEP);
    expect(internals(guest).world.time).toBe(0);
    expect(internals(guest).controller.tick).toBe(0);

    link.guest.sendInput(0, 21);
    internals(host).stepPlaying(STEP);

    expect(internals(host).world.time).toBeCloseTo(STEP);
    expect(internals(host).controller.tick).toBe(1);
    expect(
      link.host.sent.some((s) => s.kind === 'input' && (s.value as { step: number }).step === 0),
    ).toBe(true);
  });

  it('leaves the guest on matching hashes', () => {
    const { host, guest } = launchPair();

    internals(host).controller.recordHash(internals(host).world);
    internals(guest).controller.recordHash(internals(guest).world);

    expect(internals(guest).state).toBe('playing');
  });

  it('returns the guest to the title when hashes disagree', () => {
    const { host, guest, link } = launchPair();

    internals(host).controller.recordHash(internals(host).world);
    // Diverge the guest's world, then hash it against the buffered host hash.
    internals(guest).world.run.score += 1;
    internals(guest).controller.recordHash(internals(guest).world);

    expect(internals(guest).state).toBe('title');
    expect(link.guest.closed).toBe(true);
    expect(internals(host).state).toBe('playing');
  });
});
