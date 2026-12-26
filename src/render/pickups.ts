import * as THREE from 'three';
import { content } from '../content/registry';
import { interpPos } from '../core/math';
import type { PickupEntity } from '../sim/world';

const kinds = {
  credit: { color: '#ffc45e', label: '', scale: 1.65 },
  repair: { color: '#69ef9a', label: 'REPAIR', scale: 1.9 },
  shield: { color: '#57c6ff', label: 'SHIELD', scale: 1.9 },
  speed: { color: '#ffeb77', label: 'SPEED', scale: 1.9 },
  xp: { color: '#b5a2ff', label: 'XP', scale: 1.65 },
  powerup: { color: '#fcb1ed', label: 'POWER-UP', scale: 1.9 },
  weapon: { color: '#7df9ff', label: 'WEAPON', scale: 1.9 },
} satisfies Record<PickupEntity['kind'], { color: string; label: string; scale: number }>;

const shortPowerUpNames: Record<string, string> = {
  regen_shield: 'Regen Shield',
  scrap_shield: 'Scrap Shield',
  bounty: 'Bounty x2',
};

/** Match the badge to the actual charge or bonus gun the pickup awards. */
export function pickupStyle(pickup: PickupEntity) {
  const base = kinds[pickup.kind];
  if (pickup.kind === 'powerup' && pickup.powerUpId) {
    const powerUp = content.powerUps.get(pickup.powerUpId);
    if (powerUp) {
      return {
        mesh: powerUp.mesh,
        color: powerUp.color,
        scale: base.scale,
        label: shortPowerUpNames[powerUp.id] ?? powerUp.name,
      };
    }
  }
  if (pickup.kind === 'weapon' && pickup.weaponId) {
    return {
      ...base,
      mesh: pickup.kind,
      label: content.weapons.get(pickup.weaponId)?.name ?? base.label,
    };
  }
  return { ...base, mesh: pickup.kind };
}

const RING_CAP = 128;
const LABEL_CAP = 24;
const LABEL_FONT = 'bold 25px system-ui, sans-serif';

function badgeTexture(label: string, color: string): THREE.CanvasTexture | undefined {
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const text = label.toUpperCase();
  ctx.font = LABEL_FONT;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.height = 43;
  ctx.font = LABEL_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.beginPath();
  ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, 8);
  ctx.fillStyle = '#09111b';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#f6f9ff';
  ctx.fillText(text, canvas.width / 2, 22);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Collector markers retain a steady silhouette and stay readable as models bob. */
export class PickupMarkers {
  private readonly rings: THREE.InstancedMesh;
  private readonly labels: THREE.Sprite[] = [];
  private readonly assets = new Map<string, { material: THREE.SpriteMaterial; aspect: number }>();
  private readonly transform = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.52, 0.59, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.53, depthWrite: false }),
      RING_CAP,
    );
    this.rings.name = 'Pickup markers';
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    scene.add(this.rings);
    if (typeof CanvasRenderingContext2D === 'undefined') return;
    const placeholder = new THREE.SpriteMaterial();
    for (let i = 0; i < LABEL_CAP; i++) {
      const sprite = new THREE.Sprite(placeholder);
      sprite.name = 'Pickup label';
      sprite.visible = false;
      this.labels.push(sprite);
      scene.add(sprite);
    }
  }

  sync(pickups: readonly PickupEntity[], alpha: number): void {
    let ring = 0;
    let label = 0;
    for (const pickup of pickups) {
      if (pickup.dead) continue;
      const style = pickupStyle(pickup);
      const x = interpPos(pickup.px, pickup.x, alpha);
      const z = interpPos(pickup.pz, pickup.z, alpha);
      if (ring < RING_CAP) {
        this.transform.position.set(x, 0.29, z);
        this.transform.scale.setScalar(style.scale / 1.65);
        this.transform.updateMatrix();
        this.rings.setMatrixAt(ring, this.transform.matrix);
        this.rings.setColorAt(ring++, this.color.set(style.color));
      }
      const sprite = this.labels[label];
      if (sprite && style.label && this.placeLabel(sprite, style.label, style.color, x, z)) label++;
    }
    this.rings.count = ring;
    this.rings.instanceMatrix.needsUpdate = ring > 0;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = ring > 0;
    for (let i = label; i < this.labels.length; i++) this.labels[i]!.visible = false;
  }

  private placeLabel(sprite: THREE.Sprite, label: string, color: string, x: number, z: number) {
    const key = `${label}/${color}`;
    let asset = this.assets.get(key);
    if (!asset) {
      const map = badgeTexture(label, color);
      if (!map) return false;
      asset = {
        material: new THREE.SpriteMaterial({
          map,
          color: 0xc3c9cf,
          depthWrite: false,
          toneMapped: false,
        }),
        aspect: map.image.width / map.image.height,
      };
      this.assets.set(key, asset);
    }
    sprite.material = asset.material;
    sprite.position.set(x, 0.66, z + 1.0);
    const width = Math.min(3.9, asset.aspect * 0.7);
    sprite.scale.set(width, width / asset.aspect, 1);
    sprite.visible = true;
    return true;
  }

  reset(): void {
    this.rings.count = 0;
    for (const label of this.labels) label.visible = false;
  }
}
