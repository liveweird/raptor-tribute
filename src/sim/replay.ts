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
  BOSS_SLOW_RULES_VERSION,
  DAMAGE_REDUCTION_RULES_VERSION,
  HANGAR_RULES_VERSION,
  MISSILE_RULES_VERSION,
  PROJECTILE_BOMB_RULES_VERSION,
  SEGMENTED_AOE_RULES_VERSION,
  SHOOTER_RULES_VERSION,
  SIM_RULES_VERSION,
  WEAPON_FIX_RULES_VERSION,
} from './world';

/** InputState → one bit per action (bit 0 = up … bit 6 = power). */
const INPUT_BITS: Array<keyof InputState> = ['up', 'down', 'left', 'right', 'fire', 'alt', 'power'];
/** Bound untrusted trace expansion and simulation work. */
const MAX_REPLAY_STEPS = 20_000;
const MAX_REPLAY_SEATS = 4;
const MAX_REPLAY_EVENTS = 500;
const TIME_EPSILON = 1e-9;

export function encodeInput(input: InputState): number {
  let code = 0;
  for (let i = 0; i < INPUT_BITS.length; i++) {
    const bit = INPUT_BITS[i];
    if (bit !== undefined && input[bit]) code |= 1 << i;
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
    const bit = INPUT_BITS[i];
    if (bit !== undefined) input[bit] = (code & (1 << i)) !== 0;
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
  let total = 0;
  for (const [code, count] of runs) {
    if (!Number.isInteger(code) || code < 0 || code > 127) {
      throw new Error(`Invalid replay input code: ${code}`);
    }
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error(`Invalid replay input run length: ${count}`);
    }
    total += count;
    if (!Number.isSafeInteger(total) || total > MAX_REPLAY_STEPS) {
      throw new Error(`Replay input exceeds ${MAX_REPLAY_STEPS} steps`);
    }
  }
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
  state?: ReplayPlayerState | undefined;
  runs: InputRuns;
}

/** A draft pick taken mid-mission: after `step` simulated steps, pick `id`. */
export interface ReplayDraft {
  step: number;
  /** Simulation time at the pick boundary (new traces). */
  time?: number;
  id: string;
}

/** An enemy placed into the field outside the director's wave schedule
 *  (test setups, bug-report repros). Reproduced at `step` simulated steps. */
export interface ReplaySpawn {
  step: number;
  /** Simulation time at the recording boundary (new traces). */
  time?: number;
  defId: string;
  x: number;
  z: number;
  scale: number;
}

/** An ordered recorder event, used to disambiguate same-tick spawn/draft work. */
export interface ReplayTraceEvent {
  type: 'spawn' | 'draftFrame' | 'draft';
  /** Index into the corresponding spawns, draftFrames, or drafts array. */
  index: number;
  /** Cumulative simulated step at which the event was recorded. */
  step: number;
  /** Simulation time at which the event was recorded. */
  time: number;
}

/** The full serialized trace of one mission. */
export interface ReplayData {
  /** 1 = legacy wall-clock/draft semantics; 2 = fixed-step/checkpoint semantics. */
  version: 1 | 2;
  /** Simulation rules version; 0 is legacy, and absent traces predate shield/beam rules. */
  rulesVersion?: number;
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
  /** Ordered spawn/draft events; optional for traces written before v2.1. */
  events?: ReplayTraceEvent[];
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

/** Fields introduced after a particular simulation rules version. */
function omitVersionedField(
  parent: Record<string, unknown>,
  key: string,
  rulesVersion: number,
): boolean {
  if (key === 'damageReduction') return rulesVersion < DAMAGE_REDUCTION_RULES_VERSION;
  if (key === 'shooterId') return rulesVersion < SHOOTER_RULES_VERSION;
  if (rulesVersion >= HANGAR_RULES_VERSION) return false;
  // The pending-launch queue is transient in normal traces, but it still had
  // to be absent from the shield-era canonical field set.
  if (key === 'pendingLaunches') return true;
  if (rulesVersion > 0) return false; // shield/beam rules are already present in v1
  if (
    key === 'rulesVersion' ||
    key === 'shieldPierce' ||
    key === 'beamEnergy' ||
    key === 'beamCooldowns' ||
    key === 'maxShield'
  ) {
    return true;
  }
  // `shield`, `shieldRegen`, and `shieldDelay` also exist on players/stats.
  // Only remove them from enemy/boss records, identified by their old shape.
  const enemy = Array.isArray(parent.segments);
  const boss = typeof parent.phaseIndex === 'number';
  return (enemy || boss) && (key === 'shield' || key === 'shieldRegen' || key === 'shieldDelay');
}

/** Stable, JSON-friendly representation with sorted object keys. */
function canonicalize(value: unknown, key = '', rulesVersion = SIM_RULES_VERSION): string {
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
    return `[${value.map((entry) => canonicalize(entry, '', rulesVersion)).join(',')}]`;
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
    .filter(
      (entryKey) =>
        !PRESENTATION_FIELDS.has(entryKey) &&
        record[entryKey] !== undefined &&
        !omitVersionedField(record, entryKey, rulesVersion),
    )
    .sort()
    .map(
      (entryKey) =>
        `${JSON.stringify(entryKey)}:${canonicalize(record[entryKey], entryKey, rulesVersion)}`,
    );
  return `{${entries.join(',')}}`;
}

/**
 * FNV-1a over canonical simulation state. Numbers use their exact round-trip
 * representation so small state changes cannot be hidden by rounding.
 * Presentation fields and the drained event queue are excluded. Each rules
 * version uses its original canonical field set for trace verification.
 */
export function worldHash(
  world: World,
  rulesVersion: number | boolean = world.rulesVersion,
): string {
  // Keep the pre-versioned boolean API: true meant legacy v0, while false
  // meant the world's non-legacy canonical field set.
  const version =
    typeof rulesVersion === 'boolean'
      ? rulesVersion
        ? 0
        : world.rulesVersion || SIM_RULES_VERSION
      : rulesVersion;
  return fnv1a(canonicalize(world, '', version));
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
  private eventLog: ReplayTraceEvent[] = [];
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
        // A terminal restart clears hit-stop in startMission; capture that
        // post-reset launch value rather than the previous mission's freeze.
        hitStop: world.over === 'none' ? world.hitStop : 0,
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
    if (this.world.over !== 'none' || this.world.run.draftPending <= 0) return;
    const index = this.draftFrames.length;
    this.draftFrames.push(this.steps);
    this.eventLog.push({ type: 'draftFrame', index, step: this.steps, time: this.world.time });
  }

  /** Record a draft pick made after `steps` simulated steps. */
  noteDraft(id: string): void {
    if (this.world.over !== 'none') return;
    const index = this.drafts.length;
    this.drafts.push({ step: this.steps, time: this.world.time, id });
    this.eventLog.push({ type: 'draft', index, step: this.steps, time: this.world.time });
  }

  /**
   * Place an enemy into the field AND record it, so the replay reproduces
   * both the spawn and its RNG draws. Use for test setups and bug-report
   * repros; the director's own waves need no recording (they live in the
   * deterministic sim).
   */
  recordSpawn(defId: string, x: number, z: number, scale = 1): void {
    const def = content.enemies.get(defId);
    if (!def || this.world.over !== 'none') return;
    spawnEnemy(this.world, def, x, z, scale);
    const index = this.spawns.length;
    this.spawns.push({ step: this.steps, time: this.world.time, defId, x, z, scale });
    this.eventLog.push({ type: 'spawn', index, step: this.steps, time: this.world.time });
  }

  /** The finished trace, hashed against the world as it stands now. */
  data(): ReplayData {
    return {
      version: 2,
      rulesVersion: this.world.rulesVersion,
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
      events: clone(this.eventLog),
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

function validReplayRuns(runs: InputRuns, steps: number, exact: boolean): boolean {
  if (!Array.isArray(runs) || runs.length > MAX_REPLAY_STEPS) return false;
  let total = 0;
  for (const run of runs) {
    if (!Array.isArray(run) || run.length !== 2) return false;
    const [code, count] = run;
    if (!Number.isInteger(code) || code < 0 || code > 127) return false;
    if (!Number.isSafeInteger(count) || count < 0) return false;
    total += count;
    if (!Number.isSafeInteger(total) || total > MAX_REPLAY_STEPS) return false;
  }
  return !exact || total === steps;
}

function validReplayBoundary(step: number, time: number | undefined, steps: number): boolean {
  if (!Number.isSafeInteger(step) || step < 0 || step > steps) return false;
  // Hit-stop can make simulation time lag behind the step count, but it can
  // never make it run ahead. This also catches coordinated step/time tampering.
  return (
    time === undefined || (Number.isFinite(time) && time >= 0 && time <= step * STEP + TIME_EPSILON)
  );
}

/** Validate all untrusted sizes and metadata before doing replay work. */
function validateReplayTrace(data: ReplayData): boolean {
  if (!data || (data.version !== 1 && data.version !== 2)) return false;
  // 0 predates shields/beams; 1 is the shield/beam ruleset; 2 adds hangar
  // launches; 3 tunes missiles, rockets, and homing; 4 corrects segmented
  // Vulcan effects and beam damage scaling; 5 slows rather than freezes bosses;
  // 6 adds Reactive Armor; 7 adds timed projectile bombs; 8 records the
  // shooter seat on player bullets; 9 makes AoE segment-aware and lets
  // explosive blasts reach the boss; 10 filters weapon drops against
  // every living seat. Keep every released ruleset replayable.
  const supportedRules = new Set([
    0,
    1,
    HANGAR_RULES_VERSION,
    MISSILE_RULES_VERSION,
    WEAPON_FIX_RULES_VERSION,
    BOSS_SLOW_RULES_VERSION,
    DAMAGE_REDUCTION_RULES_VERSION,
    PROJECTILE_BOMB_RULES_VERSION,
    SHOOTER_RULES_VERSION,
    SEGMENTED_AOE_RULES_VERSION,
    SIM_RULES_VERSION,
  ]);
  if (data.rulesVersion !== undefined && !supportedRules.has(data.rulesVersion)) return false;
  if (!Number.isSafeInteger(data.steps) || data.steps < 0 || data.steps > MAX_REPLAY_STEPS) {
    return false;
  }
  if (
    !Array.isArray(data.seats) ||
    data.seats.length < 1 ||
    data.seats.length > MAX_REPLAY_SEATS ||
    !Array.isArray(data.spawns) ||
    data.spawns.length > MAX_REPLAY_EVENTS ||
    !Array.isArray(data.drafts) ||
    data.drafts.length > MAX_REPLAY_EVENTS
  ) {
    return false;
  }
  if (data.draftFrames !== undefined && !Array.isArray(data.draftFrames)) return false;
  const frames = Array.isArray(data.draftFrames) ? data.draftFrames : [];
  if (frames.length > MAX_REPLAY_EVENTS || (data.version === 2 && data.draftFrames === undefined)) {
    return false;
  }
  for (const seat of data.seats) {
    if (!validReplayRuns(seat.runs, data.steps, data.version === 2)) return false;
  }
  for (const spawn of data.spawns) {
    if (!validReplayBoundary(spawn.step, spawn.time, data.steps)) return false;
  }
  for (const draft of data.drafts) {
    if (!validReplayBoundary(draft.step, draft.time, data.steps)) return false;
    if (data.version === 2 && !frames.includes(draft.step)) return false;
  }
  for (const frame of frames) {
    if (!validReplayBoundary(frame, undefined, data.steps)) return false;
  }

  if (data.version === 2 && data.events !== undefined) {
    if (!Array.isArray(data.events) || data.events.length > MAX_REPLAY_EVENTS) return false;
    const consumed = { spawn: 0, draftFrame: 0, draft: 0 };
    let lastTime = -Infinity;
    let lastStep = -1;
    for (const event of data.events) {
      if (
        !event ||
        !Number.isSafeInteger(event.index) ||
        !Number.isSafeInteger(event.step) ||
        !Number.isFinite(event.time) ||
        !validReplayBoundary(event.step, event.time, data.steps) ||
        event.time < lastTime ||
        event.step < lastStep
      ) {
        return false;
      }
      lastTime = event.time;
      lastStep = event.step;
      if (event.type !== 'spawn' && event.type !== 'draftFrame' && event.type !== 'draft') {
        return false;
      }
      const index = consumed[event.type];
      consumed[event.type] = index + 1;
      if (event.index !== index) return false;
      if (event.type === 'spawn') {
        const spawn = data.spawns[index];
        if (!spawn || spawn.step !== event.step || spawn.time !== event.time) return false;
      } else if (event.type === 'draftFrame') {
        if (frames[index] !== event.step) return false;
      } else {
        const draft = data.drafts[index];
        if (!draft || draft.step !== event.step || draft.time !== event.time) return false;
      }
    }
    if (
      consumed.spawn !== data.spawns.length ||
      consumed.draftFrame !== frames.length ||
      consumed.draft !== data.drafts.length
    ) {
      return false;
    }
  }
  return true;
}

/** Re-simulate a recorded mission from scratch and verify its hash. */
export function replayMission(data: ReplayData): ReplayResult {
  return replayMissionWithFallbackOrder(data, 'spawn-first');
}

function replayMissionWithFallbackOrder(
  data: ReplayData,
  fallbackOrder: 'spawn-first' | 'draft-first',
): ReplayResult {
  if (!validateReplayTrace(data)) {
    const world = createWorld(data.seed, data.difficultyId, data.challengeId ?? 'standard');
    return { world, hash: '', ok: false };
  }
  const world = createWorld(data.seed, data.difficultyId, data.challengeId ?? 'standard');
  // Missing rulesVersion means the trace predates entity shields and beam
  // energy. Keep its original behavior and canonical hash field set.
  world.rulesVersion = data.rulesVersion ?? 0;
  applyRunSnapshot(world, data.run);
  for (const seat of data.seats) {
    const pl = addPlayer(world, seat.id, seat.ship);
    if (seat.state) {
      // Simulation mutates nested cooldowns, powerups and other seat state;
      // never alias those objects into the serialized trace.
      const restored: Partial<PlayerEntity> = clone(seat.state);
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
  }
  world.rng.restore(data.rng);
  startMission(world);
  // startMission intentionally clears terminal hit-stop for live retries;
  // replay must restore the recorded launch freeze after that reset.
  if (data.initial) world.hitStop = data.initial.hitStop;

  const isV2 = data.version === 2;
  if (isV2 && !data.initial) throw new Error('Replay v2 is missing its initial state');
  if (isV2 && !Array.isArray(data.draftFrames)) {
    throw new Error('Replay v2 is missing draft-frame checkpoints');
  }

  let invalidMetadata = false;
  const stepsValid =
    Number.isSafeInteger(data.steps) && data.steps >= 0 && data.steps <= MAX_REPLAY_STEPS;
  let runsValid = true;
  const streams: number[][] = [];
  for (const seat of data.seats) {
    try {
      streams.push(rleDecode(seat.runs));
    } catch {
      runsValid = false;
      streams.push([]);
    }
  }
  const inputMetadataOk =
    stepsValid && runsValid && (!isV2 || streams.every((stream) => stream.length === data.steps));
  if (!stepsValid || !runsValid) invalidMetadata = true;
  if (isV2 && data.events !== undefined && !Array.isArray(data.events)) invalidMetadata = true;

  // Validate referenced metadata even when an ordered journal will consume
  // it. This keeps tampered step/time fields from looking like valid traces.
  for (const spawn of data.spawns ?? []) {
    if (
      !Number.isSafeInteger(spawn.step) ||
      spawn.step < 0 ||
      (stepsValid && spawn.step > data.steps) ||
      (spawn.time !== undefined && (!Number.isFinite(spawn.time) || spawn.time < 0))
    ) {
      invalidMetadata = true;
    }
  }
  for (const draft of data.drafts ?? []) {
    if (
      !Number.isSafeInteger(draft.step) ||
      draft.step < 0 ||
      (stepsValid && draft.step > data.steps) ||
      (draft.time !== undefined && (!Number.isFinite(draft.time) || draft.time < 0))
    ) {
      invalidMetadata = true;
    }
  }
  for (const frame of data.draftFrames ?? []) {
    if (!Number.isSafeInteger(frame) || frame < 0 || (stepsValid && frame > data.steps)) {
      invalidMetadata = true;
    }
  }

  let draftIdx = 0;
  let draftFrameIdx = 0;
  let spawnIdx = 0;
  let terminalStepExceeded = false;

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

  /** Fallback for v2 traces written before the ordered event journal. */
  const handleDraftFrame = (stepsDone: number): void => {
    const frames = data.draftFrames ?? [];
    while (draftFrameIdx < frames.length) {
      const frameStep = frames[draftFrameIdx];
      if (frameStep === undefined || frameStep > stepsDone) break;
      draftFrameIdx++;
      if (frameStep < 0 || frameStep > data.steps) {
        invalidMetadata = true;
        continue;
      }
      if (world.over !== 'none' || world.run.draftPending <= 0) {
        invalidMetadata = true;
        continue;
      }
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
        if (rec.time !== undefined && Math.abs(rec.time - world.time) > TIME_EPSILON) {
          invalidMetadata = true;
          break;
        }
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

  /** Reproduce out-of-band spawns at their recorded simulation boundary. */
  const applySpawns = (stepsDone: number, timeDone = world.time): void => {
    while (spawnIdx < data.spawns.length) {
      const s = data.spawns[spawnIdx];
      if (!s) break;
      const due = s.time === undefined ? s.step <= stepsDone : s.time <= timeDone + 1e-9;
      if (!due) break;
      spawnIdx++;
      if (
        !Number.isInteger(s.step) ||
        s.step < 0 ||
        s.step > data.steps ||
        (s.time !== undefined && (!Number.isFinite(s.time) || s.time < 0)) ||
        (s.time !== undefined &&
          (s.step < stepsDone ||
            s.step > stepsDone + 1 ||
            Math.abs(s.time - world.time) > TIME_EPSILON))
      ) {
        invalidMetadata = true;
        continue;
      }
      if (world.over !== 'none') {
        invalidMetadata = true;
        continue;
      }
      const def = content.enemies.get(s.defId);
      if (!def) {
        invalidMetadata = true;
        continue;
      }
      spawnEnemy(world, def, s.x, s.z, s.scale);
    }
  };

  /** New v2 traces carry an ordered journal so same-time spawn and draft
   *  events retain their live ordering. Older traces use the fallback above. */
  const traceEvents = isV2 && Array.isArray(data.events) ? data.events : null;
  let traceEventIdx = 0;
  const seenSpawns = new Set<number>();
  const seenDrafts = new Set<number>();
  const seenDraftFrames = new Set<number>();
  let lastTraceEventTime = -Infinity;
  let lastTraceEventStep = -1;
  const applyTraceEvent = (event: ReplayTraceEvent, stepsDone: number): void => {
    if (
      !event ||
      !Number.isSafeInteger(event.index) ||
      event.index < 0 ||
      !Number.isSafeInteger(event.step) ||
      event.step < 0 ||
      (stepsValid && event.step > data.steps) ||
      event.step < stepsDone ||
      event.step > stepsDone + 1 ||
      !Number.isFinite(event.time) ||
      event.time < 0 ||
      event.time < lastTraceEventTime ||
      event.step < lastTraceEventStep ||
      Math.abs(event.time - world.time) > 1e-9
    ) {
      invalidMetadata = true;
      return;
    }
    lastTraceEventTime = event.time;
    lastTraceEventStep = event.step;
    if (event.type === 'spawn') {
      const s = data.spawns[event.index];
      if (!s) {
        invalidMetadata = true;
        return;
      }
      spawnIdx = Math.max(spawnIdx, event.index + 1);
      if (
        seenSpawns.has(event.index) ||
        event.index !== seenSpawns.size ||
        s.step !== event.step ||
        s.time !== event.time ||
        world.over !== 'none'
      ) {
        invalidMetadata = true;
        return;
      }
      seenSpawns.add(event.index);
      const def = content.enemies.get(s.defId);
      if (!def) {
        invalidMetadata = true;
        return;
      }
      spawnEnemy(world, def, s.x, s.z, s.scale);
      return;
    }
    if (event.type === 'draftFrame') {
      if (event.index < 0 || event.index >= (data.draftFrames?.length ?? 0)) {
        invalidMetadata = true;
        return;
      }
      draftFrameIdx = Math.max(draftFrameIdx, event.index + 1);
      if (
        seenDraftFrames.has(event.index) ||
        event.index !== seenDraftFrames.size ||
        data.draftFrames?.[event.index] !== event.step ||
        world.over !== 'none' ||
        world.run.draftPending <= 0
      ) {
        invalidMetadata = true;
        return;
      }
      seenDraftFrames.add(event.index);
      if (world.run.draftOptions.length === 0) {
        world.run.draftOptions = rollDraftOptions(world);
        if (world.run.draftOptions.length === 0) world.run.draftPending = 0;
      }
      return;
    }
    if (event.type === 'draft') {
      const rec = data.drafts[event.index];
      if (!rec) {
        invalidMetadata = true;
        return;
      }
      draftIdx = Math.max(draftIdx, event.index + 1);
      if (
        seenDrafts.has(event.index) ||
        event.index !== seenDrafts.size ||
        rec.step !== event.step ||
        (rec.time !== undefined && rec.time !== event.time) ||
        world.over !== 'none' ||
        world.run.draftPending <= 0
      ) {
        invalidMetadata = true;
        return;
      }
      seenDrafts.add(event.index);
      if (world.run.draftOptions.length === 0) {
        world.run.draftOptions = rollDraftOptions(world);
      }
      if (world.run.draftOptions.length === 0) {
        invalidMetadata = true;
        return;
      }
      applyDraft(world, rec.id);
      if (world.run.draftPending > 0) {
        const options = rollDraftOptions(world);
        if (options.length > 0) world.run.draftOptions = options;
        else {
          world.run.draftPending = 0;
          world.run.draftOptions = [];
        }
      } else {
        world.run.draftOptions = [];
      }
      return;
    }
    invalidMetadata = true;
  };
  const applyTraceEvents = (timeDone: number, stepsDone: number): void => {
    if (!traceEvents) return;
    while (traceEventIdx < traceEvents.length) {
      const event = traceEvents[traceEventIdx];
      if (!event || event.time > timeDone + 1e-9 || event.step > stepsDone + 1) break;
      traceEventIdx++;
      applyTraceEvent(event, stepsDone);
    }
  };

  const handleV2Boundary = (stepsDone: number): void => {
    if (fallbackOrder === 'draft-first') {
      handleDraftFrame(stepsDone);
      applySpawns(stepsDone, world.time);
    } else {
      applySpawns(stepsDone, world.time);
      handleDraftFrame(stepsDone);
    }
  };

  if (stepsValid && runsValid) {
    let completedSteps = 0;
    if (traceEvents) {
      applyTraceEvents(world.time, completedSteps);
    } else if (isV2) {
      handleV2Boundary(0);
    } else {
      applySpawns(0, world.time);
      handleLegacyDrafts(0); // a level-up may still be pending from a previous mission
    }
    for (let step = 0; step < data.steps; step++) {
      if (isV2 && world.over !== 'none') {
        terminalStepExceeded = true;
        break;
      }
      if (traceEvents) applyTraceEvents(world.time, completedSteps);
      const inputs: Record<string, InputState> = {};
      for (let i = 0; i < data.seats.length; i++) {
        const seat = data.seats[i];
        if (!seat) continue;
        inputs[seat.id] = decodeInput(streams[i]?.[step] ?? 0);
      }
      stepSim(world, STEP, inputs, { consumeHitStop: isV2 });
      completedSteps = step + 1;
      if (traceEvents) {
        applyTraceEvents(world.time, completedSteps);
      } else if (isV2) {
        handleV2Boundary(step + 1);
      } else {
        handleLegacyDrafts(step + 1);
        applySpawns(step + 1, world.time);
      }
    }
    applyTraceEvents(world.time, completedSteps);
  }

  // Post-mission frames may decay hit-stop without recording more inputs.
  // Restore the recorded final value before hashing the complete v2 state.
  if (isV2 && data.hashVersion === 2 && data.finalHitStop !== undefined) {
    world.hitStop = data.finalHitStop;
  }
  const hash = data.hashVersion === 2 ? worldHash(world) : legacyWorldHash(world);
  const journalMetadataOk = traceEvents
    ? seenSpawns.size === data.spawns.length &&
      seenDrafts.size === data.drafts.length &&
      seenDraftFrames.size === (data.draftFrames?.length ?? 0)
    : spawnIdx === data.spawns.length &&
      draftIdx === data.drafts.length &&
      draftFrameIdx === (data.draftFrames?.length ?? 0);
  const metadataOk =
    inputMetadataOk &&
    !invalidMetadata &&
    !terminalStepExceeded &&
    traceEventIdx === (traceEvents?.length ?? 0) &&
    (!isV2 || journalMetadataOk);
  const ok = metadataOk && hash === data.hash;
  const ambiguousFallbackOrder =
    isV2 &&
    !traceEvents &&
    data.spawns.some((spawn) => data.drafts.some((draft) => draft.step === spawn.step));
  if (ambiguousFallbackOrder && fallbackOrder === 'spawn-first' && metadataOk && !ok) {
    // Old traces have no cross-type event journal. Try the other canonical
    // ordering instead of silently accepting a hash mismatch or rejecting a
    // valid trace solely because its spawn/draft order was not serialized.
    return replayMissionWithFallbackOrder(data, 'draft-first');
  }
  return { world, hash, ok };
}

/** Copy a complete run snapshot into a fresh world (before adding players). */
export function applyRunSnapshot(world: World, run: RunState): void {
  Object.assign(world.run, clone(run));
}
