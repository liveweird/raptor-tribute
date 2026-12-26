/**
 * Input: keyboard + gamepad → per-player InputState snapshots.
 *
 * Bindings are structured by player_id from day one; local co-op is just
 * another entry in `bindings` plus a second seat in the world. Gamepads
 * map into the very same per-seat structure: seat p1 takes pad 0, p2 pad 1.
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

/** Co-op P1: WASD only — the arrows belong to seat two. */
const P1_COOP: BindingSet = {
  up: ['KeyW'],
  down: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  fire: ['KeyJ'],
  alt: ['KeyK', 'ShiftLeft'],
  power: ['Space'],
};

/** Co-op P2: arrows to fly, numpad (or ,/./;) to fight. */
export const P2_BINDINGS: BindingSet = {
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  fire: ['Numpad1', 'Comma'],
  alt: ['Numpad2', 'Period'],
  power: ['Numpad3', 'Semicolon'],
};

const GLOBAL = {
  confirm: ['Enter', 'NumpadEnter'],
  pause: ['KeyP', 'Escape'],
  mute: ['KeyM'],
  verify: ['KeyR'],
};

const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// ------------------------------------------------------------ gamepads

/** Structural view of a Gamepad — testable without the DOM. */
export interface PadLike {
  axes: readonly number[];
  buttons: ReadonlyArray<{ pressed: boolean }>;
}

/** Connected gamepads, or [] where the API is unavailable (jsdom). */
function gamepads(): readonly (Gamepad | null)[] {
  const nav = navigator as unknown as { getGamepads?: () => (Gamepad | null)[] };
  return nav.getGamepads?.() ?? [];
}

/** Standard-layout buttons: face A/B/X/Y, shoulders, triggers, start/select. */
export const PAD_BUTTONS = {
  /** A / Cross, right trigger, right bumper. */
  fire: [0, 7, 5],
  /** Left bumper, left trigger — alternate fire is a hold. */
  alt: [4, 6],
  /** X — power-up trigger. */
  power: [2],
  confirm: [9], // Start / Options
  pause: [8], // Select / Share
  /** Title flight-deck controls on a standard-layout pad. */
  titleDifficultyPrev: [14], // D-pad left
  titleDifficultyNext: [15], // D-pad right
  titleHullPrev: [4], // LB
  titleHullNext: [5], // RB
  titleChallenge: [2], // X / Square
  titleCoop: [3], // Y / Triangle
  titleShake: [10], // left stick press
  titleFlash: [11], // right stick press
  lobby: [1], // B / Circle, opens or leaves the online lobby
  lobbyHost: [0], // A / Cross, hosts or launches
} as const;

/** Stick deadzone; below this the axis reads as centred. */
export const PAD_DEADZONE = 0.25;

export const padHeld = (pad: PadLike, indices: readonly number[]): boolean =>
  indices.some((i) => pad.buttons[i]?.pressed === true);

const padAxis = (pad: PadLike, axis: number): number => {
  const v = pad.axes[axis] ?? 0;
  return Math.abs(v) < PAD_DEADZONE ? 0 : v;
};

/** One pad → the same InputState shape the keyboard produces. */
export function padState(pad: PadLike): InputState {
  const ax = padAxis(pad, 0);
  const ay = padAxis(pad, 1);
  return {
    up: ay < -0.5 || padHeld(pad, [12]), // dpad up
    down: ay > 0.5 || padHeld(pad, [13]),
    left: ax < -0.5 || padHeld(pad, [14]),
    right: ax > 0.5 || padHeld(pad, [15]),
    fire: padHeld(pad, PAD_BUTTONS.fire),
    alt: padHeld(pad, PAD_BUTTONS.alt),
    power: padHeld(pad, PAD_BUTTONS.power),
  };
}

export class InputManager {
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** player_id → bindings. Co-op adds 'p2' here. */
  private bindings: Record<string, BindingSet> = { p1: P1_BINDINGS };
  /** Seat → gamepad index. Co-op seats line up with connected pads. */
  private padSeat: Record<string, number> = { p1: 0, p2: 1 };

  /** Swap the keyboard bindings for co-op: P1 keeps WASD, P2 takes over
   *  the arrows. Call before attaching seats; idempotent. */
  setCoop(on: boolean): void {
    this.bindings = on ? { p1: P1_COOP, p2: P2_BINDINGS } : { p1: P1_BINDINGS };
  }

  /** Title-screen co-op toggle (C), consume-once. */
  coopToggle(): boolean {
    return this.consume(['KeyC']) || this.consumePad(PAD_BUTTONS.titleCoop);
  }

  /** Title-screen hull cycle (V / either shoulder), consume-once. */
  hullToggle(): boolean {
    return this.hullDirection() !== 0;
  }

  /** Hull direction gives gamepads two-way shoulder navigation. */
  hullDirection(): -1 | 0 | 1 {
    if (this.consume(['KeyV']) || this.consumePad(PAD_BUTTONS.titleHullNext)) return 1;
    if (this.consumePad(PAD_BUTTONS.titleHullPrev)) return -1;
    return 0;
  }

  /** Title-screen challenge cycle (X), consume-once. */
  challengeToggle(): boolean {
    return this.consume(['KeyX']) || this.consumePad(PAD_BUTTONS.titleChallenge);
  }

  /** Title-screen screen-shake toggle (H), consume-once. */
  shakeToggle(): boolean {
    return this.consume(['KeyH']) || this.consumePad(PAD_BUTTONS.titleShake);
  }

  /** Title-screen reduced-flashes toggle (F), consume-once. */
  flashToggle(): boolean {
    return this.consume(['KeyF']) || this.consumePad(PAD_BUTTONS.titleFlash);
  }
  /** Per-pad previous button states, for edge detection. */
  private padPrev = new Map<number, boolean[]>();
  /** Buttons pressed this frame across all pads (edge-triggered globals). */
  private padEdges = new Set<number>();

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
    const target = e.target as { tagName?: string; isContentEditable?: boolean } | null;
    if (
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable
    ) {
      return;
    }
    if (SWALLOW.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    this.down.add(e.code);
    this.pressed.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  private onBlur = (): void => {
    // Drop every transient edge: a key or button left down during a blur
    // must not fire (or stick) when the window regains focus.
    this.down.clear();
    this.pressed.clear();
    this.padEdges.clear();
    // Snapshot pad buttons as "already seen" so a held button does not
    // re-edge on the next poll after refocus.
    this.padPrev.clear();
    for (const gp of gamepads()) {
      if (gp)
        this.padPrev.set(
          gp.index,
          gp.buttons.map((b) => b.pressed),
        );
    }
  };

  /** Poll every connected pad; record press edges. Call once per frame. */
  pollPads(): void {
    this.padEdges.clear();
    const pads = gamepads();
    for (const gp of pads) {
      if (!gp) continue;
      const prev = this.padPrev.get(gp.index) ?? [];
      gp.buttons.forEach((b, i) => {
        if (b.pressed && !prev[i]) this.padEdges.add(i);
      });
      this.padPrev.set(
        gp.index,
        gp.buttons.map((b) => b.pressed),
      );
    }
  }

  private padFor(playerId: string): PadLike | null {
    const idx = this.padSeat[playerId];
    if (idx === undefined) return null;
    const gp = gamepads()[idx];
    return gp ?? null;
  }

  /** Continuous state for one player seat (keyboard OR gamepad). */
  state(playerId: string): InputState {
    const b = this.bindings[playerId];
    if (!b) {
      // Unknown seat: neutral, never silently drive seat one's bindings.
      return {
        up: false,
        down: false,
        left: false,
        right: false,
        fire: false,
        alt: false,
        power: false,
      };
    }
    const held = (codes: string[]): boolean => codes.some((c) => this.down.has(c));
    const state: InputState = {
      up: held(b.up),
      down: held(b.down),
      left: held(b.left),
      right: held(b.right),
      fire: held(b.fire),
      alt: held(b.alt),
      power: held(b.power),
    };
    const pad = this.padFor(playerId);
    if (pad) {
      const ps = padState(pad);
      state.up ||= ps.up;
      state.down ||= ps.down;
      state.left ||= ps.left;
      state.right ||= ps.right;
      state.fire ||= ps.fire;
      state.alt ||= ps.alt;
      state.power ||= ps.power;
    }
    return state;
  }

  /** Edge-triggered global actions (consume-once per frame). */
  confirm(): boolean {
    return this.consume(GLOBAL.confirm) || this.consumePad(PAD_BUTTONS.confirm);
  }
  pause(): boolean {
    return this.consume(GLOBAL.pause) || this.consumePad(PAD_BUTTONS.pause);
  }
  mute(): boolean {
    return this.consume(GLOBAL.mute);
  }
  /** Title-screen replay verification (R). */
  verify(): boolean {
    return this.consume(GLOBAL.verify);
  }

  /** Title-screen online room lobby (O). */
  online(): boolean {
    return this.consume(['KeyO']) || this.consumePad(PAD_BUTTONS.lobby);
  }

  onlineBack(): boolean {
    return this.pause() || this.consumePad(PAD_BUTTONS.lobby);
  }

  onlineHost(): boolean {
    return this.consumePad(PAD_BUTTONS.lobbyHost);
  }

  /** Digit keys 1..9 (top row or numpad) pressed this frame, consume-once. */
  digit(): number | null {
    for (let d = 1; d <= 9; d++) {
      for (const code of [`Digit${d}`, `Numpad${d}`]) {
        if (this.pressed.has(code)) {
          this.pressed.delete(code);
          return d;
        }
      }
    }
    return null;
  }

  /** Left/right arrow pressed this frame (-1 / 1), or 0. */
  arrow(): -1 | 0 | 1 {
    if (this.pressed.has('ArrowLeft') || this.pressed.has('KeyA')) return -1;
    if (this.pressed.has('ArrowRight') || this.pressed.has('KeyD')) return 1;
    if (this.consumePad(PAD_BUTTONS.titleDifficultyPrev)) return -1;
    if (this.consumePad(PAD_BUTTONS.titleDifficultyNext)) return 1;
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

  private consumePad(indices: readonly number[]): boolean {
    for (const i of indices) {
      if (this.padEdges.has(i)) {
        this.padEdges.delete(i);
        return true;
      }
    }
    return false;
  }

  /** Call once per frame after all consumers have polled. */
  endFrame(): void {
    this.pressed.clear();
    this.padEdges.clear();
  }
}
