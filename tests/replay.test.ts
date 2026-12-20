import { describe, expect, it } from 'vitest';
import { applyDraft, rollDraftOptions } from '../src/sim/drafts';
import { startMission } from '../src/sim/director';
import {
  decodeInput,
  encodeInput,
  rleDecode,
  rleEncode,
  replayMission,
  worldHash,
  ReplayRecorder,
  applyRunSnapshot,
  type ReplayData,
} from '../src/sim/replay';
import { STEP, stepSim } from '../src/sim/sim';
import { addPlayer, createWorld, type InputState, type World } from '../src/sim/world';

const NO_INPUT: InputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  fire: false,
  alt: false,
  power: false,
};

/** A short scripted session: weave right, tap alt, then hold still. */
function scriptedInput(step: number): InputState {
  return {
    ...NO_INPUT,
    right: step % 30 < 15,
    up: step % 40 >= 20,
    alt: step % 50 < 5,
    fire: step >= 60,
  };
}

function playSession(steps: number): { world: World; data: ReplayData } {
  const world = createWorld(77);
  addPlayer(world, 'p1', 'raptor');
  const rec = ReplayRecorder.begin(world, 77, 'pilot');
  startMission(world);
  for (let i = 0; i < steps; i++) {
    const inputs = { p1: scriptedInput(i) };
    stepSim(world, STEP, inputs);
    rec.capture(inputs);
  }
  return { world, data: rec.data() };
}

describe('replay encoding', () => {
  it('round-trips every input bit', () => {
    for (let code = 0; code < 128; code++) {
      const input: InputState = {
        up: (code & 1) !== 0,
        down: (code & 2) !== 0,
        left: (code & 4) !== 0,
        right: (code & 8) !== 0,
        fire: (code & 16) !== 0,
        alt: (code & 32) !== 0,
        power: (code & 64) !== 0,
      };
      expect(encodeInput(input)).toBe(code);
      expect(decodeInput(code)).toEqual(input);
    }
  });

  it('round-trips RLE runs', () => {
    const codes = [0, 0, 0, 5, 5, 127, 0, 3, 3, 3];
    expect(rleEncode(codes)).toEqual([
      [0, 3],
      [5, 2],
      [127, 1],
      [0, 1],
      [3, 3],
    ]);
    expect(rleDecode(rleEncode(codes))).toEqual(codes);
  });
});

describe('replay verification', () => {
  it('re-simulates a recorded mission to the exact same state', () => {
    const { world, data } = playSession(150);
    const result = replayMission(data);
    expect(result.ok).toBe(true);
    expect(result.hash).toBe(data.hash);
    expect(result.hash).toBe(worldHash(world));
    // Spot-check a few observable values, not just the hash.
    const rp = result.world.players[0];
    const op = world.players[0];
    expect(rp.x).toBeCloseTo(op.x, 6);
    expect(rp.z).toBeCloseTo(op.z, 6);
    expect(rp.hull).toBe(op.hull);
    expect(result.world.time).toBe(world.time);
  });

  it('rejects a tampered frame', () => {
    const { data } = playSession(150);
    const tampered: ReplayData = JSON.parse(JSON.stringify(data));
    // Flip one action bit in the middle of the trace.
    const seat = tampered.seats[0];
    let step = 0;
    outer: for (let r = 0; r < seat.runs.length; r++) {
      const [code, count] = seat.runs[r];
      if (step + count > 75) {
        seat.runs[r] = [code ^ 8, count]; // toggle 'right'
        break outer;
      }
      step += count;
    }
    const result = replayMission(tampered);
    expect(result.ok).toBe(false);
    expect(result.hash).not.toBe(data.hash);
  });

  it('replays a mid-mission draft pick in lockstep', () => {
    const world = createWorld(99);
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 99, 'pilot');
    startMission(world);
    // Park a staggered stream of wasps in the autofire lane: each is
    // worth 100 score, so three kills land one level-up inside the sim —
    // the very trigger a replay has to see. recordSpawn places them AND
    // traces them, so the replay reproduces the field and its RNG draws.
    for (let i = 0; i < 8; i++) rec.recordSpawn('wasp', 0, -6 - i * 1.6);
    let picked = false;
    for (let i = 0; i < 600 && !picked; i++) {
      const inputs = { p1: NO_INPUT };
      stepSim(world, STEP, inputs);
      rec.capture(inputs);
      if (world.run.draftPending > 0) {
        // Mirror the game's draft flow exactly: roll a hand if needed,
        // pick the first option, clear the offer.
        if (world.run.draftOptions.length === 0) {
          world.run.draftOptions = rollDraftOptions(world);
        }
        const id = world.run.draftOptions[0];
        rec.noteDraft(id);
        applyDraft(world, id);
        world.run.draftOptions = [];
        picked = true;
      }
    }
    expect(picked).toBe(true);
    // Keep playing after the pick — proves the RNG stream stayed aligned.
    for (let i = 0; i < 60; i++) {
      const inputs = { p1: scriptedInput(i) };
      stepSim(world, STEP, inputs);
      rec.capture(inputs);
    }
    const data = rec.data();
    const result = replayMission(data);
    expect(result.ok).toBe(true);
    expect(result.world.run.draftPending).toBe(0);
    expect(Object.keys(result.world.run.draftLevels).length).toBe(1);
  });

  it('carries run state (upgrades, mission index) into the replay', () => {
    const world = createWorld(1234);
    world.run.upgradeLevels = { hull: 2 };
    world.run.unlockedWeapons = ['railgun'];
    world.run.missionIndex = 3;
    world.run.sector = 2;
    const snapshot = JSON.parse(JSON.stringify(world.run));
    const fresh = createWorld(1234);
    applyRunSnapshot(fresh, world.run);
    expect(fresh.run.upgradeLevels).toEqual({ hull: 2 });
    expect(fresh.run.unlockedWeapons).toEqual(['railgun']);
    expect(fresh.run.missionIndex).toBe(3);
    expect(fresh.run.sector).toBe(2);
    expect(snapshot).toEqual(fresh.run);
  });

  it('carries each seat wallet into the replay', () => {
    const world = createWorld(77);
    addPlayer(world, 'p1', 'raptor');
    addPlayer(world, 'p2', 'raptor');
    world.players[0].credits = 250;
    world.players[1].credits = 40;
    const rec = ReplayRecorder.begin(world, 77, 'pilot');
    startMission(world);
    for (let i = 0; i < 30; i++) {
      const inputs = { p1: NO_INPUT, p2: NO_INPUT };
      stepSim(world, STEP, inputs);
      rec.capture(inputs);
    }
    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.players[0].credits).toBe(250);
    expect(result.world.players[1].credits).toBe(40);
  });

  it('the trace carries its challenge mode', () => {
    const world = createWorld(55, 'pilot', 'bounty');
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 55, 'pilot');
    startMission(world);
    for (let i = 0; i < 20; i++) {
      const inputs = { p1: NO_INPUT };
      stepSim(world, STEP, inputs);
      rec.capture(inputs);
    }
    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.challenge.id).toBe('bounty');
  });
});
