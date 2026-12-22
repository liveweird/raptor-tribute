import { describe, expect, it } from 'vitest';
import {
  arpIntervalForStep,
  AudioEngine,
  bassOctaveForStep,
  chordOffsetForBar,
  hatPeakForStep,
  midi,
  stepSeconds,
} from '../src/audio/audio';
import { content } from '../src/content/registry';

describe('midi', () => {
  it('maps A4 to 440 Hz and octaves double', () => {
    expect(midi(69)).toBeCloseTo(440);
    expect(midi(81)).toBeCloseTo(880);
    expect(midi(57)).toBeCloseTo(220);
  });
});

describe('music sequencer shapes', () => {
  it('cycles i – VI – III – VII over the bars', () => {
    expect([0, 1, 2, 3].map(chordOffsetForBar)).toEqual([0, -4, 3, -5]);
    expect(chordOffsetForBar(4)).toBe(0);
  });

  it('arps a minor triad plus octave', () => {
    expect(Array.from({ length: 12 }, (_, s) => arpIntervalForStep(s))).toEqual([
      0, 3, 7, 12, 7, 3, 0, 3, 7, 12, 7, 3,
    ]);
  });

  it('bass plays even steps only, jumping an octave on step 0', () => {
    expect(Array.from({ length: 8 }, (_, s) => bassOctaveForStep(s))).toEqual([
      12,
      null,
      0,
      null,
      0,
      null,
      0,
      null,
    ]);
  });

  it('accents hats on quarter notes', () => {
    expect(Array.from({ length: 8 }, (_, s) => hatPeakForStep(s))).toEqual([
      0.1, 0.04, 0.04, 0.04, 0.1, 0.04, 0.04, 0.04,
    ]);
  });

  it('times 16th notes from bpm', () => {
    expect(stepSeconds(120)).toBeCloseTo(0.125);
    expect(stepSeconds(132)).toBeCloseTo(60 / 132 / 4);
  });
});

describe('AudioEngine before unlock', () => {
  it('toggles mute state without a context', () => {
    const audio = new AudioEngine();
    expect(audio.toggleMute()).toBe(true);
    expect(audio.toggleMute()).toBe(false);
  });

  it('every sound is a safe no-op until unlock()', () => {
    const audio = new AudioEngine();
    expect(() => {
      audio.shot('vulcan', 'player');
      audio.shot('laser', 'enemy');
      audio.hit();
      audio.ricochet();
      audio.explosion(2);
      audio.pickup('credit');
      audio.pickup('weapon');
      audio.powerActivate('field');
      audio.powerActivate('unknown');
      audio.shieldHit();
      audio.setBeamHum(true);
      audio.setBeamHum(false);
      audio.bombDetonate();
      audio.playerHurt();
      audio.bossPhase();
      audio.ui();
      audio.denied();
      audio.startMusic(content.biomes.values().next().value!);
      audio.setBossMode(true);
      audio.stopMusic();
    }).not.toThrow();
  });
});
