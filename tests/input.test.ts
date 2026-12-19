import { describe, expect, it } from 'vitest';
import { PAD_BUTTONS, padState, type PadLike } from '../src/game/input';

/** Build a fake pad: axes + a set of held button indices. */
function pad(axes: readonly number[] = [0, 0], held: readonly number[] = []): PadLike {
  return {
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i) })),
  };
}

describe('gamepad → InputState', () => {
  it('maps the left stick with a deadzone', () => {
    expect(padState(pad([0.9, 0])).right).toBe(true);
    expect(padState(pad([-0.9, 0])).left).toBe(true);
    expect(padState(pad([0, -0.9])).up).toBe(true);
    expect(padState(pad([0, 0.9])).down).toBe(true);
    // Inside the deadzone reads as centred.
    const centred = padState(pad([0.1, -0.2]));
    expect(centred.up || centred.down || centred.left || centred.right).toBe(false);
  });

  it('maps the dpad', () => {
    expect(padState(pad([0, 0], [12])).up).toBe(true);
    expect(padState(pad([0, 0], [13])).down).toBe(true);
    expect(padState(pad([0, 0], [14])).left).toBe(true);
    expect(padState(pad([0, 0], [15])).right).toBe(true);
  });

  it('maps fire / alt / power buttons', () => {
    for (const b of PAD_BUTTONS.fire) expect(padState(pad([0, 0], [b])).fire).toBe(true);
    for (const b of PAD_BUTTONS.alt) expect(padState(pad([0, 0], [b])).alt).toBe(true);
    for (const b of PAD_BUTTONS.power) expect(padState(pad([0, 0], [b])).power).toBe(true);
  });

  it('leaves untouched actions false on a neutral pad', () => {
    const s = padState(pad());
    expect(s).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
      fire: false,
      alt: false,
      power: false,
    });
  });

  it('combines stick and buttons in one state', () => {
    const s = padState(pad([-0.8, 0.8], [0, 4]));
    expect(s.left).toBe(true);
    expect(s.down).toBe(true);
    expect(s.fire).toBe(true); // A
    expect(s.alt).toBe(true); // LB
    expect(s.up || s.right || s.power).toBe(false);
  });
});
