/**
 * Rogue-lite draft progression: kills feed XP, every level-up pauses the
 * field and offers a pick-1-of-3 from the draft registry. Drafted tiers
 * are permanent for the run — they survive missions, retries and the
 * sector loop, and reset only when a brand-new run begins.
 */
import { content } from '../content/registry';
import { DAMAGE_REDUCTION_RULES_VERSION, refreshPlayerStats, type World } from './world';

/** XP needed to advance *from* `level` to the next one. The first draft
 *  lands fast (3 wasp kills) to teach the mechanic; after that the steps
 *  settle into a smooth +250 ladder so drafts keep arriving at an even
 *  pace instead of spiking mid-run. */
export const xpNeeded = (level: number): number => (level === 1 ? 300 : 500 + 250 * (level - 2));

/** Bank kill XP; queue a draft for every level crossed. */
export function grantXp(world: World, amount: number): void {
  world.run.xp += amount;
  while (world.run.xp >= xpNeeded(world.run.xpLevel)) {
    world.run.xp -= xpNeeded(world.run.xpLevel);
    world.run.xpLevel++;
    world.run.draftPending++;
  }
}

/** Pick three distinct, non-maxed draft ids with the run RNG. */
export function rollDraftOptions(world: World): string[] {
  const bag = content.allDrafts.filter((d) => {
    // Keep the legacy draft bag and its RNG sequence unchanged when replaying
    // traces from before Reactive Armor existed.
    if (d.stat === 'damageReduction' && world.rulesVersion < DAMAGE_REDUCTION_RULES_VERSION) {
      return false;
    }
    return (world.run.draftLevels[d.id] ?? 0) < d.maxTier;
  });
  const options: string[] = [];
  while (options.length < 3 && bag.length > 0) {
    const i = world.rng.int(0, bag.length - 1);
    options.push(bag[i]!.id);
    bag.splice(i, 1);
  }
  return options;
}

/** Apply the drafted tier and re-derive stats. Returns the new level. */
export function applyDraft(world: World, id: string): number {
  const level = (world.run.draftLevels[id] ?? 0) + 1;
  world.run.draftLevels[id] = level;
  world.run.draftPending = Math.max(0, world.run.draftPending - 1);
  refreshPlayerStats(world);
  return level;
}
