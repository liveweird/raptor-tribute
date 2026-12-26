/**
 * Rogue-lite draft progression: kills feed XP, every level-up pauses the
 * field and offers a pick-1-of-3 from the draft registry. Drafted tiers
 * are permanent for the run — they survive missions, retries and the
 * sector loop, and reset only when a brand-new run begins.
 */
import { content } from '../content/registry';
import type { Draft } from '../content/schemas';
import { refreshPlayerStats, type World } from './world';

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
  const living = world.players.filter((p) => p.alive);
  const benefitsLivingLoadout = (draft: Draft): boolean => {
    // A draft is a team choice: in co-op it is useful when at least one
    // surviving seat can turn it into real value with its equipped guns.
    if (living.length === 0) return true;
    switch (draft.stat) {
      case 'range':
        return living.some((p) =>
          p.weapons.some((id) => {
            const weapon = content.weapons.get(id);
            return weapon?.kind !== 'beam' && weapon?.behavior !== 'bomb';
          }),
        );
      case 'poison':
      case 'explosive':
        return living.some((p) => p.weapons.includes('vulcan'));
      case 'freeze':
        return living.some((p) => p.weapons.some((id) => content.weapons.get(id)?.kind !== 'beam'));
      default:
        return true;
    }
  };
  const bag = content.allDrafts.filter(
    (d) => (world.run.draftLevels[d.id] ?? 0) < d.maxTier && benefitsLivingLoadout(d),
  );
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
