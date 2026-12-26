/**
 * Between-mission refit shop. Rendered from the upgrade registry;
 * purchase math lives in sim/economy.ts, this only presents it.
 */
import { content } from '../content/registry';
import { teamCredits, tryPurchase, upgradeCost } from '../sim/economy';
import type { World } from '../sim/world';
import { keepButtonKeysFromGame } from './keyboard';

export interface ShopCallbacks {
  /** index into content.allUpgrades */
  onBuy(index: number): void;
  onContinue(): void;
}

export class ShopView {
  private root: HTMLElement;
  private creditsEl: HTMLElement;
  private grid: HTMLElement;
  private cb: ShopCallbacks;

  constructor(parent: HTMLElement, cb: ShopCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.className = 'shop hidden';
    this.root.innerHTML = `
      <div class="shop-panel">
        <h2>REFIT — CINDER HANGAR</h2>
        <p class="shop-credits" title="Credits available to the wing">&#9672; <span>0</span></p>
        <div class="shop-grid"></div>
        <button class="shop-launch" type="button">LAUNCH NEXT SORTIE — ENTER</button>
      </div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('keydown', keepButtonKeysFromGame);
    this.creditsEl = this.root.querySelector('.shop-credits span')!;
    this.grid = this.root.querySelector('.shop-grid')!;
    this.root.querySelector('.shop-launch')!.addEventListener('click', () => {
      this.cb.onContinue();
    });
  }

  open(world: World): void {
    const active = document.activeElement;
    const focusedIndex =
      active instanceof HTMLElement && this.grid.contains(active)
        ? active.dataset.index
        : undefined;
    this.grid.innerHTML = '';
    content.allUpgrades.forEach((u, i) => {
      const level = world.run.upgradeLevels[u.id] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'shop-card';
      card.dataset.index = String(i);
      const pips = Array.from(
        { length: u.maxLevel },
        (_, l) => `<span class="pip${l < level ? ' on' : ''}"></span>`,
      ).join('');
      card.innerHTML = `
        <span class="shop-card-top"><b>${i + 1}. ${u.name}</b><span class="shop-cost"></span></span>
        <span class="shop-card-desc">${u.desc}</span>
        <span class="pips">${pips}</span>`;
      card.addEventListener('click', () => {
        this.cb.onBuy(i);
      });
      this.grid.appendChild(card);
    });
    this.refresh(world);
    this.root.classList.remove('hidden');
    if (focusedIndex !== undefined) {
      this.grid
        .querySelector<HTMLElement>(`[data-index="${focusedIndex}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  refresh(world: World): void {
    const credits = teamCredits(world.players);
    this.creditsEl.textContent = credits.toLocaleString('en-US');
    for (const card of Array.from(this.grid.children) as HTMLElement[]) {
      const i = Number(card.dataset.index);
      const u = content.allUpgrades[i];
      if (!u) continue;
      const level = world.run.upgradeLevels[u.id] ?? 0;
      const costEl = card.querySelector('.shop-cost')!;
      if (u.kind === 'weapon' && level > 0) {
        // Unlocked: it now drops in the field — nothing more to buy.
        costEl.textContent = 'UNLOCKED';
        card.classList.add('owned');
        card.classList.remove('afford', 'maxed');
        continue;
      }
      const r = tryPurchase(credits, u, level);
      if (r.reason === 'maxed') {
        costEl.textContent = 'MAX';
        card.classList.add('maxed');
        card.classList.remove('afford', 'owned');
      } else {
        costEl.textContent = `◈ ${upgradeCost(u, level).toLocaleString('en-US')}`;
        card.classList.toggle('maxed', false);
        card.classList.toggle('owned', false);
        card.classList.toggle('afford', r.reason === 'ok');
      }
    }
  }

  close(): void {
    const active = document.activeElement;
    this.root.classList.add('hidden');
    if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
  }
}
