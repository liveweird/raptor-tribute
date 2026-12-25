import * as THREE from 'three';
import { createModel, surface } from './model-kit.mjs';

const graphite = surface('Graphite housing', '#26343d', 0.42, 0.48);
const dark = surface('Recessed face', '#101a22', 0.18, 0.64);
const steel = surface('Brushed steel', '#8b9aa3', 0.64, 0.32);
const white = surface('White energy', '#edfaff', 0.08, 0.3, '#ffffff', 2.4);
const gold = surface('Credit gold', '#e7aa32', 0.82, 0.24, '#ffbe3f', 0.38);
const green = surface('Repair green', '#3ddc84', 0.12, 0.38, '#3dff99', 1.8);
const cyan = surface('Shield cyan', '#48dbfb', 0.16, 0.3, '#48dbfb', 1.9);
const yellow = surface('Velocity yellow', '#fbc531', 0.18, 0.34, '#ffd84d', 2.0);
const violet = surface('Data violet', '#a29bfe', 0.14, 0.3, '#b8aaff', 2.0);
const red = surface('Concussion red', '#ff4d4d', 0.18, 0.34, '#ff3d3d', 1.9);
const pink = surface('Prism pink', '#ff3b6b', 0.14, 0.3, '#ff3b6b', 2.1);
const lime = surface('Phase lime', '#c8f542', 0.1, 0.32, '#c8f542', 2.0);
const amber = surface('EMP amber', '#ffd166', 0.18, 0.32, '#ffd166', 2.1);
const electric = surface('Magnet cyan', '#7df9ff', 0.14, 0.28, '#7df9ff', 2.0);
const orange = surface('Hyper orange', '#ff9f43', 0.14, 0.31, '#ff7d24', 2.25);
const magenta = surface('Bounty magenta', '#f06bd8', 0.16, 0.3, '#f06bd8', 2.0);
const ice = surface('Converter ice', '#9fd8ff', 0.34, 0.3, '#9fd8ff', 1.75);
const north = surface('North pole', '#e74c3c', 0.38, 0.38, '#e74c3c', 0.25);
const south = surface('South pole', '#3478d4', 0.38, 0.38, '#3478d4', 0.25);

const box = (x, y, z, px = 0, py = 0, pz = 0) =>
  new THREE.BoxGeometry(x, y, z).translate(px, py, pz);

const cylinder = (top, bottom, height, sides, x = 0, y = 0, z = 0) =>
  new THREE.CylinderGeometry(top, bottom, height, sides).translate(x, y, z);

const torus = (radius, tube, radial, tubular, x = 0, y = 0, z = 0) =>
  new THREE.TorusGeometry(radius, tube, radial, tubular).rotateX(Math.PI / 2).translate(x, y, z);

function addBadgeBase(model, accent, radius = 0.34) {
  model.add(graphite, cylinder(radius * 0.94, radius, 0.12, 10, 0, 0, 0));
  model.add(dark, cylinder(radius * 0.72, radius * 0.72, 0.025, 10, 0, 0.073, 0));
  model.add(accent, torus(radius * 0.79, 0.025, 5, 20, 0, 0.09, 0));
}

function addCornerLights(model, accent, radius = 0.31) {
  for (const angle of [Math.PI / 4, (Math.PI * 3) / 4, (Math.PI * 5) / 4, (Math.PI * 7) / 4]) {
    model.add(
      accent,
      cylinder(0.028, 0.036, 0.035, 6, Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius),
    );
  }
}

function credit() {
  const model = createModel('Credit Token');
  model.add(gold, cylinder(0.25, 0.25, 0.1, 10));
  model.add(dark, cylinder(0.16, 0.16, 0.022, 10, 0, 0.061, 0));
  model.add(gold, torus(0.185, 0.025, 5, 20, 0, 0.083, 0));
  model.plate(
    gold,
    [
      [-0.09, -0.13],
      [0.09, -0.13],
      [0.05, 0.13],
      [-0.05, 0.13],
    ],
    0.09,
    0.024,
    0.008,
  );
  return model.finish();
}

function repair() {
  const model = createModel('Hull Repair Cell');
  model.add(graphite, box(0.46, 0.16, 0.46));
  model.add(steel, box(0.5, 0.055, 0.08, 0, 0.06, 0));
  model.add(steel, box(0.08, 0.055, 0.5, 0, 0.06, 0));
  model.add(green, box(0.3, 0.055, 0.1, 0, 0.118, 0));
  model.add(green, box(0.1, 0.055, 0.3, 0, 0.118, 0));
  addCornerLights(model, green, 0.22);
  return model.finish();
}

function shield() {
  const model = createModel('Shield Cell');
  addBadgeBase(model, cyan, 0.34);
  model.plate(
    steel,
    [
      [0, -0.21],
      [0.17, -0.12],
      [0.14, 0.1],
      [0, 0.22],
      [-0.14, 0.1],
      [-0.17, -0.12],
    ],
    0.105,
    0.045,
    0.012,
  );
  model.plate(
    cyan,
    [
      [0, -0.14],
      [0.1, -0.08],
      [0.08, 0.07],
      [0, 0.15],
      [-0.08, 0.07],
      [-0.1, -0.08],
    ],
    0.158,
    0.02,
    0.006,
  );
  return model.finish();
}

function speed() {
  const model = createModel('Velocity Cell');
  addBadgeBase(model, yellow, 0.34);
  for (const z of [-0.11, 0.09]) {
    model.plate(
      yellow,
      [
        [0, -0.13 + z],
        [0.18, 0.07 + z],
        [0.07, 0.07 + z],
        [0, 0 + z],
        [-0.07, 0.07 + z],
        [-0.18, 0.07 + z],
      ],
      0.108,
      0.034,
      0.006,
    );
  }
  return model.finish();
}

function xp() {
  const model = createModel('Draft Data Crystal');
  model.add(graphite, cylinder(0.22, 0.27, 0.09, 8, 0, -0.06, 0));
  const core = new THREE.OctahedronGeometry(0.26, 0).scale(0.72, 1.25, 0.72).translate(0, 0.14, 0);
  model.add(violet, core);
  for (const side of [-1, 1]) {
    model.add(violet, new THREE.TetrahedronGeometry(0.12, 0).translate(side * 0.17, 0.04, 0.08));
  }
  return model.finish();
}

function powerup() {
  const model = createModel('Universal Power Canister');
  model.add(graphite, cylinder(0.2, 0.2, 0.42, 10));
  model.add(steel, cylinder(0.22, 0.22, 0.06, 10, 0, 0.2, 0));
  model.add(steel, cylinder(0.22, 0.22, 0.06, 10, 0, -0.2, 0));
  model.add(violet, torus(0.205, 0.035, 5, 20, 0, 0.08, 0));
  model.add(white, new THREE.OctahedronGeometry(0.1, 0).translate(0, 0.28, 0));
  return model.finish();
}

function weapon() {
  const model = createModel('Weapon Module');
  model.add(graphite, box(0.5, 0.16, 0.34));
  model.add(steel, box(0.43, 0.05, 0.06, 0, 0.095, 0.1));
  model.add(electric, box(0.32, 0.07, 0.11, -0.04, 0.13, -0.05));
  model.add(
    electric,
    new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8)
      .rotateZ(Math.PI / 2)
      .translate(0.17, 0.12, -0.05),
  );
  model.plate(
    white,
    [
      [-0.18, -0.13],
      [-0.02, -0.13],
      [0.13, 0],
      [-0.02, 0.13],
      [-0.18, 0.13],
      [-0.06, 0],
    ],
    0.145,
    0.02,
    0.005,
  );
  return model.finish();
}

function field() {
  const model = createModel('Aegis Field Core');
  addBadgeBase(model, cyan, 0.37);
  model.add(cyan, torus(0.24, 0.033, 5, 20, 0, 0.13, 0));
  model.add(
    cyan,
    new THREE.TorusGeometry(0.24, 0.033, 5, 20).rotateZ(Math.PI / 2).translate(0, 0.13, 0),
  );
  model.add(white, new THREE.OctahedronGeometry(0.115, 0).translate(0, 0.14, 0));
  return model.finish();
}

function bomb() {
  const model = createModel('Concussion Bomb Core');
  addBadgeBase(model, red, 0.37);
  model.add(graphite, new THREE.DodecahedronGeometry(0.21, 0).translate(0, 0.14, 0));
  model.add(red, torus(0.19, 0.032, 5, 18, 0, 0.14, 0));
  model.add(
    amber,
    new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6).rotateZ(-0.45).translate(0.1, 0.29, -0.08),
  );
  return model.finish();
}

function cloak() {
  const model = createModel('Cloaking Suite Core');
  addBadgeBase(model, violet, 0.37);
  const crescent = new THREE.TorusGeometry(0.19, 0.052, 6, 24, Math.PI * 1.48)
    .rotateX(Math.PI / 2)
    .rotateY(-0.45)
    .translate(0, 0.14, 0);
  model.add(violet, crescent);
  model.add(dark, new THREE.SphereGeometry(0.1, 8, 6).translate(0.04, 0.14, 0.015));
  return model.finish();
}

function ray() {
  const model = createModel('Prism Lance Core');
  addBadgeBase(model, pink, 0.37);
  const crystal = new THREE.OctahedronGeometry(0.2, 0)
    .scale(0.58, 0.62, 1.42)
    .translate(0, 0.14, 0);
  model.add(pink, crystal);
  model.add(white, box(0.045, 0.05, 0.42, 0, 0.23, -0.02));
  return model.finish();
}

function regenShield() {
  const model = createModel('Regenerating Shield Core');
  addBadgeBase(model, cyan, 0.37);
  model.plate(
    steel,
    [
      [0, -0.2],
      [0.17, -0.1],
      [0.13, 0.13],
      [0, 0.23],
      [-0.13, 0.13],
      [-0.17, -0.1],
    ],
    0.107,
    0.042,
    0.01,
  );
  model.add(cyan, torus(0.17, 0.029, 5, 6, 0, 0.166, 0));
  model.plate(
    cyan,
    [
      [-0.035, -0.13],
      [0.035, -0.13],
      [0.035, 0.13],
      [-0.035, 0.13],
    ],
    0.168,
    0.018,
    0.003,
  );
  return model.finish();
}

function phase() {
  const model = createModel('Phase Dash Core');
  addBadgeBase(model, lime, 0.37);
  model.plate(
    lime,
    [
      [0.04, -0.2],
      [0.2, -0.02],
      [0.12, -0.02],
      [0.03, -0.1],
      [0.03, 0.17],
      [-0.03, 0.17],
      [-0.03, -0.1],
      [-0.12, -0.02],
      [-0.2, -0.02],
      [-0.04, -0.2],
    ],
    0.11,
    0.032,
    0.005,
  );
  return model.finish();
}

function emp() {
  const model = createModel('EMP Pulse Core');
  addBadgeBase(model, amber, 0.37);
  model.plate(
    amber,
    [
      [0, -0.23],
      [0.055, -0.07],
      [0.22, -0.05],
      [0.075, 0.035],
      [0.13, 0.2],
      [0, 0.095],
      [-0.13, 0.2],
      [-0.075, 0.035],
      [-0.22, -0.05],
      [-0.055, -0.07],
    ],
    0.11,
    0.036,
    0.006,
  );
  model.add(white, new THREE.OctahedronGeometry(0.07, 0).scale(1, 0.45, 1).translate(0, 0.17, 0));
  return model.finish();
}

function magnet() {
  const model = createModel('Magnet Field Core');
  addBadgeBase(model, electric, 0.37);
  const arc = new THREE.TorusGeometry(0.19, 0.052, 6, 20, Math.PI)
    .rotateX(Math.PI / 2)
    .rotateY(Math.PI)
    .translate(0, 0.14, 0.06);
  model.add(electric, arc);
  model.add(north, box(0.105, 0.08, 0.15, -0.19, 0.14, 0.06));
  model.add(south, box(0.105, 0.08, 0.15, 0.19, 0.14, 0.06));
  return model.finish();
}

function nanobots() {
  const model = createModel('Repair Nanobot Core');
  addBadgeBase(model, green, 0.29);
  model.add(green, box(0.31, 0.05, 0.105, 0, 0.13, 0));
  model.add(green, box(0.105, 0.05, 0.31, 0, 0.13, 0));
  addCornerLights(model, green, 0.22);
  return model.finish();
}

function hyper() {
  const model = createModel('Hyper Core');
  addBadgeBase(model, orange, 0.37);
  model.plate(
    orange,
    [
      [0, -0.23],
      [0.12, -0.04],
      [0.08, 0.17],
      [0, 0.23],
      [-0.08, 0.17],
      [-0.12, -0.04],
    ],
    0.11,
    0.04,
    0.008,
  );
  model.plate(
    white,
    [
      [0, -0.13],
      [0.05, -0.01],
      [0, 0.12],
      [-0.05, -0.01],
    ],
    0.16,
    0.023,
    0.004,
  );
  return model.finish();
}

function bounty() {
  const model = createModel('Bounty Multiplier Core');
  addBadgeBase(model, magenta, 0.37);
  model.add(gold, cylinder(0.18, 0.18, 0.045, 10, 0, 0.13, 0));
  model.add(
    magenta,
    new THREE.OctahedronGeometry(0.11, 0).scale(0.8, 0.75, 0.8).translate(0, 0.23, 0),
  );
  model.plate(
    dark,
    [
      [-0.08, -0.03],
      [0.08, -0.03],
      [0.08, 0.03],
      [-0.08, 0.03],
    ],
    0.188,
    0.012,
    0.003,
  );
  return model.finish();
}

function scrapShield() {
  const model = createModel('Scrap Shield Converter Core');
  addBadgeBase(model, ice, 0.37);
  const shard = new THREE.IcosahedronGeometry(0.17, 0).scale(0.85, 0.62, 1.2).translate(0, 0.14, 0);
  model.add(steel, shard);
  model.add(ice, new THREE.TorusGeometry(0.22, 0.034, 5, 20).rotateZ(0.85).translate(0, 0.14, 0));
  model.add(ice, torus(0.17, 0.025, 5, 18, 0, 0.14, 0));
  return model.finish();
}

export const pickupModels = {
  credit,
  repair,
  shield,
  speed,
  xp,
  powerup,
  weapon,
  powerup_field: field,
  powerup_bomb: bomb,
  powerup_cloak: cloak,
  powerup_ray: ray,
  powerup_regen_shield: regenShield,
  powerup_phase: phase,
  powerup_emp: emp,
  powerup_magnet: magnet,
  powerup_repair: nanobots,
  powerup_hyper: hyper,
  powerup_bounty: bounty,
  powerup_scrap_shield: scrapShield,
};
