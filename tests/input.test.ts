import { afterEach, describe, expect, it } from 'vitest';
import { InputManager, PAD_BUTTONS, padState, type PadLike } from '../src/game/input';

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

// ------------------------------------------------- keyboard (stubbed DOM)

type FakeEvent = {
  code: string;
  repeat?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
  preventDefault?: () => void;
};

const globalStore = globalThis as Record<string, unknown>;
let restoreGlobals: (() => void) | null = null;

afterEach(() => {
  restoreGlobals?.();
  restoreGlobals = null;
});

/** Attach a fresh InputManager to a fake window/navigator. */
function setup(pads: PadLike[] = []): {
  input: InputManager;
  key: (type: 'keydown' | 'keyup', code: string, opts?: Partial<FakeEvent>) => void;
  blur: () => void;
} {
  const handlers = new Map<string, (e: KeyboardEvent) => void>();
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (type: string, h: (e: KeyboardEvent) => void) => handlers.set(type, h),
      removeEventListener: (type: string) => handlers.delete(type),
    },
  });
  // navigator is getter-only on globalThis in Node; replace the descriptor.
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { getGamepads: () => pads },
  });
  restoreGlobals = () => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalStore.window;
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete globalStore.navigator;
  };
  const input = new InputManager();
  input.attach();
  return {
    input,
    key: (type, code, opts = {}) =>
      handlers.get(type)?.({
        code,
        repeat: false,
        target: null,
        preventDefault: () => undefined,
        ...opts,
      } as unknown as KeyboardEvent),
    blur: () => handlers.get('blur')?.({} as unknown as KeyboardEvent),
  };
}

describe('InputManager keyboard', () => {
  it('keydown drives held state and keyup releases it', () => {
    const { input, key } = setup();
    expect(input.state('p1').up).toBe(false);
    key('keydown', 'KeyW');
    expect(input.state('p1').up).toBe(true);
    key('keyup', 'KeyW');
    expect(input.state('p1').up).toBe(false);
  });

  it('global actions are consume-once and repeats do not re-edge', () => {
    const { input, key } = setup();
    key('keydown', 'Enter');
    expect(input.confirm()).toBe(true);
    expect(input.confirm()).toBe(false);
    key('keydown', 'Enter', { repeat: true });
    expect(input.confirm()).toBe(false);
  });

  it('swallows game keys but not ordinary ones', () => {
    const { key } = setup();
    let swallowed = false;
    key('keydown', 'Space', { preventDefault: () => (swallowed = true) });
    expect(swallowed).toBe(true);
    swallowed = false;
    key('keydown', 'KeyW', { preventDefault: () => (swallowed = true) });
    expect(swallowed).toBe(false);
  });

  it('ignores keys typed into form fields', () => {
    const { input, key } = setup();
    key('keydown', 'KeyW', { target: { tagName: 'INPUT' } });
    expect(input.state('p1').up).toBe(false);
    key('keydown', 'KeyW', { target: { tagName: 'BODY', isContentEditable: true } });
    expect(input.state('p1').up).toBe(false);
  });

  it('unknown seats read neutral instead of falling back to P1', () => {
    const { input, key } = setup();
    key('keydown', 'KeyW');
    expect(input.state('p3')).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
      fire: false,
      alt: false,
      power: false,
    });
    // Solo mode has no p2 binding either — no P1 fallback there.
    expect(input.state('p2').up).toBe(false);
  });

  it('co-op swaps P1 to WASD-only and gives P2 the arrows', () => {
    const { input, key } = setup();
    input.setCoop(true);
    key('keydown', 'ArrowUp');
    expect(input.state('p2').up).toBe(true);
    expect(input.state('p1').up).toBe(false);
    key('keydown', 'KeyW');
    expect(input.state('p1').up).toBe(true);
    expect(input.state('p2').up).toBe(true); // both held, distinct seats
    input.setCoop(false);
    expect(input.state('p1').up).toBe(true); // ArrowUp + KeyW both drive P1 solo
    expect(input.state('p2').up).toBe(false);
  });

  it('digit() accepts top-row and numpad digits, consume-once', () => {
    const { input, key } = setup();
    expect(input.digit()).toBeNull();
    key('keydown', 'Digit3');
    expect(input.digit()).toBe(3);
    expect(input.digit()).toBeNull();
    key('keydown', 'Numpad2');
    expect(input.digit()).toBe(2);
    expect(input.digit()).toBeNull();
  });

  it('arrow() reports direction and endFrame clears edges', () => {
    const { input, key } = setup();
    expect(input.arrow()).toBe(0);
    key('keydown', 'ArrowLeft');
    expect(input.arrow()).toBe(-1);
    input.endFrame(); // edges clear at frame end, like Game does
    key('keydown', 'KeyD');
    expect(input.arrow()).toBe(1);
    input.endFrame();
    expect(input.arrow()).toBe(0);
  });

  it('blur drops held keys and pending edges', () => {
    const { input, key, blur } = setup();
    key('keydown', 'KeyW');
    key('keydown', 'Enter');
    blur();
    expect(input.state('p1').up).toBe(false);
    expect(input.confirm()).toBe(false);
  });

  it('blur does not re-edge a pad button held through the blur', () => {
    const held = pad([0, 0], [PAD_BUTTONS.confirm[0]]);
    const { input, blur } = setup([held]);
    input.pollPads();
    expect(input.confirm()).toBe(true);
    input.pollPads(); // still held: no new edge
    expect(input.confirm()).toBe(false);
    blur();
    input.pollPads(); // snapshot on blur: still held, still no edge
    expect(input.confirm()).toBe(false);
  });

  it('maps every flight-deck action to practical gamepad controls', () => {
    const pads = [pad()];
    const { input } = setup(pads);
    input.pollPads();
    const press = (button: number): void => {
      pads[0] = pad([0, 0], [button]);
      input.pollPads();
    };
    const release = (): void => {
      pads[0] = pad();
      input.pollPads();
    };

    press(PAD_BUTTONS.titleDifficultyPrev[0]);
    expect(input.arrow()).toBe(-1);
    release();
    press(PAD_BUTTONS.titleDifficultyNext[0]);
    expect(input.arrow()).toBe(1);
    release();
    press(PAD_BUTTONS.titleHullPrev[0]);
    expect(input.hullDirection()).toBe(-1);
    release();
    press(PAD_BUTTONS.titleHullNext[0]);
    expect(input.hullDirection()).toBe(1);
    release();
    press(PAD_BUTTONS.titleChallenge[0]);
    expect(input.challengeToggle()).toBe(true);
    release();
    press(PAD_BUTTONS.titleCoop[0]);
    expect(input.coopToggle()).toBe(true);
    release();
    press(PAD_BUTTONS.titleShake[0]);
    expect(input.shakeToggle()).toBe(true);
    release();
    press(PAD_BUTTONS.titleFlash[0]);
    expect(input.flashToggle()).toBe(true);
    release();
    press(PAD_BUTTONS.lobby[0]);
    expect(input.online()).toBe(true);
    expect(input.onlineBack()).toBe(false); // the opening press cannot also close the lobby
    release();
    press(PAD_BUTTONS.lobby[0]);
    expect(input.onlineBack()).toBe(true);
    release();
    press(PAD_BUTTONS.lobbyHost[0]);
    expect(input.onlineHost()).toBe(true);
    release();
    press(PAD_BUTTONS.confirm[0]);
    expect(input.confirm()).toBe(true);
  });

  it('shake and flash toggles are consume-once', () => {
    const { input, key } = setup();
    key('keydown', 'KeyH');
    expect(input.shakeToggle()).toBe(true);
    expect(input.shakeToggle()).toBe(false);
    key('keydown', 'KeyF');
    expect(input.flashToggle()).toBe(true);
    expect(input.flashToggle()).toBe(false);
  });

  it('detach stops listening', () => {
    const { input, key } = setup();
    input.detach();
    key('keydown', 'KeyW');
    expect(input.state('p1').up).toBe(false);
  });
});
