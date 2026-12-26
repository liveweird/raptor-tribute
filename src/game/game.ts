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
import { GltfModelCache } from '../render/gltf';
import { HealthBars } from '../render/healthbars';
import { BulletPool } from '../render/pools';
import { SceneRig } from '../render/renderer';
import { Vfx } from '../render/vfx';
import { currentMission, startMission } from '../sim/director';
import { rollDraftOptions } from '../sim/drafts';
import { ReplayRecorder, decodeInput, encodeInput, replayMission } from '../sim/replay';
import { STEP, stepSim } from '../sim/sim';
import { addPlayer, createWorld, type InputState, type World } from '../sim/world';
import { Hud } from '../ui/hud';
import { OnlineLobby } from '../ui/online';
import { Screens, type TitleAction } from '../ui/screens';
import { ShopView } from '../ui/shop';
import { InputManager } from './input';
import { OnlineController, type SessionFactory } from './onlineController';
import {
  loadAccessibility,
  loadDifficulty,
  loadHangar,
  loadReplay,
  saveAccessibility,
  saveDifficulty,
  saveHangar,
  saveReplay as persistReplay,
} from './persistence';
import type { OnlineAction, OnlineConfig } from './online';
import {
  advanceMissionIndex,
  buyUpgrade,
  decideOnlineAction,
  pickDraft,
  type ShopDraftEffects,
} from './shopDraft';
import type { GameState } from './types';

/** Never let a slow frame trigger a death-spiral of catch-up steps. */
const MAX_STEPS_PER_FRAME = 5;
/** Never bank more than one frame's worth of steps; excess real time is
 *  dropped, so a peer stall slows the game instead of fast-forwarding it. */
const MAX_ACC = MAX_STEPS_PER_FRAME * STEP;
/** Give up on a peer that stops answering lockstep requests for this long. */
const ONLINE_STALL_TIMEOUT = 10;
/** Compare deterministic state periodically without sending a hash every tick. */
const ONLINE_HASH_INTERVAL = 60;

/** Test seam: inject a fake relay session factory instead of real sockets. */
export interface GameDeps {
  createSession?: SessionFactory;
}

export class Game {
  private world: World;
  private input = new InputManager();
  private audio = new AudioEngine();
  private rig: SceneRig;
  private vfx: Vfx;
  /** Imported glTF models loaded from models/ at startup. */
  private models = new GltfModelCache();
  private actors: ActorView;
  private bullets: BulletPool;
  private healthbars: HealthBars;
  private background: Background | null = null;
  private hud: Hud;
  private shop: ShopView;
  private screens: Screens;
  private onlineLobby: OnlineLobby;
  private controller: OnlineController;
  private shopDraft: ShopDraftEffects;

  private state: GameState = 'title';
  private acc = 0;
  private last = 0;
  /** Pause beat after a run-ending moment so explosions can land. */
  private transitionT = 0;
  /** Title-screen difficulty choice; the last session's pick if remembered. */
  private difficultyId = 'pilot';
  /** Local co-op: two seats on one keyboard/pads, toggled on the title. */
  private coop = false;
  /** The hangar hull carried between sessions. */
  private hangarShip = 'allrounder';
  /** Title-screen challenge pick; Standard until changed. */
  private challengeId = 'standard';
  /** Accessibility toggles, carried between sessions. */
  private shakeEnabled = true;
  private flashReduced = false;
  /** Trace of the mission in flight (bug-report fodder). */
  private recorder: ReplayRecorder | null = null;
  /** Seed of the run in flight; replays are keyed to it. */
  private replaySeed = 0;

  constructor(container: HTMLElement, deps: GameDeps = {}) {
    this.world = createWorld();
    this.rig = new SceneRig(container);
    this.vfx = new Vfx(this.rig.scene);
    this.actors = new ActorView(this.rig.scene, this.models);
    this.bullets = new BulletPool(this.rig.scene);
    this.healthbars = new HealthBars(this.rig.scene, this.rig.camera);
    this.hud = new Hud(container);
    this.shop = new ShopView(container, {
      onBuy: (i) => {
        this.requestBuy(i);
      },
      onContinue: () => {
        this.requestContinue();
      },
    });
    this.screens = new Screens(
      container,
      () => {
        this.openOnline();
      },
      (id) => {
        this.requestDraft(id);
      },
      (action) => {
        this.applyTitleAction(action);
      },
    );
    this.onlineLobby = new OnlineLobby(container, {
      onHost: () => {
        this.controller.hostOrLaunch();
      },
      onJoin: (code) => {
        this.controller.join(code);
      },
      onBack: () => {
        this.leaveOnline();
      },
    });
    this.controller = new OnlineController(
      {
        onLobbyStatus: (text) => {
          this.onlineLobby.setStatus(text);
        },
        onStart: (config) => {
          this.startOnlineRun(config);
        },
        onDesync: () => {
          this.leaveOnline('DESYNC — RETURNING TO TITLE');
        },
        onLeave: (message) => {
          this.leaveOnline(message);
        },
        onError: (message) => {
          if (this.state === 'online') this.onlineLobby.setStatus(`ERROR — ${message}`);
          else this.hud.showMessage(`ONLINE — ${message}`, 2);
        },
        applyAction: (action) => this.applyOnlineAction(action),
        getConfig: () => ({
          difficultyId: this.difficultyId,
          challengeId: this.challengeId,
          shipId: this.hangarShip,
        }),
        stateIsOnline: () => this.state === 'online',
      },
      undefined,
      deps.createSession,
    );
    this.shopDraft = {
      denied: () => {
        this.audio.denied();
      },
      confirm: () => {
        this.audio.ui();
      },
      refreshShop: (world) => {
        this.shop.open(world);
      },
      noteDraft: (id) => this.recorder?.noteDraft(id),
      showDraft: (options, levels, xpLevel) => {
        this.screens.showDraft(options, levels, xpLevel);
      },
      hideDraft: () => {
        this.screens.hideDraft();
      },
      resumePlay: () => {
        this.state = 'playing';
        this.last = performance.now(); // don't lump the draft into dt
        this.acc = 0;
      },
    };
    this.restoreDifficulty();
    this.restoreHangar();
    this.restoreAccessibility();
    this.hud.setVisible(false);
    this.screens.showTitle();

    this.input.attach();
    // Audio can only start from a user gesture.
    const unlock = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.requestPause(true);
    });
  }

  start(): void {
    // Models load alongside the first frames. Procedural views cover any misses.
    void this.models.loadManifest(`${import.meta.env.BASE_URL}models/manifest.json`);
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------- loop

  /** Mouse/focus counterpart to the title screen's global shortcuts. */
  private applyTitleAction(action: TitleAction): void {
    if (this.state !== 'title') return;
    switch (action.kind) {
      case 'difficulty':
        if (!content.difficulties.has(action.id)) return;
        this.difficultyId = action.id;
        this.screens.setDifficulty(action.id);
        this.saveDifficulty();
        break;
      case 'ship':
        if (!content.ships.has(action.id)) return;
        this.hangarShip = action.id;
        this.screens.setHangar(action.id);
        this.saveHangar();
        break;
      case 'challenge':
        if (!content.challenges.has(action.id)) return;
        this.challengeId = action.id;
        this.screens.setChallenge(action.id);
        break;
      case 'coop':
        this.coop = !this.coop;
        this.input.setCoop(this.coop);
        this.screens.setCoop(this.coop);
        break;
      case 'shake':
        this.shakeEnabled = !this.shakeEnabled;
        this.vfx.setShakeEnabled(this.shakeEnabled);
        this.screens.setShake(this.shakeEnabled);
        this.saveAccessibility();
        break;
      case 'flash':
        this.flashReduced = !this.flashReduced;
        this.vfx.setFlashReduced(this.flashReduced);
        this.actors.setFlashReduced(this.flashReduced);
        this.screens.setFlashReduced(this.flashReduced);
        this.saveAccessibility();
        break;
      case 'launch':
        this.beginRun();
        return;
    }
    this.audio.ui();
  }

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
          this.difficultyId = ids[(i + dir + ids.length) % ids.length]!;
          this.screens.setDifficulty(this.difficultyId);
          this.saveDifficulty();
          this.audio.ui();
        }
        const digit = this.input.digit();
        if (digit !== null && digit <= content.allDifficulties.length) {
          this.difficultyId = content.allDifficulties[digit - 1]!.id;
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
        const hullDir = this.input.hullDirection();
        if (hullDir !== 0) {
          const ids = content.allShips.map((s) => s.id);
          const i = ids.indexOf(this.hangarShip);
          this.hangarShip = ids[(i + hullDir + ids.length) % ids.length]!;
          this.screens.setHangar(this.hangarShip);
          this.saveHangar();
          this.audio.ui();
        }
        if (this.input.challengeToggle()) {
          const ids = content.allChallenges.map((c) => c.id);
          const i = ids.indexOf(this.challengeId);
          this.challengeId = ids[(i + 1) % ids.length]!;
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
          this.actors.setFlashReduced(this.flashReduced);
          this.screens.setFlashReduced(this.flashReduced);
          this.saveAccessibility();
          this.audio.ui();
        }
        if (this.input.confirm()) this.beginRun();
        if (this.input.verify()) this.verifyReplay();
        break;
      }
      case 'online': {
        if (this.input.onlineBack()) {
          this.leaveOnline();
          break;
        }
        if (this.input.onlineHost()) {
          this.controller.hostOrLaunch();
          break;
        }
        if (this.controller.peerReady && this.controller.role === 'host' && this.input.confirm()) {
          this.controller.launchHosted();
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
    const online = this.controller.active;
    // `world.over` mutates inside stepSim; read it back through a
    // function so the terminal checks below see the post-step value.
    const readOver = (): World['over'] => this.world.over;
    let over: World['over'] = readOver();
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
      let stepInputs = inputs;
      if (online) {
        const role = this.controller.role;
        const localSeat = role === 'guest' ? 'p2' : 'p1';
        const local = inputs[localSeat];
        if (!local) break; // no local seat yet: wait for one
        const pair = this.controller.inputs?.next(this.controller.tick, encodeInput(local));
        // Do not advance until both seats have supplied this exact tick.
        if (!pair) break;
        stepInputs = { p1: decodeInput(pair[0]), p2: decodeInput(pair[1]) };
      }
      // Capture before the step so frozen and terminal transitions are recorded too.
      this.recorder?.capture(stepInputs);
      stepSim(this.world, STEP, stepInputs);
      over = readOver();
      this.acc -= STEP;
      steps++;
      if (online) {
        this.controller.tick++;
        if (this.controller.tick % ONLINE_HASH_INTERVAL === 0) {
          this.controller.recordHash(this.world);
        }
      }
      if (over !== 'none') break;
    }
    if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;

    if (online) {
      if (steps > 0) {
        this.controller.stallT = 0;
      } else if (this.acc >= STEP) {
        // Banked a full step but the peer never answered: do not wait
        // forever on a dead connection.
        this.controller.stallT += realDt;
        if (this.controller.stallT >= ONLINE_STALL_TIMEOUT) {
          this.leaveOnline('PEER UNRESPONSIVE — RETURNING TO TITLE');
          return;
        }
      }
    } else {
      this.controller.stallT = 0;
    }

    this.drainEvents();

    // Sustained beam: hold the hum while a corridor is actually cutting —
    // not while paused, drafting, or the run is wrapping up.
    this.audio.setBeamHum(
      over === 'none' &&
        this.world.run.draftPending === 0 &&
        this.world.players.some((p) => p.alive && p.beam),
    );

    // A level-up landed: freeze the field for the draft pick.
    if (this.world.run.draftPending > 0 && over === 'none') {
      this.openDraft();
      return;
    }

    if (over !== 'none') {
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
    if (this.controller.active) {
      // Terminal UI is a shared command, not a wall-clock race between peers.
      if (this.recorder) this.saveReplay();
      if (this.controller.role === 'host') {
        this.transitionT = 0;
        this.controller.requestAction(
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
    persistReplay(localStorage, this.recorder.data());
    this.recorder = null;
  }

  /** Title-screen R: re-simulate the stored replay and compare hashes. */
  private verifyReplay(): void {
    const data = loadReplay(localStorage);
    if (!data) {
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
        case 'ricochet':
          // Throttle projectile redirects and mid-air deflections together.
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
    this.world = createWorld(this.replaySeed, difficultyId, challengeId);
    // The hangar flies: chosen hull, both seats armed.
    addPlayer(this.world, 'p1', shipId);
    if (this.coop || config) addPlayer(this.world, 'p2', shipId);
    this.enterMission();
  }

  // ---------------------------------------------------------- online co-op

  private openOnline(): void {
    if (this.controller.active) return;
    this.controller.open();
    this.coop = false;
    this.input.setCoop(false);
    this.screens.setCoop(false);
    this.state = 'online';
    this.screens.hideAll();
    this.hud.setVisible(false);
    this.onlineLobby.show();
  }

  private leaveOnline(message?: string): void {
    this.controller.close();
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

  private startOnlineRun(config: OnlineConfig): void {
    if (
      !content.difficulties.has(config.difficultyId) ||
      !content.challenges.has(config.challengeId) ||
      !content.ships.has(config.shipId)
    ) {
      this.leaveOnline('INVALID HOST CONFIG');
      return;
    }
    const role = this.controller.role;
    if (!role) return;
    this.coop = true;
    this.difficultyId = config.difficultyId;
    this.challengeId = config.challengeId;
    this.hangarShip = config.shipId;
    this.input.setCoop(true);
    this.controller.beginLockstep(role);
    this.onlineLobby.hide();
    this.beginRun(config);
  }

  private applyOnlineAction(action: OnlineAction): boolean {
    const decision = decideOnlineAction(this.state, this.world.over, action);
    switch (decision.kind) {
      case 'pause':
        this.setPaused(decision.on);
        return true;
      case 'draft':
        return this.applyDraftPick(decision.id);
      case 'buy':
        return this.applyBuy(decision.index);
      case 'continue':
        this.advanceMission();
        return true;
      case 'retry':
        this.restartMission();
        return true;
      case 'shop':
        if (this.recorder) this.saveReplay();
        this.openShop();
        return true;
      case 'gameover':
        if (this.recorder) this.saveReplay();
        this.showGameOver();
        return true;
      case 'reject':
        return false;
    }
  }

  private requestPause(on: boolean): void {
    if (this.controller.active) this.controller.requestAction({ type: 'pause', paused: on });
    else this.setPaused(on);
  }

  private requestBuy(index: number): void {
    if (this.controller.active) this.controller.requestAction({ type: 'buy', index });
    else this.applyBuy(index);
  }

  private requestContinue(): void {
    if (this.controller.active) this.controller.requestAction({ type: 'continue' });
    else this.advanceMission();
  }

  private requestDraft(id: string): void {
    if (this.controller.active) this.controller.requestAction({ type: 'draft', id });
    else this.applyDraftPick(id);
  }

  private requestRetry(): void {
    if (this.controller.active) this.controller.requestAction({ type: 'retry' });
    else this.restartMission();
  }

  private enterMission(): void {
    // Trace this mission from its very first RNG draw onward.
    this.recorder = ReplayRecorder.begin(this.world, this.replaySeed, this.world.difficulty.id);
    startMission(this.world);
    this.actors.reset();
    this.acc = 0;
    this.controller.stallT = 0;
    this.transitionT = 0;
    this.controller.inputs?.reset();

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
    return buyUpgrade(this.world, index, this.shopDraft);
  }

  private advanceMission(): void {
    advanceMissionIndex(this.world);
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
    return pickDraft(this.world, id, this.shopDraft);
  }

  private restartMission(): void {
    // Upgrades, credits and score survive; the sortie restarts fresh.
    this.enterMission();
  }

  /** Pick up the difficulty chosen in the last session, if any. */
  private restoreDifficulty(): void {
    const saved = loadDifficulty(localStorage);
    if (saved) {
      this.difficultyId = saved;
      this.screens.setDifficulty(saved);
    }
  }

  /** Remember the choice for the next session. */
  private saveDifficulty(): void {
    saveDifficulty(localStorage, this.difficultyId);
  }

  /** Pick up the hangar from the last session, if any. */
  private restoreHangar(): void {
    const saved = loadHangar(localStorage);
    if (saved.ship) this.hangarShip = saved.ship;
    this.screens.setHangar(this.hangarShip);
  }

  /** Remember the hangar for the next session. */
  private saveHangar(): void {
    saveHangar(localStorage, this.hangarShip);
  }

  /** Pick up the accessibility toggles from the last session, if any. */
  private restoreAccessibility(): void {
    const saved = loadAccessibility(localStorage);
    if (saved.shake !== undefined) this.shakeEnabled = saved.shake;
    if (saved.flashReduced !== undefined) this.flashReduced = saved.flashReduced;
    this.vfx.setShakeEnabled(this.shakeEnabled);
    this.vfx.setFlashReduced(this.flashReduced);
    this.actors.setFlashReduced(this.flashReduced);
    this.screens.setShake(this.shakeEnabled);
    this.screens.setFlashReduced(this.flashReduced);
  }

  /** Remember the accessibility toggles for the next session. */
  private saveAccessibility(): void {
    saveAccessibility(localStorage, this.shakeEnabled, this.flashReduced);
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
      const localSeat = this.controller.active && this.controller.role === 'guest' ? 1 : 0;
      this.hud.update(this.world, realDt, localSeat);
    }
  }
}
