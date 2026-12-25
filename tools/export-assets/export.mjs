#!/usr/bin/env node
/**
 * Export meshes to glTF 2.0 binary (.glb) for the game and Blender.
 *
 *   npm run export:assets            # write only missing .glb files
 *   npm run export:assets -- --force # rebuild the shipped models
 *   npm run export:assets -- --procedural --out-dir /tmp/raptor-originals
 *
 * Output: public/models/<mesh-key>.glb + public/models/manifest.json.
 * The game picks up a manifest entry when present and falls back to the
 * procedural build otherwise, so exporting is optional and reversible.
 */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildActorVisual } from '../../src/render/ships.ts';
import { collectMeshEntries } from '../../src/render/gltf.ts';
import { bomberModel } from './bomber-model.mjs';
import { hostileModels } from './hostile-models.mjs';
import { pickupModels } from './pickup-models.mjs';
import { playerModels } from './player-models.mjs';

// GLTFExporter encodes the binary chunk through FileReader, which Node
// lacks. Blob.arrayBuffer() covers both read paths it uses.
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReaderShim {
    onloadend = null;
    result = null;
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
    async readAsDataURL(blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(binary, 'binary').toString('base64')}`;
      this.onloadend?.();
    }
  };
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values } = parseArgs({
  options: {
    force: { type: 'boolean' },
    procedural: { type: 'boolean' },
    'out-dir': { type: 'string' },
  },
});
const outDir = values['out-dir'] ? resolve(values['out-dir']) : join(root, 'public', 'models');
const builders = { ...playerModels, bomber: bomberModel, ...hostileModels, ...pickupModels };

function exportGlb(group) {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(
      group,
      (buffer) => resolve(buffer),
      (error) => reject(error),
      { binary: true },
    );
  });
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

await mkdir(outDir, { recursive: true });
const entries = collectMeshEntries();
const manifest = {};
let written = 0;
let skipped = 0;
let failed = 0;

for (const { kind, color } of entries) {
  const target = join(outDir, `${kind}.glb`);
  if ((await exists(target)) && !values.force) {
    console.log(`skip ${kind}.glb (exists; --force to regenerate)`);
    manifest[kind] = `${kind}.glb`;
    skipped++;
    continue;
  }
  try {
    const build = values.procedural ? undefined : builders[kind];
    const group = build ? build() : buildActorVisual(kind, color).group;
    const buffer = await exportGlb(group);
    await writeFile(target, Buffer.from(buffer));
    manifest[kind] = `${kind}.glb`;
    written++;
    console.log(`wrote ${kind}.glb (${buffer.byteLength} bytes)`);
  } catch (error) {
    failed++;
    console.error(`FAILED ${kind}: ${error instanceof Error ? error.message : error}`);
  }
}

// Keep the manifest in sync with files actually on disk.
for (const kind of Object.keys(manifest)) {
  if (!(await exists(join(outDir, manifest[kind])))) delete manifest[kind];
}
await writeFile(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `\n${written} written, ${skipped} skipped, ${failed} failed -> ${relative(root, outDir)}`,
);
process.exit(failed > 0 ? 1 : 0);
