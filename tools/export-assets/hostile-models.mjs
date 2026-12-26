import * as THREE from 'three';
import { createModel, surface, tintedSurface } from './model-kit.mjs';

const box = (width, height, depth, x = 0, y = 0, z = 0) =>
  new THREE.BoxGeometry(width, height, depth).translate(x, y, z);

const cylinderZ = (radiusTop, radiusBottom, length, sides, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(radiusTop, radiusBottom, length, sides)
    .rotateX(Math.PI / 2)
    .translate(x, y, z);

const cylinderY = (radiusTop, radiusBottom, length, sides, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(radiusTop, radiusBottom, length, sides).translate(x, y, z);

const sphere = (radius, widthSegments, heightSegments, x = 0, y = 0, z = 0) =>
  new THREE.SphereGeometry(radius, widthSegments, heightSegments).translate(x, y, z);

const torusFlat = (radius, tube, radialSegments, tubularSegments, x = 0, y = 0, z = 0) =>
  new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments)
    .rotateX(Math.PI / 2)
    .translate(x, y, z);

function drone() {
  const model = createModel('Attack drone');
  const frame = surface('Drone graphite frame', '#303942', 0.62, 0.34);
  const armor = tintedSurface('Drone faction armor', '#d86455', 0.43, 0.4);
  const dark = surface('Drone rotor wells', '#111a20', 0.35, 0.58);
  const signal = surface('Drone targeting light', '#ff554f', 0.08, 0.3, '#ff342c', 2.4);

  model.loft(frame, 0, [
    [-0.38, 0.12, 0.04, 0.16],
    [-0.22, 0.28, 0, 0.24],
    [0.2, 0.3, 0, 0.24],
    [0.39, 0.13, 0.05, 0.16],
  ]);
  model.plate(
    armor,
    [
      [-0.21, -0.22],
      [0.21, -0.22],
      [0.24, 0.16],
      [0, 0.3],
      [-0.24, 0.16],
    ],
    0.225,
    0.025,
  );
  for (const side of [-1, 1]) {
    for (const z of [-0.25, 0.25]) {
      const x = side * 0.47;
      const arm = box(0.37, 0.055, 0.09, side * 0.28, 0.095, z * 0.55);
      arm.rotateY(-side * Math.sign(z) * 0.5);
      model.add(frame, arm);
      model.add(dark, cylinderY(0.2, 0.2, 0.045, 12, x, 0.105, z));
      model.add(armor, torusFlat(0.17, 0.027, 5, 12, x, 0.135, z));
    }
  }
  model.add(signal, sphere(0.085, 8, 6, 0, 0.155, -0.39));
  model.add(signal, torusFlat(0.125, 0.022, 5, 12, 0, 0.162, -0.3));
  model.add(signal, box(0.14, 0.032, 0.09, 0, 0.26, -0.1));
  return model.finish();
}

function fighter() {
  const model = createModel('Raider fighter');
  const frame = surface('Fighter graphite frame', '#28343e', 0.62, 0.32);
  const armor = tintedSurface('Fighter faction armor', '#cc5254', 0.48, 0.36);
  const trim = surface('Fighter blade edges', '#758087', 0.68, 0.28);
  const glass = surface('Fighter sensor canopy', '#76d8e2', 0.24, 0.2, '#4ceaff', 1.15);
  const engine = surface('Fighter engine light', '#ffae55', 0.07, 0.34, '#ff6a24', 2.2);

  model.loft(frame, 0, [
    [-0.92, 0.05, 0.04, 0.13],
    [-0.58, 0.2, 0, 0.25],
    [0.1, 0.3, -0.03, 0.29],
    [0.68, 0.2, 0.02, 0.2],
  ]);
  model.plate(
    armor,
    [
      [-0.2, -0.56],
      [0.2, -0.56],
      [0.27, 0.22],
      [0.13, 0.5],
      [-0.13, 0.5],
      [-0.27, 0.22],
    ],
    0.255,
    0.024,
  );
  for (const side of [-1, 1]) {
    const wing = [
      [0.18, -0.38],
      [0.73, -0.08],
      [0.93, 0.44],
      [0.57, 0.34],
      [0.23, 0.08],
    ].map(([x, z]) => [x * side, z]);
    model.plate(trim, wing, 0.04, 0.065, 0.018);
    const panel = [
      [0.27, -0.28],
      [0.66, -0.04],
      [0.8, 0.32],
      [0.57, 0.24],
      [0.29, 0.02],
    ].map(([x, z]) => [x * side, z]);
    model.plate(armor, panel, 0.11, 0.03, 0.012);
    model.add(frame, box(0.07, 0.28, 0.34, side * 0.25, 0.25, 0.45));
    model.add(engine, cylinderZ(0.08, 0.1, 0.05, 8, side * 0.18, 0.12, 0.7));
  }
  model.loft(glass, 0, [
    [-0.49, 0.06, 0.26, 0.3],
    [-0.29, 0.13, 0.28, 0.39],
    [-0.07, 0.11, 0.28, 0.36],
  ]);
  return model.finish();
}

function robot() {
  const model = createModel('Tracked combat robot');
  const chassis = surface('Robot dark chassis', '#2a343b', 0.55, 0.46);
  const armor = tintedSurface('Robot faction armor', '#bc5b51', 0.42, 0.42);
  const steel = surface('Robot mechanisms', '#737e83', 0.72, 0.3);
  const tread = surface('Robot treads', '#11181d', 0.16, 0.82);
  const eye = surface('Robot scanner', '#ff4a42', 0.05, 0.3, '#ff2b21', 2.6);

  model.add(chassis, box(0.58, 0.28, 0.62, 0, 0.22, 0));
  model.plate(
    armor,
    [
      [-0.27, -0.29],
      [0.27, -0.29],
      [0.24, 0.25],
      [0, 0.34],
      [-0.24, 0.25],
    ],
    0.37,
    0.055,
  );
  for (const side of [-1, 1]) {
    model.add(tread, box(0.2, 0.18, 0.77, side * 0.32, 0.08, 0.07));
    for (const z of [-0.18, 0.08, 0.34])
      model.add(steel, cylinderY(0.065, 0.065, 0.205, 8, side * 0.32, 0.08, z));
    model.add(steel, cylinderZ(0.06, 0.085, 0.56, 8, side * 0.4, 0.31, -0.33));
    model.add(armor, box(0.2, 0.22, 0.3, side * 0.39, 0.31, -0.05));
  }
  model.add(chassis, cylinderY(0.21, 0.24, 0.2, 8, 0, 0.51, -0.05));
  model.add(eye, box(0.31, 0.065, 0.045, 0, 0.54, -0.245));
  model.add(eye, box(0.24, 0.022, 0.052, 0, 0.62, -0.15));
  return model.finish();
}

function turret() {
  const model = createModel('Siege turret');
  const base = surface('Turret foundation', '#30383f', 0.66, 0.4);
  const armor = tintedSurface('Turret faction armor', '#a94b4e', 0.52, 0.37);
  const steel = surface('Turret cannon steel', '#6c787e', 0.78, 0.25);
  const recess = surface('Turret vents', '#121a20', 0.2, 0.75);
  const charge = surface('Turret charge light', '#ff6262', 0.04, 0.32, '#ff2c2c', 2.1);

  model.add(base, cylinderY(0.86, 1.08, 0.16, 8, 0, 0.06, 0));
  model.add(armor, cylinderY(0.65, 0.88, 0.38, 8, 0, 0.28, 0));
  model.add(recess, torusFlat(0.72, 0.06, 6, 8, 0, 0.47, 0));
  model.add(base, cylinderY(0.47, 0.47, 0.14, 10, 0, 0.53, -0.04));
  model.add(armor, box(0.55, 0.35, 0.52, 0, 0.58, -0.19));
  model.add(steel, cylinderZ(0.12, 0.16, 1.13, 8, 0, 0.62, -0.78));
  model.add(charge, cylinderZ(0.19, 0.19, 0.14, 8, 0, 0.62, -1.38));
  model.add(charge, sphere(0.13, 8, 6, 0, 0.6, 0.2));
  for (const side of [-1, 1]) model.add(recess, box(0.13, 0.04, 0.45, side * 0.44, 0.49, 0.04));
  return model.finish();
}

function mech() {
  const model = createModel('Assault mech');
  const skeleton = surface('Mech exposed skeleton', '#303a42', 0.74, 0.3);
  const armor = tintedSurface('Mech faction armor', '#b9514f', 0.48, 0.38);
  const steel = surface('Mech weapon steel', '#78848a', 0.76, 0.26);
  const recess = surface('Mech vents', '#121a20', 0.15, 0.72);
  const eye = surface('Mech cockpit eye', '#ff5147', 0.05, 0.27, '#ff2a22', 2.4);

  model.loft(skeleton, 0, [
    [-0.57, 0.25, 0.08, 0.33],
    [-0.33, 0.49, 0.02, 0.55],
    [0.34, 0.48, 0.03, 0.56],
    [0.59, 0.34, 0.06, 0.4],
  ]);
  model.plate(
    armor,
    [
      [-0.4, -0.35],
      [0.4, -0.35],
      [0.43, 0.27],
      [0.25, 0.48],
      [-0.25, 0.48],
      [-0.43, 0.27],
    ],
    0.54,
    0.045,
  );
  model.add(recess, box(0.35, 0.04, 0.22, 0, 0.595, 0.18));
  model.add(eye, box(0.31, 0.075, 0.055, 0, 0.58, -0.48));
  for (const side of [-1, 1]) {
    model.add(armor, box(0.32, 0.37, 0.6, side * 0.65, 0.36, -0.03));
    model.add(eye, box(0.07, 0.03, 0.23, side * 0.66, 0.55, -0.12));
    model.add(steel, cylinderZ(0.085, 0.115, 0.83, 8, side * 0.65, 0.38, -0.62));
    model.add(skeleton, box(0.24, 0.22, 0.76, side * 0.32, 0.09, 0.57));
    model.add(armor, box(0.32, 0.16, 0.34, side * 0.39, 0.11, 0.85));
  }
  return model.finish();
}

function hangar() {
  const model = createModel('Forward launch hangar');
  const structure = surface('Hangar structure', '#354049', 0.68, 0.36);
  const armor = tintedSurface('Hangar faction armor', '#a84d4f', 0.5, 0.4);
  const recess = surface('Hangar launch bay', '#0b1218', 0.12, 0.84);
  const machinery = surface('Hangar machinery', '#768188', 0.72, 0.3);
  const runway = surface('Hangar runway lights', '#ffd166', 0.06, 0.38, '#ffad24', 1.9);

  model.loft(structure, 0, [
    [-0.57, 0.52, -0.03, 0.32],
    [-0.43, 0.67, -0.03, 0.48],
    [0.43, 0.67, -0.03, 0.48],
    [0.57, 0.52, -0.03, 0.34],
  ]);
  model.plate(
    armor,
    [
      [-0.62, -0.38],
      [-0.38, -0.52],
      [0.38, -0.52],
      [0.62, -0.38],
      [0.58, 0.4],
      [0.38, 0.5],
      [-0.38, 0.5],
      [-0.58, 0.4],
    ],
    0.48,
    0.045,
  );
  model.plate(
    recess,
    [
      [-0.37, -0.55],
      [0.37, -0.55],
      [0.31, 0.2],
      [-0.31, 0.2],
    ],
    0.525,
    0.025,
    0.004,
  );
  model.plate(
    machinery,
    [
      [-0.25, -0.48],
      [0.25, -0.48],
      [0.22, 0.11],
      [-0.22, 0.11],
    ],
    0.557,
    0.014,
    0.003,
  );
  for (const side of [-1, 1]) {
    model.add(runway, box(0.04, 0.02, 0.55, side * 0.25, 0.59, -0.2));
    model.add(structure, box(0.15, 0.17, 0.7, side * 0.55, 0.5, 0));
  }
  model.add(runway, box(1.16, 0.06, 0.08, 0, 0.46, 0.47));
  return model.finish();
}

function carrier() {
  const model = createModel('Fleet carrier');
  const structure = surface('Carrier graphite frame', '#29343c', 0.68, 0.35);
  const armor = tintedSurface('Carrier faction armor', '#a84850', 0.48, 0.4);
  const trim = surface('Carrier edge armor', '#727d83', 0.7, 0.3);
  const recess = surface('Carrier flight deck', '#101820', 0.2, 0.72);
  const signal = surface('Carrier warning lights', '#ff5369', 0.05, 0.34, '#ff294c', 2.1);
  const engine = surface('Carrier engine light', '#ffab53', 0.04, 0.35, '#ff6c24', 2.2);

  model.loft(structure, 0, [
    [-2.25, 0.18, -0.1, 0.2],
    [-1.52, 0.9, -0.18, 0.43],
    [0.95, 1.62, -0.2, 0.48],
    [1.32, 1.3, -0.13, 0.4],
  ]);
  model.plate(
    armor,
    [
      [-0.72, -1.42],
      [0.72, -1.42],
      [1.35, -0.63],
      [1.46, 0.91],
      [1.05, 1.16],
      [-1.05, 1.16],
      [-1.46, 0.91],
      [-1.35, -0.63],
    ],
    0.46,
    0.075,
  );
  model.plate(
    recess,
    [
      [-0.5, -1.12],
      [0.5, -1.12],
      [0.69, -0.53],
      [0.58, 0.92],
      [-0.58, 0.92],
      [-0.69, -0.53],
    ],
    0.55,
    0.035,
  );
  model.loft(structure, 0, [
    [-0.58, 0.38, 0.42, 0.78],
    [-0.18, 0.48, 0.39, 1.14],
    [0.48, 0.44, 0.4, 1.22],
    [0.75, 0.3, 0.38, 0.86],
  ]);
  model.plate(
    armor,
    [
      [-0.36, -0.4],
      [0.36, -0.4],
      [0.38, 0.42],
      [0.24, 0.61],
      [-0.24, 0.61],
      [-0.38, 0.42],
    ],
    1.13,
    0.05,
  );
  model.add(recess, box(0.35, 0.22, 0.06, 0, 0.93, -0.53));
  model.add(structure, box(0.74, 0.22, 0.8, 0, -0.34, 0.25));
  for (const side of [-1, 1]) {
    const wing = [
      [1.22, -0.96],
      [2.28, -0.52],
      [2.43, 0.66],
      [2.02, 1.06],
      [1.35, 0.75],
    ].map(([x, z]) => [side * x, z]);
    model.plate(trim, wing, 0.03, 0.19, 0.045);
    const panel = [
      [1.37, -0.72],
      [2.07, -0.36],
      [2.17, 0.5],
      [1.92, 0.79],
      [1.45, 0.58],
    ].map(([x, z]) => [side * x, z]);
    model.plate(armor, panel, 0.22, 0.07, 0.025);
    model.loft(structure, side * 1.72, [
      [-0.71, 0.3, -0.08, 0.3],
      [-0.38, 0.47, -0.1, 0.38],
      [0.87, 0.48, -0.1, 0.38],
      [1.2, 0.34, -0.05, 0.29],
    ]);
    model.add(engine, cylinderZ(0.2, 0.24, 0.08, 10, side * 1.72, 0.13, 1.23));
    model.add(signal, box(0.09, 0.025, 0.7, side * 1.13, 0.565, -0.25));
  }
  for (const x of [-0.52, 0, 0.52])
    model.add(engine, cylinderZ(0.14, 0.17, 0.08, 10, x, 0.11, 1.34));
  return model.finish();
}

function queen() {
  const model = createModel('Spore queen');
  const carapace = tintedSurface('Queen faction carapace', '#8f495b', 0.18, 0.56);
  const shell = surface('Queen dark shell', '#322a38', 0.18, 0.67);
  const bone = surface('Queen crown spines', '#c4a27c', 0.06, 0.72);
  const membrane = surface('Queen membranes', '#6d354f', 0.1, 0.62, '#9d315d', 0.22);
  const maw = surface('Queen toxic maw', '#d9ff72', 0.03, 0.4, '#aaff33', 2.8);

  const body = sphere(0.95, 12, 8, 0, 0.24, 0);
  body.scale(1.17, 0.78, 1.02);
  model.add(shell, body);
  model.plate(
    carapace,
    [
      [-0.67, -0.67],
      [0, -0.92],
      [0.67, -0.67],
      [0.74, 0.33],
      [0.4, 0.75],
      [0, 0.88],
      [-0.4, 0.75],
      [-0.74, 0.33],
    ],
    0.83,
    0.045,
  );
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * 1.03;
    const z = Math.sin(angle) * 1.03;
    const spike = new THREE.ConeGeometry(0.105, 0.74, 6)
      .rotateZ(-Math.cos(angle) * 1.18)
      .rotateX(Math.sin(angle) * 1.18)
      .translate(x, 0.28, z);
    model.add(bone, spike);
    model.add(membrane, sphere(0.14, 7, 5, x * 0.72, 0.5, z * 0.72));
  }
  model.add(maw, torusFlat(0.27, 0.08, 6, 12, 0, 0.49, -0.91));
  model.add(maw, sphere(0.15, 8, 6, 0, 0.53, -0.98));
  for (const side of [-1, 1]) {
    model.add(maw, sphere(0.095, 8, 6, side * 0.34, 0.89, -0.43));
  }
  return model.finish();
}

function obelisk() {
  const model = createModel('Siege obelisk');
  const stone = tintedSurface('Obelisk faction stone', '#665477', 0.52, 0.4);
  const edge = surface('Obelisk metal edges', '#323443', 0.72, 0.3);
  const recess = surface('Obelisk recessed facets', '#171824', 0.2, 0.7);
  const energy = surface('Obelisk energy seam', '#cbb4ff', 0.05, 0.25, '#9c6cff', 2.65);

  model.add(edge, cylinderY(0.9, 1.25, 0.34, 4, 0, -0.84, 0).rotateY(Math.PI / 4));
  model.add(stone, cylinderY(0.7, 1.06, 0.38, 4, 0, -0.48, 0).rotateY(Math.PI / 4));
  model.add(stone, cylinderY(0.32, 0.84, 2.39, 4, 0, 0.75, 0).rotateY(Math.PI / 4));
  model.add(recess, cylinderY(0.5, 0.53, 0.22, 4, 0, 1.09, 0).rotateY(Math.PI / 4));
  model.add(energy, cylinderY(0.57, 0.57, 0.055, 4, 0, 1.19, 0).rotateY(Math.PI / 4));
  model.add(edge, cylinderY(0.26, 0.36, 0.14, 4, 0, 1.9, 0).rotateY(Math.PI / 4));
  model.add(energy, sphere(0.18, 8, 6, 0, 1.98, 0));
  for (let quarter = 0; quarter < 4; quarter++) {
    const yaw = (quarter * Math.PI) / 2;
    const seam = new THREE.BoxGeometry(0.065, 1.42, 0.065)
      .rotateX(0.15)
      .translate(0, 0.54, -0.48)
      .rotateY(yaw);
    model.add(energy, seam);
    model.add(energy, box(0.47, 0.045, 0.054, 0, -0.63, -0.68).rotateY(yaw));
  }
  return model.finish();
}

function rock() {
  const model = createModel('Iron asteroid');
  const stone = tintedSurface('Asteroid stone', '#625a54', 0.05, 0.93, 0.08);
  const fracture = surface('Asteroid fractures', '#2a2827', 0.02, 1);
  const mineral = surface('Asteroid mineral', '#a87945', 0.52, 0.43, '#7b401f', 0.16);
  stone.flatShading = true;
  stone.needsUpdate = true;

  const body = new THREE.IcosahedronGeometry(0.78, 1);
  const position = body.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const scale = 0.89 + 0.11 * Math.sin(x * 13 + y * 9 + z * 17);
    position.setXYZ(i, x * scale * 1.08, y * scale * 0.72, z * scale * 0.96);
  }
  body.scale(1.45, 1.85, 1.6);
  body.computeVertexNormals();
  model.add(stone, body);
  model.add(fracture, box(0.07, 0.035, 1.05, -0.26, 1.02, -0.03).rotateY(-0.45));
  model.add(fracture, box(0.055, 0.03, 0.68, 0.24, 1.03, 0.2).rotateY(0.72));
  model.add(mineral, sphere(0.18, 7, 5, 0.44, 1, -0.4));
  model.add(mineral, sphere(0.13, 7, 5, -0.5, 0.93, 0.34));
  return fitRock(model.finish());
}

/** Match the swept radius of the tumbling model to its circular collider. */
function fitRock(group) {
  let radius = 0;
  const point = new THREE.Vector3();
  for (const mesh of group.children) {
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      radius = Math.max(radius, point.fromBufferAttribute(positions, i).length());
    }
  }
  for (const mesh of group.children) mesh.geometry.scale(1 / radius, 1 / radius, 1 / radius);
  return group;
}

function crag(width, height, length, phase, detail = 1) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const z = positions.getZ(i);
    const offset = 0.9 + 0.11 * Math.sin(x * 13 + y * 7 - z * 9 + phase);
    positions.setXYZ(i, width * x * offset, height * y * offset, length * z * offset);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function rockShard() {
  const model = createModel('Silicate shard');
  const matrix = tintedSurface('Blue silicate matrix', '#48636b', 0.32, 0.74, 0.12);
  const quartz = surface('Weathered quartz planes', '#a8d1d1', 0.35, 0.29, '#3a676a', 0.22);
  const glass = surface('Sharp obsidian edges', '#2a414b', 0.58, 0.47, '#101e20', 0.14);
  model.add(matrix, crag(0.7, 0.58, 1, 0.4).rotateY(0.3));
  model.add(quartz, crag(0.25, 0.35, 0.61, 2, 0).rotateY(-0.2).translate(0.09, 0.42, 0.06));
  model.add(glass, crag(0.25, 0.25, 0.69, 3, 0).rotateY(0.5).translate(-0.33, 0.03, -0.02));
  model.add(quartz, crag(0.16, 0.2, 0.38, 4, 0).rotateY(0.8).translate(0.39, 0.18, 0.24));
  return fitRock(model.finish());
}

function rockBoulder() {
  const model = createModel('Fractured planetesimal');
  const crust = tintedSurface('Weathered umber crust', '#817467', 0.05, 0.94, 0.08);
  const darkCrust = surface('Iron-rich lower crust', '#51413b', 0.15, 0.9);
  const strata = surface('Exposed ochre strata', '#bf8854', 0.18, 0.78);
  const crystals = surface('Pale ore inclusions', '#ddbc96', 0.48, 0.54, '#805132', 0.25);
  model.add(crust, crag(0.7, 0.74, 0.98, 1.7, 2).rotateY(-0.44).translate(-0.32, 0.05, -0.03));
  model.add(darkCrust, crag(0.64, 0.62, 0.81, 5.1, 1).rotateY(0.32).translate(0.35, -0.13, 0.14));
  model.add(strata, crag(0.21, 0.49, 0.64, 0.8, 1).rotateY(-0.7).translate(0.19, 0.25, 0.14));
  for (const [x, y, z] of [
    [-0.18, 0.6, 0.18],
    [0.09, 0.49, -0.38],
    [0.58, 0.26, 0.48],
  ]) {
    model.add(crystals, crag(0.14, 0.14, 0.19, x + z, 0).translate(x, y, z));
  }
  return fitRock(model.finish());
}

function crate() {
  const model = createModel('Armored salvage crate');
  const body = surface('Crate composite body', '#46515a', 0.3, 0.68);
  const frame = surface('Crate reinforced frame', '#82878a', 0.62, 0.37);
  const panel = tintedSurface('Crate faction panel', '#ad584e', 0.35, 0.48);
  const recess = surface('Crate recessed panels', '#172029', 0.12, 0.78);
  const latch = surface('Crate latch lights', '#ffd166', 0.05, 0.34, '#ffac22', 1.8);

  model.add(body, box(0.92, 0.72, 0.92, 0, 0, 0));
  for (const y of [-0.37, 0.37]) model.add(frame, box(1.05, 0.09, 1.05, 0, y, 0));
  for (const side of [-1, 1]) {
    model.add(frame, box(0.09, 0.82, 0.09, side * 0.48, 0, -0.48));
    model.add(frame, box(0.09, 0.82, 0.09, side * 0.48, 0, 0.48));
  }
  model.plate(
    recess,
    [
      [-0.34, -0.4],
      [0.34, -0.4],
      [0.4, 0.34],
      [-0.4, 0.34],
    ],
    0.38,
    0.025,
    0.005,
  );
  model.plate(
    panel,
    [
      [-0.25, -0.29],
      [0.25, -0.29],
      [0.3, 0.23],
      [-0.3, 0.23],
    ],
    0.414,
    0.018,
    0.005,
  );
  model.add(latch, box(0.19, 0.045, 0.08, 0, 0.447, -0.31));
  return model.finish();
}

export const hostileModels = {
  drone,
  fighter,
  robot,
  turret,
  mech,
  carrier,
  hangar,
  crate,
  queen,
  obelisk,
  rock,
  rock_shard: rockShard,
  rock_boulder: rockBoulder,
};
