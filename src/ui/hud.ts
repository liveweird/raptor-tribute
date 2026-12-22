/**
 * Minimal HUD: hull, score/credits, weapon list, boss bar, transient
 * messages and a low-hull vignette. Pure DOM over the sim state.
 */
import type { World } from '../sim/world';
import { ALT_COOLDOWN, ALT_DURATION, comboMult, shieldCap } from '../sim/world';
import { content } from '../content/registry';
import { xpNeeded } from '../sim/drafts';

export class Hud {
  private root: HTMLElement;
  private hullFill: HTMLElement;
  private hullBar: HTMLElement;
  private shieldBar: HTMLElement;
  private shieldFill: HTMLElement;
  private score: HTMLElement;
  private combo: HTMLElement;
  private credits: HTMLElement;
  private weapons: HTMLElement;
  private buffField: HTMLElement;
  private buffCloak: HTMLElement;
  private buffRay: HTMLElement;
  private buffSpeed: HTMLElement;
  private powerUps: HTMLElement;
  private altBar: HTMLElement;
  private altFill: HTMLElement;
  private xpLevel: HTMLElement;
  private xpFill: HTMLElement;
  private bossWrap: HTMLElement;
  private bossName: HTMLElement;
  private bossFill: HTMLElement;
  private message: HTMLElement;
  private vignette: HTMLElement;
  private messageTtl = 0;
  /** Co-op seat two: a compact hull + wallet panel under seat one. */
  private seat2: HTMLElement;
  private seat2HullFill: HTMLElement;
  private seat2HullBar: HTMLElement;
  private seat2Credits: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud-corner hud-tl">
        <div class="hud-label">HULL</div>
        <div class="bar hull-bar"><div class="fill"></div></div>
        <div class="bar shield-bar"><div class="fill"></div></div>
        <div class="hud-buffs">
          <span class="buff field" title="Aegis Field — force field"></span>
          <span class="buff cloak" title="Cloaking Suite"></span>
          <span class="buff ray" title="Prism Lance"></span>
          <span class="buff speed" title="Overdrive"></span>
        </div>
        <div class="hud-powerups" title="Power-up charges — SPACE looses the highest priority"></div>
        <div class="hud-alt" title="Alt fire — hold K: every gun overruns, on a budget">
          <span class="hud-alt-label">ALT</span>
          <div class="bar alt-bar"><div class="fill"></div></div>
        </div>
        <div class="hud-xp">
          <span class="hud-xp-level">LV 1</span>
          <div class="bar xp-bar"><div class="fill"></div></div>
        </div>
      </div>
      <div class="hud-corner hud-seat2 hidden">
        <div class="hud-label">P2</div>
        <div class="bar hull-bar"><div class="fill"></div></div>
        <div class="hud-credits">&#9672; 0</div>
      </div>
      <div class="hud-corner hud-tr">
        <div class="hud-score">0</div>
        <div class="hud-combo"></div>
        <div class="hud-credits">&#9672; 0</div>
      </div>
      <div class="hud-boss">
        <div class="hud-boss-name"></div>
        <div class="bar boss-bar"><div class="fill"></div></div>
      </div>
      <div class="hud-corner hud-bl"><div class="hud-weapons"></div></div>
      <div class="hud-message" role="status" aria-live="polite"></div>
      <div class="hud-vignette"></div>`;
    parent.appendChild(this.root);

    this.hullFill = this.root.querySelector('.hull-bar .fill')!;
    this.hullBar = this.root.querySelector('.hull-bar')!;
    this.shieldBar = this.root.querySelector('.shield-bar')!;
    this.shieldFill = this.root.querySelector('.shield-bar .fill')!;
    this.score = this.root.querySelector('.hud-score')!;
    this.combo = this.root.querySelector('.hud-combo')!;
    this.credits = this.root.querySelector('.hud-tr .hud-credits')!;
    this.weapons = this.root.querySelector('.hud-weapons')!;
    this.buffField = this.root.querySelector('.buff.field')!;
    this.buffCloak = this.root.querySelector('.buff.cloak')!;
    this.buffRay = this.root.querySelector('.buff.ray')!;
    this.buffSpeed = this.root.querySelector('.buff.speed')!;
    this.powerUps = this.root.querySelector('.hud-powerups')!;
    this.altBar = this.root.querySelector('.alt-bar')!;
    this.altFill = this.root.querySelector('.alt-bar .fill')!;
    this.xpLevel = this.root.querySelector('.hud-xp-level')!;
    this.xpFill = this.root.querySelector('.xp-bar .fill')!;
    this.bossWrap = this.root.querySelector('.hud-boss')!;
    this.bossName = this.root.querySelector('.hud-boss-name')!;
    this.bossFill = this.root.querySelector('.boss-bar .fill')!;
    this.message = this.root.querySelector('.hud-message')!;
    this.vignette = this.root.querySelector('.hud-vignette')!;
    this.seat2 = this.root.querySelector('.hud-seat2')!;
    this.seat2HullFill = this.seat2.querySelector('.hull-bar .fill')!;
    this.seat2HullBar = this.seat2.querySelector('.hull-bar')!;
    this.seat2Credits = this.seat2.querySelector('.hud-seat2 .hud-credits')!;
  }

  showMessage(text: string, seconds: number): void {
    this.message.textContent = text;
    this.message.classList.add('show');
    this.messageTtl = seconds;
  }

  setVisible(on: boolean): void {
    this.root.style.display = on ? '' : 'none';
  }

  update(world: World, dt: number): void {
    const p = world.players[0];
    if (p) {
      const frac = Math.max(0, p.hull / p.maxHull);
      this.hullFill.style.width = `${frac * 100}%`;
      this.hullBar.classList.toggle('low', frac < 0.3);
      this.vignette.classList.toggle('on', frac < 0.3 && p.alive);
      // Aegis pool: the regenerating "extra HP" strip over the hull bar.
      const cap = shieldCap(p);
      const hasPool = p.stats.shieldMax > 0 || p.shield > 0;
      this.shieldBar.style.display = hasPool ? '' : 'none';
      this.shieldFill.style.width = `${hasPool && cap > 0 ? Math.min(1, p.shield / cap) * 100 : 0}%`;
      const names = p.weapons.map((id) => content.weapons.get(id)?.name ?? id).join(' · ');
      if (this.weapons.textContent !== names) this.weapons.textContent = names;
      // Buff indicators lit while their system burns.
      this.buffField.classList.toggle('on', p.shieldT > 0);
      this.buffCloak.classList.toggle('on', p.cloakT > 0);
      this.buffRay.classList.toggle('on', p.rayT > 0);
      this.buffSpeed.classList.toggle('on', p.speedT > 0);
      // Carried power-up charges, in activation-priority order.
      const pips = content.allPowerUps
        .map((pu) => {
          const n = p.powerups[pu.id] ?? 0;
          return `<span class="pu${n > 0 ? '' : ' empty'}" title="${pu.name}">${pu.abbr}${n}</span>`;
        })
        .join('');
      if (this.powerUps.innerHTML !== pips) this.powerUps.innerHTML = pips;
      // Alt fire: tank level while ready, recharge progress while cooling.
      if (p.altCd > 0) {
        this.altBar.classList.add('cooling');
        this.altBar.classList.remove('on');
        this.altFill.style.width = `${(1 - p.altCd / ALT_COOLDOWN) * 100}%`;
      } else {
        this.altBar.classList.remove('cooling');
        this.altBar.classList.toggle('on', p.altActive);
        this.altFill.style.width = `${(p.altCharge / ALT_DURATION) * 100}%`;
      }
      // Rogue-lite progress: level + XP toward the next draft.
      const lvText = `LV ${world.run.xpLevel}`;
      if (this.xpLevel.textContent !== lvText) this.xpLevel.textContent = lvText;
      const xpFrac = Math.min(1, world.run.xp / xpNeeded(world.run.xpLevel));
      this.xpFill.style.width = `${xpFrac * 100}%`;
    }
    this.score.textContent = world.run.score.toLocaleString('en-US');
    // Kill chain: the streak and its multiplier while it burns.
    if (world.run.comboCount >= 2 && world.run.comboT > 0) {
      this.combo.textContent = `${world.run.comboCount} CHAIN ×${comboMult(world.run.comboCount)}`;
      this.combo.classList.add('show');
    } else {
      this.combo.classList.remove('show');
    }
    this.credits.innerHTML = `&#9672; ${(p?.credits ?? 0).toLocaleString('en-US')}`;
    // Co-op: seat two gets its own hull bar and wallet.
    const p2 = world.players[1];
    this.seat2.classList.toggle('hidden', !p2);
    if (p2) {
      const frac2 = Math.max(0, p2.hull / p2.maxHull);
      this.seat2HullFill.style.width = `${frac2 * 100}%`;
      this.seat2HullBar.classList.toggle('low', frac2 < 0.3);
      this.seat2Credits.innerHTML = `&#9672; ${p2.credits.toLocaleString('en-US')}`;
    }

    const boss = world.boss;
    if (boss && !boss.dead) {
      this.bossWrap.classList.add('show');
      this.bossName.textContent = `${boss.def.name} — PHASE ${boss.phaseIndex + 1}`;
      this.bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      this.bossWrap.classList.remove('show');
    }

    if (this.messageTtl > 0) {
      this.messageTtl -= dt;
      if (this.messageTtl <= 0) this.message.classList.remove('show');
    }
  }
}
