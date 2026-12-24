import { PowerUpSchema, type PowerUp } from '../schemas';

/**
 * Power-ups fire immediately on pickup (see applyPowerUpOnPickup in
 * sim/systems.ts) — there are no carried charges. `duration` is seconds
 * of effect; 0 means the effect detonates on pickup.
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
  {
    id: 'regen_shield',
    name: 'Regenerating Energy Shield',
    desc: 'A 30-point regenerating shield pool for 10s.',
    duration: 10,
    color: '#48dbfb',
    mesh: 'powerup_regen_shield',
    abbr: 'RS',
  },
  {
    id: 'phase',
    name: 'Phase Dash',
    desc: 'Brief invulnerability: slip through bullet walls.',
    duration: 1.2,
    color: '#c8f542',
    mesh: 'powerup_phase',
    abbr: 'PD',
  },
  {
    id: 'emp',
    name: 'EMP Pulse',
    desc: 'Vaporizes all enemy projectiles into score gems.',
    duration: 0,
    color: '#ffd166',
    mesh: 'powerup_emp',
    abbr: 'EMP',
  },
  {
    id: 'magnet',
    name: 'Magnet Field',
    desc: 'Dramatically widened pickup radius for 10s.',
    duration: 10,
    color: '#7df9ff',
    mesh: 'powerup_magnet',
    abbr: 'MF',
  },
  {
    id: 'repair',
    name: 'Repair Nanobots',
    desc: 'Restores 40% hull, or +500 score at full health.',
    duration: 0,
    color: '#3ddc84',
    mesh: 'powerup_repair',
    abbr: 'RN',
  },
  {
    id: 'hyper',
    name: 'Hyper-Core',
    desc: 'Berserk: double fire rate and movement speed for 8s.',
    duration: 8,
    color: '#ff9f43',
    mesh: 'powerup_hyper',
    abbr: 'HC',
  },
  {
    id: 'bounty',
    name: 'Bounty Multiplier',
    desc: 'Double score and credit drops for 15s; resets if you take a hit.',
    duration: 15,
    color: '#f06bd8',
    mesh: 'powerup_bounty',
    abbr: 'BM',
  },
  {
    id: 'scrap_shield',
    name: 'Scrap-to-Shield Converter',
    desc: 'Collecting currency restores shield energy for 10s.',
    duration: 10,
    color: '#9fd8ff',
    mesh: 'powerup_scrap_shield',
    abbr: 'SS',
  },
].map((p) => PowerUpSchema.parse(p));

export const powerUpById = new Map(POWERUPS.map((p) => [p.id, p]));
