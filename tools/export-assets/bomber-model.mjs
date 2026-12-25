import * as THREE from 'three';
import { createModel, surface } from './model-kit.mjs';

export function bomberModel() {
  const { add, plate, loft, finish } = createModel('BM-2 Demolisher');
  const graphite = surface('Graphite structure', '#39454d', 0.38, 0.56);
  const titanium = surface('Brushed titanium bevels', '#777f7e', 0.52, 0.39);
  const ceramic = surface('Sand ceramic armor', '#d2ad79', 0.2, 0.46);
  const orange = surface('Rescue orange', '#da622b', 0.1, 0.43);
  const black = surface('Recessed panels', '#17232b', 0.1, 0.58);
  const glass = surface('Copper canopy', '#b88041', 0.36, 0.24, '#f78728', 0.28);
  const runningLight = surface('Amber engine light', '#ffb34e', 0.07, 0.44, '#ff751a', 1.65);

  function mirroredPlate(material, side, points, y, depth, bevel) {
    plate(
      material,
      points.map(([x, z]) => [x * side, z]),
      y,
      depth,
      bevel,
    );
  }

  loft(graphite, 0, [
    [-1.57, 0.18, 0.1, 0.22],
    [-1.19, 0.37, 0.02, 0.28],
    [-0.48, 0.59, -0.07, 0.34],
    [0.46, 0.64, -0.07, 0.34],
    [0.98, 0.41, 0.01, 0.25],
  ]);
  loft(ceramic, 0, [
    [-1.53, 0.17, 0.16, 0.225],
    [-1.13, 0.36, 0.21, 0.31],
    [-0.5, 0.53, 0.25, 0.38],
    [-0.2, 0.51, 0.26, 0.36],
  ]);
  loft(black, 0, [
    [-1.11, 0.105, 0.307, 0.328],
    [-0.76, 0.22, 0.32, 0.447],
    [-0.46, 0.24, 0.34, 0.462],
    [-0.33, 0.18, 0.35, 0.391],
  ]);
  loft(glass, 0, [
    [-1.01, 0.074, 0.322, 0.352],
    [-0.73, 0.154, 0.393, 0.453],
    [-0.5, 0.165, 0.412, 0.47],
    [-0.4, 0.124, 0.397, 0.432],
  ]);
  plate(
    black,
    [
      [-0.31, -0.15],
      [0.31, -0.15],
      [0.36, 0.45],
      [0.24, 0.72],
      [-0.24, 0.72],
      [-0.36, 0.45],
    ],
    0.337,
    0.024,
  );
  for (let index = 0; index < 3; index++) {
    const z = -0.06 + index * 0.22;
    plate(
      index === 0 ? orange : titanium,
      [
        [-0.25, z],
        [0.25, z],
        [0.23, z + 0.095],
        [-0.23, z + 0.095],
      ],
      0.375,
      0.027,
    );
  }

  for (const side of [-1, 1]) {
    mirroredPlate(
      titanium,
      side,
      [
        [0.38, -0.37],
        [0.76, -0.4],
        [1.32, 0.1],
        [1.39, 0.38],
        [1.14, 0.64],
        [0.47, 0.58],
      ],
      0.09,
      0.09,
      0.036,
    );
    mirroredPlate(
      ceramic,
      side,
      [
        [0.88, -0.17],
        [1.27, 0.13],
        [1.31, 0.34],
        [1.09, 0.56],
        [0.92, 0.52],
      ],
      0.17,
      0.047,
      0.021,
    );
    mirroredPlate(
      orange,
      side,
      [
        [1.14, 0.1],
        [1.29, 0.2],
        [1.31, 0.32],
        [1.17, 0.44],
      ],
      0.219,
      0.009,
      0.003,
    );
    mirroredPlate(
      black,
      side,
      [
        [1.02, 0.32],
        [1.11, 0.36],
        [1.08, 0.47],
        [0.99, 0.43],
      ],
      0.223,
      0.008,
      0.003,
    );

    loft(graphite, side * 0.69, [
      [-0.43, 0.15, 0.1, 0.26],
      [-0.19, 0.24, -0.025, 0.36],
      [0.74, 0.25, -0.035, 0.36],
      [1.09, 0.196, 0.015, 0.31],
    ]);
    loft(ceramic, side * 0.69, [
      [-0.35, 0.124, 0.23, 0.27],
      [-0.12, 0.214, 0.29, 0.405],
      [0.2, 0.209, 0.3, 0.402],
      [0.28, 0.185, 0.28, 0.364],
    ]);
    loft(titanium, side * 0.69, [
      [0.36, 0.22, 0.25, 0.351],
      [0.65, 0.22, 0.25, 0.351],
      [0.76, 0.2, 0.23, 0.324],
    ]);
    for (let index = 0; index < 3; index++) {
      const z = 0.39 + index * 0.085;
      mirroredPlate(
        black,
        side,
        [
          [0.56, z],
          [0.83, z],
          [0.83, z + 0.027],
          [0.56, z + 0.027],
        ],
        0.353,
        0.005,
        0.002,
      );
    }
    const nozzle = new THREE.CylinderGeometry(0.164, 0.188, 0.15, 8, 1, true);
    add(titanium, nozzle.rotateX(Math.PI / 2).translate(side * 0.69, 0.158, 1.095));
    const engine = new THREE.CylinderGeometry(0.107, 0.118, 0.04, 8);
    add(runningLight, engine.rotateX(Math.PI / 2).translate(side * 0.69, 0.158, 1.135));
    mirroredPlate(
      runningLight,
      side,
      [
        [1.25, 0.223],
        [1.29, 0.234],
        [1.28, 0.269],
        [1.24, 0.259],
      ],
      0.232,
      0.007,
      0.001,
    );
  }

  return finish();
}
