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

/** Jittered dodecahedron for rocks — shared geometry, per-instance rotation hides repeats. */
function rockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) * (0.8 + Math.random() * 0.4),
      pos.getY(i) * (0.7 + Math.random() * 0.5),
      pos.getZ(i) * (0.8 + Math.random() * 0.4),
    );
  }
  geo.computeVertexNormals();
  return geo;
}

const ROCK_GEO = rockGeometry();

export function buildActorVisual(kind: string, color: string): ActorVisual {
  const g = new THREE.Group();
  switch (kind) {
    case 'interceptor': {
      const hull = std('#aebfd0');
      const nose = mesh(new THREE.ConeGeometry(0.3, 1.6, 6), hull, 0, 0.1, -0.35);
      nose.rotation.x = -Math.PI / 2;
      const wing = mesh(new THREE.BoxGeometry(2.15, 0.07, 0.6), hull, 0, 0.05, 0.3);
      const fin = mesh(new THREE.BoxGeometry(0.08, 0.34, 0.5), hull, 0, 0.22, 0.45);
      const cockpit = mesh(
        new THREE.SphereGeometry(0.13, 10, 8),
        glow('#7df9ff', 1.6),
        0,
        0.2,
        -0.25,
      );
      const engineL = mesh(
        new THREE.CylinderGeometry(0.09, 0.12, 0.34, 8),
        glow('#ff9d4d', 2.6),
        -0.42,
        0.06,
        0.62,
      );
      const engineR = engineL.clone();
      engineR.position.x = 0.42;
      engineL.rotation.x = engineR.rotation.x = Math.PI / 2;
      g.add(nose, wing, fin, cockpit, engineL, engineR);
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
      const thrL = mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 0.4, 8),
        glow('#ff7a3d', 3),
        -0.2,
        0.06,
        0.66,
      );
      const thrR = thrL.clone();
      thrR.position.x = 0.2;
      thrL.rotation.x = thrR.rotation.x = Math.PI / 2;
      g.add(needle, wingL, wingR, canopy, thrL, thrR);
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
      const driveL = mesh(
        new THREE.CylinderGeometry(0.16, 0.2, 0.4, 8),
        glow('#ff9d4d', 2.2),
        -0.35,
        0.08,
        0.85,
      );
      const driveR = driveL.clone();
      driveR.position.x = 0.35;
      driveL.rotation.x = driveR.rotation.x = Math.PI / 2;
      g.add(body, nose, sponL, sponR, turretL, turretR, cockpit, driveL, driveR);
      break;
    }
    case 'drone': {
      // Attack drone: angular core, four rotor pods, hot sensor eye.
      const hull = std(color, { metalness: 0.55, roughness: 0.35 });
      const core = mesh(new THREE.BoxGeometry(0.4, 0.24, 0.5), hull, 0, 0.1, 0);
      const eye = mesh(new THREE.SphereGeometry(0.09, 8, 6), glow('#ff4d4d', 2.4), 0, 0.12, -0.26);
      g.add(core, eye);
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
      const engL = mesh(
        new THREE.CylinderGeometry(0.08, 0.11, 0.3, 8),
        glow('#ff9d4d', 2.6),
        -0.16,
        0.06,
        0.6,
      );
      const engR = engL.clone();
      engR.position.x = 0.16;
      engL.rotation.x = engR.rotation.x = Math.PI / 2;
      g.add(fus, wingL, wingR, finL, finR, canopy, engL, engR);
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
    case 'carrier': {
      const hull = std(color, { metalness: 0.5, roughness: 0.4 });
      const body = mesh(new THREE.BoxGeometry(3.6, 0.75, 2.1), hull);
      const nose = mesh(new THREE.ConeGeometry(0.9, 1.6, 4), hull, 0, 0, -1.7);
      nose.rotation.x = -Math.PI / 2;
      const podL = mesh(new THREE.BoxGeometry(0.8, 0.5, 1.5), hull, -2.1, 0, 0.2);
      const podR = podL.clone();
      podR.position.x = 2.1;
      const strip = mesh(new THREE.BoxGeometry(3.7, 0.1, 0.24), glow('#ff4d6d', 2.4), 0, 0.42, 0);
      const eng1 = mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8),
        glow('#ffa54d', 2.8),
        -1.1,
        0,
        1.25,
      );
      const eng2 = eng1.clone();
      eng2.position.x = 1.1;
      eng1.rotation.x = eng2.rotation.x = Math.PI / 2;
      g.add(body, nose, podL, podR, strip, eng1, eng2);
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
    case 'rock': {
      const m = mesh(ROCK_GEO, std(color, { flatShading: true, roughness: 0.9, metalness: 0.05 }));
      g.add(m);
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
