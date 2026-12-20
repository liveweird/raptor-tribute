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
import {
  addPlayer,
  createWorld,
  type InputState,
  type PlayerEntity,
  type RunState,
  type World,
} from './world';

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

/** Complete player state at mission start, excluding the registry object. */
export type ReplayPlayerState = Omit<PlayerEntity, 'ship'>;

/** World metadata that startMission does not reset. */
export interface ReplayInitialState {
  nextId: number;
  events: World['events'];
  hitStop: number;
}

/** One recorded seat. */
export interface ReplaySeat {
  id: string;
  ship: string;
  /** Seat wallet at mission start (optional: older traces lacked it). */
  credits?: number;
  /** Complete launch state (optional: older traces lacked it). */
  state?: ReplayPlayerState;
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
  /** 1 = legacy wall-clock/draft semantics; 2 = fixed-step/checkpoint semantics. */
  version: 1 | 2;
  seed: number;
  difficultyId: string;
  /** Challenge mode the run flew (optional: older traces flew Standard). */
  challengeId?: string;
  /** RNG stream position at mission start (retries resume mid-stream). */
  rng: number;
  /** Complete run state at mission start. */
  run: RunState;
  seats: ReplaySeat[];
  /** World metadata not reset by startMission (optional for legacy traces). */
  initial?: ReplayInitialState;
  /** Hit-stop after any post-mission transition decay (v2 only). */
  finalHitStop?: number;
  /** Frame-end draft-open checkpoints, keyed by cumulative simulated step (v2). */
  draftFrames?: number[];
  /** 1 = legacy summary hash; 2 = canonical simulation-state hash. */
  hashVersion?: 1 | 2;
  /** Simulated steps recorded (identical across seats). */
  steps: number;
  drafts: ReplayDraft[];
  /** Enemies placed outside the director's waves (reproduced on replay). */
  spawns: ReplaySpawn[];
  /** FNV-1a hash of the final world; the verification target. */
  hash: string;
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Hash used by traces recorded before hashVersion 2 was introduced. */
function legacyWorldHash(world: World): string {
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
  return fnv1a(parts.join(';'));
}

/** Presentation-only state is excluded from simulation hashing. */
const PRESENTATION_FIELDS = new Set([
  'events',
  'px',
  'pz',
  'bank',
  'beam',
  'flash',
  'hpBar',
  'frostTick',
]);
const CONTENT_REFERENCE_FIELDS = new Set(['ship', 'def', 'difficulty', 'challenge']);

function hashNumber(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Number.POSITIVE_INFINITY) return 'Infinity';
  if (value === Number.NEGATIVE_INFINITY) return '-Infinity';
  // String() is a round-trip representation: distinct doubles remain distinct
  // in the hash, unlike fixed-decimal rounding which can hide state tampering.
  return Object.is(value, -0) ? '0' : String(value);
}

/** Stable, JSON-friendly representation with sorted object keys. */
function canonicalize(value: unknown, key = ''): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'number':
      return `number:${hashNumber(value)}`;
    case 'string':
      return `string:${JSON.stringify(value)}`;
    case 'boolean':
      return `boolean:${value}`;
    case 'undefined':
      return 'undefined';
    case 'function':
      return 'function';
    case 'bigint':
      return `bigint:${value.toString()}`;
    case 'symbol':
      return `symbol:${value.toString()}`;
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalize(entry)).join(',')}]`;
  }
  if (key === 'rng') {
    return `rng:${hashNumber((value as { state(): number }).state())}`;
  }
  if (CONTENT_REFERENCE_FIELDS.has(key)) {
    const id = (value as { id?: unknown }).id;
    // Segment definitions do not have ids; serialize those in full.
    if (typeof id === 'string') return `ref:${JSON.stringify(id)}`;
  }
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .filter((entryKey) => !PRESENTATION_FIELDS.has(entryKey) && record[entryKey] !== undefined)
    .sort()
    .map((entryKey) => `${JSON.stringify(entryKey)}:${canonicalize(record[entryKey], entryKey)}`);
  return `{${entries.join(',')}}`;
}

/**
 * FNV-1a over canonical simulation state. Numbers use their exact round-trip
 * representation so small state changes cannot be hidden by rounding.
 * Presentation fields and the drained event queue are excluded.
 */
export function worldHash(world: World): string {
  return fnv1a(canonicalize(world));
}

type RecordedSeat = Omit<ReplaySeat, 'runs'>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Records one mission. `begin` must be called right BEFORE `startMission`
 * so the captured RNG position and launch snapshots describe the mission
 * start; `capture` immediately BEFORE each simulated step; `noteDraftFrame`
 * for every live draft-open checkpoint and `noteDraft` for every pick. Call
 * `data()` once the mission has ended.
 */
export class ReplayRecorder {
  private codes = new Map<string, number[]>();
  private drafts: ReplayDraft[] = [];
  private draftFrames: number[] = [];
  private spawns: ReplaySpawn[] = [];
  private steps = 0;

  private constructor(
    private world: World,
    private seed: number,
    private difficultyId: string,
    private challengeId: string,
    private rng: number,
    private run: RunState,
    private seats: RecordedSeat[],
    private initial: ReplayInitialState,
  ) {
    for (const seat of seats) this.codes.set(seat.id, []);
  }

  static begin(world: World, seed: number, difficultyId: string): ReplayRecorder {
    const seats: RecordedSeat[] = world.players.map((player) => {
      const { ship, ...state } = player;
      return {
        id: player.id,
        ship: ship.id,
        credits: player.credits,
        state: clone(state),
      };
    });
    return new ReplayRecorder(
      world,
      seed,
      difficultyId,
      world.challenge.id,
      world.rng.state(),
      clone(world.run),
      seats,
      {
        nextId: world.nextId,
        events: clone(world.events),
        hitStop: world.hitStop,
      },
    );
  }

  /** Record input immediately before a step. No-ops once the mission is over. */
  capture(inputs: Record<string, InputState>): void {
    if (this.world.over !== 'none') return;
    for (const seat of this.seats) {
      const codes = this.codes.get(seat.id);
      if (codes) codes.push(encodeInput(inputs[seat.id] ?? NO_INPUT));
    }
    this.steps++;
  }

  /** Record the frame-end checkpoint where live play opens a draft hand. */
  noteDraftFrame(): void {
    this.draftFrames.push(this.steps);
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
      version: 2,
      seed: this.seed,
      difficultyId: this.difficultyId,
      challengeId: this.challengeId,
      rng: this.rng,
      run: clone(this.run),
      seats: this.seats.map((seat) => ({
        ...seat,
        state: seat.state ? clone(seat.state) : undefined,
        runs: rleEncode(this.codes.get(seat.id) ?? []),
      })),
      initial: clone(this.initial),
      finalHitStop: this.world.hitStop,
      steps: this.steps,
      drafts: clone(this.drafts),
      draftFrames: [...this.draftFrames],
      spawns: clone(this.spawns),
      hashVersion: 2,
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
    if (seat.state) {
      const restored: Partial<PlayerEntity> = { ...seat.state };
      // The registry object is reconstructed by addPlayer from seat.ship.
      delete restored.ship;
      Object.assign(pl, restored);
    } else {
      pl.credits = seat.credits ?? 0; // older traces carried no wallets
    }
  }
  if (data.initial) {
    world.nextId = data.initial.nextId;
    world.events = clone(data.initial.events);
    world.hitStop = data.initial.hitStop;
  }
  world.rng.restore(data.rng);
  startMission(world);

  const isV2 = data.version === 2;
  if (isV2 && !data.initial) throw new Error('Replay v2 is missing its initial state');
  if (isV2 && !Array.isArray(data.draftFrames)) {
    throw new Error('Replay v2 is missing draft-frame checkpoints');
  }

  const streams = data.seats.map((s) => rleDecode(s.runs));
  let draftIdx = 0;
  let draftFrameIdx = 0;

  /** Legacy traces have no frame checkpoints. Preserve their original
   *  record-gated draft handling and never open a draft after termination. */
  const handleLegacyDrafts = (stepsDone: number): void => {
    if (world.over !== 'none') return;
    while (world.run.draftPending > 0) {
      const rec = data.drafts[draftIdx];
      if (!rec || rec.step !== stepsDone) break;
      if (world.run.draftOptions.length === 0) {
        world.run.draftOptions = rollDraftOptions(world);
        if (world.run.draftOptions.length === 0) {
          world.run.draftPending = 0;
          break;
        }
      }
      applyDraft(world, rec.id);
      draftIdx++;
      if (world.run.draftPending > 0) {
        world.run.draftOptions = rollDraftOptions(world);
        if (world.run.draftOptions.length === 0) {
          world.run.draftPending = 0;
          world.run.draftOptions = [];
          break;
        }
      } else {
        world.run.draftOptions = [];
      }
    }
  };

  /** v2 records exactly when live play opened a draft, after the whole
   *  fixed-step frame. Never roll merely because a step elapsed. */
  const handleDraftFrame = (stepsDone: number): void => {
    const frames = data.draftFrames ?? [];
    while (draftFrameIdx < frames.length && frames[draftFrameIdx] <= stepsDone) {
      draftFrameIdx++;
      if (world.over !== 'none' || world.run.draftPending <= 0) continue;
      if (world.run.draftOptions.length === 0) {
        world.run.draftOptions = rollDraftOptions(world);
        if (world.run.draftOptions.length === 0) {
          world.run.draftPending = 0;
          continue;
        }
      }
      while (world.run.draftPending > 0) {
        const rec = data.drafts[draftIdx];
        if (!rec || rec.step !== stepsDone) break;
        applyDraft(world, rec.id);
        draftIdx++;
        if (world.run.draftPending > 0) {
          // stepDraft rerolls another hand without advancing simulation.
          world.run.draftOptions = rollDraftOptions(world);
          if (world.run.draftOptions.length === 0) {
            world.run.draftPending = 0;
            world.run.draftOptions = [];
            break;
          }
        } else {
          world.run.draftOptions = [];
        }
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
  if (isV2) handleDraftFrame(0);
  else handleLegacyDrafts(0); // a level-up may still be pending from a previous mission
  for (let step = 0; step < data.steps; step++) {
    const inputs: Record<string, InputState> = {};
    for (let i = 0; i < data.seats.length; i++) {
      inputs[data.seats[i].id] = decodeInput(streams[i][step] ?? 0);
    }
    stepSim(world, STEP, inputs, { consumeHitStop: isV2 });
    if (isV2) {
      // Out-of-band spawns happen after their recorded step and before the
      // frame-end draft roll, matching the live test/repro harness.
      applySpawns(step + 1);
      handleDraftFrame(step + 1);
    } else {
      handleLegacyDrafts(step + 1);
      applySpawns(step + 1);
    }
  }

  // Post-mission frames may decay hit-stop without recording more inputs.
  // Restore the recorded final value before hashing the complete v2 state.
  if (isV2 && data.hashVersion === 2 && data.finalHitStop !== undefined) {
    world.hitStop = data.finalHitStop;
  }
  const hash = data.hashVersion === 2 ? worldHash(world) : legacyWorldHash(world);
  const metadataOk =
    !isV2 || (draftIdx === data.drafts.length && draftFrameIdx === (data.draftFrames?.length ?? 0));
  return { world, hash, ok: metadataOk && hash === data.hash };
}

/** Copy a complete run snapshot into a fresh world (before adding players). */
export function applyRunSnapshot(world: World, run: RunState): void {
  Object.assign(world.run, clone(run));
}
