import { PowerUpSchema, type PowerUp } from '../schemas';

/**
 * Triggerable power-ups. Collected as charges from 'powerup' pickups and
 * loosed with the power key (Space) — the sim activates the highest
 * priority charge the ship is carrying (field → bomb → cloak → ray).
 *
 * `duration` is seconds of effect; 0 means the charge detonates on use.
 */
export const POWERUPS: PowerUp[] = [
  {
    id: 'field',
    name: 'Aegis Field',
    desc: 'Force field: total damage absorption for 5s.',
    duration: 5,
    color: '#48dbfb',
    mesh: 'powerup_field',
    abbr: 'AF',
  },
  {
    id: 'bomb',
    name: 'Concussion Bomb',
    desc: 'Detonates: heavy damage, enemy fire swept.',
    duration: 0,
    color: '#ff4d4d',
    mesh: 'powerup_bomb',
    abbr: 'CB',
  },
  {
    id: 'cloak',
    name: 'Cloaking Suite',
    desc: 'Enemies hold their aimed fire and missiles lose lock for 4s.',
    duration: 4,
    color: '#a29bfe',
    mesh: 'powerup_cloak',
    abbr: 'CS',
  },
  {
    id: 'ray',
    name: 'Prism Lance',
    desc: 'A sustained laser corridor for 6s.',
    duration: 6,
    color: '#ff3b6b',
    mesh: 'powerup_ray',
    abbr: 'PL',
  },
].map((p) => PowerUpSchema.parse(p));

export const powerUpById = new Map(POWERUPS.map((p) => [p.id, p]));
