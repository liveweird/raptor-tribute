import { bossIsTransitioning } from './movement';
import type { EnemyEntity, World } from './world';

/** True while an attached hardpoint must neither take damage nor attack. */
export function bossModuleProtected(world: World, module: EnemyEntity): boolean {
  if (module.bossParentId === undefined) return false;
  const boss = world.boss;
  if (!boss || boss.dead || boss.id !== module.bossParentId) return true;
  const next = boss.def.phases[boss.phaseIndex + 1];
  return (
    boss.armor > 0 ||
    bossIsTransitioning(boss) ||
    (next !== undefined && boss.hp / boss.maxHp <= next.at)
  );
}

/** Keep destructible hardpoints at their boss-authored local offsets. */
export function syncBossModules(world: World): void {
  const boss = world.boss;
  for (const module of world.enemies) {
    if (module.dead || module.bossParentId === undefined) continue;
    if (!boss || boss.dead || boss.id !== module.bossParentId) {
      module.dead = true;
      continue;
    }
    module.x = boss.x + (module.bossOffsetX ?? 0);
    module.z = boss.z + (module.bossOffsetZ ?? 0);
    module.baseX = module.x;
    module.baseZ = module.z;
    module.aimAngle = Math.PI / 2;
    const protectedNow = bossModuleProtected(world, module);
    module.armor = protectedNow ? 1 : 0;
    if (protectedNow) holdBossModule(module);
  }
}

/** Cancel a telegraph when the core enters an armored transition. */
export function holdBossModule(module: EnemyEntity): void {
  module.burstQueue = 0;
  module.laserPhase = 0;
  module.laserT = 0;
  module.laserTick = 0;
}

/** Remove surviving hardpoints with the destroyed core without rewards. */
export function removeBossModules(world: World, bossId: number): void {
  for (const module of world.enemies) {
    if (module.bossParentId === bossId) module.dead = true;
  }
}
