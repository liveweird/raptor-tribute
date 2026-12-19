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
      const cockpit = mesh(new THREE.SphereGeometry(0.13, 10, 8), glow('#7df9ff', 1.6), 0, 0.2, -0.25);
      const engineL = mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.34, 8), glow('#ff9d4d', 2.6), -0.42, 0.06, 0.62);
      const engineR = engineL.clone();
      engineR.position.x = 0.42;
      engineL.rotation.x = engineR.rotation.x = Math.PI / 2;
      g.add(nose, wing, fin, cockpit, engineL, engineR);
      break;
    }
    case 'drone': {
      const body = mesh(new THREE.OctahedronGeometry(0.42, 0), std(color));
      const ring = mesh(new THREE.TorusGeometry(0.56, 0.05, 6, 18), glow(color, 1.4));
      ring.rotation.x = Math.PI / 2;
      g.add(body, ring);
      break;
    }
    case 'weaver': {
      const hull = std(color);
      const boomL = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.15, 6), hull, -0.38, 0, 0);
      const boomR = boomL.clone();
      boomR.position.x = 0.38;
      boomL.rotation.x = boomR.rotation.x = Math.PI / 2;
      const bar = mesh(new THREE.BoxGeometry(0.95, 0.08, 0.3), hull, 0, 0, 0.1);
      const nose = mesh(new THREE.ConeGeometry(0.2, 0.6, 5), glow(color, 1.5), 0, 0.05, -0.55);
      nose.rotation.x = -Math.PI / 2;
      g.add(boomL, boomR, bar, nose);
      break;
    }
    case 'turret': {
      const base = mesh(new THREE.CylinderGeometry(0.72, 0.95, 0.5, 6), std(color));
      const barrel = mesh(new THREE.ConeGeometry(0.26, 0.9, 6), std('#57606f'), 0, 0.3, -0.55);
      barrel.rotation.x = -Math.PI / 2;
      const core = mesh(new THREE.SphereGeometry(0.2, 10, 8), glow(color, 1.8), 0, 0.34, 0.1);
      g.add(base, barrel, core);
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
      const eng1 = mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8), glow('#ffa54d', 2.8), -1.1, 0, 1.25);
      const eng2 = eng1.clone();
      eng2.position.x = 1.1;
      eng1.rotation.x = eng2.rotation.x = Math.PI / 2;
      g.add(body, nose, podL, podR, strip, eng1, eng2);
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
      const col = mesh(new THREE.CylinderGeometry(0.5, 0.72, 3.2, 6), std(color, { flatShading: true }));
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