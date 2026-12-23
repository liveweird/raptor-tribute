/**
 * Online co-op controller: owns the relay session, lockstep buffers,
 * peer state and desync tracking. Presentation (lobby, HUD, title) and
 * the legality of shared actions stay in `Game`, reached through hooks
 * so the controller can be driven by a fake session in tests.
 */
import { OnlineHashTracker } from './hashTracker';
import { LockstepInputs } from './lockstep';
import {
  OnlineSession,
  defaultRelayUrl,
  type OnlineAction,
  type OnlineConfig,
  type OnlineEvent,
  type OnlineRole,
} from './online';
import { worldHash } from '../sim/replay';
import type { World } from '../sim/world';

/** The slice of OnlineSession the controller drives (fakeable in tests). */
export interface RelaySession {
  host(): void;
  join(code: string): void;
  close(): void;
  getRole(): OnlineRole | null;
  getCode(): string | null;
  sendStart(config: OnlineConfig): void;
  sendInput(step: number, code: number): void;
  sendAction(action: OnlineAction): void;
  sendHash(step: number, hash: string): void;
}

export interface OnlineHooks {
  /** Lobby status line. */
  onLobbyStatus(text: string): void;
  /** Relay error: lobby status on the online screen, HUD message otherwise. */
  onError(message: string): void;
  /** A `start` arrived while seated as guest on the online screen. */
  onStart(config: OnlineConfig): void;
  /** Local and remote world hashes disagree: abandon the session. */
  onDesync(): void;
  /** Peer left / connection closed: tear down and return to title. */
  onLeave(message: string): void;
  /** Apply a shared command locally; false when illegal in this state. */
  applyAction(action: OnlineAction): boolean;
  /** Current title-screen picks, used to build a hosted run's config. */
  getConfig(): { difficultyId: string; challengeId: string; shipId: string; loadoutId: string };
  /** The Game's state, checked before accepting a guest `start`. */
  stateIsOnline(): boolean;
}

export type SessionFactory = (url: string, emit: (event: OnlineEvent) => void) => RelaySession;

export class OnlineController {
  private session: RelaySession | null = null;
  private lockstep: LockstepInputs | null = null;
  private hashTracker: OnlineHashTracker;
  tick = 0;
  stallT = 0;
  peerReady = false;

  constructor(
    private hooks: OnlineHooks,
    private url: string = defaultRelayUrl(),
    private createSession: SessionFactory = (url, emit) => new OnlineSession(url, emit),
  ) {
    this.hashTracker = new OnlineHashTracker(256);
  }

  get active(): boolean {
    const role = this.session?.getRole();
    return this.session !== null && (role === 'host' || role === 'guest') && this.lockstep !== null;
  }

  get role(): OnlineRole | null {
    return this.session?.getRole() ?? null;
  }

  get code(): string | null {
    return this.session?.getCode() ?? null;
  }

  /** Current lockstep pair source, or null before a run starts. */
  get inputs(): LockstepInputs | null {
    return this.lockstep;
  }

  ensure(): RelaySession {
    if (!this.session) {
      this.session = this.createSession(this.url, (event) => {
        this.handleEvent(event);
      });
    }
    return this.session;
  }

  host(): void {
    this.ensure().host();
  }

  join(code: string): void {
    this.ensure().join(code);
  }

  /** Fresh lobby visit: drop any previous session and run state. */
  open(): void {
    this.session?.close();
    this.session = null;
    this.lockstep = null;
    this.tick = 0;
    this.stallT = 0;
    this.peerReady = false;
    this.hashTracker.clear();
  }

  /** Drop the session; the caller handles presentation teardown. */
  close(): void {
    this.session?.close();
    this.session = null;
    this.lockstep = null;
    this.tick = 0;
    this.stallT = 0;
    this.peerReady = false;
    this.hashTracker.clear();
  }

  /** HOST ROOM button: launch if a peer is waiting, else host a room. */
  hostOrLaunch(): void {
    if (this.peerReady && this.role === 'host') {
      this.launchHosted();
      return;
    }
    this.host();
  }

  /** Launch a hosted run once a peer is waiting. */
  launchHosted(): void {
    const session = this.ensure();
    if (session.getRole() !== 'host' || !this.peerReady) return;
    const config: OnlineConfig = {
      seed: (Math.random() * 0x7fffffff) | 0,
      ...this.hooks.getConfig(),
    };
    session.sendStart(config);
    this.hooks.onStart(config);
  }

  /** Arm lockstep for a run; Game calls this from startOnlineRun. */
  beginLockstep(role: OnlineRole): void {
    this.tick = 0;
    this.stallT = 0;
    this.hashTracker.clear();
    this.lockstep = new LockstepInputs(role, (step, code) => {
      this.session?.sendInput(step, code);
    });
  }

  /** Hash the world for `step`; on desync, hand off to the hook. */
  recordHash(world: World): void {
    const hash = worldHash(world);
    if (this.hashTracker.record(this.tick, hash) === 'desync') {
      this.hooks.onDesync();
    }
    this.session?.sendHash(this.tick, hash);
  }

  receiveHash(step: number, hash: string): void {
    if (this.hashTracker.receive(step, hash, this.tick) === 'desync') {
      this.hooks.onDesync();
    }
  }

  /**
   * Send a shared command; guests ask the host, which arbitrates and
   * relays it. Returns false when not online or (host) not applied.
   */
  requestAction(action: OnlineAction): boolean {
    const session = this.session;
    const role = session?.getRole();
    if (!session || !role) return false;
    if (role === 'guest') {
      session.sendAction(action);
      return true;
    }
    if (!this.hooks.applyAction(action)) return false;
    session.sendAction(action);
    return true;
  }

  /** A peer's shared command: guests apply it; the host arbitrates. */
  handlePeerAction(action: OnlineAction): void {
    const role = this.session?.getRole();
    if (!role) return;
    if (role === 'guest') {
      this.hooks.applyAction(action);
      return;
    }
    if (!this.hooks.applyAction(action)) return;
    // The host is the arbitrator: rebroadcast an accepted command.
    this.session?.sendAction(action);
  }

  private handleEvent(event: OnlineEvent): void {
    switch (event.type) {
      case 'status': {
        if (event.status === 'connecting') {
          this.hooks.onLobbyStatus('CONNECTING TO RELAY…');
        } else if (event.status === 'waiting') {
          const role = event.role ?? this.session?.getRole();
          this.peerReady = role === 'guest';
          this.hooks.onLobbyStatus(
            role === 'host'
              ? `ROOM ${event.code ?? ''} — WAITING FOR A FRIEND`
              : `ROOM ${event.code ?? ''} — CONNECTED; WAITING FOR HOST`,
          );
        } else if (this.session) {
          this.hooks.onLeave('CONNECTION CLOSED');
        }
        break;
      }
      case 'peer-joined':
        this.peerReady = true;
        this.hooks.onLobbyStatus(
          `ROOM ${this.session?.getCode() ?? ''} — PEER CONNECTED — ENTER TO LAUNCH`,
        );
        break;
      case 'peer-left':
        this.hooks.onLeave('PEER LEFT — RETURNING TO TITLE');
        break;
      case 'start':
        if (this.session?.getRole() === 'guest' && this.hooks.stateIsOnline()) {
          this.hooks.onStart(event.config);
        }
        break;
      case 'input':
        this.lockstep?.receive(event.step, event.code);
        break;
      case 'action':
        this.handlePeerAction(event.action);
        break;
      case 'hash':
        this.receiveHash(event.step, event.hash);
        break;
      case 'error':
        this.hooks.onError(event.message);
        break;
    }
  }
}
