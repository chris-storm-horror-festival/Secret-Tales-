# 368er PSX Engine 2.0

A TypeScript/Three.js systems layer for SECRET TALES. It is not a binary port of
the PlayStation engine and does not include Silent Hill assets.

## Systems

- EnvironmentController: map-specific fog/light profiles, eased transitions,
  and a web approximation of the source pack's FollowLight fog mode.
- EnemyPerception: throttled enemy vision-cone checks, mesh-raycast occlusion,
  gait-based hearing radii, and last-known-position memory.
- EnemyBrain: stalk, investigate, hunt, and search states. Movement remains
  owned by the game engine so every step still uses the existing collision solver.
- CombatSystem: animation-independent startup/active/recovery timing windows
  and contact cooldowns for future hitbox/attack integration.

## Source pack and implementation notes

The original reference pack supplied for this work contains selected source files
from the Silent Hill PS1 decompilation project:
https://github.com/Vatuu/silent-hill-decomp

The implementation here is a TypeScript/Three.js reimplementation of selected
high-level mechanics. The upstream files remain reference material and are not
copied into this application. The original source pack declares GNU GPL version 3.
Review the upstream license and this repository's distribution obligations before
redistributing derived or translated portions. This directory is marked
GPL-3.0-only to preserve the copyleft status of the adaptation.

No Silent Hill graphics, models, audio, maps, or other game assets are included.
