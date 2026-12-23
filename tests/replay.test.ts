import { describe, expect, it } from 'vitest';
import { content } from '../src/content/registry';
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
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
  }
  return { world, data: rec.data() };
}

function playUntilTerminal(world: World, rec: ReplayRecorder, maxSteps: number): number {
  let steps = 0;
  while (world.over === 'none' && steps < maxSteps) {
    const inputs = { p1: NO_INPUT };
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    steps++;
  }
  return steps;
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
    expect(rleEncode(codes)).toEqual([[0, 3]!, [5, 2]!, [127, 1]!, [0, 1]!, [3, 3]!]);
    expect(rleDecode(rleEncode(codes))).toEqual(codes);
  });

  it('rejects malformed RLE counts instead of decoding them unsafely', () => {
    expect(() => rleDecode([[0, 1.5]])).toThrow(/run length/);
    expect(() => rleDecode([[0, Number.POSITIVE_INFINITY]])).toThrow(/run length/);
    expect(() => rleDecode([[0, Number.MAX_SAFE_INTEGER]])).toThrow(/exceeds/);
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
    const rp = result.world.players[0]!;
    const op = world.players[0]!;
    expect(rp.x).toBeCloseTo(op.x, 6);
    expect(rp.z).toBeCloseTo(op.z, 6);
    expect(rp.hull).toBe(op.hull);
    expect(result.world.time).toBe(world.time);
  });

  it('rejects a tampered frame', () => {
    const { data } = playSession(150);
    const tampered: ReplayData = JSON.parse(JSON.stringify(data));
    // Flip one action bit in the middle of the trace.
    const seat = tampered.seats[0]!;
    let step = 0;
    outer: for (let r = 0; r < seat.runs.length; r++) {
      const [code, count] = seat.runs[r]!;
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
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
      if (world.run.draftPending > 0) {
        // Mirror the game's draft flow exactly: roll a hand if needed,
        // pick the first option, clear the offer.
        rec.noteDraftFrame();
        if (world.run.draftOptions.length === 0) {
          world.run.draftOptions = rollDraftOptions(world);
        }
        const id = world.run.draftOptions[0]!;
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
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
    }
    const data = rec.data();
    const result = replayMission(data);
    expect(result.ok).toBe(true);
    expect(result.world.run.draftPending).toBe(0);
    expect(Object.keys(result.world.run.draftLevels).length).toBe(1);
  });

  it('rolls drafts at frame end rather than inside a multi-step frame', () => {
    const world = createWorld(123);
    const player = addPlayer(world, 'p1', 'raptor');
    player.weapons.length = 0;
    world.run.draftPending = 1;
    const rec = ReplayRecorder.begin(world, 123, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };

    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    // This RNG draw happens after step one but before the frame-end draft.
    rec.recordSpawn('wasp', 10, -10);
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    rec.capture(inputs);
    stepSim(world, STEP, inputs);

    rec.noteDraftFrame();
    world.run.draftOptions = rollDraftOptions(world);
    const id = world.run.draftOptions[0]!;
    expect(id).toBeDefined();
    rec.noteDraft(id);
    applyDraft(world, id);
    world.run.draftOptions = [];

    for (let i = 0; i < 5; i++) {
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
    }

    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.run.draftLevels).toEqual(world.run.draftLevels);
    expect(result.world.rng.state()).toBe(world.rng.state());
  });

  it('replays a spawn recorded after capture but before its step', () => {
    const world = createWorld(7);
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 7, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };

    rec.capture(inputs);
    rec.recordSpawn('wasp', 10, -10);
    stepSim(world, STEP, inputs);

    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.enemies[0]!.t).toBe(STEP);
  });

  it('preserves spawn and draft order at the same simulation time', () => {
    const world = createWorld(123);
    const player = addPlayer(world, 'p1', 'raptor');
    player.weapons.length = 0;
    world.run.draftPending = 1;
    const rec = ReplayRecorder.begin(world, 123, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };

    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    rec.noteDraftFrame();
    world.run.draftOptions = rollDraftOptions(world);
    const id = world.run.draftOptions[0]!;
    rec.noteDraft(id);
    applyDraft(world, id);
    world.run.draftOptions = [];
    // This spawn happens after the draft in live play, at the same time.
    rec.recordSpawn('wasp', 10, -10);
    rec.capture(inputs);
    stepSim(world, STEP, inputs);

    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.run.draftLevels).toEqual(world.run.draftLevels);
    expect(result.world.rng.state()).toBe(world.rng.state());
    expect(result.world.enemies[0]!.t).toBe(STEP);
  });

  it('replays old same-step spawn/draft traces in either recorded order', () => {
    const makeTrace = (spawnBeforeDraft: boolean): ReplayData => {
      const world = createWorld(123);
      const player = addPlayer(world, 'p1', 'raptor');
      player.weapons.length = 0;
      world.run.draftPending = 1;
      const rec = ReplayRecorder.begin(world, 123, 'pilot');
      startMission(world);
      const inputs = { p1: NO_INPUT };

      rec.capture(inputs);
      stepSim(world, STEP, inputs);
      if (spawnBeforeDraft) rec.recordSpawn('wasp', 10, -10);
      rec.noteDraftFrame();
      world.run.draftOptions = rollDraftOptions(world);
      const id = world.run.draftOptions[0]!;
      rec.noteDraft(id);
      applyDraft(world, id);
      world.run.draftOptions = [];
      if (!spawnBeforeDraft) rec.recordSpawn('wasp', 10, -10);
      rec.capture(inputs);
      stepSim(world, STEP, inputs);

      const data = rec.data();
      delete data.events;
      for (const spawn of data.spawns) delete spawn.time;
      for (const draft of data.drafts) delete draft.time;
      return data;
    };

    for (const spawnBeforeDraft of [false, true]!) {
      const data = makeTrace(spawnBeforeDraft);
      const result = replayMission(data);
      expect(result.ok).toBe(true);
      expect(Object.keys(result.world.run.draftLevels)).toHaveLength(1);
      expect(result.world.enemies).toHaveLength(1);
    }
  });

  it('rejects duplicate draft-frame checkpoints without a journal', () => {
    const world = createWorld(123);
    const player = addPlayer(world, 'p1', 'raptor');
    player.weapons.length = 0;
    world.run.draftPending = 1;
    const rec = ReplayRecorder.begin(world, 123, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    rec.noteDraftFrame();
    world.run.draftOptions = rollDraftOptions(world);
    const id = world.run.draftOptions[0]!;
    rec.noteDraft(id);
    applyDraft(world, id);
    world.run.draftOptions = [];
    rec.capture(inputs);
    stepSim(world, STEP, inputs);

    const data = rec.data();
    delete data.events;
    data.draftFrames!.push(data.draftFrames![0]!);
    expect(replayMission(data).ok).toBe(false);
  });

  it('rejects unconsumed spawns and steps after terminal state', () => {
    const { data } = playSession(20);
    const spawnTampered = JSON.parse(JSON.stringify(data)) as ReplayData;
    spawnTampered.spawns.push({
      step: data.steps + 1,
      time: data.steps * STEP + STEP,
      defId: 'wasp',
      x: 0,
      z: 0,
      scale: 1,
    });
    expect(replayMission(spawnTampered).ok).toBe(false);

    const world = createWorld(1);
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 1, 'pilot');
    startMission(world);
    playUntilTerminal(world, rec, 2500);
    const terminal = rec.data();
    const stepsTampered = JSON.parse(JSON.stringify(terminal)) as ReplayData;
    stepsTampered.steps += 1;
    for (const seat of stepsTampered.seats) {
      seat.runs = rleEncode([...rleDecode(seat.runs), 0]);
    }
    expect(replayMission(stepsTampered).ok).toBe(false);
  });

  it('rejects invalid step counts and journal metadata before simulation', () => {
    const { data } = playSession(20);
    const infiniteSteps = JSON.parse(JSON.stringify(data)) as ReplayData;
    infiniteSteps.steps = Number.POSITIVE_INFINITY;
    expect(replayMission(infiniteSteps).ok).toBe(false);
    const maximumSteps = JSON.parse(JSON.stringify(data)) as ReplayData;
    maximumSteps.steps = Number.MAX_SAFE_INTEGER;
    expect(replayMission(maximumSteps).ok).toBe(false);

    const fractionalRuns = JSON.parse(JSON.stringify(data)) as ReplayData;
    fractionalRuns.seats[0]!.runs = [[0, 1.5]];
    expect(replayMission(fractionalRuns).ok).toBe(false);

    const world = createWorld(7);
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 7, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    rec.recordSpawn('wasp', 10, -10);
    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    const journalTampered = rec.data();
    journalTampered.spawns[0]!.step = 0;
    journalTampered.events![0]!.step = 0;
    expect(replayMission(journalTampered).ok).toBe(false);

    const fallbackTampered = rec.data();
    delete fallbackTampered.events;
    fallbackTampered.spawns[0]!.step = 0;
    expect(replayMission(fallbackTampered).ok).toBe(false);
  });

  it('does not mutate serialized seat snapshots during replay', () => {
    const { data } = playSession(150);
    const before = JSON.stringify(data.seats[0]!.state);
    expect(replayMission(data).ok).toBe(true);
    expect(replayMission(data).ok).toBe(true);
    expect(JSON.stringify(data.seats[0]!.state)).toBe(before);
  });

  it('carries run state (upgrades, mission index) into the replay', () => {
    const world = createWorld(1234);
    world.run.upgradeLevels = { hull: 2 };
    world.run.unlockedWeapons = ['railgun'];
    world.run.missionIndex = 3;
    world.run.sector = 2;
    world.run.comboCount = 4;
    world.run.comboT = 1.25;
    const snapshot = JSON.parse(JSON.stringify(world.run));
    const fresh = createWorld(1234);
    applyRunSnapshot(fresh, world.run);
    expect(fresh.run.upgradeLevels).toEqual({ hull: 2 });
    expect(fresh.run.unlockedWeapons).toEqual(['railgun']);
    expect(fresh.run.missionIndex).toBe(3);
    expect(fresh.run.sector).toBe(2);
    expect(fresh.run.comboCount).toBe(4);
    expect(fresh.run.comboT).toBe(1.25);
    expect(snapshot).toEqual(fresh.run);
  });

  it('carries each seat wallet into the replay', () => {
    const world = createWorld(77);
    addPlayer(world, 'p1', 'raptor');
    addPlayer(world, 'p2', 'raptor');
    world.players[0]!.credits = 250;
    world.players[1]!.credits = 40;
    const rec = ReplayRecorder.begin(world, 77, 'pilot');
    startMission(world);
    for (let i = 0; i < 30; i++) {
      const inputs = { p1: NO_INPUT, p2: NO_INPUT };
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
    }
    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.players[0]!.credits).toBe(250);
    expect(result.world.players[1]!.credits).toBe(40);
  });

  it('the trace carries its challenge mode', () => {
    const world = createWorld(55, 'pilot', 'bounty');
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 55, 'pilot');
    startMission(world);
    for (let i = 0; i < 20; i++) {
      const inputs = { p1: NO_INPUT };
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
    }
    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.challenge.id).toBe('bounty');
  });

  it('carries complete player launch state into replay', () => {
    const world = createWorld(7);
    const player = addPlayer(world, 'p1', 'raptor', 30);
    player.weapons.push('railgun');
    player.powerups = { field: 2 };
    player.cooldowns.vulcan = 1.25;
    const rec = ReplayRecorder.begin(world, 7, 'pilot');
    startMission(world);

    const result = replayMission(rec.data());

    expect(result.ok).toBe(true);
    expect(result.world.players[0]!.maxHull).toBe(130);
    expect(result.world.players[0]!.weapons).toEqual(['vulcan', 'railgun']);
    expect(result.world.players[0]!.powerups).toEqual({ field: 2 });
    expect(result.world.players[0]!.cooldowns.vulcan).toBe(1.25);
  });

  it('includes simulation state omitted by the legacy hash', () => {
    const world = createWorld(7);
    const player = addPlayer(world, 'p1', 'raptor');
    const before = worldHash(world);

    const tinyBefore = worldHash(world);
    player.cooldowns.vulcan = (player.cooldowns.vulcan ?? 0) + 0.00001;
    expect(worldHash(world)).not.toBe(tinyBefore);

    const comboBefore = worldHash(world);
    world.run.comboCount += 1;
    world.run.comboT += 1;
    expect(worldHash(world)).not.toBe(comboBefore);

    player.maxHull += 1;
    player.stats.damageMult += 1;
    player.cooldowns.vulcan = 123;

    expect(worldHash(world)).not.toBe(before);
  });

  it('keeps the boolean worldHash compatibility arguments', () => {
    const world = createWorld(7);
    world.rulesVersion = 0;
    expect(worldHash(world, true)).toBe(worldHash(world, 0));

    world.rulesVersion = 2;
    expect(worldHash(world, false)).toBe(worldHash(world, 2));
  });

  it('verifies legacy traces without snapshot or hash-version fields', () => {
    const { data } = playSession(0);
    const legacy = JSON.parse(JSON.stringify(data)) as ReplayData;
    legacy.version = 1;
    delete legacy.rulesVersion;
    delete legacy.hashVersion;
    delete legacy.initial;
    delete legacy.draftFrames;
    for (const seat of legacy.seats) delete seat.state;
    // Pre-v2 hash for this seed's zero-step mission after startMission.
    legacy.hash = '0c9069db';

    const result = replayMission(legacy);

    expect(result.ok).toBe(true);
    expect(result.hash).toBe(legacy.hash);
  });

  it('verifies legacy traces with wall-clock hit-stop gaps', () => {
    const world = createWorld(31);
    world.rulesVersion = 0;
    const player = addPlayer(world, 'p1', 'raptor');
    player.maxHull = 100000;
    player.weapons.length = 0;
    world.run.xpLevel = 1000000;
    const rec = ReplayRecorder.begin(world, 31, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };
    let sawHitStop = false;
    let steps = 0;

    while (steps < 2500 && world.over === 'none') {
      // Old live play expired hit-stop outside the recorded simulation steps.
      if (world.hitStop > 0) {
        world.hitStop = 0;
        continue;
      }
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
      steps++;
      if (world.hitStop > 0) sawHitStop = true;
    }
    expect(sawHitStop).toBe(true);

    const legacy = JSON.parse(JSON.stringify(rec.data())) as ReplayData;
    legacy.version = 1;
    delete legacy.rulesVersion;
    delete legacy.hashVersion;
    delete legacy.initial;
    delete legacy.finalHitStop;
    delete legacy.draftFrames;
    legacy.hash = '00000000';

    // Obtain the legacy summary hash from the compatibility path, then pin it
    // and verify the complete trace again.
    const probe = replayMission(legacy);
    expect(probe.world.time).toBe(world.time);
    expect(probe.world.rng.state()).toBe(world.rng.state());
    legacy.hash = probe.hash;
    expect(replayMission(legacy).ok).toBe(true);
  });

  it('replays fixed-step hit-stop ticks', () => {
    const world = createWorld(7);
    addPlayer(world, 'p1', 'raptor');
    world.hitStop = 2 * STEP;
    const rec = ReplayRecorder.begin(world, 7, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };

    for (let i = 0; i < 3; i++) {
      rec.capture(inputs);
      stepSim(world, STEP, inputs);
    }

    const result = replayMission(rec.data());
    expect(world.time).toBeCloseTo(STEP, 10);
    expect(result.ok).toBe(true);
    expect(result.world.time).toBe(world.time);
  });

  it('rejects initial and final hit-stop tampering', () => {
    const { data } = playSession(150);
    const initialTampered = JSON.parse(JSON.stringify(data)) as ReplayData;
    initialTampered.initial!.hitStop += 1;
    expect(replayMission(initialTampered).ok).toBe(false);

    const finalTampered = JSON.parse(JSON.stringify(data)) as ReplayData;
    finalTampered.finalHitStop = (finalTampered.finalHitStop ?? 0) + 1;
    expect(replayMission(finalTampered).ok).toBe(false);
  });

  it('clears pending drafts when every upgrade is maxed', () => {
    const world = createWorld(99);
    addPlayer(world, 'p1', 'raptor');
    for (const draft of content.allDrafts) world.run.draftLevels[draft.id] = draft.maxTier;
    world.run.draftPending = 1;
    const rec = ReplayRecorder.begin(world, 99, 'pilot');
    startMission(world);
    const inputs = { p1: NO_INPUT };

    rec.capture(inputs);
    stepSim(world, STEP, inputs);
    // Mirror Game.openDraft's exhausted-pool path.
    rec.noteDraftFrame();
    world.run.draftOptions = rollDraftOptions(world);
    if (world.run.draftOptions.length === 0) world.run.draftPending = 0;

    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.run.draftPending).toBe(0);
    expect(result.world.run.draftOptions).toEqual([]);
  });

  it('does not roll a pending draft on a terminal step', () => {
    const world = createWorld(1);
    const player = addPlayer(world, 'p1', 'raptor');
    player.maxHull = 1;
    player.weapons.length = 0;
    world.run.draftPending = 1;
    const rec = ReplayRecorder.begin(world, 1, 'pilot');
    startMission(world);

    playUntilTerminal(world, rec, 2500);

    expect(world.over).toBe('gameover');
    const result = replayMission(rec.data());
    expect(result.ok).toBe(true);
    expect(result.world.run.draftPending).toBe(1);
    expect(result.world.run.draftOptions).toEqual([]);
    expect(result.world.rng.state()).toBe(world.rng.state());
  });

  it('records and replays the terminal game-over step', () => {
    const world = createWorld(1);
    addPlayer(world, 'p1', 'raptor');
    const rec = ReplayRecorder.begin(world, 1, 'pilot');
    startMission(world);

    const steps = playUntilTerminal(world, rec, 2500);
    // The game drains events and lets hit-stop expire before saving.
    world.events.length = 0;
    world.hitStop = 0;
    const data = rec.data();
    const result = replayMission(data);

    expect(world.over).toBe('gameover');
    expect(data.steps).toBe(steps);
    expect(result.ok).toBe(true);
    expect(result.world.over).toBe('gameover');
  });

  it('records and replays the terminal mission-complete step', () => {
    const world = createWorld(1);
    const player = addPlayer(world, 'p1', 'raptor');
    // Avoid depending on random spline anchors crossing the Vulcan's x=0 lane.
    // Keep the artificial fire rate modest so coverage instrumentation stays fast.
    player.weapons = ['scatter'];
    player.cooldowns.scatter = 0;
    player.maxHull = 100000;
    player.stats.damageMult = 1000;
    player.stats.fireRateMult = 5;
    world.run.xpLevel = 1000000;
    const rec = ReplayRecorder.begin(world, 1, 'pilot');
    startMission(world);

    const steps = playUntilTerminal(world, rec, 5000);
    // The game drains events and lets hit-stop expire before saving.
    world.events.length = 0;
    world.hitStop = 0;
    const data = rec.data();
    const result = replayMission(data);

    expect(world.over).toBe('mission_complete');
    expect(data.steps).toBe(steps);
    expect(result.ok).toBe(true);
    expect(result.world.over).toBe('mission_complete');
  });
});
