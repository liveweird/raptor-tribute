/**
 * AudioEngine: procedural Web Audio — zero audio assets.
 *
 * SFX are tiny synth recipes; music is a lookahead-scheduled sequencer
 * (bass + arp + hats) whose tempo/root come from the biome data and which
 * opens up when the boss shows up.
 */
import { content } from '../content/registry';
import type { Biome } from '../content/schemas';

export const midi = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

// Music sequencer shapes (pure, so the pattern can be tested without WebAudio).
/** i – VI – III – VII in semitones over the biome root, one chord per bar. */
export const chordOffsetForBar = (bar: number): number => [0, -4, 3, -5][bar % 4]!;
/** Cycling minor triad + octave for the arp. */
export const arpIntervalForStep = (s16: number): number => [0, 3, 7, 12, 7, 3][s16 % 6]!;
/** Bass octave jump on even steps, `null` on off-steps. */
export function bassOctaveForStep(s16: number): number | null {
  if (s16 % 2 !== 0) return null;
  return s16 === 0 ? 12 : 0;
}
/** Hat peak: accents on the quarter-note steps. */
export const hatPeakForStep = (s16: number): number => (s16 % 4 === 0 ? 0.1 : 0.04);
/** Seconds per 16th note at `bpm`. */
export const stepSeconds = (bpm: number): number => 60 / bpm / 4;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;

  // music sequencer state
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTime = 0;
  private step = 0;
  private bpm = 132;
  private root = 45;
  private bossMode = false;

  // sustained beam hum state
  private humOscs: OscillatorNode[] = [];
  private humGain: GainNode | null = null;

  /** Create/resume the context. MUST be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);

    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  // ------------------------------------------------------------ synth bits

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    t0: number,
    dur: number,
    peak: number,
    dest?: AudioNode,
  ): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest ?? this.sfx!);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  private noise(
    t0: number,
    dur: number,
    peak: number,
    filterType: BiquadFilterType,
    f0: number,
    f1: number,
  ): void {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.sfx!);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  private get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  // ------------------------------------------------------------------ sfx

  shot(weaponId: string, owner: 'player' | 'enemy'): void {
    if (!this.ctx) return;
    const w = content.weapons.get(weaponId);
    const t = this.now;
    const pitch = owner === 'enemy' ? 0.55 : 1;
    const vol = owner === 'enemy' ? 0.05 : 0.09;
    switch (w?.kind ?? 'bullet') {
      case 'laser':
        this.tone('sawtooth', 1300 * pitch, 240 * pitch, t, 0.11, vol);
        break;
      case 'missile':
        this.noise(t, 0.24, vol * 0.8, 'bandpass', 380, 1400);
        break;
      default:
        this.tone('square', 640 * pitch, 170 * pitch, t, 0.07, vol);
        this.noise(t, 0.02, vol * 0.5, 'highpass', 3000, 3000);
    }
  }

  hit(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.noise(t, 0.05, 0.1, 'highpass', 900, 900);
    this.tone('square', 300, 120, t, 0.04, 0.06);
  }

  /** Armor/i-frame deflection: quick metallic tink, clearly not a hit. */
  ricochet(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone('square', 1900, 620, t, 0.05, 0.05);
    this.noise(t, 0.04, 0.05, 'bandpass', 2600, 1400);
  }

  explosion(scale: number): void {
    if (!this.ctx) return;
    const t = this.now;
    const dur = 0.32 + Math.min(0.4, scale * 0.12);
    this.noise(t, dur, 0.22 + Math.min(0.2, scale * 0.06), 'lowpass', 950, 90);
    this.tone('sine', 130, 38, t, dur * 0.9, 0.28);
    if (scale > 1.6) this.noise(t + 0.06, dur, 0.14, 'lowpass', 500, 60);
  }

  pickup(kind: 'credit' | 'repair' | 'shield' | 'xp' | 'speed' | 'powerup' | 'weapon'): void {
    if (!this.ctx) return;
    const t = this.now;
    switch (kind) {
      case 'credit':
        this.tone('sine', 660, 660, t, 0.05, 0.09);
        this.tone('sine', 990, 990, t + 0.055, 0.06, 0.09);
        break;
      case 'repair':
        this.tone('sine', 520, 780, t, 0.12, 0.1);
        break;
      case 'shield':
        this.tone('sine', 440, 880, t, 0.16, 0.1);
        this.tone('triangle', 660, 1320, t + 0.05, 0.14, 0.07);
        break;
      case 'xp':
        // Quick bright blip — knowledge acquired.
        this.tone('triangle', 880, 1320, t, 0.08, 0.08);
        break;
      case 'speed':
        this.tone('square', 500, 1000, t, 0.09, 0.07);
        this.tone('square', 750, 1500, t + 0.07, 0.09, 0.07);
        break;
      case 'powerup':
        this.tone('square', 392, 523, t, 0.09, 0.08);
        this.tone('square', 523, 784, t + 0.08, 0.1, 0.08);
        break;
      case 'weapon':
        // Rising three-note arpeggio — a gun acquired.
        this.tone('square', 523, 523, t, 0.07, 0.08);
        this.tone('square', 659, 659, t + 0.07, 0.07, 0.08);
        this.tone('square', 880, 880, t + 0.14, 0.1, 0.09);
        break;
    }
  }

  /** A power-up charge loosed: one voice per system. */
  powerActivate(powerUpId: string): void {
    if (!this.ctx) return;
    const t = this.now;
    switch (powerUpId) {
      case 'field':
        // Force field spinning up: swelling glassy chord.
        this.tone('sine', 330, 660, t, 0.25, 0.1);
        this.tone('sine', 495, 990, t + 0.06, 0.22, 0.08);
        break;
      case 'cloak':
        // Desaturating sweep — the ship slips off the sensors.
        this.tone('sine', 1200, 300, t, 0.3, 0.08);
        break;
      case 'ray':
        // Prism lance charging: rising sawtooth snap.
        this.tone('sawtooth', 220, 880, t, 0.18, 0.09);
        break;
      default:
        this.tone('square', 523, 784, t, 0.1, 0.08);
        break;
    }
  }

  /** Shield bubble absorbing a hit: bright glassy ping. */
  shieldHit(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone('sine', 1500, 900, t, 0.09, 0.09);
    this.noise(t, 0.05, 0.05, 'bandpass', 3200, 1800);
  }

  /**
   * Sustained beam hum: a low detuned drone that holds while a corridor is
   * cutting and fades out when it stops. Idempotent — safe to call every
   * frame with the current beam state.
   */
  setBeamHum(on: boolean): void {
    if (!this.ctx || !this.sfx) return;
    if (on && this.humOscs.length === 0) {
      const t = this.now;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055, t + 0.09);
      g.connect(this.sfx);
      this.humGain = g;
      // Two detuned saws over a sub sine: a cutting drone, not a beep.
      const voices: Array<[OscillatorType, number]> = [
        ['sawtooth', 84],
        ['sawtooth', 90.5],
        ['sine', 42],
      ];
      for (const [type, f] of voices) {
        const o = this.ctx.createOscillator();
        o.type = type;
        o.frequency.value = f;
        o.connect(g);
        o.start(t);
        this.humOscs.push(o);
      }
    } else if (!on && this.humOscs.length > 0) {
      const t = this.now;
      const g = this.humGain!;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      for (const o of this.humOscs) o.stop(t + 0.16);
      this.humOscs = [];
      this.humGain = null;
    }
  }

  /** One-time-use bomb: the big one. */
  bombDetonate(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.noise(t, 0.6, 0.3, 'lowpass', 1400, 60);
    this.tone('sine', 160, 30, t, 0.55, 0.32);
    this.tone('sawtooth', 90, 24, t + 0.03, 0.5, 0.16);
  }

  playerHurt(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.noise(t, 0.12, 0.16, 'lowpass', 600, 150);
    this.tone('sawtooth', 220, 70, t, 0.18, 0.14);
  }

  bossPhase(): void {
    if (!this.ctx) return;
    const t = this.now;
    this.tone('sine', 90, 720, t, 0.5, 0.2);
    this.noise(t, 0.45, 0.12, 'bandpass', 300, 2400);
  }

  ui(): void {
    if (!this.ctx) return;
    this.tone('square', 880, 880, this.now, 0.03, 0.06);
  }

  denied(): void {
    if (!this.ctx) return;
    this.tone('square', 160, 110, this.now, 0.09, 0.08);
  }

  // ---------------------------------------------------------------- music

  startMusic(biome: Biome): void {
    if (!this.ctx) return;
    this.stopMusic();
    this.bpm = biome.music.bpm;
    this.root = biome.music.root;
    this.bossMode = false;
    this.step = 0;
    this.nextTime = this.now + 0.1;
    this.timer = setInterval(() => {
      this.schedule();
    }, 40);
  }

  stopMusic(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  setBossMode(on: boolean): void {
    this.bossMode = on;
  }

  /** Lookahead scheduler: queue every note that falls inside the window. */
  private schedule(): void {
    if (!this.ctx || !this.musicBus) return;
    const spb = stepSeconds(this.bpm); // 16th notes
    while (this.nextTime < this.now + 0.15) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 64; // 4 bars of 16
      this.nextTime += spb;
    }
  }

  private playStep(step: number, t: number): void {
    const bus = this.musicBus!;
    const bar = Math.floor(step / 16);
    const s16 = step % 16;
    const rootMidi = this.root + chordOffsetForBar(bar);

    // Bass: driving eighths with an octave jump.
    const bassOct = bassOctaveForStep(s16);
    if (bassOct !== null) {
      this.tone('square', midi(rootMidi + bassOct), midi(rootMidi + bassOct), t, 0.12, 0.4, bus);
    }
    // Arp: cycling minor triad + octave; brighter and doubled in boss mode.
    const arp = arpIntervalForStep(s16);
    this.tone(
      'triangle',
      midi(rootMidi + 12 + arp),
      midi(rootMidi + 12 + arp),
      t,
      0.09,
      this.bossMode ? 0.2 : 0.13,
      bus,
    );
    if (this.bossMode && s16 % 4 === 2) {
      this.tone(
        'sawtooth',
        midi(rootMidi + 19 + arp),
        midi(rootMidi + 19 + arp),
        t,
        0.08,
        0.08,
        bus,
      );
    }
    // Hats.
    if (this.noiseBuf) {
      const peak = hatPeakForStep(s16);
      const src = this.ctx!.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = this.ctx!.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 6500;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      src.connect(f).connect(g).connect(bus);
      src.start(t);
      src.stop(t + 0.05);
    }
  }
}
