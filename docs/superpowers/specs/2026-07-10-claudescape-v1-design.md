# ClaudeScape v1 — Design Spec

**Date:** 2026-07-10
**Status:** Approved (David, 2026-07-10)
**Repo:** `davidolverson/claudescape` (public, MIT) · Local: `C:\Users\Mgtda\projects\claudescape`

## 1. What it is

An original, open-source, browser-first MMORPG that captures old-school RuneScape *feel* — tick-based simulation, click-to-move, skill grinding — with zero Jagex IP. Original world, names, art, and code. Built in public under MGT.

v1 is a **single-player skilling vertical slice** running entirely in the browser, architected so multiplayer is wiring, not a rewrite.

**Naming note:** "ClaudeScape" leans on Anthropic's trademark the way World of Claudecraft does — acceptable for a community open-source project; keep a rename in reserve if it grows commercial legs.

**Out of scope for v1:** combat, quests, NPCs, multiplayer networking, mobile/touch, accounts, deployment (Coolify static deploy is a post-v1 step).

## 2. Architecture

npm-workspaces monorepo, TypeScript strict everywhere. Node 20+.

```
claudescape/
  packages/
    core/      # pure deterministic game simulation (no three.js, no DOM)
    client/    # Vite + three.js renderer + HTML/CSS UI overlay
    server/    # placeholder README only in v1
  docs/
```

### 2.1 `packages/core` — the deterministic sim

The entire game is a pure library:

```ts
tick(state: GameState, commands: Command[]): GameState
```

Hard rules:

- **Integers only.** Positions are tile coordinates. Timers are tick counts. XP is integer. No floats in core — floats are a client-side rendering concern.
- **No ambient nondeterminism.** No `Date.now()`, no `Math.random()`. RNG is a seeded PRNG (mulberry32) whose state is a field of `GameState`, so save/load and replay are exactly reproducible.
- **Fixed 600ms tick.** The tick *duration* is a client/server scheduling concern; core only knows tick numbers.
- **Fully serializable.** `serialize(state): string` / `deserialize(json): GameState`. Save format has a `schemaVersion`; on mismatch, v1 resets the save and surfaces a notice.

Commands (applied at the next tick boundary, RS-style):

- `moveTo(tile)` — pathfind and walk
- `interact(nodeId)` — path to an adjacent tile, then begin gathering
- `openBank` / `deposit(slot|all)` / `withdraw(itemId, n)`
- `dropItem(slot)`

Core modules: world/tile map, pathfinding, movement, skills/XP, gathering, inventory, bank, RNG, serialization, message/event log (events emitted per tick for the client to render: XP drops, level-ups, messages).

### 2.2 `packages/client`

- Vite + three.js. Renders core state; never mutates it directly — input becomes `Command`s.
- Game loop: `requestAnimationFrame` render at display rate; a tick scheduler advances the sim every 600ms and **interpolates entity positions between the previous and current tick** for smooth movement.
- Camera: fixed-angle follow camera (RS-like ~45° pitch), mouse-wheel zoom within clamped range. Click raycasts to a tile or a resource node.
- UI is an HTML/CSS overlay (not in-canvas): inventory panel (24 slots), skills panel (level + XP-to-next on hover), message log, XP-drop floaters, level-up toast, bank modal (deposit/withdraw/deposit-all).
- Persistence: auto-serialize core state to `localStorage` every 10 ticks and on tab hide.
- Asset loading via GLTF loader from a manifest; any asset that fails to load falls back to a colored primitive so the game never hard-fails on assets.

### 2.3 `packages/server` (v1 placeholder)

README explaining the plan: run the same `tick()` in Node behind WebSockets, clients become thin views. Nothing else in v1.

## 3. World & content

### 3.1 Zone: **Emberbrook Grove** (~64×64 tiles)

Riverside grove: a campfire hub with a **bank chest**, tree clusters, rock outcrops along a cliff edge, fishing spots on a river. Authored as an **ASCII map + legend** in core (diffable, hand-editable, unit-testable): characters map to terrain (walkable grass, blocked water/cliff/tree-base) and node spawns.

### 3.2 Movement & pathfinding

- A*, 8-directional, octile heuristic, **no corner cutting** (diagonal requires both orthogonal neighbors walkable).
- Walk speed 1 tile/tick (run toggle is v2).
- Clicking an unreachable tile paths to the nearest reachable tile; a fully blocked path emits "You can't reach that."

### 3.3 Skills (original names, levels 1–50 in v1)

XP curve (tunable constant, original formula):

```
xpToReach(L) = floor(40 * (L - 1)^2)      // level 2 = 40 XP, level 50 = 96,040 XP
```

| Skill | Source | Tiers (level req → item, XP, avg harvests to deplete, respawn ticks) |
|---|---|---|
| **Forestry** | Trees | 1 → Greenoak timber, 25 XP, 1, 15 · 15 → Silverpine timber, 68 XP, ~4, 25 · 30 → Emberwillow timber, 135 XP, ~6, 40 |
| **Prospecting** | Rock outcrops | 1 → Rough copperstone, 30 XP, 1, 20 · 20 → Ironvein chunk, 80 XP, 1, 30 · 35 → Deepslate core, 160 XP, 1, 50 |
| **Angling** | River spots | 1 → River dace, 22 XP, ∞*, — · 15 → Silver perch, 60 XP, ∞*, — · 30 → Duskfin trout, 120 XP, ∞*, — |

\* Fishing spots don't deplete in v1; they relocate among fixed anchor tiles every 100–200 ticks (rolled from seeded RNG).

Gathering loop per tick while active: success roll `p = clamp(base + (playerLevel - reqLevel) * perLevel, min, max)` (constants per tier, tuned in code); on success award item + XP. Multi-harvest trees deplete with probability per successful harvest. Gathering interrupts on movement or inventory-full ("Your pack is full.").

### 3.4 Inventory & bank

- Inventory: 24 slots, raw resources do **not** stack (the grind is the game).
- Bank chest: 200 distinct item slots, everything stacks. Deposit one/all, withdraw N. Opening the bank requires standing adjacent to the chest.

## 4. Art

CC0 low-poly packs — Quaternius (nature, character) and Kenney — committed to the repo under `packages/client/public/assets/`, credited in `ASSETS.md` with per-pack license statements. Consistent flat-color palette applied via materials so it reads as one game. No AI image generation.

## 5. Testing & quality

- **Vitest on core** (core is 100% headless): pathfinding (reachability, corner-cut prevention, nearest-reachable fallback), XP curve monotonicity + level boundaries, gathering rolls with fixed seeds, inventory/bank invariants (no dupes, no negative counts, full-pack behavior), serialization round-trip.
- **Determinism test (the multiplayer insurance policy):** same seed + same command script run twice → byte-identical serialized states at every tick.
- Client: manual browser smoke (drive the real flow: move, gather to full pack, bank, level up, reload page → state persists).
- CI: GitHub Actions — typecheck + tests on push.

## 6. Repo & public face

MIT `LICENSE`, `README.md` (pitch, screenshot, how to run, roadmap), `GDD.md` (living design doc), `CONTRIBUTING.md`, `ASSETS.md`. First push to GitHub once the slice is playable and tests are green.

## 7. v2 horizon (recorded, not built)

Run energy, combat + first monsters, crafting sinks for the raw resources, the Node WebSocket server, Coolify deploy, accounts.
