# Working with visual assets (Blender ↔ glTF 2.0)

The game ships with 37 low-poly actor and pickup models in `public/models/`.
They are standard **glTF 2.0 binaries (`.glb`)** that can be opened and
edited in **Blender**. The design sources live in `tools/export-assets/`.
Sim state, hitboxes, and determinism are unaffected by model edits.

The game falls back silently to the procedural build for any kind whose
`.glb` is missing, corrupt, or not yet loaded. Exporting and editing is
therefore always reversible — delete the file and the original returns.

## Prerequisites

- Blender (any recent version; the glTF 2.0 importer/exporter
  `io_scene_gltf2` is built in since Blender 2.8).
- The repo toolchain. Exporting runs through the dev container like
  everything else:

  ```sh
  docker compose run --rm dev npm run export:assets
  ```

  If you already have `node_modules` on the host, `npm run export:assets`
  works the same.

## Procedure

### 1. Find or regenerate the models

The shipped models are ready to import into Blender. To regenerate missing
files and refresh the manifest, run:

```sh
docker compose run --rm dev npm run export:assets
```

This writes one file per mesh key to `public/models/<kind>.glb` plus a
`public/models/manifest.json` mapping each kind to its file:

```json
{ "bomber": "bomber.glb", "queen": "queen.glb", … }
```

Re-running **skips files that already exist**. Use `--force` to replace
existing files with fresh exports from the model sources. To export the
procedural fallback models as references, use a separate output directory:

```sh
npm run export:assets -- --procedural --out-dir /tmp/raptor-originals
```

The full mesh-key list (37 files): player ships `allrounder`,
`engineering`, `bomber`, `interceptor`, `prototype`; enemies `drone`,
`fighter`, `robot`, `turret`, `mech`, `carrier`, `hangar`, `crate`;
bosses `queen`, `obelisk`; props `rock`, `rock_shard`, `rock_boulder`;
power-ups `powerup_field`,
`powerup_bomb`, `powerup_cloak`, `powerup_ray`, `powerup_regen_shield`,
`powerup_phase`, `powerup_emp`, `powerup_magnet`, `powerup_repair`,
`powerup_hyper`, `powerup_bounty`, `powerup_scrap_shield`; pickups
`credit`, `repair`, `shield`, `speed`, `xp`, `powerup`, `weapon`.

### 2. Import one model into Blender

File → Import → glTF 2.0 (`.glb…`), pick the file, keep the import
defaults. Blender converts the glTF axes automatically (Y-up, forward
`-Z`), so the model appears nose-first in the same orientation the game
uses. Note its bounding box dimensions — you will keep the edit in the
same ballpark (see Conventions).

### 3. Edit

Model freely, but keep the conventions below. Keep the edit in one file:
export the same mesh key you imported, not a new name.

### 4. Export back to the game

File → Export → glTF 2.0 (`.glb…`), save **over the same filename** in
`public/models/`. Keep the exporter defaults:

- Format: **glTF Binary (`.glb`)**
- Transform: **+Y Forward, Y Up**, Apply Transform on (the defaults)
- Scale: **1.0**

Do not rename the file — the game loads by mesh key through the manifest,
and the filename is the key.

### 5. Verify in the game

Reload the page (the manifest is fetched once at boot) and play a
mission. There is no in-game indicator for imported models, so confirm
via the browser DevTools Network tab: `models/<kind>.glb` should return
200 and the model should look like your edit. To make a first edit
unmistakable, temporarily tint one part a loud colour before exporting.

If a model doesn't appear, see Troubleshooting below. If it does, undo
the temporary tint and re-export.

### 6. Restore or compare a model

Restore the shipped GLB from version control to discard a local edit.
To compare it with the procedural fallback, temporarily move the GLB
out of `public/models/` and reload.

## Conventions an edit must keep

- **Forward is `-Z`, up is `+Y`, origin at the hull centre.** The game
  flies models at a fixed hover height and applies yaw/banking itself;
  Blender's default glTF import/export preserves this orientation.
- **Static only.** No armatures or animation — the game animates position,
  yaw, and banking only.
- **Scale in world units.** Hitboxes live in content data (sim `radius`),
  not in the mesh, so small visual size changes are safe — but stay in
  the same ballpark as the exported original (check its bounding box on
  import). Don't re-scale the root object.
- **Principled BSDF → glTF PBR.** Base color, metallic, roughness, and
  emission map directly. The hit-flash and cloak fade animate the
  `emissiveIntensity` of every standard material, so glowing parts
  should use emission, not just bright base color.
- **Keep per-enemy accents.** Materials with the boolean glTF extra
  `actorTint: true` use the actor's colors in game. Preserve this extra
  on accent materials when editing a model used by multiple enemies.
- **Embed textures in the `.glb`** if you add any. External `.png`
  references won't resolve from `public/models/` and the material will
  render untextured. Keeping materials untextured (like the procedural
  originals) is simplest.

## Shipping an edited model

Version control includes the GLBs and manifest in `public/models/`.
Vite copies `public/` into `dist/`, so the production image serves the
models directly. Keep each edited GLB at its original path and add any
changed design sources with it. Local Blender work files are ignored.

## Background and hangar artwork

`public/art/` contains the shipped WebPs. The eight biome plates are
original ImageGen artwork. The space set covers a distant spiral galaxy,
a ringed ice giant, a nebula with a crescent moon, and a close planetary
flyby. The four surface textures use overhead views of forest, basalt,
mineral deposits, and fractured ice.

`src/render/background.ts` maps each biome to its plate and loads it over
the procedural fallback. Space plates use a controlled camera crop and
drift behind two layers of animated stars. Surface textures scroll on the
ground with mirrored edges. Preserve a quiet center when editing the
space plates so the art stays behind the action.

`src/render/debris.ts` sets three rock colors per biome. The palette
colors the main stone surfaces on the GLBs and procedural models.
Fractures, quartz, strata, and mineral inclusions retain their own colors.

`menu-orbit.webp` is an original ImageGen exterior view of a distant
orbital station above a planet. The five transparent portraits in
`public/art/ships/` are orthographic renders of the shipped GLBs with
studio lighting. Each portrait uses the ship's mesh key as its filename.

## Troubleshooting

| Symptom                           | Likely cause                                                                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model still looks procedural      | Page not reloaded since the edit (manifest loads at boot), or the file was saved to a different folder/name. Check the Network tab for `models/<kind>.glb`.                      |
| Model is huge/tiny or upside down | Scale or Transform settings changed on export. Re-export with defaults (+Y Forward / Y Up, scale 1.0) and reset transforms (`Object → Apply → All Transforms`) before exporting. |
| Model is dark or untextured       | Textured material referenced an external image. Embed textures in the `.glb`, or use untextured Principled BSDF.                                                                 |
| Edit lost after re-exporting      | Ran `npm run export:assets -- --force`. Without `--force`, existing files are skipped.                                                                                           |
| `npm run export:assets` fails     | Run it inside the dev container (`docker compose run --rm dev …`); it imports the TypeScript sources via `tsx` and needs the container's `node_modules`.                         |

## Implementation notes

- `src/render/gltf.ts` — `GltfModelCache` (manifest fetch, parse, clone
  per live view, per-kind failure memory) and `collectMeshEntries()`,
  the single enumeration the exporter and tests share.
- `tools/export-assets/export.mjs` — the exporter. It shims
  `FileReader`, which `GLTFExporter` uses under Node.
- `tests/gltf.test.ts` — export → re-import round trip (extents,
  orientation, mesh count), clone isolation, failure handling, and
  `ActorView` preferring an import. The exporter itself writes generated
  files, so it is exercised manually, not as a test fixture.
