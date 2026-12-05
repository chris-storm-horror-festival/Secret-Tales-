# Kiko Character Backup — 2026-12-05

This branch is a recovery snapshot of the working Kiko character and its game integration.

- Source snapshot commit: `493ea35c09080e0ab180f64af2a0b1efe0652623`
- Snapshot date: 2026-12-05
- Status at snapshot: Kiko loads, the idle-pose foot alignment correction is included, TypeScript and production build succeeded, and the GitHub Pages deployment completed successfully.

## Character model

- Runtime game model: `artifacts/3d-game/public/models/kiko-player.glb`
- Original model source folder: `Kiko v.5 New/Meshy_AI_Cozy_Streetwear_Portrait_20261205_texture_remesh_quad_obj 2/`
  - OBJ mesh
  - MTL material
  - Original PNG texture

## Animation source files

All eight supplied animation files are preserved in `Kiko v.5 New/`:

1. `Idle.fbx`
2. `Walking.fbx`
3. `Running.fbx`
4. `Standard Walk.fbx`
5. `Walking Backwards.fbx`
6. `Crouched Walking.fbx`
7. `Injured Hurting Idle.fbx`
8. `Dying.fbx`

## Character and gameplay code

- `artifacts/3d-game/src/game/ps1/actors.ts` — Kiko loading, rig/skin binding, texture assignment, animation mapping, and idle foot grounding.
- `artifacts/3d-game/src/game/ps1/engine.ts` — player movement, ground probing, gravity/falling, floor collision, and gameplay camera.
- `scripts/prepare-kiko-v5.py` — Kiko model/rig preparation and export pipeline.

## Restore

To recover this exact working project state, check out branch `backup/char-kiko-working-2026-12-05`. The branch retains the complete repository snapshot; the files above identify the key Kiko assets and integration code.
