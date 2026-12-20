import { ShipSchema, type Ship } from '../schemas';

/** Flyable ships. The hangar roster: a balanced interceptor, a fast
 *  glass striker and a slow armored gunship. Add more here + in the shop. */
export const SHIPS: Ship[] = [
  {
    id: 'hornet',
    name: 'HT-3 "Hornet" Striker',
    hull: 70,
    speed: 13.5,
    radius: 0.45,
    mesh: 'striker',
    defaultWeapons: ['vulcan'],
  },
  {
    id: 'raptor',
    name: 'RT-7 "Talon" Interceptor',
    hull: 100,
    speed: 11.5,
    radius: 0.55,
    mesh: 'interceptor',
    defaultWeapons: ['vulcan'],
  },
  {
    id: 'bastion',
    name: 'BS-9 "Bastion" Gunship',
    hull: 160,
    speed: 9,
    radius: 0.75,
    mesh: 'gunship',
    defaultWeapons: ['vulcan'],
  },
].map((s) => ShipSchema.parse(s));

export const shipById = new Map(SHIPS.map((s) => [s.id, s]));
