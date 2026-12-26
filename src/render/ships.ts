/**
 * Procedural mesh factory — every actor visual is built from primitives,
 * zero binary assets. Models face -Z (up-field) at yaw 0.
 */
import * as THREE from 'three';

export interface ActorVisual {
  group: THREE.Group;
  /** Materials that flare when the entity is hit. */
  flashMats: THREE.MeshStandardMaterial[];
}

const std = (
  color: string,
  opts: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial => {
  const mat = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.35,
    roughness: 0.55,
    emissive: color,
    emissiveIntensity: 0.12,
    ...opts,
  });
  mat.userData.baseEmissive = mat.emissiveIntensity;
  return mat;
};

const glow = (color: string, intensity = 2.2): THREE.MeshStandardMaterial =>
  std(color, { emissive: color, emissiveIntensity: intensity, metalness: 0.1, roughness: 0.4 });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

/** Reusable engine nacelles and hot rear rings for spacecraft silhouettes. */
function addEnginePair(
  g: THREE.Group,
  color: string,
  spacing: number,
  y: number,
  z: number,
  scale = 1,
): void {
  const housing = std('#263442', { metalness: 0.82, roughness: 0.26 });
  const flame = glow(color, 2.8);
  for (const side of [-1, 1]) {
    const nacelle = mesh(
      new THREE.CylinderGeometry(0.1 * scale, 0.15 * scale, 0.42 * scale, 10),
      housing,
      side * spacing,
      y,
      z,
    );
    nacelle.rotation.x = Math.PI / 2;
    const ring = mesh(
      new THREE.TorusGeometry(0.12 * scale, 0.025 * scale, 6, 14),
      flame,
      side * spacing,
      y,
      z + 0.22 * scale,
    );
    const core = mesh(
      new THREE.CircleGeometry(0.085 * scale, 12),
      flame,
      side * spacing,
      y,
      z + 0.225 * scale,
    );
    g.add(nacelle, ring, core);
  }
}

/** Small wingtip cannons make the ship role readable at gameplay distance. */
function addWingtipGuns(
  g: THREE.Group,
  color: string,
  spacing: number,
  z: number,
  scale = 1,
): void {
  const gunmetal = std('#3c4958', { metalness: 0.78, roughness: 0.3 });
  const tipGlow = glow(color, 1.8);
  for (const side of [-1, 1]) {
    const barrel = mesh(
      new THREE.CylinderGeometry(0.035 * scale, 0.05 * scale, 0.65 * scale, 8),
      gunmetal,
      side * spacing,
      0.08,
      z,
    );
    barrel.rotation.x = Math.PI / 2;
    const tip = mesh(
      new THREE.SphereGeometry(0.055 * scale, 8, 6),
      tipGlow,
      side * spacing,
      0.08,
      z - 0.34 * scale,
    );
    g.add(barrel, tip);
  }
}

/** A slim canopy frame adds a cockpit read without a texture asset. */
function addCanopyFrame(g: THREE.Group, x: number, y: number, z: number, scale = 1): void {
  const frame = std('#d7e5ef', { metalness: 0.85, roughness: 0.22 });
  for (const side of [-1, 1]) {
    g.add(
      mesh(
        new THREE.BoxGeometry(0.025 * scale, 0.035 * scale, 0.28 * scale),
        frame,
        x + side * 0.11 * scale,
        y,
        z,
      ),
    );
  }
  g.add(
    mesh(
      new THREE.BoxGeometry(0.24 * scale, 0.035 * scale, 0.025 * scale),
      frame,
      x,
      y,
      z + 0.14 * scale,
    ),
  );
}

/** Layered armor strips break up broad wings and hulls. */
function addArmorPanels(g: THREE.Group, color: string, span: number, z: number): void {
  const panelMat = std(color, { metalness: 0.76, roughness: 0.3 });
  for (const side of [-1, 1]) {
    const panel = mesh(
      new THREE.BoxGeometry(span * 0.32, 0.035, 0.2),
      panelMat,
      side * span * 0.28,
      0.13,
      z,
    );
    panel.rotation.y = side * 0.18;
    g.add(panel);
  }
}

/** Faceted fallback for the asteroid family. */
function rockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const taper = 0.9 + 0.1 * Math.sin(x * 13 + y * 7 - z * 9);
    pos.setXYZ(i, x * taper, y * taper, z * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

const ROCK_GEO = rockGeometry();

export function buildActorVisual(kind: string, color: string): ActorVisual {
  const g = new THREE.Group();
  switch (kind) {
    case 'interceptor': {
      const hull = std(color, { metalness: 0.62, roughness: 0.32 });
      const nose = mesh(new THREE.ConeGeometry(0.3, 1.6, 6), hull, 0, 0.1, -0.35);
      nose.rotation.x = -Math.PI / 2;
      const wing = mesh(new THREE.BoxGeometry(2.15, 0.07, 0.6), hull, 0, 0.05, 0.3);
      const fin = mesh(new THREE.BoxGeometry(0.08, 0.34, 0.5), hull, 0, 0.22, 0.45);
      const spine = mesh(
        new THREE.BoxGeometry(0.18, 0.12, 1.05),
        std('#526273', { metalness: 0.78, roughness: 0.28 }),
        0,
        0.12,
        0.05,
      );
      const cockpit = mesh(
        new THREE.SphereGeometry(0.13, 10, 8),
        glow('#7df9ff', 1.6),
        0,
        0.2,
        -0.25,
      );
      g.add(nose, wing, fin, spine, cockpit);
      addCanopyFrame(g, 0, 0.2, -0.25, 0.9);
      addArmorPanels(g, color, 2.15, 0.3);
      addWingtipGuns(g, '#7df9ff', 1.0, 0.25, 0.85);
      addEnginePair(g, '#ff9d4d', 0.42, 0.06, 0.62, 0.9);
      break;
    }
    case 'striker': {
      // Hornet: slim needle hull, swept canards, twin micro-thrusters —
      // built for speed, armour be damned.
      const hull = std('#d8cfa8', { metalness: 0.6, roughness: 0.3 });
      const needle = mesh(new THREE.ConeGeometry(0.18, 1.9, 5), hull, 0, 0.1, -0.45);
      needle.rotation.x = -Math.PI / 2;
      const wingGeo = new THREE.BoxGeometry(1.5, 0.05, 0.34);
      const wingL = mesh(wingGeo, hull, -0.42, 0.06, 0.28);
      wingL.rotation.y = -0.7;
      const wingR = mesh(wingGeo, hull, 0.42, 0.06, 0.28);
      wingR.rotation.y = 0.7;
      const canopy = mesh(
        new THREE.SphereGeometry(0.1, 10, 8),
        glow('#ffe27a', 1.8),
        0,
        0.18,
        -0.3,
      );
      const spine = mesh(
        new THREE.BoxGeometry(0.1, 0.1, 1.2),
        std('#766f58', { metalness: 0.72, roughness: 0.28 }),
        0,
        0.12,
        0.05,
      );
      g.add(needle, wingL, wingR, spine, canopy);
      addCanopyFrame(g, 0, 0.18, -0.3, 0.75);
      addArmorPanels(g, '#d8cfa8', 1.5, 0.28);
      addWingtipGuns(g, '#ffe27a', 0.72, 0.22, 0.7);
      addEnginePair(g, '#ff7a3d', 0.2, 0.06, 0.66, 0.75);
      break;
    }
    case 'gunship': {
      // Bastion: broad boxy hull, sponson guns, heavy sub-light drives —
      // a flying bunker.
      const hull = std('#8f9aa8', { metalness: 0.7, roughness: 0.45 });
      const body = mesh(new THREE.BoxGeometry(1.1, 0.34, 1.5), hull, 0, 0.12, 0);
      const nose = mesh(new THREE.ConeGeometry(0.3, 0.7, 6), hull, 0, 0.1, -1);
      nose.rotation.x = -Math.PI / 2;
      const sponL = mesh(new THREE.BoxGeometry(0.24, 0.24, 0.9), hull, -0.72, 0.1, -0.1);
      const sponR = sponL.clone();
      sponR.position.x = 0.72;
      const turretL = mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6),
        glow('#9ad0ff', 1.2),
        -0.72,
        0.12,
        -0.6,
      );
      turretL.rotation.x = Math.PI / 2;
      const turretR = turretL.clone();
      turretR.position.x = 0.72;
      const cockpit = mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        glow('#7df9ff', 1.6),
        0,
        0.3,
        -0.45,
      );
      g.add(body, nose, sponL, sponR, turretL, turretR, cockpit);
      addCanopyFrame(g, 0, 0.3, -0.45, 1.05);
      addArmorPanels(g, '#8f9aa8', 1.1, 0.15);
      addWingtipGuns(g, '#9ad0ff', 0.72, -0.6, 1.1);
      addEnginePair(g, '#ff9d4d', 0.35, 0.08, 0.85, 1.15);
      break;
    }
    case 'allrounder': {
      // AR-1: balanced twin-wing wedge with a green venom-cannon nose and
      // shield generator domes on the wing roots.
      const hull = std('#c9d6c0', { metalness: 0.6, roughness: 0.34 });
      const nose = mesh(new THREE.ConeGeometry(0.26, 1.7, 6), hull, 0, 0.1, -0.4);
      nose.rotation.x = -Math.PI / 2;
      const wing = mesh(new THREE.BoxGeometry(2.0, 0.07, 0.55), hull, 0, 0.05, 0.25);
      const domeL = mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        glow('#7cfc00', 1.4),
        -0.55,
        0.16,
        0.25,
      );
      const domeR = domeL.clone();
      domeR.position.x = 0.55;
      const cockpit = mesh(
        new THREE.SphereGeometry(0.12, 10, 8),
        glow('#7cfc00', 1.8),
        0,
        0.2,
        -0.3,
      );
      g.add(nose, wing, domeL, domeR, cockpit);
      addCanopyFrame(g, 0, 0.2, -0.3, 0.9);
      addArmorPanels(g, '#c9d6c0', 2.0, 0.25);
      addWingtipGuns(g, '#7cfc00', 0.95, 0.2, 0.9);
      addEnginePair(g, '#ffb020', 0.4, 0.06, 0.6, 1.0);
      break;
    }
    case 'engineering': {
      // EN-4: bulky surveyor with a drill nose, cargo pods and a big
      // amber mining array on top.
      const hull = std('#d8b98a', { metalness: 0.55, roughness: 0.5 });
      const body = mesh(new THREE.BoxGeometry(0.95, 0.4, 1.6), hull, 0, 0.14, 0);
      const drill = mesh(new THREE.ConeGeometry(0.16, 0.8, 8), std('#5a5348'), 0, 0.12, -1.05);
      drill.rotation.x = -Math.PI / 2;
      const podL = mesh(new THREE.BoxGeometry(0.3, 0.3, 1.1), hull, -0.68, 0.12, 0.1);
      const podR = podL.clone();
      podR.position.x = 0.68;
      const array = mesh(new THREE.OctahedronGeometry(0.2, 0), glow('#ffb020', 2.2), 0, 0.42, -0.2);
      const cockpit = mesh(
        new THREE.SphereGeometry(0.13, 10, 8),
        glow('#ffb020', 1.6),
        0,
        0.32,
        -0.55,
      );
      g.add(body, drill, podL, podR, array, cockpit);
      addCanopyFrame(g, 0, 0.32, -0.55, 0.95);
      addArmorPanels(g, '#d8b98a', 1.35, 0.2);
      addWingtipGuns(g, '#ffb020', 0.68, -0.35, 1.0);
      addEnginePair(g, '#ff9d4d', 0.3, 0.1, 0.9, 1.1);
      break;
    }
    case 'bomber': {
      // BM-2: wide heavy hull with stub wings, an open bomb bay and big
      // rear pods — built to carry mines, not to turn.
      const hull = std('#b08a6e', { metalness: 0.65, roughness: 0.42 });
      const body = mesh(new THREE.BoxGeometry(1.25, 0.42, 1.9), hull, 0, 0.14, 0);
      const nose = mesh(new THREE.ConeGeometry(0.32, 0.8, 6), hull, 0, 0.12, -1.2);
      nose.rotation.x = -Math.PI / 2;
      const stubL = mesh(new THREE.BoxGeometry(0.85, 0.06, 0.5), hull, -0.95, 0.08, 0.35);
      const stubR = stubL.clone();
      stubR.position.x = 0.95;
      const bay = mesh(
        new THREE.BoxGeometry(0.5, 0.14, 0.7),
        std('#2e2620', { metalness: 0.4, roughness: 0.7 }),
        0,
        0.02,
        0.1,
      );
      const podL = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 10), hull, -0.6, 0.14, 0.7);
      podL.rotation.x = Math.PI / 2;
      const podR = podL.clone();
      podR.position.x = 0.6;
      const cockpit = mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        glow('#f6b93b', 1.8),
        0,
        0.34,
        -0.6,
      );
      g.add(body, nose, stubL, stubR, bay, podL, podR, cockpit);
      addCanopyFrame(g, 0, 0.34, -0.6, 1.0);
      addArmorPanels(g, '#b08a6e', 1.25, 0.35);
      addWingtipGuns(g, '#f6b93b', 0.95, 0.3, 0.95);
      addEnginePair(g, '#ff7a3d', 0.6, 0.14, 0.95, 1.2);
      break;
    }
    case 'prototype': {
      // PX-0: sleek lab frame — needle hull, antenna array, sensor ring
      // and a violet seeker tube under the fuselage.
      const hull = std('#a8b8d8', { metalness: 0.7, roughness: 0.28 });
      const needle = mesh(new THREE.ConeGeometry(0.16, 2.0, 5), hull, 0, 0.1, -0.5);
      needle.rotation.x = -Math.PI / 2;
      const wingGeo = new THREE.BoxGeometry(1.3, 0.05, 0.3);
      const wingL = mesh(wingGeo, hull, -0.38, 0.06, 0.3);
      wingL.rotation.y = -0.65;
      const wingR = mesh(wingGeo, hull, 0.38, 0.06, 0.3);
      wingR.rotation.y = 0.65;
      const ring = mesh(
        new THREE.TorusGeometry(0.3, 0.04, 6, 18),
        glow('#e879f9', 2.0),
        0,
        0.12,
        0.1,
      );
      const tube = mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.55, 8),
        glow('#e879f9', 1.8),
        0,
        -0.08,
        -0.2,
      );
      tube.rotation.x = Math.PI / 2;
      const canopy = mesh(
        new THREE.SphereGeometry(0.1, 10, 8),
        glow('#e879f9', 1.8),
        0,
        0.18,
        -0.35,
      );
      g.add(needle, wingL, wingR, ring, tube, canopy);
      addCanopyFrame(g, 0, 0.18, -0.35, 0.75);
      addArmorPanels(g, '#a8b8d8', 1.3, 0.3);
      addWingtipGuns(g, '#e879f9', 0.65, 0.25, 0.7);
      addEnginePair(g, '#c084fc', 0.18, 0.06, 0.68, 0.8);
      break;
    }
    case 'drone': {
      // Attack drone: angular core, four rotor pods, hot sensor eye.
      const hull = std(color, { metalness: 0.55, roughness: 0.35 });
      const core = mesh(new THREE.BoxGeometry(0.4, 0.24, 0.5), hull, 0, 0.1, 0);
      const eye = mesh(new THREE.SphereGeometry(0.09, 8, 6), glow('#ff4d4d', 2.4), 0, 0.12, -0.26);
      g.add(core, eye);
      addArmorPanels(g, color, 0.8, 0);
      const sensorRing = mesh(
        new THREE.TorusGeometry(0.14, 0.025, 6, 16),
        glow('#ff4d4d', 2),
        0,
        0.12,
        -0.26,
      );
      g.add(sensorRing);
      const rotorMat = glow(color, 1.5);
      const rotorGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.045, 14);
      const armGeo = new THREE.BoxGeometry(0.5, 0.05, 0.09);
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        const cx = Math.cos(a) * 0.48;
        const cz = Math.sin(a) * 0.48;
        const arm = mesh(armGeo, hull, cx * 0.55, 0.08, cz * 0.55);
        arm.rotation.y = -a;
        g.add(arm, mesh(rotorGeo, rotorMat, cx, 0.1, cz));
      }
      break;
    }
    case 'fighter': {
      // Enemy fighter: swept wings, twin engines, canopy glow.
      const hull = std(color, { metalness: 0.5, roughness: 0.4 });
      const fus = mesh(new THREE.ConeGeometry(0.24, 1.5, 6), hull, 0, 0.08, -0.1);
      fus.rotation.x = -Math.PI / 2;
      const wingGeo = new THREE.BoxGeometry(0.95, 0.05, 0.42);
      const wingL = mesh(wingGeo, hull, -0.52, 0.05, 0.2);
      wingL.rotation.y = -0.55; // sweep back
      const wingR = mesh(wingGeo, hull, 0.52, 0.05, 0.2);
      wingR.rotation.y = 0.55;
      const finL = mesh(new THREE.BoxGeometry(0.06, 0.28, 0.36), hull, -0.24, 0.2, 0.45);
      const finR = finL.clone();
      finR.position.x = 0.24;
      const canopy = mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        glow('#7df9ff', 1.6),
        0,
        0.18,
        -0.32,
      );
      g.add(fus, wingL, wingR, finL, finR, canopy);
      addCanopyFrame(g, 0, 0.18, -0.32, 0.8);
      addArmorPanels(g, color, 0.95, 0.2);
      addWingtipGuns(g, '#7df9ff', 0.52, 0.18, 0.75);
      addEnginePair(g, '#ff9d4d', 0.16, 0.06, 0.6, 0.8);
      break;
    }
    case 'shield_tender': {
      // Escort projector: a compact blue-white hull built around a large,
      // unmistakable field emitter instead of a forward gun.
      const hull = std('#d9edf5', { metalness: 0.58, roughness: 0.32 });
      const body = mesh(new THREE.BoxGeometry(0.82, 0.28, 1.15), hull, 0, 0.12, 0.05);
      const nose = mesh(new THREE.ConeGeometry(0.24, 0.58, 6), hull, 0, 0.1, -0.78);
      nose.rotation.x = -Math.PI / 2;
      const wing = mesh(new THREE.BoxGeometry(1.75, 0.06, 0.38), hull, 0, 0.05, 0.25);
      const emitter = mesh(
        new THREE.TorusGeometry(0.36, 0.065, 8, 24),
        glow('#67e8f9', 2.8),
        0,
        0.34,
        0.08,
      );
      emitter.rotation.x = Math.PI / 2;
      const core = mesh(new THREE.OctahedronGeometry(0.17, 0), glow('#effcff', 3.1), 0, 0.34, 0.08);
      const vaneMat = std('#7ca9bd', { metalness: 0.7, roughness: 0.25 });
      for (const side of [-1, 1]) {
        const vane = mesh(new THREE.BoxGeometry(0.11, 0.28, 0.55), vaneMat, side * 0.62, 0.2, 0.17);
        vane.rotation.z = side * 0.25;
        g.add(vane);
      }
      g.add(body, nose, wing, emitter, core);
      addEnginePair(g, '#67e8f9', 0.28, 0.07, 0.7, 0.82);
      break;
    }
    case 'pincer': {
      // Pair fighter: two separated crimson blades create the pincer read
      // even when the actor is only a few pixels tall.
      const hull = std('#9f2737', { metalness: 0.68, roughness: 0.28 });
      const spine = mesh(new THREE.BoxGeometry(0.22, 0.16, 1.25), hull, 0, 0.1, 0);
      const cockpit = mesh(
        new THREE.SphereGeometry(0.1, 10, 7),
        glow('#ffd5b5', 2.5),
        0,
        0.2,
        -0.35,
      );
      for (const side of [-1, 1]) {
        const blade = mesh(new THREE.ConeGeometry(0.18, 1.6, 4), hull, side * 0.48, 0.08, -0.15);
        blade.rotation.x = -Math.PI / 2;
        blade.rotation.z = side * 0.13;
        const bridge = mesh(
          new THREE.BoxGeometry(0.5, 0.055, 0.18),
          std('#541e28', { metalness: 0.7, roughness: 0.33 }),
          side * 0.25,
          0.07,
          0.32,
        );
        bridge.rotation.y = side * 0.22;
        g.add(blade, bridge);
      }
      g.add(spine, cockpit);
      addEnginePair(g, '#ff713d', 0.48, 0.07, 0.68, 0.7);
      break;
    }
    case 'debris_tug': {
      // Industrial tug: blunt cabin, four braced grappler arms and a hot
      // tractor core facing down-field.
      const hull = std('#ad9b7c', { metalness: 0.56, roughness: 0.48 });
      const body = mesh(new THREE.BoxGeometry(1.05, 0.48, 1.25), hull, 0, 0.18, 0.05);
      const cabin = mesh(
        new THREE.BoxGeometry(0.54, 0.28, 0.48),
        std('#5f6b6d', { metalness: 0.58, roughness: 0.3 }),
        0,
        0.48,
        -0.22,
      );
      const tractor = mesh(
        new THREE.TorusGeometry(0.28, 0.075, 8, 20),
        glow('#f6c85f', 1.8),
        0,
        0.22,
        -0.69,
      );
      const armMat = std('#4d4840', { metalness: 0.78, roughness: 0.38 });
      for (const side of [-1, 1]) {
        const arm = mesh(new THREE.BoxGeometry(0.18, 0.17, 1.05), armMat, side * 0.72, 0.12, -0.2);
        arm.rotation.y = side * 0.42;
        const claw = mesh(new THREE.ConeGeometry(0.14, 0.42, 4), armMat, side * 0.93, 0.12, -0.68);
        claw.rotation.x = -Math.PI / 2;
        claw.rotation.z = side * 0.35;
        g.add(arm, claw);
      }
      g.add(body, cabin, tractor);
      addArmorPanels(g, '#9a8364', 1.25, 0.32);
      addEnginePair(g, '#ff9d4d', 0.32, 0.12, 0.82, 1.05);
      break;
    }
    case 'turret': {
      // Heavy turret: armored octagonal base + skirt, thick barrel, core.
      const armor = std(color, { metalness: 0.6, roughness: 0.35 });
      const skirt = mesh(
        new THREE.CylinderGeometry(0.95, 1.08, 0.16, 8),
        std('#3d3d46'),
        0,
        0.06,
        0,
      );
      const base = mesh(new THREE.CylinderGeometry(0.68, 0.92, 0.4, 8), armor, 0, 0.26, 0);
      const mantlet = mesh(new THREE.BoxGeometry(0.5, 0.38, 0.4), armor, 0, 0.46, -0.18);
      const barrel = mesh(
        new THREE.CylinderGeometry(0.13, 0.17, 1.0, 8),
        std('#57606f'),
        0,
        0.5,
        -0.78,
      );
      barrel.rotation.x = -Math.PI / 2;
      const muzzle = mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.16, 8),
        glow(color, 1.8),
        0,
        0.5,
        -1.24,
      );
      muzzle.rotation.x = -Math.PI / 2;
      const core = mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(color, 1.8), 0, 0.5, 0.16);
      g.add(skirt, base, mantlet, barrel, muzzle, core);
      break;
    }
    case 'mech': {
      // War mech: broad torso, twin arm cannons, splayed leg pistons.
      const hull = std(color, { metalness: 0.6, roughness: 0.35 });
      const torso = mesh(new THREE.BoxGeometry(0.85, 0.5, 0.9), hull, 0, 0.3, 0);
      const cockpit = mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        glow('#ff4d4d', 2.2),
        0,
        0.5,
        -0.3,
      );
      const podL = mesh(new THREE.BoxGeometry(0.3, 0.34, 0.55), hull, -0.62, 0.34, -0.05);
      const podR = podL.clone();
      podR.position.x = 0.62;
      const cannonL = mesh(
        new THREE.CylinderGeometry(0.09, 0.12, 0.7, 8),
        std('#57606f'),
        -0.62,
        0.34,
        -0.55,
      );
      const cannonR = cannonL.clone();
      cannonR.position.x = 0.62;
      cannonL.rotation.x = cannonR.rotation.x = -Math.PI / 2;
      const legL = mesh(new THREE.BoxGeometry(0.22, 0.22, 0.8), hull, -0.34, 0.1, 0.5);
      legL.rotation.x = 0.5;
      const legR = legL.clone();
      legR.position.x = 0.34;
      g.add(torso, cockpit, podL, podR, cannonL, cannonR, legL, legR);
      break;
    }
    case 'robot': {
      // Combat robot: sensor head, boxy torso, twin arm barrels.
      const hull = std(color, { metalness: 0.5, roughness: 0.4 });
      const torso = mesh(new THREE.BoxGeometry(0.55, 0.4, 0.6), hull, 0, 0.24, 0);
      const head = mesh(new THREE.SphereGeometry(0.2, 10, 8), hull, 0, 0.5, -0.1);
      const eye = mesh(new THREE.SphereGeometry(0.08, 8, 6), glow('#ff4d4d', 2.6), 0, 0.52, -0.28);
      const armL = mesh(
        new THREE.CylinderGeometry(0.07, 0.09, 0.55, 8),
        std('#57606f'),
        -0.38,
        0.26,
        -0.2,
      );
      const armR = armL.clone();
      armR.position.x = 0.38;
      armL.rotation.x = armR.rotation.x = -Math.PI / 2;
      const treadL = mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), hull, -0.24, 0.05, 0.1);
      const treadR = treadL.clone();
      treadR.position.x = 0.24;
      g.add(torso, head, eye, armL, armR, treadL, treadR);
      break;
    }
    case 'hangar': {
      // Destructible fighter bay: armored shell, dark roof, glowing launch door.
      const hull = std(color, { metalness: 0.65, roughness: 0.35 });
      const body = mesh(new THREE.BoxGeometry(1.25, 0.55, 1.0), hull);
      const roof = mesh(new THREE.BoxGeometry(1.0, 0.18, 0.75), std('#354049'), 0, 0.36, 0);
      const door = mesh(
        new THREE.BoxGeometry(0.72, 0.32, 0.08),
        glow('#ffd166', 1.8),
        0,
        0.05,
        -0.54,
      );
      const strip = mesh(new THREE.BoxGeometry(1.3, 0.08, 0.12), glow(color, 1.8), 0, 0.32, 0.45);
      g.add(body, roof, door, strip);
      addArmorPanels(g, color, 1.25, 0.15);
      break;
    }
    case 'carrier': {
      const hull = std(color, { metalness: 0.5, roughness: 0.4 });
      const body = mesh(new THREE.BoxGeometry(3.6, 0.75, 2.1), hull);
      const nose = mesh(new THREE.ConeGeometry(0.9, 1.6, 4), hull, 0, 0, -1.7);
      nose.rotation.x = -Math.PI / 2;
      const podL = mesh(new THREE.BoxGeometry(0.8, 0.5, 1.5), hull, -2.1, 0, 0.2);
      const podR = podL.clone();
      podR.position.x = 2.1;
      const strip = mesh(new THREE.BoxGeometry(3.7, 0.1, 0.24), glow('#ff4d6d', 2.4), 0, 0.42, 0);
      g.add(body, nose, podL, podR, strip);
      addArmorPanels(g, color, 3.6, 0.25);
      addWingtipGuns(g, '#ff4d6d', 1.8, -1.1, 1.35);
      addEnginePair(g, '#ffa54d', 1.1, 0, 1.25, 1.2);
      break;
    }
    case 'orbital_platform': {
      // Exterior orbital defence platform. The central ceramic command
      // spindle remains legible after its two outboard emitters detach.
      const armor = std('#727d89', { metalness: 0.82, roughness: 0.28 });
      const ceramic = std('#d7dde0', { metalness: 0.2, roughness: 0.55 });
      const hub = mesh(new THREE.CylinderGeometry(0.82, 1.05, 0.58, 10), armor, 0, 0.22, 0);
      const command = mesh(new THREE.CylinderGeometry(0.48, 0.7, 1.65, 8), ceramic, 0, 0.4, -0.05);
      command.rotation.x = Math.PI / 2;
      const crown = mesh(
        new THREE.TorusGeometry(0.72, 0.1, 8, 24),
        glow('#8be9ff', 1.8),
        0,
        0.52,
        -0.2,
      );
      crown.rotation.x = Math.PI / 2;
      const lattice = std('#3f4a54', { metalness: 0.86, roughness: 0.3 });
      for (const side of [-1, 1]) {
        const boom = mesh(
          new THREE.BoxGeometry(1.65, 0.16, 0.24),
          lattice,
          side * 1.35,
          0.18,
          0.05,
        );
        const brace = mesh(
          new THREE.BoxGeometry(1.45, 0.12, 0.16),
          lattice,
          side * 1.22,
          0.1,
          0.45,
        );
        brace.rotation.y = side * 0.32;
        const socket = mesh(
          new THREE.TorusGeometry(0.36, 0.1, 7, 18),
          glow('#4bd9ee', 1.7),
          side * 2.18,
          0.19,
          0.05,
        );
        socket.rotation.y = Math.PI / 2;
        g.add(boom, brace, socket);
      }
      const radiatorMat = std('#bbc4ca', { metalness: 0.45, roughness: 0.5 });
      for (const z of [-0.75, 0.72]) {
        g.add(mesh(new THREE.BoxGeometry(2.5, 0.045, 0.46), radiatorMat, 0, 0.05, z));
      }
      g.add(hub, command, crown);
      break;
    }
    case 'grid_emitter': {
      const casing = std('#b9c9d2', { metalness: 0.68, roughness: 0.28 });
      const base = mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.38, 8), casing, 0, 0.12, 0);
      const ring = mesh(new THREE.TorusGeometry(0.48, 0.1, 8, 22), glow('#44ecff', 3), 0, 0.32, 0);
      ring.rotation.x = Math.PI / 2;
      const lens = mesh(
        new THREE.SphereGeometry(0.22, 12, 8),
        glow('#e8fdff', 3.2),
        0,
        0.34,
        -0.12,
      );
      const prongMat = std('#536672', { metalness: 0.84, roughness: 0.24 });
      for (const side of [-1, 1]) {
        const prong = mesh(
          new THREE.BoxGeometry(0.13, 0.22, 0.86),
          prongMat,
          side * 0.36,
          0.25,
          -0.1,
        );
        prong.rotation.y = side * 0.22;
        g.add(prong);
      }
      g.add(base, ring, lens);
      break;
    }
    case 'foundry_ship': {
      // Mobile forge: dense central furnace and open side rails make the
      // two detachable payload bays part of the readable encounter layout.
      const armor = std('#94a3af', { metalness: 0.56, roughness: 0.38 });
      const slag = std('#424d57', { metalness: 0.7, roughness: 0.36 });
      const body = mesh(new THREE.BoxGeometry(2.7, 0.82, 2.35), armor, 0, 0.22, 0.1);
      const prow = mesh(new THREE.ConeGeometry(0.72, 1.4, 6), slag, 0, 0.2, -1.72);
      prow.rotation.x = -Math.PI / 2;
      const furnace = mesh(
        new THREE.CylinderGeometry(0.52, 0.68, 0.68, 10),
        glow('#ff7a2d', 1.65),
        0,
        0.68,
        0.1,
      );
      const chimneyMat = std('#22282f', { metalness: 0.86, roughness: 0.5 });
      for (const side of [-1, 1]) {
        const rail = mesh(new THREE.BoxGeometry(1.45, 0.2, 0.28), slag, side * 1.78, 0.17, 0.14);
        const socket = mesh(
          new THREE.BoxGeometry(0.2, 0.55, 1.3),
          glow(side < 0 ? '#ffc247' : '#ff58be', 1.5),
          side * 2.34,
          0.24,
          0.14,
        );
        const chimney = mesh(
          new THREE.CylinderGeometry(0.16, 0.22, 0.72, 8),
          chimneyMat,
          side * 0.72,
          0.75,
          0.65,
        );
        g.add(rail, socket, chimney);
      }
      const heatStrip = mesh(
        new THREE.BoxGeometry(2.0, 0.08, 0.2),
        glow('#ffb347', 1.65),
        0,
        0.64,
        -0.62,
      );
      g.add(body, prow, furnace, heatStrip);
      addEnginePair(g, '#ff6b2b', 0.76, 0.13, 1.4, 1.45);
      break;
    }
    case 'cluster_bay': {
      // Heavy drum magazine with multiple visible bomblet cells.
      const armor = std('#6b635b', { metalness: 0.7, roughness: 0.46 });
      const drum = mesh(new THREE.CylinderGeometry(0.54, 0.54, 1.05, 10), armor, 0, 0.22, 0);
      drum.rotation.x = Math.PI / 2;
      const cap = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.15, 10), armor, 0, 0.22, -0.57);
      cap.rotation.x = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        g.add(
          mesh(
            new THREE.SphereGeometry(0.1, 8, 6),
            glow('#ffc247', 2.4),
            Math.cos(angle) * 0.32,
            0.22 + Math.sin(angle) * 0.32,
            -0.66,
          ),
        );
      }
      g.add(drum, cap);
      break;
    }
    case 'firework_bay': {
      // Octagonal launch rack and magenta star-core distinguish it from
      // the cluster drum without relying on colour alone.
      const armor = std('#4d4054', { metalness: 0.72, roughness: 0.34 });
      const rack = mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.72, 8), armor, 0, 0.22, 0);
      rack.rotation.x = Math.PI / 2;
      const halo = mesh(
        new THREE.TorusGeometry(0.56, 0.09, 8, 24),
        glow('#ff58be', 2.8),
        0,
        0.22,
        -0.4,
      );
      const core = mesh(
        new THREE.OctahedronGeometry(0.25, 0),
        glow('#fff0fa', 3.1),
        0,
        0.22,
        -0.43,
      );
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const rail = mesh(
          new THREE.BoxGeometry(0.1, 0.1, 0.78),
          armor,
          Math.cos(angle) * 0.43,
          0.22 + Math.sin(angle) * 0.43,
          0,
        );
        rail.rotation.x = Math.PI / 2;
        g.add(rail);
      }
      g.add(rack, halo, core);
      break;
    }
    case 'queen': {
      // Spore matriarch: an egg-sac body ringed by a crown of radiating
      // spines, with a glowing maw facing down-field.
      const hull = std(color, { metalness: 0.25, roughness: 0.55 });
      const body = mesh(new THREE.SphereGeometry(0.95, 12, 10), hull, 0, 0.2, 0);
      body.scale.set(1.15, 0.85, 1);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const spine = mesh(
          new THREE.ConeGeometry(0.11, 0.75, 6),
          hull,
          Math.cos(a) * 1.05,
          0.25,
          Math.sin(a) * 1.05,
        );
        spine.rotation.z = -Math.cos(a) * 1.25;
        spine.rotation.x = Math.sin(a) * 1.25;
        g.add(spine);
      }
      const maw = mesh(new THREE.SphereGeometry(0.34, 10, 8), glow('#e2ff7a', 2.8), 0, 0.2, -0.85);
      g.add(body, maw);
      break;
    }
    case 'obelisk': {
      // Siege monolith: a tall four-sided spire on a stepped base, its
      // glowing seam running down the down-field face.
      const hull = std(color, { metalness: 0.6, roughness: 0.35 });
      const spire = mesh(new THREE.CylinderGeometry(0.25, 0.9, 2.6, 4), hull, 0, 0.5, 0);
      spire.rotation.y = Math.PI / 4;
      const base = mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.4, 4), hull, 0, -0.9, 0);
      base.rotation.y = Math.PI / 4;
      const seam = mesh(
        new THREE.BoxGeometry(0.08, 2.1, 0.08),
        glow('#c8b6ff', 2.6),
        0,
        0.55,
        -0.5,
      );
      g.add(spire, base, seam);
      break;
    }
    case 'rock':
    case 'rock_shard':
    case 'rock_boulder': {
      const shard = kind === 'rock_shard';
      const rock = mesh(
        ROCK_GEO,
        std(color, { flatShading: true, roughness: 0.86, metalness: shard ? 0.36 : 0.07 }),
      );
      if (shard) rock.scale.set(0.7, 0.58, 1);
      if (kind === 'rock_boulder') {
        rock.scale.set(0.74, 0.9, 0.93);
        rock.position.x = -0.18;
        const slab = mesh(ROCK_GEO, std('#ac7955', { flatShading: true, roughness: 0.83 }));
        slab.scale.set(0.49, 0.61, 0.7);
        slab.position.set(0.42, 0.04, 0.07);
        slab.rotation.z = 0.35;
        g.add(slab);
      }
      g.add(rock);
      break;
    }
    case 'crate': {
      const box = mesh(new THREE.BoxGeometry(1.05, 0.85, 1.05), std(color, { roughness: 0.8 }));
      const band = mesh(new THREE.BoxGeometry(1.1, 0.12, 1.1), glow(color, 1.1), 0, 0.18, 0);
      g.add(box, band);
      break;
    }
    case 'pillar': {
      const col = mesh(
        new THREE.CylinderGeometry(0.5, 0.72, 3.2, 6),
        std(color, { flatShading: true }),
      );
      col.position.y = 1.2;
      g.add(col);
      break;
    }
    case 'credit': {
      g.add(mesh(new THREE.IcosahedronGeometry(0.26, 0), glow('#ffc94d', 2.4)));
      break;
    }
    case 'repair': {
      g.add(mesh(new THREE.IcosahedronGeometry(0.26, 0), glow('#6dff8f', 2.4)));
      break;
    }
    case 'shield': {
      // Blue ring around a bright core — reads as a bubble at a glance.
      g.add(mesh(new THREE.TorusGeometry(0.3, 0.07, 8, 20), glow('#48dbfb', 2.2)));
      g.add(mesh(new THREE.IcosahedronGeometry(0.14, 0), glow('#c9f5ff', 2.8)));
      break;
    }
    case 'speed': {
      // Yellow forward chevron — the "go fast" shape.
      const cone = mesh(new THREE.ConeGeometry(0.24, 0.52, 4), glow('#fbc531', 2.4));
      cone.rotation.x = -Math.PI / 2;
      g.add(cone);
      break;
    }
    case 'xp': {
      // Draft-XP cell: a small violet data-crystal.
      g.add(mesh(new THREE.OctahedronGeometry(0.24, 0), glow('#a29bfe', 2.6)));
      break;
    }
    case 'powerup_field': {
      // Aegis: a translucent bubble around a bright force-field core.
      const shell = mesh(
        new THREE.SphereGeometry(0.3, 12, 8),
        std(color, { transparent: true, opacity: 0.28, metalness: 0.1, roughness: 0.25 }),
      );
      const ring = mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 20), glow(color, 2.4));
      ring.rotation.x = Math.PI / 2;
      const core = mesh(new THREE.OctahedronGeometry(0.12, 0), glow('#d9fbff', 2.8));
      g.add(shell, ring, core);
      break;
    }
    case 'powerup_bomb': {
      // Concussion: a heavy spherical shell with a hot fuse.
      const body = mesh(
        new THREE.SphereGeometry(0.25, 12, 8),
        std('#343a45', { metalness: 0.65, roughness: 0.3 }),
      );
      const band = mesh(new THREE.TorusGeometry(0.26, 0.045, 6, 18), glow(color, 2.5));
      band.rotation.x = Math.PI / 2;
      const fuse = mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.22, 6),
        glow('#ffd166', 2.2),
        0,
        0.3,
        0,
      );
      fuse.rotation.z = 0.35;
      g.add(body, band, fuse);
      break;
    }
    case 'powerup_cloak': {
      // Cloaking: an open crescent rather than a solid canister.
      const crescent = mesh(
        new THREE.TorusGeometry(0.28, 0.07, 6, 20, Math.PI * 1.45),
        glow(color, 2.2),
      );
      crescent.rotation.z = -0.4;
      const core = mesh(
        new THREE.SphereGeometry(0.1, 8, 6),
        std('#252238', { metalness: 0.2, roughness: 0.7 }),
        0.08,
        0,
        0,
      );
      g.add(crescent, core);
      break;
    }
    case 'powerup_ray': {
      // Prism Lance: a elongated crystal with a bright barrel-like core.
      const prism = mesh(new THREE.OctahedronGeometry(0.25, 0), glow(color, 2.4));
      prism.scale.set(0.65, 1.25, 0.65);
      const core = mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.55, 6),
        glow('#ffd6e2', 2.2),
        0,
        0.32,
        0,
      );
      g.add(prism, core);
      break;
    }
    case 'powerup_regen_shield': {
      const shell = mesh(
        new THREE.SphereGeometry(0.3, 12, 8),
        std(color, { transparent: true, opacity: 0.3, metalness: 0.1, roughness: 0.25 }),
      );
      const hexRing = mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 6), glow(color, 2.4));
      hexRing.rotation.x = Math.PI / 2;
      g.add(shell, hexRing);
      break;
    }
    case 'powerup_phase': {
      const left = mesh(new THREE.TorusGeometry(0.22, 0.05, 6, 16, Math.PI), glow(color, 2.4));
      const right = mesh(
        new THREE.TorusGeometry(0.22, 0.05, 6, 16, Math.PI),
        glow(color, 2.4),
        0,
        0,
        0,
      );
      right.rotation.z = Math.PI;
      g.add(left, right);
      break;
    }
    case 'powerup_emp': {
      const star = mesh(new THREE.OctahedronGeometry(0.26, 0), glow(color, 2.6));
      star.scale.set(1, 0.4, 1);
      const tip = mesh(new THREE.ConeGeometry(0.1, 0.3, 6), glow('#ffffff', 2.6), 0, 0.35, 0);
      g.add(star, tip);
      break;
    }
    case 'powerup_magnet': {
      const u = mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 16, Math.PI), glow(color, 2.4));
      const poleL = mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 0.2, 6),
        std('#e84118', { metalness: 0.5, roughness: 0.4 }),
        -0.24,
        -0.1,
        0,
      );
      const poleR = mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 0.2, 6),
        std('#2e86de', { metalness: 0.5, roughness: 0.4 }),
        0.24,
        -0.1,
        0,
      );
      g.add(u, poleL, poleR);
      break;
    }
    case 'powerup_repair': {
      const cross1 = mesh(new THREE.BoxGeometry(0.36, 0.12, 0.12), glow(color, 2.4));
      const cross2 = mesh(new THREE.BoxGeometry(0.12, 0.12, 0.36), glow(color, 2.4));
      g.add(cross1, cross2);
      break;
    }
    case 'powerup_hyper': {
      const flame = mesh(new THREE.ConeGeometry(0.18, 0.55, 8), glow(color, 2.8));
      const core = mesh(new THREE.SphereGeometry(0.12, 8, 6), glow('#ffffff', 3));
      g.add(flame, core);
      break;
    }
    case 'powerup_bounty': {
      const coin = mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 0.07, 12),
        std('#ffd166', { metalness: 0.9, roughness: 0.2 }),
      );
      coin.rotation.x = Math.PI / 2;
      const gem = mesh(new THREE.OctahedronGeometry(0.11, 0), glow(color, 2.8), 0, 0.2, 0);
      g.add(coin, gem);
      break;
    }
    case 'powerup_scrap_shield': {
      const shard = mesh(new THREE.IcosahedronGeometry(0.26, 0), glow(color, 2.4));
      const ring = mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 18), glow(color, 2.2));
      ring.rotation.y = Math.PI / 3;
      g.add(shard, ring);
      break;
    }
    case 'powerup': {
      // Charge canister: dark shell with a hot band tinted per power-up.
      g.add(
        mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 8), std('#576574', { roughness: 0.6 })),
      );
      const band = mesh(new THREE.TorusGeometry(0.21, 0.05, 8, 20), glow(color, 2.6));
      band.rotation.x = Math.PI / 2;
      g.add(band);
      const cap = mesh(new THREE.IcosahedronGeometry(0.1, 0), glow(color, 2.8), 0, 0.26, 0);
      g.add(cap);
      break;
    }
    case 'weapon': {
      // Bonus-weapon drop: a small glowing gun silhouette.
      const body = mesh(new THREE.BoxGeometry(0.36, 0.15, 0.16), glow('#7df9ff', 2.0));
      const barrel = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), glow('#ffffff', 1.7));
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(0.3, 0.02, 0);
      const grip = mesh(
        new THREE.BoxGeometry(0.1, 0.16, 0.12),
        glow('#7df9ff', 1.6),
        -0.1,
        -0.12,
        0,
      );
      g.add(body, barrel, grip);
      break;
    }
    default: {
      // Unknown kind: fallback prism so nothing ever renders invisible.
      g.add(mesh(new THREE.TetrahedronGeometry(0.5, 0), std(color)));
    }
  }

  const flashMats: THREE.MeshStandardMaterial[] = [];
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      flashMats.push(o.material);
    }
  });
  return { group: g, flashMats };
}

/** Yaw that turns a -Z-facing model toward world angle `a` (atan2(dz, dx)). */
export const yawForAngle = (a: number): number => -(a + Math.PI / 2);
