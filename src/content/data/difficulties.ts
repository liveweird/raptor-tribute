import { DifficultySchema, type Difficulty } from '../schemas';

/**
 * Difficulty levels, chosen on the title screen. Every knob is a
 * multiplier applied by the sim where the behaviour happens (1.0 = the
 * baseline Pilot tuning). Recruit softens the whole storm; Ace sharpens
 * it — faster, hungrier, more accurate, stingier with drops.
 */
export const DIFFICULTIES: Difficulty[] = [
  {
    id: 'recruit',
    name: 'Recruit',
    speed: 0.85,
    fireRate: 0.8,
    damage: 0.7,
    spawns: 0.75,
    aim: 0.14,
    homing: 0.7,
    drops: 1.3,
    hp: 0.8,
  },
  {
    id: 'pilot',
    name: 'Pilot',
    speed: 1,
    fireRate: 1,
    damage: 1,
    spawns: 1,
    aim: 0.05,
    homing: 1,
    drops: 1,
    hp: 1,
  },
  {
    id: 'ace',
    name: 'Ace',
    speed: 1.15,
    fireRate: 1.3,
    damage: 1.35,
    spawns: 1.35,
    aim: 0,
    homing: 1.35,
    drops: 0.8,
    hp: 1.3,
  },
].map((d) => DifficultySchema.parse(d));

export const difficultyById = new Map(DIFFICULTIES.map((d) => [d.id, d]));
