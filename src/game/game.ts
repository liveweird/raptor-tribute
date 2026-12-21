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
import { ReplayRecorder, replayMission, type ReplayData } from '../sim/replay';
import { STEP, stepSim } from '../sim/sim';
import {
  addPlayer,
  createWorld,
  refreshPlayerStats,
  type InputState,
  type World,
} from '../sim/world';
import { Hud } from '../ui/hud';
import { Screens } from '../ui/screens';
import { ShopView } from '../ui/shop';
import { InputManager } from './input';

export type GameState = 'title' | 'playing' | 'paused' | 'shop' | 'draft' | 'gameover';

/** Never let a slow frame trigger a death-spiral of catch-up steps. */
const MAX_STEPS_PER_FRAME = 5;

/** localStorage key for the most recent finished mission replay. */
const REPLAY_KEY = 'raptor.replay.v1';
/** localStorage key for the difficulty chosen in the last session. */
const DIFFICULTY_KEY = 'raptor.difficulty.v1';
/** localStorage key for the hangar: hull + loadout picks. */
const HANGAR_KEY = 'raptor.hangar.v1';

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
      onBuy: (i) => this.buy(i),
      onContinue: () => this.launchNext(),
    });
    this.screens = new Screens(container);
    this.restoreDifficulty();
    this.restoreHangar();
    this.hud.setVisible(false);
    this.screens.showTitle();

    this.input.attach();
    // Audio can only start from a user gesture.
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.setPaused(true);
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
        if (this.input.confirm()) this.beginRun();
        if (this.input.verify()) this.verifyReplay();
        break;
      }
      case 'playing':
        this.stepPlaying(realDt);
        break;
      case 'paused':
        if (this.input.confirm() || this.input.pause()) this.setPaused(false);
        break;
      case 'shop':
        this.stepShop();
        break;
      case 'draft':
        this.stepDraft();
        break;
      case 'gameover':
        if (this.input.confirm()) this.retry();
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
      this.setPaused(true);
      return;
    }

    this.acc += realDt;
    const inputs: Record<string, InputState> = { p1: this.input.state('p1') };
    if (this.coop) inputs.p2 = this.input.state('p2');
    let steps = 0;
    while (this.acc >= STEP && steps < MAX_STEPS_PER_FRAME) {
      // Capture before the step so frozen and terminal transitions are recorded too.
      this.recorder?.capture(inputs);
      stepSim(this.world, STEP, inputs);
      this.acc -= STEP;
      steps++;
      if (this.world.over !== 'none') break;
    }
    if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;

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

  private beginRun(): void {
    this.audio.unlock();
    this.replaySeed = (Math.random() * 0x7fffffff) | 0;
    this.world = createWorld(this.replaySeed, this.difficultyId, this.challengeId);
    // The hangar flies: chosen hull + loadout kit, both seats armed.
    const kit = content.allLoadouts.find((l) => l.id === this.hangarLoadout);
    const metaHull = kit?.hullBonus ?? 0;
    addPlayer(this.world, 'p1', this.hangarShip, metaHull);
    if (this.coop) addPlayer(this.world, 'p2', this.hangarShip, metaHull);
    if (kit?.creditBonus) {
      for (const p of this.world.players) p.credits = kit.creditBonus;
    }
    this.enterMission();
  }

  private enterMission(): void {
    // Trace this mission from its very first RNG draw onward.
    this.recorder = ReplayRecorder.begin(this.world, this.replaySeed, this.world.difficulty.id);
    startMission(this.world);
    this.actors.reset();
    this.acc = 0;
    this.transitionT = 0;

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
    this.shop.open(this.world);
  }

  private stepShop(): void {
    this.shop.refresh(this.world);
    const digit = this.input.digit();
    if (digit !== null) this.buy(digit - 1);
    if (this.input.confirm()) this.launchNext();
  }

  /** Apply upgrade index i from the registry list. */
  private buy(index: number): void {
    const ups = content.allUpgrades;
    if (index < 0 || index >= ups.length) return;
    const def = ups[index];
    const level = this.world.run.upgradeLevels[def.id] ?? 0;
    // The shop seat pays: seat one operates the hangar.
    const seat = this.world.players[0];
    const result = tryPurchase(seat.credits, def, level);
    if (result.reason !== 'ok') {
      this.audio.denied();
      return;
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
  }

  private launchNext(): void {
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
        return;
      }
      this.world.run.draftPending = 0;
    }
    this.world.run.draftOptions = [];
    this.screens.hideDraft();
    this.state = 'playing';
    this.last = performance.now(); // don't lump the draft into dt
    this.acc = 0;
  }

  private retry(): void {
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

  private showGameOver(): void {
    this.state = 'gameover';
    this.audio.stopMusic();
    this.hud.setVisible(false);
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
