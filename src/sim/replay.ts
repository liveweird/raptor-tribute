/**
 * Deterministic replay recording and verification.
 *
 * A replay is a compact, serializable trace of one mission: the run-state
 * snapshot and RNG stream position at mission start, the per-seat input
 * codes (RLE-encoded), and any mid-mission draft picks. Re-simulating it
 * from the seed reproduces the mission exactly — which is what makes a bug
 * report attachable: paste the JSON, replay, compare hashes.
 *
 * Pure TypeScript like the rest of sim/: no DOM, no timers.
 */
import { content } from '../content/registry';
import { applyDraft, rollDraftOptions } from './drafts';
import { spawnEnemy, startMission } from './director';
import { STEP, stepSim } from './sim';
import { addPlayer, createWorld, type InputState, type RunState, type World } from './world';

/** InputState → one bit per action (bit 0 = up … bit 6 = power). */
const INPUT_BITS: Array<keyof InputState> = ['up', 'down', 'left', 'right', 'fire', 'alt', 'power'];

export function encodeInput(input: InputState): number {
  let code = 0;
  for (let i = 0; i < INPUT_BITS.length; i++) {
    if (input[INPUT_BITS[i]]) code |= 1 << i;
  }
  return code;
}

export function decodeInput(code: number): InputState {
  const input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    alt: false,
    power: false,
  };
  for (let i = 0; i < INPUT_BITS.length; i++) {
    input[INPUT_BITS[i]] = (code & (1 << i)) !== 0;
  }
  return input;
}

/** Run-length encoded input codes: [code, count][] pairs. */
export type InputRuns = Array<[number, number]>;

export function rleEncode(codes: readonly number[]): InputRuns {
  const runs: InputRuns = [];
  for (const code of codes) {
    const last = runs[runs.length - 1];
    if (last && last[0] === code) last[1]++;
    else runs.push([code, 1]);
  }
  return runs;
}

export function rleDecode(runs: InputRuns): number[] {
  const codes: number[] = [];
  for (const [code, count] of runs) {
    for (let i = 0; i < count; i++) codes.push(code);
  }
  return codes;
}

/** One recorded seat. Ships are fixed ids ('raptor' today). */
export interface ReplaySeat {
  id: string;
  ship: string;
  /** Seat wallet at mission start (optional: older traces lacked it). */
  credits?: number;
  runs: InputRuns;
}

/** A draft pick taken mid-mission: after `step` simulated steps, pick `id`. */
export interface ReplayDraft {
  step: number;
  id: string;
}

/** An enemy placed into the field outside the director's wave schedule
 *  (test setups, bug-report repros). Reproduced at `step` simulated steps. */
export interface ReplaySpawn {
  step: number;
  defId: string;
  x: number;
  z: number;
  scale: number;
}

/** The full serialized trace of one mission. */
export interface ReplayData {
  version: 1;
  seed: number;
  difficultyId: string;
  /** Challenge mode the run flew (optional: older traces flew Standard). */
  challengeId?: string;
  /** RNG stream position at mission start (retries resume mid-stream). */
  rng: number;
  /** Run state at mission start — upgrades, credits, mission index, … */
  run: RunState;
  seats: ReplaySeat[];
  /** Simulated steps recorded (identical across seats). */
  steps: number;
  drafts: ReplayDraft[];
  /** Enemies placed outside the director's waves (reproduced on replay). */
  spawns: ReplaySpawn[];
  /** FNV-1a hash of the final world; the verification target. */
  hash: string;
}

/**
 * FNV-1a over a deterministic summary of the world. Positions and timers
 * are rounded to 4 decimals: Math.* results are not guaranteed bit-identical
 * across engines, and 0.0001 of a unit is far below anything visible.
 */
export function worldHash(world: World): string {
  const r4 = (v: number) => v.toFixed(4);
  const parts: string[] = [
    world.over,
    r4(world.time),
    String(world.rng.state()),
    String(world.nextId),
    world.director.phase,
    String(world.director.waveIndex),
    r4(world.director.bossCountdown),
    String(world.run.missionIndex),
    String(world.run.sector),
    String(world.run.score),
    String(world.run.xp),
    String(world.run.xpLevel),
    String(world.run.draftPending),
    Object.keys(world.run.upgradeLevels)
      .sort()
      .map((k) => `${k}:${world.run.upgradeLevels[k]}`)
      .join(','),
    Object.keys(world.run.draftLevels)
      .sort()
      .map((k) => `${k}:${world.run.draftLevels[k]}`)
      .join(','),
    [...world.run.unlockedWeapons].sort().join(','),
  ];
  for (const p of world.players) {
    parts.push(
      [
        p.id,
        p.alive ? 1 : 0,
        r4(p.hull),
        r4(p.x),
        r4(p.z),
        [...p.weapons].sort().join('+'),
        r4(p.altCharge),
        r4(p.shield),
        Object.keys(p.powerups)
          .sort()
          .map((k) => `${k}:${p.powerups[k]}`)
          .join(','),
        String(p.credits),
      ].join('|'),
    );
  }
  for (const e of world.enemies) {
    parts.push(
      [
        e.id,
        r4(e.hp),
        r4(e.x),
        r4(e.z),
        e.segments.map((s) => `${s.id}:${r4(s.hp)}`).join('+'),
      ].join('|'),
    );
  }
  const b = world.boss;
  parts.push(b ? `boss|${b.id}|${r4(b.hp)}|${r4(b.x)}|${r4(b.z)}|${b.phaseIndex}` : 'boss|none');
  parts.push(`bullets|${world.bullets.length}|${r4(sum(world.bullets.map((x) => x.x)))}`);
  parts.push(`ebullets|${world.eBullets.length}|${r4(sum(world.eBullets.map((x) => x.x)))}`);
  parts.push(`props|${world.props.length}`);
  parts.push(`pickups|${world.pickups.length}|${world.pickups.map((k) => k.kind).join('+')}`);

  let h = 0x811c9dc5;
  const text = parts.join(';');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Records one mission. `begin` must be called right BEFORE `startMission`
 * so the captured RNG position and run snapshot describe the mission start;
 * `capture` once per simulated step; `noteDraft` for every mid-mission
 * level-up pick. Call `data()` once the mission has ended.
 */
export class ReplayRecorder {
  private codes = new Map<string, number[]>();
  private drafts: ReplayDraft[] = [];
  private spawns: ReplaySpawn[] = [];
  private steps = 0;

  private constructor(
    private world: World,
    private seed: number,
    private difficultyId: string,
    private challengeId: string,
    private rng: number,
    private run: RunState,
    private seats: Array<{ id: string; ship: string; credits: number }>,
  ) {
    for (const seat of seats) this.codes.set(seat.id, []);
  }

  static begin(world: World, seed: number, difficultyId: string): ReplayRecorder {
    return new ReplayRecorder(
      world,
      seed,
      difficultyId,
      world.challenge.id,
      world.rng.state(),
      JSON.parse(JSON.stringify(world.run)) as RunState,
      world.players.map((p) => ({ id: p.id, ship: p.ship.id, credits: p.credits })),
    );
  }

  /** Record one simulated step. No-ops once the mission is over. */
  capture(inputs: Record<string, InputState>): void {
    if (this.world.over !== 'none') return;
    for (const seat of this.seats) {
      const codes = this.codes.get(seat.id);
      if (codes) codes.push(encodeInput(inputs[seat.id] ?? NO_INPUT));
    }
    this.steps++;
  }

  /** Record a draft pick made after `steps` simulated steps. */
  noteDraft(id: string): void {
    this.drafts.push({ step: this.steps, id });
  }

  /**
   * Place an enemy into the field AND record it, so the replay reproduces
   * both the spawn and its RNG draws. Use for test setups and bug-report
   * repros; the director's own waves need no recording (they live in the
   * deterministic sim).
   */
  recordSpawn(defId: string, x: number, z: number, scale = 1): void {
    const def = content.enemies.get(defId);
    if (!def) return;
    spawnEnemy(this.world, def, x, z, scale);
    this.spawns.push({ step: this.steps, defId, x, z, scale });
  }

  /** The finished trace, hashed against the world as it stands now. */
  data(): ReplayData {
    return {
      version: 1,
      seed: this.seed,
      difficultyId: this.difficultyId,
      challengeId: this.challengeId,
      rng: this.rng,
      run: this.run,
      seats: this.seats.map((s) => ({ ...s, runs: rleEncode(this.codes.get(s.id) ?? []) })),
      steps: this.steps,
      drafts: this.drafts,
      spawns: this.spawns,
      hash: worldHash(this.world),
    };
  }
}

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

export interface ReplayResult {
  world: World;
  /** Hash of the re-simulated world. */
  hash: string;
  /** True when the re-simulation matches the recorded hash. */
  ok: boolean;
}

/** Re-simulate a recorded mission from scratch and verify its hash. */
export function replayMission(data: ReplayData): ReplayResult {
  const world = createWorld(data.seed, data.difficultyId, data.challengeId ?? 'standard');
  applyRunSnapshot(world, data.run);
  for (const seat of data.seats) {
    const pl = addPlayer(world, seat.id, seat.ship);
    pl.credits = seat.credits ?? 0; // older traces carried no wallets
  }
  world.rng.restore(data.rng);
  startMission(world);

  const streams = data.seats.map((s) => rleDecode(s.runs));
  let draftIdx = 0;
  /** Mirror the live draft flow exactly — including the RNG rolls for each
   *  hand — so the stream stays in lockstep with the recording. */
  const handleDrafts = (stepsDone: number): void => {
    while (world.run.draftPending > 0) {
      const rec = data.drafts[draftIdx];
      if (!rec || rec.step !== stepsDone) break;
      if (world.run.draftOptions.length === 0) {
        world.run.draftOptions = rollDraftOptions(world);
      }
      applyDraft(world, rec.id);
      draftIdx++;
      if (world.run.draftPending > 0) {
        // Another level-up is waiting — offer a fresh hand.
        world.run.draftOptions = rollDraftOptions(world);
      } else {
        world.run.draftOptions = [];
      }
    }
  };
  /** Reproduce out-of-band spawns at the step they were recorded. */
  let spawnIdx = 0;
  const applySpawns = (stepsDone: number): void => {
    while (spawnIdx < data.spawns.length && data.spawns[spawnIdx].step <= stepsDone) {
      const s = data.spawns[spawnIdx++];
      const def = content.enemies.get(s.defId);
      if (def) spawnEnemy(world, def, s.x, s.z, s.scale);
    }
  };

  applySpawns(0);
  handleDrafts(0); // a level-up may still be pending from a previous mission
  for (let step = 0; step < data.steps; step++) {
    const inputs: Record<string, InputState> = {};
    for (let i = 0; i < data.seats.length; i++) {
      inputs[data.seats[i].id] = decodeInput(streams[i][step] ?? 0);
    }
    stepSim(world, STEP, inputs);
    handleDrafts(step + 1);
    applySpawns(step + 1);
  }

  const hash = worldHash(world);
  return { world, hash, ok: hash === data.hash };
}

/** Copy a run snapshot into a fresh world (before adding players). */
export function applyRunSnapshot(world: World, run: RunState): void {
  world.run.missionIndex = run.missionIndex;
  world.run.sector = run.sector;
  world.run.score = run.score;
  world.run.upgradeLevels = { ...run.upgradeLevels };
  world.run.unlockedWeapons = [...run.unlockedWeapons];
  world.run.xp = run.xp;
  world.run.xpLevel = run.xpLevel;
  world.run.draftLevels = { ...run.draftLevels };
  world.run.draftPending = run.draftPending;
  world.run.draftOptions = [...run.draftOptions];
}
