import * as THREE from 'three';
import { createModel, surface } from './model-kit.mjs';

const zCylinder = (radiusTop, radiusBottom, length, sides, x, y, z) =>
  new THREE.CylinderGeometry(radiusTop, radiusBottom, length, sides)
    .rotateX(Math.PI / 2)
    .translate(x, y, z);

const box = (width, height, length, x, y, z, yaw = 0) =>
  new THREE.BoxGeometry(width, height, length).rotateY(yaw).translate(x, y, z);

const finishAtBaseline = (model, x, y, z) => {
  const group = model.finish();
  group.traverse((part) => {
    if (part instanceof THREE.Mesh) part.geometry.scale(x, y, z);
  });
  return group;
};

const allrounder = () => {
  const model = createModel('AR-1 Allrounder');
  const frame = surface('AR graphite frame', '#263943', 0.62, 0.35);
  const armor = surface('AR blue ceramic armor', '#75a9ba', 0.28, 0.42);
  const edge = surface('AR titanium edges', '#a8bbc0', 0.66, 0.3);
  const inset = surface('AR recessed panels', '#152832', 0.28, 0.58);
  const canopy = surface('AR emerald canopy', '#43ba95', 0.32, 0.24, '#49ffc6', 0.45);
  const shield = surface('AR shield nodes', '#88eec5', 0.12, 0.3, '#4dffb8', 1.7);
  const engine = surface('AR amber engines', '#ffc069', 0.12, 0.38, '#ff811f', 1.8);

  model.loft(frame, 0, [
    [-1.12, 0.09, 0.04, 0.13],
    [-0.86, 0.31, -0.02, 0.27],
    [-0.27, 0.47, -0.06, 0.34],
    [0.58, 0.45, -0.04, 0.29],
    [0.88, 0.26, 0.01, 0.2],
  ]);
  model.loft(armor, 0, [
    [-1.08, 0.07, 0.12, 0.145],
    [-0.82, 0.27, 0.21, 0.32],
    [-0.3, 0.4, 0.26, 0.39],
    [0.22, 0.38, 0.25, 0.37],
  ]);
  model.loft(inset, 0, [
    [-0.77, 0.075, 0.315, 0.34],
    [-0.5, 0.19, 0.35, 0.44],
    [-0.24, 0.2, 0.36, 0.45],
    [-0.08, 0.13, 0.34, 0.4],
  ]);
  model.loft(canopy, 0, [
    [-0.7, 0.055, 0.34, 0.36],
    [-0.48, 0.135, 0.41, 0.465],
    [-0.28, 0.14, 0.42, 0.475],
    [-0.14, 0.085, 0.39, 0.43],
  ]);

  for (const side of [-1, 1]) {
    model.plate(
      edge,
      [
        [side * 0.28, -0.62],
        [side * 0.59, -0.5],
        [side * 1.13, 0.05],
        [side * 1.08, 0.36],
        [side * 0.48, 0.53],
      ],
      0.08,
      0.075,
      0.025,
    );
    model.plate(
      armor,
      [
        [side * 0.48, -0.38],
        [side * 0.66, -0.31],
        [side * 1.04, 0.08],
        [side * 1.0, 0.29],
        [side * 0.52, 0.43],
      ],
      0.16,
      0.04,
      0.015,
    );
    model.add(
      shield,
      new THREE.SphereGeometry(0.13, 8, 5).scale(1, 0.5, 1).translate(side * 0.62, 0.24, 0.18),
    );
    model.add(edge, zCylinder(0.13, 0.16, 0.2, 8, side * 0.39, 0.12, 0.79));
    model.add(engine, zCylinder(0.09, 0.1, 0.035, 8, side * 0.39, 0.12, 0.9));
    model.plate(
      shield,
      [
        [side * 0.98, 0.08],
        [side * 1.05, 0.12],
        [side * 1.03, 0.2],
        [side * 0.97, 0.18],
      ],
      0.22,
      0.008,
      0.002,
    );
  }
  return finishAtBaseline(model, 0.9, 1, 1.02);
};

const engineering = () => {
  const model = createModel('EN-4 Surveyor');
  const frame = surface('EN iron frame', '#3b4545', 0.62, 0.48);
  const armor = surface('EN amber armor', '#c69349', 0.3, 0.52);
  const edge = surface('EN worn steel', '#93958b', 0.67, 0.42);
  const inset = surface('EN machinery recesses', '#1d2929', 0.24, 0.66);
  const glass = surface('EN survey canopy', '#d58a32', 0.3, 0.3, '#ffad3d', 0.38);
  const utility = surface('EN hazard markings', '#efc24e', 0.14, 0.44, '#ffad27', 0.18);
  const engine = surface('EN mining engines', '#ffb55c', 0.12, 0.4, '#ff781f', 1.9);

  model.loft(frame, 0, [
    [-1.15, 0.08, 0.05, 0.17],
    [-0.87, 0.32, -0.07, 0.32],
    [0.55, 0.45, -0.1, 0.4],
    [0.98, 0.34, -0.02, 0.29],
  ]);
  model.loft(edge, 0, [
    [-1.4, 0.035, 0.09, 0.14],
    [-1.12, 0.11, 0.04, 0.21],
    [-0.88, 0.16, 0.03, 0.23],
  ]);
  model.loft(armor, 0, [
    [-0.81, 0.28, 0.23, 0.34],
    [-0.45, 0.39, 0.29, 0.44],
    [0.18, 0.4, 0.31, 0.47],
    [0.38, 0.33, 0.29, 0.41],
  ]);
  model.loft(glass, 0, [
    [-0.72, 0.08, 0.37, 0.4],
    [-0.47, 0.18, 0.42, 0.505],
    [-0.22, 0.17, 0.44, 0.51],
    [-0.07, 0.1, 0.41, 0.46],
  ]);

  for (const side of [-1, 1]) {
    model.loft(frame, side * 0.68, [
      [-0.63, 0.14, 0.03, 0.26],
      [-0.42, 0.24, -0.06, 0.35],
      [0.72, 0.25, -0.07, 0.37],
      [1.01, 0.19, 0, 0.29],
    ]);
    model.loft(armor, side * 0.68, [
      [-0.51, 0.11, 0.23, 0.28],
      [-0.31, 0.2, 0.29, 0.41],
      [0.31, 0.2, 0.31, 0.42],
      [0.47, 0.16, 0.28, 0.36],
    ]);
    model.plate(
      utility,
      [
        [side * 0.49, -0.29],
        [side * 0.88, -0.18],
        [side * 0.88, -0.07],
        [side * 0.5, -0.18],
      ],
      0.415,
      0.012,
      0.003,
    );
    for (let index = 0; index < 3; index++) {
      const z = 0.12 + index * 0.15;
      model.plate(
        inset,
        [
          [side * 0.57, z],
          [side * 0.8, z],
          [side * 0.8, z + 0.045],
          [side * 0.57, z + 0.045],
        ],
        0.42,
        0.008,
        0.002,
      );
    }
    model.add(edge, zCylinder(0.15, 0.19, 0.17, 8, side * 0.68, 0.13, 1.04));
    model.add(engine, zCylinder(0.1, 0.12, 0.035, 8, side * 0.68, 0.13, 1.145));
  }
  model.plate(
    inset,
    [
      [-0.31, 0.12],
      [0.31, 0.12],
      [0.34, 0.67],
      [0.25, 0.82],
      [-0.25, 0.82],
      [-0.34, 0.67],
    ],
    0.43,
    0.025,
  );
  model.add(
    utility,
    new THREE.OctahedronGeometry(0.14, 0).scale(1.25, 0.55, 1.25).translate(0, 0.53, 0.3),
  );
  return finishAtBaseline(model, 0.89, 0.97, 1.02);
};

const interceptor = () => {
  const model = createModel('IN-7 Interceptor');
  const frame = surface('IN carbon frame', '#243542', 0.7, 0.28);
  const armor = surface('IN ice armor', '#8dbed2', 0.45, 0.28);
  const edge = surface('IN silver leading edges', '#c4d7db', 0.75, 0.22);
  const inset = surface('IN stealth panels', '#15242f', 0.36, 0.48);
  const canopy = surface('IN cyan canopy', '#4bb9d2', 0.32, 0.2, '#4eeaff', 0.52);
  const rocket = surface('IN rocket ports', '#77e6ef', 0.12, 0.36, '#52e8ff', 1.25);
  const engine = surface('IN blue engines', '#8ceaff', 0.12, 0.34, '#29bdff', 2.0);

  model.loft(frame, 0, [
    [-1.45, 0.035, 0.04, 0.12],
    [-1.05, 0.19, -0.01, 0.21],
    [-0.25, 0.37, -0.06, 0.3],
    [0.75, 0.31, -0.04, 0.25],
    [1.02, 0.18, 0.01, 0.17],
  ]);
  model.loft(armor, 0, [
    [-1.38, 0.025, 0.1, 0.13],
    [-1.0, 0.15, 0.15, 0.24],
    [-0.35, 0.29, 0.21, 0.34],
    [0.1, 0.26, 0.21, 0.32],
  ]);
  model.loft(inset, 0, [
    [-0.88, 0.055, 0.235, 0.26],
    [-0.61, 0.14, 0.29, 0.39],
    [-0.34, 0.15, 0.31, 0.42],
    [-0.18, 0.09, 0.29, 0.35],
  ]);
  model.loft(canopy, 0, [
    [-0.81, 0.038, 0.26, 0.28],
    [-0.59, 0.1, 0.35, 0.415],
    [-0.37, 0.105, 0.38, 0.44],
    [-0.24, 0.06, 0.34, 0.38],
  ]);

  for (const side of [-1, 1]) {
    model.plate(
      edge,
      [
        [side * 0.2, -0.73],
        [side * 0.5, -0.58],
        [side * 1.15, 0.5],
        [side * 1.07, 0.67],
        [side * 0.36, 0.37],
      ],
      0.055,
      0.055,
      0.016,
    );
    model.plate(
      armor,
      [
        [side * 0.36, -0.5],
        [side * 0.52, -0.42],
        [side * 1.05, 0.48],
        [side * 0.94, 0.52],
        [side * 0.42, 0.25],
      ],
      0.12,
      0.026,
      0.01,
    );
    model.plate(
      inset,
      [
        [side * 0.5, -0.28],
        [side * 0.61, -0.16],
        [side * 0.89, 0.36],
        [side * 0.78, 0.29],
      ],
      0.155,
      0.008,
      0.002,
    );
    model.add(rocket, zCylinder(0.035, 0.045, 0.15, 7, side * 0.95, 0.13, 0.42));
    model.add(engine, zCylinder(0.075, 0.09, 0.035, 8, side * 0.28, 0.09, 1.035));
  }
  model.add(edge, box(0.06, 0.29, 0.48, 0, 0.27, 0.55));
  return finishAtBaseline(model, 0.92, 1.18, 0.8);
};

const prototype = () => {
  const model = createModel('PX-0 Prototype');
  const frame = surface('PX obsidian frame', '#2c3047', 0.68, 0.25);
  const armor = surface('PX pearl armor', '#b5c3dc', 0.52, 0.24);
  const edge = surface('PX violet edges', '#716a9b', 0.52, 0.3);
  const inset = surface('PX lab recesses', '#19192b', 0.34, 0.48);
  const canopy = surface('PX violet canopy', '#a35ac3', 0.3, 0.2, '#df74ff', 0.55);
  const field = surface('PX phase emitters', '#c579e8', 0.12, 0.28, '#e05cff', 1.85);
  const engine = surface('PX ion engines', '#a99aff', 0.12, 0.32, '#7b5cff', 2.0);

  model.loft(frame, 0, [
    [-1.47, 0.025, 0.03, 0.1],
    [-1.05, 0.14, -0.02, 0.2],
    [-0.34, 0.3, -0.06, 0.3],
    [0.78, 0.26, -0.04, 0.25],
    [1.03, 0.13, 0.02, 0.16],
  ]);
  model.loft(armor, 0, [
    [-1.42, 0.018, 0.09, 0.11],
    [-1.02, 0.105, 0.13, 0.22],
    [-0.45, 0.23, 0.2, 0.34],
    [-0.08, 0.21, 0.21, 0.33],
  ]);
  model.loft(inset, 0, [
    [-0.91, 0.045, 0.22, 0.25],
    [-0.65, 0.115, 0.29, 0.39],
    [-0.39, 0.12, 0.31, 0.42],
    [-0.25, 0.07, 0.29, 0.35],
  ]);
  model.loft(canopy, 0, [
    [-0.84, 0.03, 0.25, 0.27],
    [-0.63, 0.08, 0.35, 0.415],
    [-0.43, 0.085, 0.38, 0.44],
    [-0.3, 0.05, 0.34, 0.38],
  ]);

  for (const side of [-1, 1]) {
    model.plate(
      edge,
      [
        [side * 0.18, -0.63],
        [side * 0.37, -0.52],
        [side * 0.72, 0.25],
        [side * 0.62, 0.69],
        [side * 0.31, 0.4],
      ],
      0.06,
      0.052,
      0.015,
    );
    model.plate(
      armor,
      [
        [side * 0.31, -0.42],
        [side * 0.4, -0.36],
        [side * 0.65, 0.26],
        [side * 0.54, 0.54],
        [side * 0.35, 0.32],
      ],
      0.125,
      0.027,
      0.01,
    );
    model.plate(
      field,
      [
        [side * 0.52, 0.03],
        [side * 0.62, 0.16],
        [side * 0.59, 0.27],
        [side * 0.5, 0.15],
      ],
      0.165,
      0.008,
      0.002,
    );
    model.add(engine, zCylinder(0.065, 0.08, 0.035, 8, side * 0.19, 0.08, 1.045));
  }

  const ring = new THREE.TorusGeometry(0.24, 0.026, 5, 18)
    .rotateX(Math.PI / 2)
    .scale(1, 1, 0.72)
    .translate(0, 0.33, 0.28);
  model.add(field, ring);
  model.add(field, zCylinder(0.045, 0.045, 0.48, 7, 0, -0.07, -0.34));
  return finishAtBaseline(model, 1.34, 1.21, 0.94);
};

export const playerModels = { allrounder, engineering, interceptor, prototype };
