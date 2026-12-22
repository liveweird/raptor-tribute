/**
 * Game orchestrator: fixed-timestep loop, state machine and the one
 * place where sim, render, audio and UI meet.
 *
 *   sim (60 Hz, headless)  →  events  →  vfx/audio
 *                          →  state    →  hud/shop/screens
 *
 * Rendering runs every animation frame; the simulation only advances in
 * fixed 1/60s steps (and freezes entirely during hit-stop moments).
 */
import { content } from '../content/registry';
import { AudioEngine } from '../audio/audio';
import { ActorView } from '../render/actors';
import { Background } from '../render/background';
import { HealthBars } from '../render/healthbars';
import { BulletPool } from '../render/pools';
import { SceneRig } from '../render/renderer';
import { Vfx } from '../render/vfx';
import { currentMission, startMission } from '../sim/director';
import { applyDraft, rollDraftOptions } from '../sim/drafts';
import { tryPurchase } from '../sim/economy';
import {
  ReplayRecorder,
  decodeInput,
  encodeInput,
  replayMission,
  worldHash,
  type ReplayData,
} from '../sim/replay';
import { STEP, stepSim } from '../sim/sim';
import {
  addPlayer,
  createWorld,
  refreshPlayerStats,
  type InputState,
  type World,
} from '../sim/world';
import { Hud } from '../ui/hud';
import { OnlineLobby } from '../ui/online';
import { Screens } from '../ui/screens';
import { ShopView } from '../ui/shop';
import { InputManager } from './input';
import { LockstepInputs } from './lockstep';
import {
  OnlineSession,
  defaultRelayUrl,
  type OnlineAction,
  type OnlineConfig,
  type OnlineEvent,
} from './online';

export type GameState = 'title' | 'online' | 'playing' | 'paused' | 'shop' | 'draft' | 'gameover';

/** Never let a slow frame trigger a death-spiral of catch-up steps. */
const MAX_STEPS_PER_FRAME = 5;
/** Never bank more than one frame's worth of steps; excess real time is
 *  dropped, so a peer stall slows the game instead of fast-forwarding it. */
const MAX_ACC = MAX_STEPS_PER_FRAME * STEP;
/** Give up on a peer that stops answering lockstep requests for this long. */
const ONLINE_STALL_TIMEOUT = 10;
/** Compare deterministic state periodically without sending a hash every tick. */
const ONLINE_HASH_INTERVAL = 60;
/** Bound buffered network hashes during a temporary peer stall. */
const MAX_ONLINE_HASHES = 256;

/** localStorage key for the most recent finished mission replay. */
const REPLAY_KEY = 'raptor.replay.v1';
/** localStorage key for the difficulty chosen in the last session. */
const DIFFICULTY_KEY = 'raptor.difficulty.v1';
/** localStorage key for the hangar: hull + loadout picks. */
const HANGAR_KEY = 'raptor.hangar.v1';
const ACCESSIBILITY_KEY = 'raptor.accessibility.v1';

export class Game {
  private world: World;
  private input = new InputManager();
  private audio = new AudioEngine();
  private rig: SceneRig;
  private vfx: Vfx;
  private actors: ActorView;
  private bullets: BulletPool;
  private healthbars: HealthBars;
  private background: Background | null = null;
  private hud: Hud;
  private shop: ShopView;
  private screens: Screens;
  private onlineLobby: OnlineLobby;
  private online: OnlineSession | null = null;
  private lockstep: LockstepInputs | null = null;
  private onlineTick = 0;
  private onlineStallT = 0;
  private onlinePeerReady = false;
  private onlineHashes = new Map<number, string>();
  private onlineRemoteHashes = new Map<number, string>();

  private state: GameState = 'title';
  private acc = 0;
  private last = 0;
  /** Pause beat after a run-ending moment so explosions can land. */
  private transitionT = 0;
  /** Title-screen difficulty choice; the last session's pick if remembered. */
  private difficultyId = 'pilot';
  /** Local co-op: two seats on one keyboard/pads, toggled on the title. */
  private coop = false;
  /** The hangar: hull and loadout carried between sessions. */
  private hangarShip = 'raptor';
  private hangarLoadout = 'standard';
  /** Title-screen challenge pick; Standard until changed. */
  private challengeId = 'standard';
  /** Accessibility toggles, carried between sessions. */
  private shakeEnabled = true;
  private flashReduced = false;
  /** Trace of the mission in flight (bug-report fodder). */
  private recorder: ReplayRecorder | null = null;
  /** Seed of the run in flight; replays are keyed to it. */
  private replaySeed = 0;

  constructor(container: HTMLElement) {
    this.world = createWorld();
    this.rig = new SceneRig(container);
    this.vfx = new Vfx(this.rig.scene);
    this.actors = new ActorView(this.rig.scene);
    this.bullets = new BulletPool(this.rig.scene);
    this.healthbars = new HealthBars(this.rig.scene, this.rig.camera);
    this.hud = new Hud(container);
    this.shop = new ShopView(container, {
      onBuy: (i) => this.requestBuy(i),
      onContinue: () => this.requestContinue(),
    });
    this.screens = new Screens(
      container,
      () => this.openOnline(),
      (id) => this.requestDraft(id),
    );
    this.onlineLobby = new OnlineLobby(container, {
      onHost: () => this.hostOrLaunch(),
      onJoin: (code) => this.ensureOnline().join(code),
      onBack: () => this.leaveOnline(),
    });
    this.restoreDifficulty();
    this.restoreHangar();
    this.restoreAccessibility();
    this.hud.setVisible(false);
    this.screens.showTitle();

    this.input.attach();
    // Audio can only start from a user gesture.
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.requestPause(true);
    });
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------- loop

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const realDt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    this.input.pollPads();

    if (this.input.mute()) {
      const muted = this.audio.toggleMute();
      this.hud.showMessage(muted ? 'MUTED' : 'SOUND ON', 1);
    }

    switch (this.state) {
      case 'title': {
        if (this.input.online()) {
          this.openOnline();
          break;
        }
        const dir = this.input.arrow();
        if (dir !== 0) {
          const ids = content.allDifficulties.map((d) => d.id);
          const i = ids.indexOf(this.difficultyId);
          this.difficultyId = ids[(i + dir + ids.length) % ids.length];
          this.screens.setDifficulty(this.difficultyId);
          this.saveDifficulty();
          this.audio.ui();
        }
        const digit = this.input.digit();
        if (digit !== null && digit <= content.allDifficulties.length) {
          this.difficultyId = content.allDifficulties[digit - 1].id;
          this.screens.setDifficulty(this.difficultyId);
          this.saveDifficulty();
          this.audio.ui();
        }
        if (this.input.coopToggle()) {
          this.coop = !this.coop;
          this.input.setCoop(this.coop);
          this.screens.setCoop(this.coop);
          this.audio.ui();
        }
        if (this.input.hullToggle()) {
          const ids = content.allShips.map((s) => s.id);
          const i = ids.indexOf(this.hangarShip);
          this.hangarShip = ids[(i + 1) % ids.length];
          this.screens.setHangar(this.hangarShip, this.hangarLoadout);
          this.saveHangar();
          this.audio.ui();
        }
        if (this.input.loadoutToggle()) {
          const ids = content.allLoadouts.map((l) => l.id);
          const i = ids.indexOf(this.hangarLoadout);
          this.hangarLoadout = ids[(i + 1) % ids.length];
          this.screens.setHangar(this.hangarShip, this.hangarLoadout);
          this.saveHangar();
          this.audio.ui();
        }
        if (this.input.challengeToggle()) {
          const ids = content.allChallenges.map((c) => c.id);
          const i = ids.indexOf(this.challengeId);
          this.challengeId = ids[(i + 1) % ids.length];
          this.screens.setChallenge(this.challengeId);
          this.audio.ui();
        }
        if (this.input.shakeToggle()) {
          this.shakeEnabled = !this.shakeEnabled;
          this.vfx.setShakeEnabled(this.shakeEnabled);
          this.screens.setShake(this.shakeEnabled);
          this.saveAccessibility();
          this.audio.ui();
        }
        if (this.input.flashToggle()) {
          this.flashReduced = !this.flashReduced;
          this.vfx.setFlashReduced(this.flashReduced);
          this.screens.setFlashReduced(this.flashReduced);
          this.saveAccessibility();
          this.audio.ui();
        }
        if (this.input.confirm()) this.beginRun();
        if (this.input.verify()) this.verifyReplay();
        break;
      }
      case 'online': {
        if (this.input.pause()) {
          this.leaveOnline();
          break;
        }
        if (this.onlinePeerReady && this.online?.getRole() === 'host' && this.input.confirm()) {
          this.startHostedOnlineRun();
        }
        break;
      }
      case 'playing':
        this.stepPlaying(realDt);
        break;
      case 'paused':
        if (this.input.confirm() || this.input.pause()) this.requestPause(false);
        break;
      case 'shop':
        this.stepShop();
        break;
      case 'draft':
        this.stepDraft();
        break;
      case 'gameover':
        if (this.input.confirm()) this.requestRetry();
        break;
    }

    this.syncPresentation(realDt);
    this.input.endFrame();
  };

  private stepPlaying(realDt: number): void {
    if (this.world.over !== 'none') {
      this.stepTerminal(realDt);
      return;
    }
    if (this.input.pause()) {
      this.audio.setBeamHum(false);
      this.requestPause(true);
      return;
    }

    this.acc = Math.min(this.acc + realDt, MAX_ACC);
    const inputs: Record<string, InputState> = { p1: this.input.state('p1') };
    if (this.coop) inputs.p2 = this.input.state('p2');
    const online = this.onlineActive();
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
      let stepInputs = inputs;
      if (online) {
        const role = this.online?.getRole();
        const localSeat = role === 'guest' ? 'p2' : 'p1';
        const pair = this.lockstep?.next(this.onlineTick, encodeInput(inputs[localSeat]));
        // Do not advance until both seats have supplied this exact tick.
        if (!pair) break;
        stepInputs = { p1: decodeInput(pair[0]), p2: decodeInput(pair[1]) };
      }
      // Capture before the step so frozen and terminal transitions are recorded too.
      this.recorder?.capture(stepInputs);
      stepSim(this.world, STEP, stepInputs);
      this.acc -= STEP;
      steps++;
      if (online) {
        this.onlineTick++;
        if (this.onlineTick % ONLINE_HASH_INTERVAL === 0) {
          this.recordOnlineHash(this.onlineTick);
        }
      }
      if (this.world.over !== 'none') break;
    }
    if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;

    if (online) {
      if (steps > 0) {
        this.onlineStallT = 0;
      } else if (this.acc >= STEP) {
        // Banked a full step but the peer never answered: do not wait
        // forever on a dead connection.
        this.onlineStallT += realDt;
        if (this.onlineStallT >= ONLINE_STALL_TIMEOUT) {
          this.leaveOnline('PEER UNRESPONSIVE — RETURNING TO TITLE');
          return;
        }
      }
    } else {
      this.onlineStallT = 0;
    }

    this.drainEvents();

    // Sustained beam: hold the hum while a corridor is actually cutting —
    // not while paused, drafting, or the run is wrapping up.
    this.audio.setBeamHum(
      this.world.over === 'none' &&
        this.world.run.draftPending === 0 &&
        this.world.players.some((p) => p.alive && p.beam),
    );

    // A level-up landed: freeze the field for the draft pick.
    if (this.world.run.draftPending > 0 && this.world.over === 'none') {
      this.openDraft();
      return;
    }

    if (this.world.over !== 'none') {
      // The terminal step landed during this frame. Later terminal frames
      // decay hit-stop by their full real dt in stepTerminal below.
      this.transitionT += realDt;
      this.finishTerminalTransition();
    }
  }

  /** Advance the post-mission transition using wall-clock time. */
  private stepTerminal(realDt: number): void {
    this.world.hitStop = Math.max(0, this.world.hitStop - realDt);
    this.transitionT += realDt;
    this.finishTerminalTransition();
  }

  private finishTerminalTransition(): void {
    const delay = this.world.over === 'mission_complete' ? 1.6 : 1.2;
    if (this.transitionT < delay) return;
    if (this.onlineActive()) {
      // Terminal UI is a shared command, not a wall-clock race between peers.
      if (this.recorder) this.saveReplay();
      if (this.online?.getRole() === 'host') {
        this.transitionT = 0;
        this.requestOnlineAction(
          this.world.over === 'mission_complete' ? { type: 'shop' } : { type: 'gameover' },
        );
      }
      return;
    }
    this.transitionT = 0;
    this.saveReplay();
    if (this.world.over === 'mission_complete') this.openShop();
    else this.showGameOver();
  }

  /** Persist the finished mission's trace for bug reports (best-effort). */
  private saveReplay(): void {
    if (!this.recorder) return;
    try {
      localStorage.setItem(REPLAY_KEY, JSON.stringify(this.recorder.data()));
    } catch {
      /* storage unavailable — replays are a convenience, never fatal */
    }
    this.recorder = null;
  }

  /** Title-screen R: re-simulate the stored replay and compare hashes. */
  private verifyReplay(): void {
    let data: ReplayData | null = null;
    try {
      const raw = localStorage.getItem(REPLAY_KEY);
      if (raw) data = JSON.parse(raw) as ReplayData;
    } catch {
      /* corrupt or unavailable */
    }
    if (!data || (data.version !== 1 && data.version !== 2)) {
      this.screens.showNotice('NO REPLAY ON RECORD');
      return;
    }
    try {
      const result = replayMission(data);
      this.audio.ui();
      this.screens.showNotice(
        result.ok
          ? `REPLAY VERIFIED — SEED ${data.seed} · ${data.steps} STEPS`
          : `REPLAY MISMATCH — SEED ${data.seed} · ${data.steps} STEPS`,
      );
    } catch {
      this.screens.showNotice('REPLAY CORRUPT');
    }
  }

  private drainEvents(): void {
    const events = this.world.events;
    if (events.length === 0) return;
    this.vfx.handleEvents(events);

    // Throttle: at high fire rates every event would be audio mud.
    let hits = 0;
    let ricochets = 0;
    let shieldHits = 0;
    let enemyShots = 0;
    let playerShots = 0;
    for (const ev of events) {
      switch (ev.t) {
        case 'shot':
          if (ev.owner === 'player' && playerShots++ < 3) this.audio.shot(ev.weaponId, ev.owner);
          else if (ev.owner === 'enemy' && enemyShots++ < 1) this.audio.shot(ev.weaponId, ev.owner);
          break;
        case 'hit':
          if (ev.dealt === 0) {
            if (ricochets++ === 0) this.audio.ricochet();
          } else if (hits++ === 0) {
            this.audio.hit();
          }
          break;
        case 'deflect':
          // Two rounds trading hits mid-air: the metallic tink.
          if (ricochets++ === 0) this.audio.ricochet();
          break;
        case 'shieldHit':
          if (shieldHits++ === 0) this.audio.shieldHit();
          break;
        case 'bomb':
          this.audio.bombDetonate();
          break;
        case 'powerUp':
          this.audio.powerActivate(ev.powerUpId);
          break;
        case 'kill':
          this.audio.explosion(ev.scale);
          break;
        case 'propBreak':
          this.audio.explosion(0.6);
          break;
        case 'playerHurt':
          this.audio.playerHurt();
          break;
        case 'playerDown':
          this.audio.explosion(2.2);
          break;
        case 'bossPhase':
          this.audio.bossPhase();
          this.audio.setBossMode(true);
          break;
        case 'bossDown':
          this.audio.explosion(3);
          break;
        case 'blast':
          this.audio.explosion(1.3);
          break;
        case 'pickup':
          this.audio.pickup(ev.kind);
          break;
        case 'missionComplete':
        case 'gameOver':
          break;
      }
    }
    events.length = 0;
  }

  // ------------------------------------------------------- state moves

  private beginRun(config?: OnlineConfig): void {
    this.audio.unlock();
    this.replaySeed = config ? config.seed : (Math.random() * 0x7fffffff) | 0;
    const difficultyId = config?.difficultyId ?? this.difficultyId;
    const challengeId = config?.challengeId ?? this.challengeId;
    const shipId = config?.shipId ?? this.hangarShip;
    const loadoutId = config?.loadoutId ?? this.hangarLoadout;
    this.world = createWorld(this.replaySeed, difficultyId, challengeId);
    // The hangar flies: chosen hull + loadout kit, both seats armed.
    const kit = content.allLoadouts.find((l) => l.id === loadoutId);
    const metaHull = kit?.hullBonus ?? 0;
    addPlayer(this.world, 'p1', shipId, metaHull);
    if (this.coop || config) addPlayer(this.world, 'p2', shipId, metaHull);
    if (kit?.creditBonus) {
      for (const p of this.world.players) p.credits = kit.creditBonus;
    }
    this.enterMission();
  }

  // ---------------------------------------------------------- online co-op

  private onlineActive(): boolean {
    const role = this.online?.getRole();
    return this.online !== null && (role === 'host' || role === 'guest') && this.lockstep !== null;
  }

  private ensureOnline(): OnlineSession {
    if (!this.online) {
      this.online = new OnlineSession(defaultRelayUrl(), (event) => this.handleOnlineEvent(event));
    }
    return this.online;
  }

  private openOnline(): void {
    if (this.onlineActive()) return;
    this.online?.close();
    this.online = null;
    this.lockstep = null;
    this.coop = false;
    this.input.setCoop(false);
    this.screens.setCoop(false);
    this.state = 'online';
    this.screens.hideAll();
    this.hud.setVisible(false);
    this.onlineLobby.show();
  }

  private leaveOnline(message?: string): void {
    this.online?.close();
    this.online = null;
    this.lockstep = null;
    this.onlinePeerReady = false;
    this.onlineTick = 0;
    this.onlineHashes.clear();
    this.onlineRemoteHashes.clear();
    this.coop = false;
    this.input.setCoop(false);
    this.screens.setCoop(false);
    this.audio.stopMusic();
    this.audio.setBeamHum(false);
    this.audio.setBossMode(false);
    this.shop.close();
    this.onlineLobby.hide();
    this.state = 'title';
    this.screens.hideAll();
    this.screens.showTitle();
    this.screens.focusTitle();
    this.hud.setVisible(false);
    if (message) this.screens.showNotice(message);
  }

  private handleOnlineEvent(event: OnlineEvent): void {
    switch (event.type) {
      case 'status':
        if (event.status === 'connecting') {
          this.onlineLobby.setStatus('CONNECTING TO RELAY…');
        } else if (event.status === 'waiting') {
          const role = event.role ?? this.online?.getRole();
          this.onlinePeerReady = role === 'guest';
          this.onlineLobby.setStatus(
            role === 'host'
              ? `ROOM ${event.code} — WAITING FOR A FRIEND`
              : `ROOM ${event.code} — CONNECTED; WAITING FOR HOST`,
          );
        } else if (this.online) {
          this.leaveOnline('CONNECTION CLOSED');
        }
        break;
      case 'peer-joined':
        this.onlinePeerReady = true;
        this.onlineLobby.setStatus(
          `ROOM ${this.online?.getCode() ?? ''} — PEER CONNECTED — ENTER TO LAUNCH`,
        );
        break;
      case 'peer-left':
        this.leaveOnline('PEER LEFT — RETURNING TO TITLE');
        break;
      case 'start':
        if (this.online?.getRole() === 'guest' && this.state === 'online') {
          this.startOnlineRun(event.config);
        }
        break;
      case 'input':
        this.lockstep?.receive(event.step, event.code);
        break;
      case 'action':
        this.handleOnlineAction(event.action, true);
        break;
      case 'hash':
        this.receiveOnlineHash(event.step, event.hash);
        break;
      case 'error':
        if (this.state === 'online') this.onlineLobby.setStatus(`ERROR — ${event.message}`);
        else this.hud.showMessage(`ONLINE — ${event.message}`, 2);
        break;
    }
  }

  /** A focused HOST ROOM button activates here instead of reaching global input. */
  private hostOrLaunch(): void {
    if (this.onlinePeerReady && this.online?.getRole() === 'host') {
      this.startHostedOnlineRun();
      return;
    }
    this.ensureOnline().host();
  }

  private startHostedOnlineRun(): void {
    const session = this.ensureOnline();
    if (session.getRole() !== 'host' || !this.onlinePeerReady) return;
    const config: OnlineConfig = {
      seed: (Math.random() * 0x7fffffff) | 0,
      difficultyId: this.difficultyId,
      challengeId: this.challengeId,
      shipId: this.hangarShip,
      loadoutId: this.hangarLoadout,
    };
    session.sendStart(config);
    this.startOnlineRun(config);
  }

  private startOnlineRun(config: OnlineConfig): void {
    if (
      !content.difficulties.has(config.difficultyId) ||
      !content.challenges.has(config.challengeId) ||
      !content.ships.has(config.shipId) ||
      !content.allLoadouts.some((loadout) => loadout.id === config.loadoutId)
    ) {
      this.leaveOnline('INVALID HOST CONFIG');
      return;
    }
    const role = this.online?.getRole();
    if (!role) return;
    this.coop = true;
    this.difficultyId = config.difficultyId;
    this.challengeId = config.challengeId;
    this.hangarShip = config.shipId;
    this.hangarLoadout = config.loadoutId;
    this.input.setCoop(true);
    this.onlineTick = 0;
    this.onlineHashes.clear();
    this.onlineRemoteHashes.clear();
    this.lockstep = new LockstepInputs(role, (step, code) => {
      this.online?.sendInput(step, code);
    });
    this.onlineLobby.hide();
    this.beginRun(config);
  }

  /** Send a shared command; guests ask the host, which arbitrates and relays it. */
  private requestOnlineAction(action: OnlineAction): boolean {
    const session = this.online;
    const role = session?.getRole();
    if (!session || !role) return false;
    if (role === 'guest') {
      session.sendAction(action);
      return true;
    }
    if (!this.applyOnlineAction(action)) return false;
    session.sendAction(action);
    return true;
  }

  private handleOnlineAction(action: OnlineAction, fromPeer: boolean): void {
    const role = this.online?.getRole();
    if (!role) return;
    if (role === 'guest') {
      if (fromPeer) this.applyOnlineAction(action);
      return;
    }
    if (!this.applyOnlineAction(action)) return;
    // The host is the arbitrator: rebroadcast a guest's accepted command.
    if (fromPeer) this.online?.sendAction(action);
  }

  private applyOnlineAction(action: OnlineAction): boolean {
    switch (action.type) {
      case 'pause':
        if (action.paused && this.state === 'playing') {
          this.setPaused(true);
          return true;
        }
        if (!action.paused && this.state === 'paused') {
          this.setPaused(false);
          return true;
        }
        return false;
      case 'draft':
        return this.state === 'draft' && this.applyDraftPick(action.id);
      case 'buy':
        return this.state === 'shop' && this.applyBuy(action.index);
      case 'continue':
        if (this.state !== 'shop') return false;
        this.advanceMission();
        return true;
      case 'retry':
        if (this.state !== 'gameover') return false;
        this.restartMission();
        return true;
      case 'shop':
        if (
          this.world.over !== 'mission_complete' ||
          (this.state !== 'playing' && this.state !== 'paused')
        ) {
          return false;
        }
        if (this.recorder) this.saveReplay();
        this.openShop();
        return true;
      case 'gameover':
        if (
          this.world.over !== 'gameover' ||
          (this.state !== 'playing' && this.state !== 'paused')
        ) {
          return false;
        }
        if (this.recorder) this.saveReplay();
        this.showGameOver();
        return true;
    }
  }

  private requestPause(on: boolean): void {
    if (this.onlineActive()) this.requestOnlineAction({ type: 'pause', paused: on });
    else this.setPaused(on);
  }

  private requestBuy(index: number): void {
    if (this.onlineActive()) this.requestOnlineAction({ type: 'buy', index });
    else this.applyBuy(index);
  }

  private requestContinue(): void {
    if (this.onlineActive()) this.requestOnlineAction({ type: 'continue' });
    else this.advanceMission();
  }

  private requestDraft(id: string): void {
    if (this.onlineActive()) this.requestOnlineAction({ type: 'draft', id });
    else this.applyDraftPick(id);
  }

  private requestRetry(): void {
    if (this.onlineActive()) this.requestOnlineAction({ type: 'retry' });
    else this.restartMission();
  }

  private recordOnlineHash(step: number): void {
    const hash = worldHash(this.world);
    this.onlineHashes.set(step, hash);
    while (this.onlineHashes.size > MAX_ONLINE_HASHES) {
      const oldest = this.onlineHashes.keys().next().value;
      if (oldest === undefined) break;
      this.onlineHashes.delete(oldest);
    }
    const remote = this.onlineRemoteHashes.get(step);
    if (remote) {
      this.onlineRemoteHashes.delete(step);
      if (remote !== hash) this.leaveOnline('DESYNC — RETURNING TO TITLE');
    }
    this.online?.sendHash(step, hash);
  }

  private receiveOnlineHash(step: number, hash: string): void {
    const local = this.onlineHashes.get(step);
    if (local) {
      if (local !== hash) this.leaveOnline('DESYNC — RETURNING TO TITLE');
      return;
    }
    if (step < this.onlineTick - MAX_ONLINE_HASHES) return;
    this.onlineRemoteHashes.set(step, hash);
    while (this.onlineRemoteHashes.size > MAX_ONLINE_HASHES) {
      const oldest = this.onlineRemoteHashes.keys().next().value;
      if (oldest === undefined) break;
      this.onlineRemoteHashes.delete(oldest);
    }
  }

  private enterMission(): void {
    // Trace this mission from its very first RNG draw onward.
    this.recorder = ReplayRecorder.begin(this.world, this.replaySeed, this.world.difficulty.id);
    startMission(this.world);
    this.actors.reset();
    this.acc = 0;
    this.onlineStallT = 0;
    this.transitionT = 0;
    this.lockstep?.reset();

    const mission = currentMission(this.world);
    const biome = content.biomes.get(mission.biome);
    if (!biome) throw new Error(`[game] unknown biome "${mission.biome}"`);
    this.background?.dispose(this.rig.scene);
    this.background = new Background(this.rig.scene, biome);
    this.rig.applyBiome(biome);

    this.state = 'playing';
    this.screens.hideAll();
    this.hud.setVisible(true);
    const diff = content.difficulties.get(this.world.difficulty.id);
    const diffTag = diff ? ` — ${diff.name.toUpperCase()}` : '';
    this.hud.showMessage(
      `${mission.name.toUpperCase()} — SECTOR ${this.world.run.sector}${diffTag}`,
      2.5,
    );
    this.audio.startMusic(biome);
    this.audio.setBossMode(false);
  }

  private setPaused(on: boolean): void {
    if (on && this.state === 'playing') {
      this.state = 'paused';
      this.screens.showPause(true);
    } else if (!on && this.state === 'paused') {
      this.state = 'playing';
      this.screens.showPause(false);
      this.last = performance.now(); // don't lump the pause into dt
      this.acc = 0;
    }
  }

  private openShop(): void {
    this.state = 'shop';
    this.audio.stopMusic();
    this.hud.setVisible(false);
    this.screens.showPause(false);
    this.shop.open(this.world);
  }

  private stepShop(): void {
    this.shop.refresh(this.world);
    const digit = this.input.digit();
    if (digit !== null) this.requestBuy(digit - 1);
    if (this.input.confirm()) this.requestContinue();
  }

  /** Apply upgrade index i from the registry list. Returns whether it succeeded. */
  private applyBuy(index: number): boolean {
    const ups = content.allUpgrades;
    if (index < 0 || index >= ups.length) return false;
    const def = ups[index];
    const level = this.world.run.upgradeLevels[def.id] ?? 0;
    // The shop seat pays: seat one operates the hangar.
    const seat = this.world.players[0];
    const result = tryPurchase(seat.credits, def, level);
    if (result.reason !== 'ok') {
      this.audio.denied();
      return false;
    }
    seat.credits = result.credits;
    this.world.run.upgradeLevels[def.id] = result.level;
    this.audio.ui();

    if (def.kind === 'weapon' && def.weapon) {
      // Unlocks only — the weapon enters the field as a drop, never
      // auto-equips, and the ship carries at most one bonus gun.
      if (!this.world.run.unlockedWeapons.includes(def.weapon)) {
        this.world.run.unlockedWeapons.push(def.weapon);
      }
    } else {
      refreshPlayerStats(this.world);
    }
    this.shop.open(this.world); // re-render cards/pips
    return true;
  }

  private advanceMission(): void {
    this.world.run.missionIndex++;
    const missionCount = [...content.missions.values()].length;
    this.world.run.sector = Math.floor(this.world.run.missionIndex / missionCount) + 1;
    this.shop.close();
    this.enterMission();
  }

  // ---------------------------------------------------------- draft picks

  private openDraft(): void {
    this.recorder?.noteDraftFrame();
    if (this.world.run.draftOptions.length === 0) {
      this.world.run.draftOptions = rollDraftOptions(this.world);
    }
    if (this.world.run.draftOptions.length === 0) {
      // Everything is maxed — swallow the pending level-up and carry on.
      this.world.run.draftPending = 0;
      return;
    }
    this.state = 'draft';
    this.audio.ui();
    this.screens.showDraft(
      this.world.run.draftOptions,
      this.world.run.draftLevels,
      this.world.run.xpLevel,
    );
  }

  private stepDraft(): void {
    const digit = this.input.digit();
    if (digit === null) return;
    const id = this.world.run.draftOptions[digit - 1];
    if (!id) {
      this.audio.denied();
      return;
    }
    this.requestDraft(id);
  }

  private applyDraftPick(id: string): boolean {
    if (!this.world.run.draftOptions.includes(id)) {
      this.audio.denied();
      return false;
    }
    applyDraft(this.world, id);
    this.recorder?.noteDraft(id);
    this.audio.ui();
    if (this.world.run.draftPending > 0) {
      // Another level-up is waiting — offer a fresh hand, unless the last
      // available tier was just taken.
      const options = rollDraftOptions(this.world);
      if (options.length > 0) {
        this.world.run.draftOptions = options;
        this.screens.showDraft(options, this.world.run.draftLevels, this.world.run.xpLevel);
        return true;
      }
      this.world.run.draftPending = 0;
    }
    this.world.run.draftOptions = [];
    this.screens.hideDraft();
    this.state = 'playing';
    this.last = performance.now(); // don't lump the draft into dt
    this.acc = 0;
    return true;
  }

  private restartMission(): void {
    // Upgrades, credits and score survive; the sortie restarts fresh.
    this.enterMission();
  }

  /** Pick up the difficulty chosen in the last session, if any. */
  private restoreDifficulty(): void {
    try {
      const saved = localStorage.getItem(DIFFICULTY_KEY);
      if (saved && content.difficulties.has(saved)) {
        this.difficultyId = saved;
        this.screens.setDifficulty(saved);
      }
    } catch {
      // Storage unavailable (private mode etc.): fall back to Pilot.
    }
  }

  /** Remember the choice for the next session. */
  private saveDifficulty(): void {
    try {
      localStorage.setItem(DIFFICULTY_KEY, this.difficultyId);
    } catch {
      // Storage unavailable: the choice just won't persist.
    }
  }

  /** Pick up the hangar from the last session, if any. */
  private restoreHangar(): void {
    try {
      const raw = localStorage.getItem(HANGAR_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { ship?: string; loadout?: string };
      if (saved.ship && content.ships.has(saved.ship)) this.hangarShip = saved.ship;
      if (saved.loadout && content.allLoadouts.some((l) => l.id === saved.loadout)) {
        this.hangarLoadout = saved.loadout;
      }
    } catch {
      // Storage unavailable or corrupt: the default hangar flies.
    }
    this.screens.setHangar(this.hangarShip, this.hangarLoadout);
  }

  /** Remember the hangar for the next session. */
  private saveHangar(): void {
    try {
      localStorage.setItem(
        HANGAR_KEY,
        JSON.stringify({ ship: this.hangarShip, loadout: this.hangarLoadout }),
      );
    } catch {
      // Storage unavailable: the hangar just won't persist.
    }
  }

  /** Pick up the accessibility toggles from the last session, if any. */
  private restoreAccessibility(): void {
    try {
      const raw = localStorage.getItem(ACCESSIBILITY_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { shake?: boolean; flashReduced?: boolean };
        if (typeof saved.shake === 'boolean') this.shakeEnabled = saved.shake;
        if (typeof saved.flashReduced === 'boolean') this.flashReduced = saved.flashReduced;
      }
    } catch {
      // Storage unavailable or corrupt: defaults stay on.
    }
    this.vfx.setShakeEnabled(this.shakeEnabled);
    this.vfx.setFlashReduced(this.flashReduced);
    this.screens.setShake(this.shakeEnabled);
    this.screens.setFlashReduced(this.flashReduced);
  }

  /** Remember the accessibility toggles for the next session. */
  private saveAccessibility(): void {
    try {
      localStorage.setItem(
        ACCESSIBILITY_KEY,
        JSON.stringify({ shake: this.shakeEnabled, flashReduced: this.flashReduced }),
      );
    } catch {
      // Storage unavailable: the toggles just won't persist.
    }
  }

  private showGameOver(): void {
    this.state = 'gameover';
    this.audio.stopMusic();
    this.hud.setVisible(false);
    this.screens.showPause(false);
    this.screens.showGameOver(this.world);
  }

  // ------------------------------------------------------ presentation

  private syncPresentation(realDt: number): void {
    this.background?.update(realDt);
    this.vfx.update(realDt);
    // Fraction between the last two fixed steps: the renderers lerp every
    // mover's previous position toward its current one, so motion stays
    // smooth on displays that don't run at exactly 60 Hz.
    const alpha = Math.min(1, this.acc / STEP);
    this.actors.sync(this.world, realDt, alpha);
    this.bullets.sync(this.world.bullets, this.world.eBullets, this.world.time, alpha);
    this.healthbars.sync(this.world, alpha);
    const shake = this.vfx.shakeOffset();
    this.rig.setShake(shake.x, shake.y, shake.z);
    this.rig.render();
    if (this.state === 'playing' || this.state === 'paused') {
      this.hud.update(this.world, realDt);
    }
  }
}
