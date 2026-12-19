/**
 * Full-screen states: title, pause, game over, draft picks. DOM overlays.
 */
import { content } from '../content/registry';
import type { World } from '../sim/world';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export class Screens {
  private title: HTMLElement;
  private pause: HTMLElement;
  private over: HTMLElement;
  private draft: HTMLElement;

  constructor(parent: HTMLElement) {
    this.title = document.createElement('div');
    this.title.className = 'screen title';
    this.title.innerHTML = `
      <h1>RAPTOR<br/>TRIBUTE</h1>
      <p class="tag">a vertical-slice tribute to Raptor &amp; Tyrian</p>
      <p class="press">PRESS <b>ENTER</b> TO LAUNCH</p>
      <div class="controls">
        <span>MOVE — WASD / arrows</span>
        <span>GUNS — AUTOFIRE</span>
        <span>BOMB — B</span>
        <span>PAUSE — P</span>
        <span>MUTE — M</span>
      </div>`;
    parent.appendChild(this.title);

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
  }

  showTitle(): void {
    this.title.classList.remove('hidden');
  }

  hideAll(): void {
    this.title.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.over.classList.add('hidden');
    this.draft.classList.add('hidden');
  }

  showPause(on: boolean): void {
    this.pause.classList.toggle('hidden', !on);
  }

  showGameOver(world: World): void {
    this.over.innerHTML = `
      <h2>SIGNAL LOST</h2>
      <p class="stat">SCORE — ${world.run.score.toLocaleString('en-US')}</p>
      <p class="stat">SECTOR — ${world.run.sector}</p>
      <p class="press">PRESS <b>ENTER</b> TO RETRY THE SORTIE</p>
      <p class="hint">upgrades &amp; credits are kept</p>`;
    this.over.classList.remove('hidden');
  }

  /** Pick-1-of-3 rogue-lite draft offer. */
  showDraft(
    options: readonly string[],
    levels: Record<string, number>,
    level: number,
  ): void {
    const cards = options
      .map((id, i) => {
        const d = content.drafts.get(id);
        if (!d) return '';
        const lvl = levels[id] ?? 0;
        const tier = lvl > 0 ? ROMAN[lvl - 1] : '—';
        const next = ROMAN[lvl] ?? 'MAX';
        return `
          <div class="draft-card">
            <div class="draft-key">${i + 1}</div>
            <h3>${d.name}</h3>
            <p class="draft-tier">TIER ${tier} → ${next}</p>
            <p class="draft-desc">${d.desc}</p>
          </div>`;
      })
      .join('');
    this.draft.innerHTML = `
      <h2>LEVEL ${level} — SYSTEMS ONLINE</h2>
      <p class="press">CHOOSE ONE — PRESS <b>1 / 2 / 3</b></p>
      <div class="draft-row">${cards}</div>`;
    this.draft.classList.remove('hidden');
  }

  hideDraft(): void {
    this.draft.classList.add('hidden');
  }
}