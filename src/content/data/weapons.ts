import { WeaponSchema, type Weapon } from '../schemas';

/**
 * Weapon registry. Player guns and enemy guns live in the same table —
 * an enemy just references a weapon id (see EnemySchema.weapon).
 */
export const WEAPONS: Weapon[] = [
  // --- player arms ---
  {
    id: 'vulcan',
    name: 'Vulcan Cannon',
    kind: 'bullet',
    // Deliberately modest baseline — Overdrive Emitter is what ramps it.
    damage: 6,
    fireRate: 5,
    speed: 36,
    spread: 0.02,
    // Finite range: the Range Finder draft is what stretches it.
    life: 0.8,
    // Energy round: cannot be shot down (see the projectile `hp` rule).
    hp: 0,
    color: '#7df9ff',
    size: 0.14,
    // Shredder: a faster, wider stream.
    alt: { rate: 2.2, spread: 0.05 },
  },
  {
    id: 'scatter',
    name: 'Scatter Shot',
    kind: 'bullet',
    damage: 4,
    fireRate: 5,
    speed: 30,
    count: 5,
    spread: 0.55,
    color: '#ffd166',
    size: 0.12,
    // Cone burst: the pellets fan out wide.
    alt: { spread: 0.9 },
  },
  {
    id: 'lance',
    name: 'Lance Beam',
    kind: 'laser',
    damage: 24,
    fireRate: 2.2,
    speed: 62,
    pierce: true,
    // Flat shield bypass is separate from target penetration.
    shieldPierce: 4,
    hp: 0,
    color: '#ff5d8f',
    size: 0.2,
    // Wide lance: fatter piercing rounds.
    alt: { size: 1.7 },
    life: 1.4,
  },
  {
    id: 'swarm',
    name: 'Swarm Missiles',
    kind: 'missile',
    hp: 0,
    damage: 16,
    fireRate: 1.5,
    speed: 22,
    count: 2,
    spread: 0.7,
    homing: 2.8,
    color: '#b3ff66',
    size: 0.18,
    // Double rack: four missiles per volley.
    alt: { count: 2, spread: 0.15 },
    life: 3.5,
  },
  {
    // Sustained laser: a damaging corridor, not a projectile.
    id: 'ray',
    name: 'Prism Laser',
    kind: 'beam',
    damage: 62,
    fireRate: 10,
    // Sustained fire drains a finite pool, then locks out briefly.
    energy: 100,
    energyDrain: 40,
    energyRegen: 25,
    cooldown: 2,
    shieldPierce: 4,
    hp: 0,
    color: '#ff3b6b',
    size: 0.85,
    // The corridor runs wide while the tank burns.
    alt: { size: 1.5 },
  },
  {
    // Thrown mines decelerate, hover, and proximity-detonate.
    id: 'mine',
    name: 'Hornet Mines',
    kind: 'bullet',
    behavior: 'mine',
    damage: 48,
    fireRate: 0.9,
    speed: 7,
    count: 2,
    spread: 0.6,
    hp: 3,
    color: '#f6b93b',
    size: 0.22,
    // Rapid throw: mines hurled twice as fast.
    alt: { rate: 2.4 },
    life: 6.5,
  },
  {
    // Heavy single-shot homing missile.
    id: 'hunter',
    name: 'Hunter Missiles',
    kind: 'missile',
    hp: 0,
    damage: 34,
    fireRate: 1.2,
    speed: 20,
    homing: 3.6,
    color: '#ff6b81',
    size: 0.2,
    // Overcharge: a slower, fatter heavy missile.
    alt: { size: 1.5, rate: 0.85 },
    life: 3.4,
  },
  {
    // A wave of unguided rockets.
    id: 'rocket',
    name: 'Rocket Salvo',
    kind: 'bullet',
    hp: 1,
    damage: 9,
    fireRate: 1.7,
    speed: 26,
    count: 6,
    spread: 0.85,
    color: '#ffa502',
    size: 0.15,
    // Big salvo: twelve rockets, a touch faster.
    alt: { count: 2, rate: 1.4 },
    life: 1.3,
  },
  {
    // Slow heavy energy torpedo that shimmers and vanishes mid-flight.
    id: 'torpedo',
    name: 'Wisp Torpedoes',
    kind: 'bullet',
    behavior: 'torpedo',
    damage: 42,
    fireRate: 0.85,
    speed: 8.5,
    color: '#7d5fff',
    size: 0.3,
    // Rapid flood: torpedoes loosed twice as fast.
    alt: { rate: 1.8 },
    life: 1.5,
  },
  {
    // Wide piercing wall of energy; hits everything it sweeps over once.
    id: 'wave',
    name: 'Tidal Wave',
    kind: 'bullet',
    behavior: 'wave',
    damage: 28,
    fireRate: 0.75,
    speed: 15,
    pierce: true,
    hp: 0,
    color: '#3ad1ff',
    size: 3,
    // Wide wall: the sweeping wall grows.
    alt: { size: 1.6 },
    life: 1.7,
  },
  // --- wild weapons ---
  {
    // Railgun: a slow, unshootable-down energy lance that punches through
    // everything in its lane. Big hit, short pause between shots.
    id: 'railgun',
    name: 'Railgun',
    kind: 'bullet',
    damage: 30,
    fireRate: 0.9,
    speed: 55,
    pierce: true,
    // The heavy round also punches through a portion of entity shields.
    shieldPierce: 12,
    hp: 0,
    life: 2,
    color: '#7efaed',
    size: 0.12,
    // Overcharged rail: a fatter lance, cycles a touch faster.
    alt: { size: 1.35, rate: 1.2 },
  },
  {
    // Flak: a burst of shells that airburst over the first target they close
    // with, scorching everything in the blast.
    id: 'flak',
    name: 'Flak Burst',
    kind: 'bullet',
    behavior: 'flak',
    damage: 24,
    fireRate: 1.5,
    speed: 24,
    count: 3,
    spread: 0.5,
    hp: 1,
    life: 1.4,
    color: '#ffd166',
    size: 0.15,
    // Full burst: six shells, thrown wider.
    alt: { count: 2, spread: 0.25 },
  },
  {
    // Boomerang plasma: hurls up-field, turns at the top and sweeps back
    // through whatever it passed on the way out.
    id: 'boomerang',
    name: 'Boomerang Plasma',
    kind: 'bullet',
    behavior: 'boomerang',
    damage: 18,
    fireRate: 1.1,
    speed: 22,
    pierce: true,
    hp: 0,
    life: 2.2,
    color: '#ff9ff3',
    size: 0.18,
    // Twin throw: two plasmas, hurled faster.
    alt: { count: 2, rate: 1.3 },
  },
  {
    // Ricochet laser: bounces off the field walls instead of dying on them,
    // letting you angle shots around cover.
    id: 'ricochet',
    name: 'Ricochet Laser',
    kind: 'laser',
    behavior: 'bounce',
    damage: 16,
    fireRate: 1.8,
    speed: 40,
    count: 3,
    spread: 0.6,
    hp: 0,
    life: 2,
    color: '#00d2ff',
    size: 0.14,
    // Wide bounce: the fan opens up around cover.
    alt: { spread: 0.5 },
  },
  {
    // Orbiting drones: a trio of drones that takes up a guarding orbit around
    // the ship and grinds whatever touches it.
    id: 'orbiters',
    name: 'Orbiting Drones',
    kind: 'bullet',
    behavior: 'orbit',
    damage: 10,
    fireRate: 0.4,
    speed: 8,
    count: 3,
    hp: 0,
    life: 4,
    color: '#7efad9',
    size: 0.16,
    // Six-drone guard: the orbit doubles.
    alt: { count: 2 },
  },
  {
    // Fired by orbiting draft drones, not by the ship's guns.
    id: 'companion',
    name: 'Drone Missiles',
    kind: 'missile',
    hp: 0,
    damage: 18,
    fireRate: 1,
    speed: 21,
    homing: 3.2,
    color: '#7efad9',
    size: 0.16,
    life: 3.2,
  },
  {
    // A separate projectile weapon, not the instant-use Concussion Bomb.
    // Its life is a fixed fuse; Range Finder does not extend it.
    id: 'bomb_missile',
    name: 'Timed Bomb Missile',
    kind: 'missile',
    behavior: 'bomb',
    damage: 60,
    fireRate: 0.7,
    speed: 9,
    hp: 1,
    life: 2.4,
    color: '#ff9f43',
    size: 0.24,
    alt: { rate: 1.2, size: 1.15 },
  },
  // --- enemy arms ---
  {
    id: 'pulse',
    name: 'Pulse',
    kind: 'bullet',
    damage: 8,
    fireRate: 1.1,
    speed: 16,
    hp: 0,
    color: '#ff6b6b',
    size: 0.16,
  },
  {
    id: 'spit',
    name: 'Spit',
    kind: 'bullet',
    damage: 5,
    fireRate: 1.6,
    speed: 20,
    hp: 0,
    color: '#ff9f43',
    size: 0.13,
  },
  {
    id: 'fan',
    name: 'Fan Spray',
    kind: 'bullet',
    damage: 6,
    fireRate: 0.9,
    speed: 15,
    count: 5,
    spread: 0.95,
    hp: 0,
    color: '#f368e0',
    size: 0.15,
  },
  {
    id: 'stinger',
    name: 'Stinger Missile',
    kind: 'missile',
    hp: 1,
    damage: 10,
    fireRate: 0.8,
    speed: 14,
    homing: 1.8,
    color: '#ff4d4d',
    size: 0.17,
    life: 4,
  },
].map((w) => WeaponSchema.parse(w));

export const weaponById = new Map(WEAPONS.map((w) => [w.id, w]));
