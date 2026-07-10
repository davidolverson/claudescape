# Assets

**Current state: 100% procedural.** Every visual in the game — trees, rocks, fishing rings, the bank chest, campfire, player, terrain — is built in code from three.js primitives with one flat-color palette (`packages/client/src/assets.ts`, `PALETTE`). There are zero binary art files in the repo, so the whole project is trivially license-clean (MIT covers everything).

## Model slots awaiting CC0 GLTF upgrades

`assets.ts` routes every node kind through builder functions, so dropping in models later is a local change. Planned sources are CC0 low-poly packs (Quaternius, Kenney). When models land they will be committed under `packages/client/public/assets/` and credited here per-pack with their license statements. Slots:

- trees (greenoak / silverpine / emberwillow) + stumps
- rock outcrops (copperstone / ironvein / deepslate)
- bank chest, campfire
- player character

Rule: **CC0 or original only.** Any asset with an attribution requirement gets its credit line added here before merge; anything more restrictive than CC-BY doesn't get merged.
