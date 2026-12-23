import { ShipSchema, type Ship } from '../schemas';

/** Flyable ships — the hangar roster. Each hull flies a distinct
 *  primary weapon and carries one innate ability on the power key
 *  (engineering's is passive). Add more here; the title hangar,
 *  persistence and online config pick them up from the registry. */
export const SHIPS: Ship[] = [
  {
    id: 'allrounder',
    name: 'AR-1 "Allrounder"',
    desc: 'Balanced hull. Venom Cannon energy rounds; power key raises a temporary shield.',
    hull: 100,
    speed: 11.5,
    radius: 0.55,
    mesh: 'allrounder',
    ability: 'shield',
    defaultWeapons: ['venom_cannon'],
  },
  {
    id: 'engineering',
    name: 'EN-4 "Surveyor"',
    desc: 'Mining Laser corridor that chews through debris. Passive: ramming props never damages the ship.',
    hull: 120,
    speed: 10,
    radius: 0.6,
    mesh: 'engineering',
    ability: 'debris',
    defaultWeapons: ['mining_laser'],
  },
  {
    id: 'bomber',
    name: 'BM-2 "Demolisher"',
    desc: 'Heavy hull throwing decelerating mines. Power key launches a timed bomb up-field.',
    hull: 135,
    speed: 10.5,
    radius: 0.65,
    mesh: 'bomber',
    ability: 'bomb',
    defaultWeapons: ['ship_mine'],
  },
  {
    id: 'interceptor',
    name: 'IN-7 "Interceptor"',
    desc: 'Fast hull with incinerating rockets. Power key cloaks: enemies hold aimed fire, missiles lose lock.',
    hull: 85,
    speed: 13.5,
    radius: 0.45,
    mesh: 'interceptor',
    ability: 'cloak',
    defaultWeapons: ['incinerator'],
  },
  {
    id: 'prototype',
    name: 'PX-0 "Prototype"',
    desc: 'Short-range seeker missiles. Power key freezes nearby enemies: they stop shooting and maneuvering.',
    hull: 95,
    speed: 12.2,
    radius: 0.5,
    mesh: 'prototype',
    ability: 'freeze',
    defaultWeapons: ['seeker'],
  },
].map((s) => ShipSchema.parse(s));

export const shipById = new Map(SHIPS.map((s) => [s.id, s]));
