/**
 * Full-screen states: title, pause, game over. DOM overlays.
 */
import type { World } from '../sim/world';

export class Screens {
  private title: HTMLElement;
  private pause: HTMLElement;
  private over: HTMLElement;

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
  }

  showTitle(): void {
    this.title.classList.remove('hidden');
  }

  hideAll(): void {
    this.title.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.over.classList.add('hidden');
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
}