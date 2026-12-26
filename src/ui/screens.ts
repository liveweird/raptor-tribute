/**
 * Full-screen states: title, pause, game over, draft picks. DOM overlays.
 */
import { content } from '../content/registry';
import type { World } from '../sim/world';
import { keepButtonKeysFromGame } from './keyboard';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export type TitleAction =
  | { kind: 'difficulty'; id: string }
  | { kind: 'ship'; id: string }
  | { kind: 'challenge'; id: string }
  | { kind: 'coop' | 'shake' | 'flash' | 'launch' };

export class Screens {
  private title: HTMLElement;
  private pause: HTMLElement;
  private over: HTMLElement;
  private draft: HTMLElement;
  private diffRow: HTMLElement;
  private coopRow: HTMLElement;
  private shipRow: HTMLElement;
  private challengeRow: HTMLElement;
  private shakeRow: HTMLElement;
  private flashRow: HTMLElement;
  private shipName: HTMLElement;
  private shipRole: HTMLElement;
  private shipImage: HTMLImageElement;
  private shipWeapon: HTMLElement;
  private shipAbility: HTMLElement;
  private shipAlt: HTMLElement;
  private shipAltDesc: HTMLElement;
  private hullStat: HTMLElement;
  private speedStat: HTMLElement;
  private profileStat: HTMLElement;
  private difficultyBrief: HTMLElement;
  private challengeBrief: HTMLElement;
  private notice: HTMLElement;
  private noticeTimer: number | undefined;
  private onDraft: ((id: string) => void) | undefined;

  constructor(
    parent: HTMLElement,
    onOnline?: () => void,
    onDraft?: (id: string) => void,
    onTitleAction?: (action: TitleAction) => void,
  ) {
    this.onDraft = onDraft;
    this.title = document.createElement('div');
    this.title.className = 'screen title';
    this.title.style.setProperty(
      '--menu-backdrop',
      `url('${import.meta.env.BASE_URL}art/menu-orbit.webp')`,
    );
    this.title.tabIndex = -1;
    this.title.setAttribute('aria-label', 'Raptor Tribute');
    this.title.innerHTML = `
      <header class="deck-header">
        <div class="deck-mark"><span>RT</span></div>
        <div>
          <h1>Raptor Tribute</h1>
        </div>
      </header>
      <main class="deck-layout">
        <section class="hangar-bay" aria-labelledby="hangar-title">
          <div class="bay-copy">
            <h2 id="hangar-title" class="ship-name">AR-1 “Allrounder”</h2>
            <p class="ship-role"></p>
          </div>
          <div class="ship-stage">
            <div class="stage-rings" aria-hidden="true"></div>
            <img class="ship-preview" alt="" />
            <div class="ship-fallback" aria-hidden="true"><span></span></div>
          </div>
          <div class="ship-specs" aria-label="Selected hull specifications">
            <div><span>Hull integrity</span><b class="hull-stat">100</b><i><em></em></i></div>
            <div><span>Flight speed</span><b class="speed-stat">11.5</b><i><em></em></i></div>
            <div><span>Target profile</span><b class="profile-stat">0.55</b><i><em></em></i></div>
          </div>
          <div class="ship-systems">
            <p><span>Primary system</span><b class="ship-weapon"></b></p>
            <p><span>Special system</span><b class="ship-ability"></b></p>
            <p class="ship-alt">
              <span>Alternate fire</span><b class="ship-alt-name"></b>
              <small class="ship-alt-desc"></small>
            </p>
          </div>
          <div class="hangar-row ships" role="group" aria-label="Choose hull"></div>
        </section>
        <section class="sortie-console" aria-label="Sortie configuration">
          <div class="console-heading">
            <span>Sortie configuration</span>
          </div>
          <div class="launch-actions">
            <button class="launch-sortie" type="button" data-title-action="launch"><span>Launch sortie</span><kbd>Enter / Start</kbd></button>
            <button class="online-open" type="button"><span>Online wing</span><kbd>O / B</kbd></button>
          </div>
          <div class="console-block">
            <div class="console-label"><span>Threat calibration</span><kbd>← → / 1–3 / D-pad</kbd></div>
            <div class="diff-row" role="group" aria-label="Difficulty"></div>
            <p class="selection-brief difficulty-brief"></p>
          </div>
          <div class="console-block">
            <div class="console-label"><span>Mission contract</span><kbd>X / pad X</kbd></div>
            <div class="hangar-row challenges" role="group" aria-label="Challenge"></div>
            <p class="selection-brief challenge-brief"></p>
          </div>
          <div class="console-block compact-block">
            <div class="console-label"><span>Flight options</span></div>
            <div class="flight-options">
              <button class="coop-row switch-row" type="button" data-title-action="coop"><span>Local wing</span><b>Solo</b><kbd>C / Y</kbd></button>
              <button class="access-row shake-row switch-row" type="button" data-title-action="shake"><span>Screen shake</span><b>On</b><kbd>H / L3</kbd></button>
              <button class="access-row flash-row switch-row" type="button" data-title-action="flash"><span>Reduced flashes</span><b>Off</b><kbd>F / R3</kbd></button>
            </div>
          </div>
          <p class="notice hidden" role="status" aria-live="polite"></p>
        </section>
      </main>
      <footer class="deck-footer">
        <span>Move <b>WASD / arrows / stick</b></span>
        <span>Ability <b>Space / X</b></span>
        <span>Alt fire <b>K / LB</b></span>
        <span>Hull <b>V / LB RB</b></span>
        <span>Pause <b>P / Select</b></span>
        <span>Sound <b>M</b></span>
      </footer>`;
    this.diffRow = this.title.querySelector('.diff-row')!;
    this.coopRow = this.title.querySelector('.coop-row')!;
    this.shipRow = this.title.querySelector('.hangar-row.ships')!;
    this.challengeRow = this.title.querySelector('.hangar-row.challenges')!;
    this.shakeRow = this.title.querySelector('.shake-row')!;
    this.flashRow = this.title.querySelector('.flash-row')!;
    this.shipName = this.title.querySelector('.ship-name')!;
    this.shipRole = this.title.querySelector('.ship-role')!;
    this.shipImage = this.title.querySelector('.ship-preview')!;
    this.shipImage.addEventListener('load', () => {
      this.shipImage.classList.remove('unavailable');
    });
    this.shipImage.addEventListener('error', () => {
      this.shipImage.classList.add('unavailable');
    });
    this.shipWeapon = this.title.querySelector('.ship-weapon')!;
    this.shipAbility = this.title.querySelector('.ship-ability')!;
    this.shipAlt = this.title.querySelector('.ship-alt-name')!;
    this.shipAltDesc = this.title.querySelector('.ship-alt-desc')!;
    this.hullStat = this.title.querySelector('.hull-stat')!;
    this.speedStat = this.title.querySelector('.speed-stat')!;
    this.profileStat = this.title.querySelector('.profile-stat')!;
    this.difficultyBrief = this.title.querySelector('.difficulty-brief')!;
    this.challengeBrief = this.title.querySelector('.challenge-brief')!;
    this.notice = this.title.querySelector('.notice')!;
    this.title.querySelector('.online-open')!.addEventListener('click', () => onOnline?.());
    this.title.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('button[data-title-action]');
      if (!button || !this.title.contains(button)) return;
      const kind = button.dataset.titleAction;
      const id = button.dataset.titleId;
      if (kind === 'difficulty' || kind === 'ship' || kind === 'challenge') {
        if (id) onTitleAction?.({ kind, id });
      } else if (kind === 'coop' || kind === 'shake' || kind === 'flash' || kind === 'launch') {
        onTitleAction?.({ kind });
      }
    });
    parent.appendChild(this.title);
    this.setDifficulty('pilot');
    this.setHangar('allrounder');
    this.setChallenge('standard');
    this.setCoop(false);
    this.setShake(true);
    this.setFlashReduced(false);

    this.pause = document.createElement('div');
    this.pause.className = 'screen pause hidden';
    this.pause.innerHTML = `
      <h2>PAUSED</h2>
      <p class="press">P / ESC / ENTER — RESUME</p>`;
    parent.appendChild(this.pause);

    this.over = document.createElement('div');
    this.over.className = 'screen over hidden';
    parent.appendChild(this.over);

    this.draft = document.createElement('div');
    this.draft.className = 'screen draft hidden';
    parent.appendChild(this.draft);
    for (const screen of [this.title, this.pause, this.over, this.draft]) {
      screen.addEventListener('keydown', keepButtonKeysFromGame);
    }
  }

  showTitle(): void {
    this.title.classList.remove('hidden');
  }

  /** Focus the title container so Enter remains the global launch shortcut. */
  focusTitle(): void {
    this.title.focus({ preventScroll: true });
  }

  /** Transient one-liner on the title screen (replay verification etc.). */
  showNotice(text: string): void {
    this.notice.textContent = text;
    this.notice.classList.remove('hidden');
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      this.notice.classList.add('hidden');
    }, 4000);
  }

  /** Highlight the chosen difficulty on the title selector row. */
  setDifficulty(id: string): void {
    if (!this.diffRow.childElementCount) {
      this.diffRow.innerHTML = content.allDifficulties
        .map(
          (
            d,
            i,
          ) => `<button type="button" class="diff-chip" data-title-action="difficulty" data-title-id="${d.id}" title="${d.name}">
        <b>${i + 1}</b><span>${d.name}</span></button>`,
        )
        .join('');
    }
    this.selectButton(this.diffRow, id);
    const selected = content.difficulties.get(id);
    this.difficultyBrief.textContent = selected
      ? selected.id === 'recruit'
        ? 'Lighter formations, softer fire and more recovery drops.'
        : selected.id === 'ace'
          ? 'Dense formations, decisive fire and fewer recovery drops.'
          : 'Balanced enemy pressure and standard mission rewards.'
      : '';
  }

  /** Light the co-op toggle on the title while two seats are armed. */
  setCoop(on: boolean): void {
    this.coopRow.classList.toggle('on', on);
    this.coopRow.setAttribute('aria-pressed', String(on));
    this.coopRow.querySelector('b')!.textContent = on ? 'Two pilots' : 'Solo';
  }

  /** Light the screen-shake toggle on the title. */
  setShake(on: boolean): void {
    this.shakeRow.classList.toggle('on', on);
    this.shakeRow.setAttribute('aria-pressed', String(on));
    this.shakeRow.querySelector('b')!.textContent = on ? 'On' : 'Off';
  }

  /** Light the reduced-flashes toggle on the title. */
  setFlashReduced(on: boolean): void {
    this.flashRow.classList.toggle('on', on);
    this.flashRow.setAttribute('aria-pressed', String(on));
    this.flashRow.querySelector('b')!.textContent = on ? 'On' : 'Off';
  }

  /** Highlight the chosen hull on the title hangar row. */
  setHangar(shipId: string): void {
    if (!this.shipRow.childElementCount) {
      this.shipRow.innerHTML = content.allShips
        .map(
          (s) =>
            `<button type="button" class="diff-chip" data-title-action="ship" data-title-id="${s.id}" title="${s.desc}"><span>${s.name.split(' ')[0]}</span></button>`,
        )
        .join('');
    }
    this.selectButton(this.shipRow, shipId);
    const ship = content.ships.get(shipId);
    if (!ship) return;
    const weapon = content.weapons.get(ship.defaultWeapons[0]!);
    this.shipName.textContent = ship.name;
    this.shipRole.textContent = ship.desc;
    this.shipWeapon.textContent = weapon?.name ?? ship.defaultWeapons[0]!;
    this.shipAbility.textContent = this.abilityName(ship.ability);
    this.shipAlt.textContent = weapon?.alt?.label ?? 'Overrun';
    this.shipAltDesc.textContent = weapon?.alt?.desc ?? '';
    this.hullStat.textContent = String(ship.hull);
    this.speedStat.textContent = ship.speed.toFixed(1);
    this.profileStat.textContent = ship.radius.toFixed(2);
    this.shipImage.src = `${import.meta.env.BASE_URL}art/ships/${ship.mesh}.webp`;
    this.shipImage.classList.remove('unavailable');
    this.shipImage.alt = `${ship.name} hull preview`;
    this.title.style.setProperty('--ship-hull', `${Math.min(100, (ship.hull / 135) * 100)}%`);
    this.title.style.setProperty('--ship-speed', `${Math.min(100, (ship.speed / 13.5) * 100)}%`);
    this.title.style.setProperty('--ship-profile', `${Math.min(100, (ship.radius / 0.65) * 100)}%`);
  }

  /** Highlight the chosen challenge mode on the title. */
  setChallenge(id: string): void {
    if (!this.challengeRow.childElementCount) {
      this.challengeRow.innerHTML = content.allChallenges
        .map(
          (c) =>
            `<button type="button" class="diff-chip" data-title-action="challenge" data-title-id="${c.id}" title="${c.desc}"><span>${c.name}</span></button>`,
        )
        .join('');
    }
    this.selectButton(this.challengeRow, id);
    this.challengeBrief.textContent = content.challenges.get(id)?.desc ?? '';
  }

  private selectButton(row: HTMLElement, id: string): void {
    for (const button of row.querySelectorAll<HTMLButtonElement>('.diff-chip')) {
      const selected = button.dataset.titleId === id;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  private abilityName(ability: string): string {
    switch (ability) {
      case 'shield':
        return 'Aegis shield';
      case 'debris':
        return 'Impact plating · passive';
      case 'bomb':
        return 'Timed field bomb';
      case 'cloak':
        return 'Signal cloak';
      case 'freeze':
        return 'Stasis pulse';
      default:
        return ability;
    }
  }

  hideAll(): void {
    const active = document.activeElement;
    this.title.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.over.classList.add('hidden');
    this.draft.classList.add('hidden');
    if (
      active instanceof HTMLElement &&
      (this.title.contains(active) ||
        this.pause.contains(active) ||
        this.over.contains(active) ||
        this.draft.contains(active))
    ) {
      active.blur();
    }
  }

  showPause(on: boolean): void {
    this.pause.classList.toggle('hidden', !on);
  }

  showGameOver(world: World): void {
    this.over.innerHTML = `
      <h2>SIGNAL LOST</h2>
      <p class="stat">SCORE — ${world.run.score.toLocaleString('en-US')}</p>
      <p class="stat">SECTOR — ${world.run.sector}</p>
      <p class="stat">DIFFICULTY — ${world.difficulty.name.toUpperCase()}</p>
      <p class="stat">CHALLENGE — ${world.challenge.name.toUpperCase()}</p>
      <p class="press">PRESS <b>ENTER</b> TO RETRY THE SORTIE</p>
      <p class="hint">upgrades &amp; credits are kept</p>`;
    this.over.classList.remove('hidden');
  }

  /** Pick-1-of-3 rogue-lite draft offer. */
  showDraft(options: readonly string[], levels: Record<string, number>, level: number): void {
    const active = document.activeElement;
    const focusedId =
      active instanceof HTMLElement && this.draft.contains(active)
        ? active.dataset.draftId
        : undefined;
    const cards = options
      .map((id, i) => {
        const d = content.drafts.get(id);
        if (!d) return '';
        const lvl = levels[id] ?? 0;
        const tier = lvl > 0 ? (ROMAN[lvl - 1] ?? '—') : '—';
        const next = ROMAN[lvl] ?? 'MAX';
        return `
          <button type="button" class="draft-card" data-draft-id="${id}">
            <span class="draft-key">${i + 1}</span>
            <span class="draft-name">${d.name}</span>
            <span class="draft-tier">TIER ${tier} → ${next}</span>
            <span class="draft-desc">${d.desc}</span>
          </button>`;
      })
      .join('');
    this.draft.innerHTML = `
      <h2>LEVEL ${level} — SYSTEMS ONLINE</h2>
      <p class="press">CHOOSE ONE — PRESS <b>1 / 2 / 3</b> OR SELECT A CARD</p>
      <div class="draft-row">${cards}</div>`;
    const draftCards = Array.from(this.draft.querySelectorAll<HTMLButtonElement>('.draft-card'));
    for (const card of draftCards) {
      const id = card.dataset.draftId;
      if (id) card.addEventListener('click', () => this.onDraft?.(id));
    }
    this.draft.classList.remove('hidden');
    const focusTarget =
      draftCards.find((card) => card.dataset.draftId === focusedId) ?? draftCards[0];
    focusTarget?.focus({ preventScroll: true });
  }

  hideDraft(): void {
    const active = document.activeElement;
    this.draft.classList.add('hidden');
    if (active instanceof HTMLElement && this.draft.contains(active)) active.blur();
  }
}
