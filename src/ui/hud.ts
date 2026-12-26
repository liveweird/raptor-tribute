/**
 * Minimal HUD: hull, score/credits, weapon list, boss bar, transient
 * messages and a low-hull vignette. Pure DOM over the sim state.
 */
import type { PlayerEntity, World } from '../sim/world';
import {
  ABILITY_BOMB_CD,
  COMBO_WINDOW,
  ABILITY_CLOAK_CD,
  ABILITY_FREEZE_CD,
  ABILITY_SHIELD_CD,
  ALT_COOLDOWN,
  ALT_DURATION,
  comboMult,
  shieldCap,
} from '../sim/world';
import { content } from '../content/registry';
import { xpNeeded } from '../sim/drafts';
import { teamCredits } from '../sim/economy';

function abilityStatus(p: PlayerEntity): string {
  if (p.ship.ability === 'debris') return 'PASSIVE';
  if (p.ship.ability === 'shield' && p.shieldT > 0) return 'ACTIVE';
  if (p.ship.ability === 'cloak' && p.cloakT > 0) return 'ACTIVE';
  return p.abilityCd > 0 ? `COOLING ${Math.ceil(p.abilityCd)}s` : 'READY';
}

function weaponStatus(p: PlayerEntity): { names: string; charge: string } {
  const names: string[] = [];
  const meters: string[] = [];
  for (const id of p.weapons) {
    const weapon = content.weapons.get(id);
    names.push(weapon?.name ?? id);
    if (weapon?.kind !== 'beam' || weapon.energy <= 0) continue;
    const cooldown = p.beamCooldowns[id] ?? 0;
    const energy = p.beamEnergy[id] ?? weapon.energy;
    const meter =
      cooldown > 0
        ? `recharging ${Math.ceil(cooldown)}s`
        : `${Math.ceil((energy / weapon.energy) * 100)}%`;
    meters.push(`${weapon.name}: ${meter}`);
  }
  return { names: names.join(' · '), charge: meters.join(' · ') };
}

function effectStatus(p: PlayerEntity): string {
  const effects: [string, number][] = [
    ['Aegis Field', p.shieldT],
    ['Cloak', p.cloakT],
    ['Prism Lance', p.rayT],
    ['Overdrive', p.speedT],
    ['Shield Boost', p.shieldBoostT],
    ['Magnet', p.magnetT],
    ['Hyper-Core', p.hyperT],
    ['Bounty', p.bountyT],
    ['Scrap Shield', p.scrapShieldT],
  ];
  return effects
    .filter(([, duration]) => duration > 0)
    .map(([name, duration]) => `${name} ${Math.ceil(duration)}s`)
    .join(' · ');
}

function setStatus(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
  element.hidden = value === '';
}

export class Hud {
  private root: HTMLElement;
  private pilotLabel: HTMLElement;
  private hullFill: HTMLElement;
  private hullBar: HTMLElement;
  private shieldBar: HTMLElement;
  private shieldFill: HTMLElement;
  private score: HTMLElement;
  private combo: HTMLElement;
  private comboBar: HTMLElement;
  private comboFill: HTMLElement;
  private credits: HTMLElement;
  private weapons: HTMLElement;
  private weaponCharge: HTMLElement;
  private buffs: HTMLElement;
  private altBar: HTMLElement;
  private altFill: HTMLElement;
  private abilityBar: HTMLElement;
  private abilityFill: HTMLElement;
  private abilityLabel: HTMLElement;
  private xpLevel: HTMLElement;
  private xpFill: HTMLElement;
  private bossWrap: HTMLElement;
  private bossName: HTMLElement;
  private bossFill: HTMLElement;
  private message: HTMLElement;
  private vignette: HTMLElement;
  private messageTtl = 0;
  /** The other wing member's compact status panel. */
  private seat2: HTMLElement;
  private seat2Label: HTMLElement;
  private seat2HullFill: HTMLElement;
  private seat2HullBar: HTMLElement;
  private seat2Status: HTMLElement;
  private seat2Weapons: HTMLElement;
  private seat2Charge: HTMLElement;
  private seat2Buffs: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud-pilots">
        <div class="hud-corner hud-tl">
          <div class="hud-label">HULL</div>
          <div class="bar hull-bar"><div class="fill"></div></div>
          <div class="bar shield-bar"><div class="fill"></div></div>
          <div class="hud-alt" title="Alt-fire charge">
            <span class="hud-alt-label">ALT</span>
            <div class="bar alt-bar"><div class="fill"></div></div>
          </div>
          <div class="hud-ability" title="Ship ability status">
            <span class="hud-ability-label">ABILITY</span>
            <div class="bar ability-bar"><div class="fill"></div></div>
          </div>
          <div class="hud-xp">
            <span class="hud-xp-level">LV 1</span>
            <div class="bar xp-bar"><div class="fill"></div></div>
          </div>
          <div class="hud-effects hud-detail" hidden></div>
        </div>
        <div class="hud-corner hud-seat2 hidden">
          <div class="hud-label">P2 HULL</div>
          <div class="bar hull-bar"><div class="fill"></div></div>
          <div class="hud-wing-status hud-detail"></div>
          <div class="hud-wing-weapons hud-detail"></div>
          <div class="hud-wing-charge hud-detail" hidden></div>
          <div class="hud-wing-effects hud-detail" hidden></div>
        </div>
      </div>
      <div class="hud-corner hud-tr">
        <div class="hud-score">0</div>
        <div class="hud-combo"></div>
        <div class="bar combo-bar"><div class="fill"></div></div>
        <div class="hud-credits" title="Credits available to the wing">&#9672; 0</div>
      </div>
      <div class="hud-boss">
        <div class="hud-boss-name"></div>
        <div class="bar boss-bar"><div class="fill"></div></div>
      </div>
      <div class="hud-corner hud-bl">
        <div class="hud-weapons"></div>
        <div class="hud-weapon-charge hud-detail" hidden></div>
      </div>
      <div class="hud-message" role="status" aria-live="polite"></div>
      <div class="hud-vignette"></div>`;
    parent.appendChild(this.root);

    this.pilotLabel = this.root.querySelector('.hud-tl .hud-label')!;
    this.hullFill = this.root.querySelector('.hull-bar .fill')!;
    this.hullBar = this.root.querySelector('.hull-bar')!;
    this.shieldBar = this.root.querySelector('.shield-bar')!;
    this.shieldFill = this.root.querySelector('.shield-bar .fill')!;
    this.score = this.root.querySelector('.hud-score')!;
    this.combo = this.root.querySelector('.hud-combo')!;
    this.comboBar = this.root.querySelector('.combo-bar')!;
    this.comboFill = this.root.querySelector('.combo-bar .fill')!;
    this.credits = this.root.querySelector('.hud-tr .hud-credits')!;
    this.weapons = this.root.querySelector('.hud-weapons')!;
    this.weaponCharge = this.root.querySelector('.hud-weapon-charge')!;
    this.buffs = this.root.querySelector('.hud-effects')!;
    this.altBar = this.root.querySelector('.alt-bar')!;
    this.altFill = this.root.querySelector('.alt-bar .fill')!;
    this.abilityBar = this.root.querySelector('.ability-bar')!;
    this.abilityFill = this.root.querySelector('.ability-bar .fill')!;
    this.abilityLabel = this.root.querySelector('.hud-ability-label')!;
    this.xpLevel = this.root.querySelector('.hud-xp-level')!;
    this.xpFill = this.root.querySelector('.xp-bar .fill')!;
    this.bossWrap = this.root.querySelector('.hud-boss')!;
    this.bossName = this.root.querySelector('.hud-boss-name')!;
    this.bossFill = this.root.querySelector('.boss-bar .fill')!;
    this.message = this.root.querySelector('.hud-message')!;
    this.vignette = this.root.querySelector('.hud-vignette')!;
    this.seat2 = this.root.querySelector('.hud-seat2')!;
    this.seat2Label = this.seat2.querySelector('.hud-label')!;
    this.seat2HullFill = this.seat2.querySelector('.hull-bar .fill')!;
    this.seat2HullBar = this.seat2.querySelector('.hull-bar')!;
    this.seat2Status = this.seat2.querySelector('.hud-wing-status')!;
    this.seat2Weapons = this.seat2.querySelector('.hud-wing-weapons')!;
    this.seat2Charge = this.seat2.querySelector('.hud-wing-charge')!;
    this.seat2Buffs = this.seat2.querySelector('.hud-wing-effects')!;
  }

  showMessage(text: string, seconds: number): void {
    this.message.textContent = text;
    this.message.classList.add('show');
    this.messageTtl = seconds;
  }

  setVisible(on: boolean): void {
    this.root.style.display = on ? '' : 'none';
  }

  update(world: World, dt: number, localSeat: 0 | 1 = 0): void {
    const p = world.players[localSeat];
    if (p) {
      setStatus(this.pilotLabel, world.players.length > 1 ? `P${localSeat + 1} HULL` : 'HULL');
      const frac = Math.max(0, p.hull / p.maxHull);
      this.hullFill.style.width = `${frac * 100}%`;
      this.hullBar.classList.toggle('low', frac < 0.3);
      this.vignette.classList.toggle('on', frac < 0.3 && p.alive);
      // Aegis pool: the regenerating "extra HP" strip over the hull bar.
      const cap = shieldCap(p);
      const hasPool = p.stats.shieldMax > 0 || p.shield > 0;
      this.shieldBar.style.display = hasPool ? '' : 'none';
      this.shieldFill.style.width = `${hasPool && cap > 0 ? Math.min(1, p.shield / cap) * 100 : 0}%`;
      const { names, charge } = weaponStatus(p);
      setStatus(this.weapons, names);
      setStatus(this.weaponCharge, charge);
      setStatus(this.buffs, effectStatus(p));
      // Ship ability: passive hulls need no meter; active effects
      // (shield/cloak) light the bar, cooldowns fill back to ready.
      const abilityCdMax =
        p.ship.ability === 'shield'
          ? ABILITY_SHIELD_CD
          : p.ship.ability === 'bomb'
            ? ABILITY_BOMB_CD
            : p.ship.ability === 'cloak'
              ? ABILITY_CLOAK_CD
              : ABILITY_FREEZE_CD;
      const abilityText = abilityStatus(p);
      const activeEffect = abilityText === 'ACTIVE';
      if (this.abilityLabel.textContent !== abilityText) {
        this.abilityLabel.textContent = abilityText;
      }
      this.abilityBar.classList.toggle('passive', p.ship.ability === 'debris');
      this.abilityBar.classList.toggle('cooling', p.abilityCd > 0);
      this.abilityBar.classList.toggle(
        'on',
        activeEffect || (p.abilityCd <= 0 && p.ship.ability !== 'debris'),
      );
      this.abilityFill.style.width = `${p.ship.ability === 'debris' || p.abilityCd <= 0 ? 100 : (1 - p.abilityCd / abilityCdMax) * 100}%`;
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
    // Kill chain: the streak and its multiplier while it burns, with a
    // decay bar showing how long the window stays open.
    if (world.run.comboCount >= 2 && world.run.comboT > 0) {
      this.combo.textContent = `${world.run.comboCount} CHAIN ×${comboMult(world.run.comboCount)}`;
      this.combo.classList.add('show');
    } else {
      this.combo.classList.remove('show');
    }
    this.comboBar.classList.toggle('show', world.run.comboT > 0);
    this.comboFill.style.width = `${Math.max(0, Math.min(1, world.run.comboT / COMBO_WINDOW)) * 100}%`;
    setStatus(this.credits, `◈ ${teamCredits(world.players).toLocaleString('en-US')}`);
    const wingmate = world.players[1 - localSeat];
    this.seat2.classList.toggle('hidden', !wingmate);
    if (wingmate) {
      setStatus(this.seat2Label, `P${2 - localSeat} HULL`);
      const frac2 = Math.max(0, wingmate.hull / wingmate.maxHull);
      this.seat2HullFill.style.width = `${frac2 * 100}%`;
      this.seat2HullBar.classList.toggle('low', frac2 < 0.3);
      const alt =
        wingmate.altCd > 0
          ? `ALT ${Math.ceil(wingmate.altCd)}s`
          : `ALT ${Math.ceil((wingmate.altCharge / ALT_DURATION) * 100)}%`;
      const shield = wingmate.shield > 0 ? ` · SHIELD ${Math.ceil(wingmate.shield)}` : '';
      setStatus(this.seat2Status, `${abilityStatus(wingmate)} · ${alt}${shield}`);
      const { names, charge } = weaponStatus(wingmate);
      setStatus(this.seat2Weapons, names);
      setStatus(this.seat2Charge, charge);
      setStatus(this.seat2Buffs, effectStatus(wingmate));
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
