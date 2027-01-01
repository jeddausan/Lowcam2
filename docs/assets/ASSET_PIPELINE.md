# Asset pipeline

Models, textures, maps and some sounds are generated, so there is nothing to license in them.
Most sounds are real recordings from free libraries: [SOUND_CREDITS.md](SOUND_CREDITS.md). One of them requires a credit.
The fonts (Barlow Condensed, B612 Mono) come from npm under the SIL Open Font License.

| Folder | Made by | Needs |
| --- | --- | --- |
| `models/*.glb` | `npm run assets:models` | Python with `bpy`, or `blender -b -P blender/build_all.py` |
| `textures/*.webp` | `npm run assets:textures` | numpy, scipy, Pillow |
| `audio/*`, recorded | `python3 tools/build_recorded.py <download folder>` | numpy, scipy, soundfile, git, internet |
| `audio/*`, synthesised | `npm run assets:audio` (`-- --all` also replaces the recorded ones) | numpy, scipy, soundfile |
| `maps/*.webp` | Pictures taken in the game | |

## Models

- `weapons.py`: weapons with separate moving parts (magazine, bolt), attachments, first-person hands
- `props.py`: props, trees, vehicles with reduced versions for distance
- `character.py`: the rigged operator with 17 joints and its animation clips
- `lib.py`: mesh builder. Stops the build on missing UVs, missing materials, vertices without bone weights or
  too many triangles

Metres, Y up after export, -Z forward. Weapon origins sit at the grip; empties mark muzzle, sight, hands and rails.

**Material names carry the material:** `<texture>:<hex tint>[:flag]`, for example `metal:33363a:gun`. The client
builds the real material from the name (`web/rendering/materials.ts`), so models hold no textures.

## Textures

512 px tiling sets: `_a` colour, `_n` normal, `_r` roughness. Large stains and rust are added in the shader in
world space, which is what hides the tiling.

## Maps

Maps are data in `packages/shared/src/maps`, built with `MapBuilder`. The same data makes the collision, the
navigation mesh and the picture. Light is baked per vertex when a map is first opened and kept in IndexedDB.
Raise `BAKE_VERSION` in `LightBaker.ts` after changing the baker.

## Soldiers
`blender/character.py` writes one file with the shared body (`base`), one set of gear per costume (`c0` to `c5`, in the order of
`COSTUMES` in `apps/web/src/settings/settings.ts`) and all animations on one skeleton. Contact shadows are baked per vertex.
The client merges body and gear into one mesh per surface (`apps/web/src/animation/outfit.ts`). The walking and running cycles in
`GAITS` place the feet by inverse kinematics; their stride lengths and speeds must match `GAIT` in `Operator.ts`.
A new costume needs a function in `COSTUMES` of the Blender script, an entry in `settings.ts` and a rebuild.
