import { WeaponSchema, type Weapon } from '../schemas';

/**
 * Weapon registry. Player guns and enemy guns live in the same table —
 * an enemy just references a weapon id (see EnemySchema.weapon).
 */
export const WEAPONS: Weapon[] = [
  // --- player arms ---
  {
    id: 'vulcan', name: 'Vulcan Cannon', kind: 'bullet',
    // Deliberately modest baseline — Overdrive Emitter is what ramps it.
    damage: 6, fireRate: 5, speed: 36, spread: 0.02,
    // Finite range: the Range Finder draft is what stretches it.
    life: 0.8,
    // Energy round: cannot be shot down (see the projectile `hp` rule).
    hp: 0,
    color: '#7df9ff', size: 0.14,
  },
  {
    id: 'scatter', name: 'Scatter Shot', kind: 'bullet',
    damage: 4, fireRate: 5, speed: 30, count: 5, spread: 0.55,
    color: '#ffd166', size: 0.12,
  },
  {
    id: 'lance', name: 'Lance Beam', kind: 'laser',
    damage: 24, fireRate: 2.2, speed: 62, pierce: true, hp: 0,
    color: '#ff5d8f', size: 0.2, life: 1.4,
  },
  {
    id: 'swarm', name: 'Swarm Missiles', kind: 'missile',
    damage: 16, fireRate: 1.5, speed: 22, count: 2, spread: 0.7, homing: 3.4,
    color: '#b3ff66', size: 0.18, life: 3.5,
  },
  {
    // Sustained laser: a damaging corridor, not a projectile.
    id: 'ray', name: 'Prism Laser', kind: 'beam',
    damage: 62, fireRate: 10, hp: 0,
    color: '#ff3b6b', size: 0.85,
  },
  {
    // Thrown mines decelerate, hover, and proximity-detonate.
    id: 'mine', name: 'Hornet Mines', kind: 'bullet', behavior: 'mine',
    damage: 48, fireRate: 0.9, speed: 7, count: 2, spread: 0.6, hp: 3,
    color: '#f6b93b', size: 0.22, life: 6.5,
  },
  {
    // Heavy single-shot homing missile.
    id: 'hunter', name: 'Hunter Missiles', kind: 'missile',
    damage: 34, fireRate: 1.2, speed: 20, homing: 4.5,
    color: '#ff6b81', size: 0.2, life: 3.4,
  },
  {
    // A wave of unguided rockets.
    id: 'rocket', name: 'Rocket Salvo', kind: 'bullet',
    damage: 9, fireRate: 1.7, speed: 26, count: 6, spread: 1.05,
    color: '#ffa502', size: 0.15, life: 1.8,
  },
  {
    // Slow heavy energy torpedo that shimmers and vanishes mid-flight.
    id: 'torpedo', name: 'Wisp Torpedoes', kind: 'bullet', behavior: 'torpedo',
    damage: 42, fireRate: 0.85, speed: 8.5,
    color: '#7d5fff', size: 0.3, life: 1.5,
  },
  {
    // Wide piercing wall of energy; hits everything it sweeps over once.
    id: 'wave', name: 'Tidal Wave', kind: 'bullet', behavior: 'wave',
    damage: 28, fireRate: 0.75, speed: 15, pierce: true, hp: 0,
    color: '#3ad1ff', size: 3, life: 1.7,
  },
  {
    // Fired by orbiting draft drones, not by the ship's guns.
    id: 'companion', name: 'Drone Missiles', kind: 'missile',
    damage: 18, fireRate: 1, speed: 21, homing: 4.2,
    color: '#7efad9', size: 0.16, life: 3.2,
  },
  // --- enemy arms ---
  {
    id: 'pulse', name: 'Pulse', kind: 'bullet',
    damage: 8, fireRate: 1.1, speed: 16, hp: 0,
    color: '#ff6b6b', size: 0.16,
  },
  {
    id: 'spit', name: 'Spit', kind: 'bullet',
    damage: 5, fireRate: 1.6, speed: 20, hp: 0,
    color: '#ff9f43', size: 0.13,
  },
  {
    id: 'fan', name: 'Fan Spray', kind: 'bullet',
    damage: 6, fireRate: 0.9, speed: 15, count: 5, spread: 0.95, hp: 0,
    color: '#f368e0', size: 0.15,
  },
  {
    id: 'stinger', name: 'Stinger Missile', kind: 'missile',
    damage: 10, fireRate: 0.8, speed: 14, homing: 2.0,
    color: '#ff4d4d', size: 0.17, life: 4,
  },
].map((w) => WeaponSchema.parse(w));

export const weaponById = new Map(WEAPONS.map((w) => [w.id, w]));