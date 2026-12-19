/**
 * Input: keyboard → per-player InputState snapshots.
 *
 * Bindings are structured by player_id from day one; local co-op is just
 * another entry in `bindings` plus a second seat in the world.
 */
import type { InputState } from '../sim/world';

export interface BindingSet {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  fire: string[];
  alt: string[];
  power: string[];
}

export const P1_BINDINGS: BindingSet = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  // Guns are autofire; the fire binding exists for future trigger guns.
  fire: ['KeyJ'],
  alt: ['KeyK', 'ShiftLeft'],
  power: ['Space'],
};

const GLOBAL = {
  confirm: ['Enter', 'NumpadEnter'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
};

const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class InputManager {
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** player_id → bindings. Co-op adds 'p2' here. */
  private bindings: Record<string, BindingSet> = { p1: P1_BINDINGS };

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (SWALLOW.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.down.add(e.code);
    this.pressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private onBlur = (): void => {
    this.down.clear();
  };

  /** Continuous state for one player seat. */
  state(playerId: string): InputState {
    const b = this.bindings[playerId] ?? P1_BINDINGS;
    const held = (codes: string[]): boolean => codes.some((c) => this.down.has(c));
    return {
      up: held(b.up),
      down: held(b.down),
      left: held(b.left),
      right: held(b.right),
      fire: held(b.fire),
      alt: held(b.alt),
      power: held(b.power),
    };
  }

  /** Edge-triggered global actions (consume-once per frame). */
  confirm(): boolean {
    return this.consume(GLOBAL.confirm);
  }
  pause(): boolean {
    return this.consume(GLOBAL.pause);
  }
  mute(): boolean {
    return this.consume(GLOBAL.mute);
  }

  /** Digit keys 1..9 pressed this frame (shop hotkeys), or null. */
  digit(): number | null {
    for (let d = 1; d <= 9; d++) {
      if (this.pressed.has(`Digit${d}`)) return d;
    }
    return null;
  }

  /** Left/right arrow pressed this frame (-1 / 1), or 0. */
  arrow(): -1 | 0 | 1 {
    if (this.pressed.has('ArrowLeft') || this.pressed.has('KeyA')) return -1;
    if (this.pressed.has('ArrowRight') || this.pressed.has('KeyD')) return 1;
    return 0;
  }

  private consume(codes: string[]): boolean {
    for (const c of codes) {
      if (this.pressed.has(c)) {
        this.pressed.delete(c);
        return true;
      }
    }
    return false;
  }

  /** Call once per frame after all consumers have polled. */
  endFrame(): void {
    this.pressed.clear();
  }
}
