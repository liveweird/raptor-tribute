import { EnemySchema, type Enemy } from '../schemas';

/**
 * Enemy registry. Movement is one parametric pattern; guns reference the
 * weapon registry. Add a new bug by appending an entry — the registry test
 * will validate it and its cross-references.
 *
 * `armor` (seconds) grants a spawn window where hits ricochet for no
 * damage — see the ricochet branch in sim/combat.ts.
 */
export const ENEMIES: Enemy[] = [
  {
    // Fast straight diver, spits occasionally. The "trash mob".
    id: 'wasp',
    name: 'Wasp',
    hull: 26,
    speed: 9.5,
    radius: 0.5,
    score: 100,
    credits: [4, 8],
    pattern: { kind: 'straight' },
    weapon: 'pulse',
    fireRate: 0.55,
    mesh: 'drone',
    color: '#ff8f6b',
    drops: [{ kind: 'credit', chance: 0.1 }],
  },
  {
    // Sine weaver, fires aimed shots. Punishes lazy positioning.
    id: 'sidewinder',
    name: 'Sidewinder',
    hull: 55,
    speed: 6,
    radius: 0.6,
    score: 250,
    credits: [8, 14],
    pattern: { kind: 'sine', amp: 4.2, freq: 2.1, phase: 0 },
    weapon: 'spit',
    fireRate: 1.3,
    aimed: true,
    mesh: 'fighter',
    color: '#c792ea',
    drops: [
      { kind: 'credit', chance: 0.2 },
      { kind: 'speed', chance: 0.1 },
      { kind: 'xp', chance: 0.08 },
      { kind: 'powerup', powerUp: 'cloak', chance: 0.06 },
    ],
  },
  {
    // Patrol robot: orbits its anchor while drifting down-field,
    // snaps aimed shots at the player.
    id: 'sentry',
    name: 'Sentry',
    hull: 80,
    speed: 5.2,
    radius: 0.7,
    score: 380,
    credits: [10, 18],
    pattern: { kind: 'orbit', radius: 2.6, omega: 1.7, phase: 0 },
    weapon: 'spit',
    fireRate: 1.1,
    aimed: true,
    mesh: 'robot',
    color: '#e1b12c',
    drops: [
      { kind: 'credit', chance: 0.25 },
      { kind: 'shield', chance: 0.14 },
      { kind: 'powerup', powerUp: 'cloak', chance: 0.08 },
    ],
  },
  {
    // Slow spline-hovering turret platform. Heavy, shoots fans,
    // often parks near cover. The "mini-bruiser".
    id: 'bulwark',
    name: 'Bulwark',
    hull: 170,
    shield: 90,
    shieldRegen: 10,
    speed: 3,
    radius: 0.95,
    score: 600,
    credits: [18, 30],
    pattern: {
      kind: 'spline',
      points: [
        [0, 0],
        [-6.5, 5],
        [0, 9.5],
        [6.5, 5],
      ],
      speed: 3,
      loop: true,
    },
    weapon: 'fan',
    fireRate: 0.8,
    mesh: 'turret',
    color: '#e17055',
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.25 },
      { kind: 'powerup', powerUp: 'bomb', chance: 0.2 },
    ],
  },
  {
    // Armored war mech: advances steadily behind deploy armor —
    // the first seconds of the fight ricochet off it.
    id: 'warden',
    name: 'Warden',
    hull: 240,
    shield: 60,
    shieldRegen: 8,
    speed: 2.6,
    radius: 1.0,
    score: 800,
    credits: [22, 36],
    pattern: { kind: 'straight' },
    weapon: 'fan',
    fireRate: 0.7,
    armor: 1.8,
    mesh: 'mech',
    color: '#8395a7',
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.2 },
      { kind: 'shield', chance: 0.15 },
      { kind: 'speed', chance: 0.1 },
      { kind: 'powerup', powerUp: 'field', chance: 0.1 },
    ],
  },
  {
    // Rocket frigate: weaves a figure-8 while lobbing rocket salvos —
    // its rockets can be shot down before they land.
    id: 'hellstorm',
    name: 'Hellstorm',
    hull: 70,
    speed: 4.5,
    radius: 0.75,
    score: 320,
    credits: [10, 16],
    pattern: { kind: 'figure8', ampX: 3, ampZ: 1.6, freq: 1.1 },
    weapon: 'rocket',
    fireRate: 0.5,
    mesh: 'turret',
    color: '#d35400',
    drops: [
      { kind: 'credit', chance: 0.25 },
      { kind: 'repair', chance: 0.12 },
      { kind: 'xp', chance: 0.08 },
      { kind: 'powerup', powerUp: 'ray', chance: 0.12 },
    ],
  },
  {
    // Mine layer: zigzag descent, dropping proximity mines as it goes.
    id: 'hornet',
    name: 'Hornet',
    hull: 48,
    speed: 5.5,
    radius: 0.55,
    score: 300,
    credits: [8, 15],
    pattern: { kind: 'zigzag', amp: 3.2, period: 1.6 },
    weapon: 'mine',
    fireRate: 0.22,
    mesh: 'drone',
    color: '#f9ca24',
    drops: [
      { kind: 'credit', chance: 0.2 },
      { kind: 'speed', chance: 0.08 },
      { kind: 'powerup', powerUp: 'bomb', chance: 0.1 },
    ],
  },
  {
    // Lance platform: advances slowly, sniping with aimed piercing lances.
    id: 'lancer',
    name: 'Lancer',
    hull: 95,
    speed: 3.8,
    radius: 0.7,
    score: 450,
    credits: [12, 20],
    pattern: { kind: 'straight' },
    weapon: 'lance',
    fireRate: 0.5,
    aimed: true,
    mesh: 'robot',
    color: '#c44569',
    drops: [
      { kind: 'credit', chance: 0.3 },
      { kind: 'shield', chance: 0.1 },
      { kind: 'xp', chance: 0.08 },
      { kind: 'powerup', powerUp: 'ray', chance: 0.1 },
    ],
  },
  {
    // A docking hangar flies to a fixed point, then holds station. Each
    // destructible bay launches a small fighter volley; the bays share the
    // entity shield pool just like other segmented enemies.
    id: 'hangar',
    name: 'Bastion Hangar',
    hull: 140,
    speed: 3,
    radius: 1.4,
    score: 900,
    credits: [20, 35],
    pattern: {
      kind: 'spline',
      points: [
        [0, 0],
        [0, 20],
      ],
      speed: 3,
    },
    mesh: 'carrier',
    color: '#607d8b',
    segments: [
      {
        role: 'hangar',
        hull: 70,
        radius: 0.75,
        mesh: 'hangar',
        launchEnemy: 'wasp',
        launchCount: 3,
      },
      {
        role: 'hangar',
        hull: 70,
        radius: 0.75,
        mesh: 'hangar',
        launchEnemy: 'wasp',
        launchCount: 3,
      },
    ],
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'shield', chance: 0.25 },
    ],
  },
  {
    // Ash Centipede: a train of linked pieces. Gun pods shoot, the fuel
    // tank detonates when it falls, dead engine pods drag it down, and a
    // dead radar pod throws its guidance into erratic wanderings.
    id: 'centipede',
    name: 'Ash Centipede',
    hull: 40,
    // All segments share this entity-level shield pool.
    shield: 50,
    shieldRegen: 6,
    speed: 3.4,
    radius: 0.8,
    score: 700,
    credits: [16, 28],
    pattern: { kind: 'straight' },
    mesh: 'carrier',
    color: '#7f8c8d',
    segments: [
      { role: 'gun', hull: 30, mesh: 'turret', weapon: 'pulse', fireRate: 0.9 },
      { role: 'fuel', hull: 24, mesh: 'crate' },
      { role: 'engine', hull: 26, mesh: 'drone' },
      { role: 'radar', hull: 20, mesh: 'robot' },
      { role: 'gun', hull: 30, mesh: 'turret', weapon: 'spit', fireRate: 1.1 },
    ],
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.2 },
      { kind: 'powerup', powerUp: 'bomb', chance: 0.15 },
      { kind: 'powerup', powerUp: 'field', chance: 0.1 },
    ],
  },
  {
    // Twin gun-pod train: a fast brawler that parks a wall of fan spray
    // in your face. The fuel tank detonates when it falls, so killing the
    // wrong piece up close is punished.
    id: 'twinfang',
    name: 'Twinfang',
    hull: 36,
    speed: 4.2,
    radius: 0.85,
    score: 720,
    credits: [15, 27],
    pattern: { kind: 'straight' },
    mesh: 'carrier',
    color: '#b33939',
    segments: [
      { role: 'gun', hull: 32, mesh: 'turret', weapon: 'fan', fireRate: 0.6 },
      { role: 'gun', hull: 32, mesh: 'turret', weapon: 'fan', fireRate: 0.6 },
      { role: 'fuel', hull: 24, mesh: 'crate' },
      { role: 'engine', hull: 26, mesh: 'drone' },
    ],
    drops: [
      { kind: 'credit', chance: 0.45 },
      { kind: 'repair', chance: 0.18 },
      { kind: 'powerup', powerUp: 'bomb', chance: 0.12 },
    ],
  },
  {
    // Torpedo-carrier train: a slow siege platform that lobs heavy wisps
    // from twin tubes. Short-ranged but punishing — break the radar to
    // make it wander off its firing lane.
    id: 'magmarail',
    name: 'Magmarail',
    hull: 32,
    speed: 3,
    radius: 0.9,
    score: 780,
    credits: [17, 31],
    pattern: { kind: 'straight' },
    mesh: 'carrier',
    color: '#e55039',
    segments: [
      { role: 'gun', hull: 34, mesh: 'turret', weapon: 'torpedo', fireRate: 0.35 },
      { role: 'gun', hull: 34, mesh: 'turret', weapon: 'torpedo', fireRate: 0.35 },
      { role: 'engine', hull: 28, mesh: 'drone' },
      { role: 'radar', hull: 22, mesh: 'robot' },
    ],
    drops: [
      { kind: 'credit', chance: 0.5 },
      { kind: 'repair', chance: 0.15 },
      { kind: 'xp', chance: 0.1 },
    ],
  },
  {
    // Flak frigate: slow spline hover, drops airburst shells over the player.
    id: 'flakship',
    name: 'Flak Frigate',
    hull: 110,
    speed: 3.2,
    radius: 0.85,
    score: 520,
    credits: [14, 24],
    pattern: {
      kind: 'spline',
      points: [
        [0, 0],
        [-6, 5],
        [0, 10],
        [6, 5],
      ],
      speed: 3,
      loop: true,
    },
    weapon: 'e_flak',
    fireRate: 0.55,
    mesh: 'turret',
    color: '#e67e22',
    drops: [
      { kind: 'credit', chance: 0.4 },
      { kind: 'xp', chance: 0.1 },
    ],
  },
  {
    // Ricochet drone: bounces orbs off the side walls, sides stay unsafe.
    id: 'orbweaver',
    name: 'Orbweaver',
    hull: 40,
    speed: 6.5,
    radius: 0.55,
    score: 280,
    credits: [8, 14],
    pattern: { kind: 'sine', amp: 3.5, freq: 1.8, phase: 0 },
    weapon: 'e_bounce',
    fireRate: 0.5,
    mesh: 'drone',
    color: '#ff6bd8',
    drops: [{ kind: 'credit', chance: 0.2 }],
  },
  {
    // Pinwheel: hovers mid-field firing rotating rings of slow orbs.
    id: 'pinwheel',
    name: 'Pinwheel',
    hull: 90,
    speed: 2.8,
    radius: 0.8,
    score: 500,
    credits: [14, 24],
    pattern: { kind: 'orbit', radius: 3, omega: 0.9, phase: 0 },
    weapon: 'e_orb',
    fireRate: 0.9,
    spiral: { arms: 6, spin: 1.6 },
    mesh: 'turret',
    color: '#e879f9',
    drops: [{ kind: 'credit', chance: 0.4 }],
  },
  {
    // Shockwave caster: slow descent, expanding rings to time or weave through.
    id: 'bulwark_ring',
    name: 'Ring Bulwark',
    hull: 120,
    speed: 2.6,
    radius: 0.9,
    score: 480,
    credits: [13, 22],
    pattern: { kind: 'straight' },
    weapon: 'e_shock',
    fireRate: 0.45,
    mesh: 'mech',
    color: '#ff7a3d',
    drops: [{ kind: 'credit', chance: 0.4 }],
  },
  {
    // Sniper frigate: paints a red warning line, then fires a corridor.
    id: 'sniper',
    name: 'Sniper Frigate',
    hull: 85,
    speed: 2.4,
    radius: 0.7,
    score: 550,
    credits: [15, 26],
    pattern: { kind: 'straight' },
    weapon: 'e_laser',
    fireRate: 0.35,
    laser: { warn: 0.8, beam: 1.2 },
    mesh: 'fighter',
    color: '#ff3b3b',
    drops: [
      { kind: 'credit', chance: 0.4 },
      { kind: 'powerup', powerUp: 'ray', chance: 0.1 },
    ],
  },
].map((e) => EnemySchema.parse(e));

export const enemyById = new Map(ENEMIES.map((e) => [e.id, e]));
