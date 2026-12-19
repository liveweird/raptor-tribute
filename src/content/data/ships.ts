import { ShipSchema, type Ship } from '../schemas';

/** Flyable ships. The slice ships one interceptor; add more here + in the shop. */
export const SHIPS: Ship[] = [
  {
    id: 'raptor',
    name: 'RT-7 "Talon" Interceptor',
    hull: 100,
    speed: 11.5,
    radius: 0.55,
    mesh: 'interceptor',
    defaultWeapons: ['vulcan'],
  },
].map((s) => ShipSchema.parse(s));

export const shipById = new Map(SHIPS.map((s) => [s.id, s]));
