/**
 * Full-screen states: title, pause, game over, draft picks. DOM overlays.
 */
import { content } from '../content/registry';
import type { World } from '../sim/world';
import { keepButtonKeysFromGame } from './keyboard';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export class Screens {
  private title: HTMLElement;
  private pause: HTMLElement;
  private over: HTMLElement;
  private draft: HTMLElement;
  private diffRow: HTMLElement;
  private coopRow: HTMLElement;
  private shipRow: HTMLElement;
  private loadoutRow: HTMLElement;
  private challengeRow: HTMLElement;
  private shakeRow: HTMLElement;
  private flashRow: HTMLElement;
  private notice: HTMLElement;
  private noticeTimer: number | undefined;
  private onDraft: ((id: string) => void) | undefined;

  constructor(parent: HTMLElement, onOnline?: () => void, onDraft?: (id: string) => void) {
    this.onDraft = onDraft;
    this.title = document.createElement('div');
    this.title.className = 'screen title';
    this.title.tabIndex = -1;
    this.title.setAttribute('aria-label', 'Raptor Tribute');
    this.title.innerHTML = `
      <h1>RAPTOR<br/>TRIBUTE</h1>
      <p class="tag">a vertical-slice tribute to Raptor &amp; Tyrian</p>
      <div class="diff-row" role="group" aria-label="Difficulty"></div>
      <div class="hangar-row ships" role="group" aria-label="Hull"></div>
      <div class="hangar-row loadouts" role="group" aria-label="Loadout"></div>
      <div class="hangar-row challenges" role="group" aria-label="Challenge"></div>
      <p class="coop-row">2P CO-OP — C</p>
      <p class="access-row shake-row">SCREEN SHAKE — H</p>
      <p class="access-row flash-row">REDUCED FLASHES — F</p>
      <button class="online-open" type="button">ONLINE CO-OP — ROOM CODE</button>
      <p class="press">PRESS <b>ENTER</b> TO LAUNCH</p>
      <div class="controls">
        <span>MOVE — WASD / arrows / stick</span>
        <span>GUNS — AUTOFIRE</span>
        <span>ABILITY — SPACE / X</span>
        <span>ALT FIRE — K (hold) / LB</span>
        <span>DIFFICULTY — ← → / 1-3</span>
        <span>HULL — V</span>
        <span>LOADOUT — B</span>
        <span>CHALLENGE — X</span>
        <span>CO-OP — C (P2: arrows + ,/./;)</span>
        <span>SCREEN SHAKE — H</span>
        <span>REDUCED FLASHES — F</span>
        <span>ONLINE — O / ROOM CODE</span>
        <span>PAUSE — P / START</span>
        <span>MUTE — M</span>
        <span>REPLAY CHECK — R</span>
      </div>
      <p class="notice hidden" role="status" aria-live="polite"></p>`;
    this.diffRow = this.title.querySelector('.diff-row')!;
    this.coopRow = this.title.querySelector('.coop-row')!;
    this.shipRow = this.title.querySelector('.hangar-row.ships')!;
    this.loadoutRow = this.title.querySelector('.hangar-row.loadouts')!;
    this.challengeRow = this.title.querySelector('.hangar-row.challenges')!;
    this.shakeRow = this.title.querySelector('.shake-row')!;
    this.flashRow = this.title.querySelector('.flash-row')!;
    this.notice = this.title.querySelector('.notice')!;
    this.title.querySelector('.online-open')!.addEventListener('click', () => onOnline?.());
    parent.appendChild(this.title);
    this.setDifficulty('pilot');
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
    const chips = content.allDifficulties
      .map((d, i) => {
        const sel = d.id === id ? ' selected' : '';
        return `<span class="diff-chip${sel}" title="${d.name}">
        <b>${i + 1}</b> ${d.name.toUpperCase()}</span>`;
      })
      .join('');
    this.diffRow.innerHTML = chips;
  }

  /** Light the co-op toggle on the title while two seats are armed. */
  setCoop(on: boolean): void {
    this.coopRow.classList.toggle('on', on);
    this.coopRow.textContent = on ? '2P CO-OP — ON' : '2P CO-OP — C';
  }

  /** Light the screen-shake toggle on the title. */
  setShake(on: boolean): void {
    this.shakeRow.classList.toggle('on', on);
    this.shakeRow.textContent = on ? 'SCREEN SHAKE — ON' : 'SCREEN SHAKE — H';
  }

  /** Light the reduced-flashes toggle on the title. */
  setFlashReduced(on: boolean): void {
    this.flashRow.classList.toggle('on', on);
    this.flashRow.textContent = on ? 'REDUCED FLASHES — ON' : 'REDUCED FLASHES — F';
  }

  /** Highlight the chosen hull and loadout kit on the title hangar rows. */
  setHangar(shipId: string, loadoutId: string): void {
    const chips = (
      ids: readonly string[],
      sel: string,
      label: (id: string) => string,
      title: (id: string) => string | undefined,
    ) =>
      ids
        .map(
          (id) =>
            `<span class="diff-chip${id === sel ? ' selected' : ''}" title="${title(id) ?? ''}">${label(id)}</span>`,
        )
        .join('');
    this.shipRow.innerHTML = chips(
      content.allShips.map((s) => s.id),
      shipId,
      (id) => id.toUpperCase(),
      (id) => content.ships.get(id)?.desc,
    );
    this.loadoutRow.innerHTML = chips(
      content.allLoadouts.map((l) => l.id),
      loadoutId,
      (id) => id.toUpperCase(),
      (id) => content.allLoadouts.find((l) => l.id === id)?.desc,
    );
  }

  /** Highlight the chosen challenge mode on the title. */
  setChallenge(id: string): void {
    const chips = content.allChallenges
      .map(
        (c) =>
          `<span class="diff-chip${c.id === id ? ' selected' : ''}" title="${c.desc}">${c.name.toUpperCase()}</span>`,
      )
      .join('');
    this.challengeRow.innerHTML = chips;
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
