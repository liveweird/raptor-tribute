import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('../src/content/data/bosses');
  vi.doUnmock('../src/content/data/enemies');
  vi.doUnmock('../src/content/data/missions');
  vi.resetModules();
});

describe('encounter content validation', () => {
  it.each([
    ['pincer', /must spawn Pincer Fighters in a line of two/],
    ['grid_emitter', /cannot spawn a boss module in a wave/],
  ])('rejects invalid standalone wave entry %s', async (enemy, message) => {
    vi.doMock('../src/content/data/missions', async (importOriginal) => {
      const original = await importOriginal<typeof import('../src/content/data/missions')>();
      const [opening, ...later] = original.MISSIONS;
      const corrupted = {
        ...opening,
        waves: [{ at: 1, spawns: [{ enemy, count: 1, formation: 'line' }] }, ...opening!.waves],
      };
      return { ...original, MISSIONS: [corrupted, ...later] };
    });

    await expect(import('../src/content/registry')).rejects.toThrow(message);
  });

  it('rejects an ordinary enemy as an attached boss module', async () => {
    vi.doMock('../src/content/data/bosses', async (importOriginal) => {
      const original = await importOriginal<typeof import('../src/content/data/bosses')>();
      const [first, ...later] = original.BOSSES;
      const corrupted = { ...first, modules: [{ enemy: 'wasp', offset: [2, 0] }] };
      return { ...original, BOSSES: [corrupted, ...later] };
    });

    await expect(import('../src/content/registry')).rejects.toThrow(/unknown "wasp" \(module of/);
  });

  it('rejects moving an attached module into a hangar launch roster', async () => {
    vi.doMock('../src/content/data/enemies', async (importOriginal) => {
      const original = await importOriginal<typeof import('../src/content/data/enemies')>();
      const enemies = original.ENEMIES.map((enemy) => ({
        ...enemy,
        segments: enemy.segments.map((seg) =>
          seg.role === 'hangar' ? { ...seg, launchEnemy: 'cluster_bay' } : seg,
        ),
      }));
      return { ...original, ENEMIES: enemies };
    });

    await expect(import('../src/content/registry')).rejects.toThrow(/cannot launch a boss module/);
  });
});
