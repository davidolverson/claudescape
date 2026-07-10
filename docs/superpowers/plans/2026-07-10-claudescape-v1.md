# ClaudeScape v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Playable single-player skilling vertical slice of ClaudeScape in the browser: one zone, click-to-move, 3 gathering skills, XP/levels, inventory, bank, localStorage persistence — with a fully deterministic, headless-tested sim core.

**Architecture:** npm-workspaces monorepo. `packages/core` is a pure deterministic tick reducer (`tick(state, commands) → state`, integers only, seeded RNG in state, fully serializable). `packages/client` is Vite + three.js that renders core state and turns input into commands, with an HTML/CSS UI overlay. `packages/server` is a placeholder README.

**Tech Stack:** TypeScript (strict), Node 20+, npm workspaces, Vitest, Vite, three.js. No other runtime deps.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-07-10-claudescape-v1-design.md` — plan implements it fully.
- Core: NO floats, NO `Date.now()`, NO `Math.random()`, NO DOM/three.js imports. RNG state lives in `GameState`.
- Tick = 600ms (client scheduling concern only; core sees tick numbers).
- Inventory 24 slots non-stacking; bank 200 distinct stacking slots; levels 1–50; `xpToReach(L) = floor(40 * (L-1)^2)`.
- Original names only — zero Jagex IP. Zone: **Emberbrook Grove**. Skills: **Forestry / Prospecting / Angling**.
- MIT license. Repo pushed to GitHub (`davidolverson/claudescape`, public) only at the final task, after tests green + browser smoke.
- Commit after every task (small, descriptive commits, `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`).
- Note (spec deviation, approved here): pathfinding uses BFS flood-fill with parent pointers instead of A*. With uniform step cost (1 tile/tick, diagonals same cost) BFS is optimal and gives the nearest-reachable fallback naturally. Corner-cut rule from spec still applies.

## File Structure

```
package.json                     # workspaces root, scripts
tsconfig.base.json
.gitignore
.github/workflows/ci.yml
LICENSE  README.md  GDD.md  CONTRIBUTING.md  ASSETS.md
packages/core/
  package.json  tsconfig.json  vitest.config.ts
  src/types.ts       # GameState, PlayerState, NodeState, Command, GameEvent, Tile
  src/rng.ts         # mulberry32: rngNext, roll1000
  src/xp.ts          # xpToReach, levelForXp, MAX_LEVEL
  src/items.ts       # ITEMS registry
  src/nodes.ts       # NODE_KINDS registry (gathering constants table)
  src/world.ts       # parseMap(ascii) → WorldMap {width,height,walkable,nodeSpawns,anchors,bankTile,spawnTile}
  src/map-emberbrook.ts  # the ASCII zone
  src/path.ts        # findPath(world, from, to) BFS, corner-cut safe, nearest-reachable
  src/inventory.ts   # invAdd, invRemove, invIsFull, INV_SIZE
  src/bank.ts        # bankDeposit, bankWithdraw, BANK_CAP
  src/tick.ts        # createInitialState(seed), tick(state, commands)
  src/serialize.ts   # serialize, deserialize (schemaVersion gate)
  src/index.ts       # re-exports
  test/*.test.ts     # one per module + determinism.test.ts
packages/client/
  package.json  tsconfig.json  index.html
  src/main.ts        # bootstrap, rAF loop, 600ms tick accumulator, command queue
  src/scene.ts       # terrain + node meshes + player mesh (primitive fallback builders)
  src/assets.ts      # GLTF manifest loader, falls back to primitives
  src/camera.ts      # follow cam, wheel zoom
  src/input.ts       # raycast click → Command
  src/ui.ts          # inventory/skills/log panels, bank modal, xp drops, toasts
  src/save.ts        # localStorage autosave/load with version gate
  src/style.css
packages/server/README.md
```

---

### Task 1: Monorepo scaffold + CI

**Files:** Create `package.json`, `tsconfig.base.json`, `.gitignore`, `.github/workflows/ci.yml`, `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/vitest.config.ts`, `packages/core/src/index.ts`, `packages/core/test/smoke.test.ts`

**Interfaces:** Produces workspace commands `npm test -w @claudescape/core`, `npm run typecheck` (runs `tsc -b` over packages).

- [ ] Root `package.json`: `{ "name": "claudescape", "private": true, "workspaces": ["packages/*"], "scripts": { "test": "npm test -w @claudescape/core", "typecheck": "tsc -p packages/core && tsc -p packages/client --noEmit || tsc -p packages/core" } }` — start with core only; Task 13 extends typecheck to client. Core package: name `@claudescape/core`, `"type": "module"`, main `src/index.ts`, devDeps `typescript`, `vitest`; script `test: vitest run`.
- [ ] `tsconfig.base.json`: strict true, target ES2022, module ESNext, moduleResolution bundler, noUncheckedIndexedAccess true. Core tsconfig extends it, `noEmit: true`, include `src`, `test`.
- [ ] `.gitignore`: `node_modules/`, `dist/`, `.DS_Store`.
- [ ] Smoke test `test/smoke.test.ts`: `import { VERSION } from '../src/index'; it('exports version', () => expect(VERSION).toBe(1));` and `src/index.ts`: `export const VERSION = 1;`
- [ ] CI `.github/workflows/ci.yml`: on push/PR → setup-node 20 → `npm ci` → `npm run typecheck` → `npm test`.
- [ ] Run `npm install` then `npm test -w @claudescape/core` → PASS. Commit `chore: scaffold monorepo with core package and CI`.

### Task 2: Seeded RNG

**Files:** Create `packages/core/src/rng.ts`, `packages/core/test/rng.test.ts`

**Interfaces:** Produces `rngNext(state: number): { state: number; value: number }` (value = uint32) and `roll1000(state: number, chance1000: number): { state: number; success: boolean }`.

- [ ] Failing tests: same input state twice → identical `{state, value}`; sequence from seed 42 over 1000 draws contains no repeated consecutive state; `roll1000(s, 1000)` always succeeds, `roll1000(s, 0)` never; values are integers in `[0, 2^32)`.
- [ ] Implement mulberry32:

```ts
export function rngNext(s: number): { state: number; value: number } {
  const state = (s + 0x6d2b79f5) >>> 0;
  let r = state;
  r = Math.imul(r ^ (r >>> 15), r | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return { state, value: (r ^ (r >>> 14)) >>> 0 };
}
export function roll1000(s: number, chance1000: number): { state: number; success: boolean } {
  const { state, value } = rngNext(s);
  return { state, success: value % 1000 < chance1000 };
}
```

- [ ] Tests pass. Commit `feat(core): seeded deterministic RNG`.

### Task 3: XP curve

**Files:** Create `packages/core/src/xp.ts`, `packages/core/test/xp.test.ts`

**Interfaces:** Produces `MAX_LEVEL = 50`, `xpToReach(level: number): number`, `levelForXp(xp: number): number`.

- [ ] Failing tests: `xpToReach(1) === 0`, `xpToReach(2) === 40`, `xpToReach(50) === 96040`; monotonic strictly increasing over 2..50; `levelForXp(0) === 1`, `levelForXp(39) === 1`, `levelForXp(40) === 2`, `levelForXp(96040) === 50`, `levelForXp(10_000_000) === 50` (cap).
- [ ] Implement: `xpToReach = (L) => Math.floor(40 * (L - 1) ** 2)`; `levelForXp` scans 50→1 returning first level whose threshold ≤ xp.
- [ ] Tests pass. Commit `feat(core): xp curve and level lookup`.

### Task 4: Items + node kinds (content tables)

**Files:** Create `packages/core/src/items.ts`, `packages/core/src/nodes.ts`, `packages/core/test/content.test.ts`

**Interfaces:** Produces `ITEMS: Record<ItemId, { id: ItemId; name: string }>` and `NODE_KINDS: Record<NodeKindId, NodeKindDef>` where

```ts
export type SkillId = 'forestry' | 'prospecting' | 'angling';
export interface NodeKindDef {
  id: NodeKindId; skill: SkillId; reqLevel: number; xp: number; itemId: ItemId;
  base1000: number; perLevel1000: number; min1000: number; max1000: number; // success roll
  deplete1000: number;      // chance node depletes per successful harvest (1000 = single-harvest)
  respawnTicks: number;     // 0 for angling (never depletes)
  relocates: boolean;       // true only for angling kinds
  mapChar: string;          // ASCII map character
}
export type NodeKindId = 'greenoak'|'silverpine'|'emberwillow'|'copperstone'|'ironvein'|'deepslate'|'dace'|'perch'|'duskfin';
```

- [ ] Table values (from spec): greenoak(T, forestry, req1, 25xp, greenoak_timber, deplete 1000, respawn 15) · silverpine(S, req15, 68xp, deplete 250, respawn 25) · emberwillow(W, req30, 135xp, deplete 167, respawn 40) · copperstone(c, prospecting, req1, 30xp, deplete 1000, respawn 20) · ironvein(i, req20, 80xp, deplete 1000, respawn 30) · deepslate(d, req35, 160xp, deplete 1000, respawn 50) · dace(anchor, angling, req1, 22xp, relocates) · perch(req15, 60xp) · duskfin(req30, 120xp). Success constants for all: base1000 300, perLevel1000 15, min 150, max 900. Items: greenoak_timber "Greenoak timber", silverpine_timber, emberwillow_timber, rough_copperstone "Rough copperstone", ironvein_chunk, deepslate_core, river_dace "River dace", silver_perch, duskfin_trout.
- [ ] Tests: every node kind's `itemId` exists in ITEMS; mapChars unique among land kinds; angling kinds have `relocates && respawnTicks === 0`; non-angling have `respawnTicks > 0`.
- [ ] Commit `feat(core): item and resource-node content tables`.

### Task 5: World map parsing + Emberbrook Grove

**Files:** Create `packages/core/src/world.ts`, `packages/core/src/map-emberbrook.ts`, `packages/core/test/world.test.ts`

**Interfaces:** Produces

```ts
export interface WorldMap {
  width: number; height: number;
  walkable: boolean[];                  // index = y * width + x
  nodeSpawns: { kind: NodeKindId; tile: Tile }[]; // land nodes (trees/rocks)
  anchors: Tile[];                      // fishing anchor tiles ('f')
  bankTile: Tile; spawnTile: Tile; campfireTile: Tile;
}
export function parseMap(ascii: string): WorldMap;
export const EMBERBROOK: WorldMap;     // parseMap(EMBERBROOK_ASCII)
```

Legend: `.` grass (walkable) · `~` water (blocked) · `#` cliff (blocked) · `T S W c i d` land nodes (blocked) · `f` fishing anchor (blocked, water) · `B` bank chest (blocked) · `F` campfire (blocked) · `@` player spawn (walkable).

- [ ] Failing tests: all rows equal length; entire border blocked; exactly one `@`, one `B`, one `F`; at least 3 of each tree tier, 2 of each rock tier, 6 anchors; every node/anchor tile has ≥1 walkable 8-neighbor; `B` has ≥1 walkable 8-neighbor; parse errors (ragged rows, missing `@`) throw.
- [ ] Implement `parseMap` (split lines, build arrays, validate, throw `Error` with row/col on bad char). Author `EMBERBROOK_ASCII` as a 64×64 template string: cliff border, a river band with `f` anchors, greenoak/silverpine/emberwillow clusters, rock outcrops near the cliff, campfire hub with `B` and `@` adjacent. Iterate until all world tests pass.
- [ ] Commit `feat(core): ASCII map parser and Emberbrook Grove zone`.

### Task 6: Pathfinding

**Files:** Create `packages/core/src/path.ts`, `packages/core/test/path.test.ts`

**Interfaces:** Produces

```ts
// Returns tiles to step through (excludes `from`), [] if already there, null if nothing reachable improves on current tile.
export function findPath(world: WorldMap, from: Tile, to: Tile): Tile[] | null;
export function adjacentWalkable(world: WorldMap, tile: Tile): Tile[];   // 8-neighbors that are walkable
export function isAdjacent(a: Tile, b: Tile): boolean;                   // Chebyshev distance === 1
```

Rules: 8-directional BFS from `from` over walkable tiles; diagonal step (dx,dy) allowed only if BOTH `(x+dx, y)` and `(x, y+dy)` are walkable (no corner cutting). If `to` unreachable/blocked, target the reachable tile minimizing Chebyshev distance to `to` (tie-break: lower BFS distance, then lower index) — the "nearest reachable" fallback. Deterministic neighbor order: N, NE, E, SE, S, SW, W, NW.

- [ ] Failing tests on small hand-written maps: straight-line path length; wall detour; corner-cut denied (diagonal gap between two blocked tiles must path around); click on blocked node tile → stops on nearest adjacent tile; fully-walled target → walks to nearest reachable tile toward it; `from === to` → `[]`; isolated player with no reachable improvement → `null`.
- [ ] Implement BFS flood with `Int32Array` parent + dist buffers sized `width*height`. Tests pass. Commit `feat(core): BFS pathfinding with corner-cut prevention and nearest-reachable fallback`.

### Task 7: Inventory

**Files:** Create `packages/core/src/inventory.ts`, `packages/core/test/inventory.test.ts`

**Interfaces:** Produces `INV_SIZE = 24`, `invAdd(inv, itemId): boolean` (mutates copy caller made; returns false if full), `invRemoveAt(inv, slot): ItemId | null`, `invIsFull(inv): boolean`, `invCountFree(inv): number` where `inv: (ItemId | null)[]`.

- [ ] Failing tests: add fills first null slot; 24 adds then 25th returns false; removeAt returns the item and nulls the slot; removeAt on empty slot returns null; countFree math.
- [ ] Implement (pure array helpers). Tests pass. Commit `feat(core): 24-slot non-stacking inventory`.

### Task 8: Bank

**Files:** Create `packages/core/src/bank.ts`, `packages/core/test/bank.test.ts`

**Interfaces:** Produces `BANK_CAP = 200` (distinct item ids), `bankDeposit(bank, itemId): boolean` (false if bank has 200 distinct ids and itemId is new), `bankWithdraw(bank, itemId, n): number` (returns count actually removed, deletes key at 0) where `bank: Record<ItemId, number>`.

- [ ] Failing tests: deposit increments; new id at cap → false; withdraw clamps to available; key removed at zero; withdraw of absent id → 0.
- [ ] Implement. Tests pass. Commit `feat(core): stacking bank storage`.

### Task 9: Game state + tick reducer (movement)

**Files:** Create `packages/core/src/types.ts`, `packages/core/src/tick.ts`, `packages/core/test/tick.test.ts`; Modify `packages/core/src/index.ts` (re-export everything public)

**Interfaces:** Produces

```ts
export interface Tile { x: number; y: number }
export type PlayerAction =
  | { type: 'gather'; nodeId: number }
  | { type: 'bank'; open: boolean }
  | null;
export interface NodeState { id: number; kind: NodeKindId; tile: Tile; depletedUntilTick: number; nextMoveTick: number }
export interface PlayerState {
  tile: Tile; path: Tile[]; action: PlayerAction;
  inventory: (ItemId | null)[]; bank: Record<ItemId, number>;
  xp: Record<SkillId, number>;
}
export type Command =
  | { type: 'moveTo'; tile: Tile }
  | { type: 'interact'; nodeId: number }
  | { type: 'openBank' }
  | { type: 'deposit'; slot: number | 'all' }
  | { type: 'withdraw'; itemId: ItemId; count: number }
  | { type: 'drop'; slot: number };
export type GameEvent =
  | { type: 'message'; text: string }
  | { type: 'xp'; skill: SkillId; amount: number }
  | { type: 'levelUp'; skill: SkillId; level: number }
  | { type: 'item'; itemId: ItemId };
export interface GameState {
  schemaVersion: 1; tick: number; rngState: number;
  player: PlayerState; nodes: NodeState[]; events: GameEvent[];
}
export function createInitialState(seed: number): GameState;  // player at EMBERBROOK.spawnTile; land nodes from nodeSpawns; one node per angling kind placed on distinct anchors via RNG; nextMoveTick = 100 + value % 101
export function tick(state: GameState, commands: Command[]): GameState;
```

`tick` order each call: (1) clear events, increment tick; (2) apply commands in array order; (3) advance movement one step if `path` non-empty; (4) resolve action (gather roll / bank open) if path empty; (5) node timers (fishing relocation). `moveTo` sets `path = findPath(...)` and clears `action` (bank closes). `tick` returns a NEW state (structural clone of the parts it changes; never mutates input — determinism tests rely on this).

- [ ] Failing tests (movement scope only): moveTo walks 1 tile/tick along path until arrival; new moveTo mid-walk repaths from current tile; unreachable click emits "You can't reach that." when path is null; input state object is not mutated by `tick`.
- [ ] Implement `types.ts` + `tick.ts` movement + command routing skeleton (gather/bank command branches set `action` and `path` but gather/bank *resolution* lands in Tasks 10–11; guard those branches so tests here don't depend on them).
- [ ] Tests pass. Commit `feat(core): game state, command queue, tick-based movement`.

### Task 10: Gathering

**Files:** Modify `packages/core/src/tick.ts`; Create `packages/core/test/gathering.test.ts`

**Interfaces:** Consumes Task 4 tables, Task 2 `roll1000`, Task 3 `levelForXp`. Produces gather behavior inside `tick` (no new exports).

- [ ] Failing tests: `interact(nodeId)` paths player to an adjacent tile then starts gathering; below reqLevel → message "You need <Skill> level N." and no action; with forced seed and level, a success awards the item + xp event; xp crossing a threshold emits levelUp event with new level; deplete1000=1000 node depletes after one success and sets `depletedUntilTick = tick + respawnTicks`; gathering a depleted node is refused; node usable again after respawn tick; inventory full at gather resolution → "Your pack is full." and action cleared; moveTo cancels gathering; fishing node relocates to a different free anchor when `tick >= nextMoveTick` and gatherer gets "The fish stop biting." with action cleared.
- [ ] Implement gather resolution + node timers per spec §3.3: success chance `clamp(base1000 + (level - reqLevel) * perLevel1000, min1000, max1000)`; on success `invAdd`, xp award, deplete roll; relocation draws anchor index via `rngNext` (skip anchors occupied by other fish nodes; re-draw deterministically by advancing rng), `nextMoveTick = tick + 100 + value % 101`.
- [ ] Tests pass. Commit `feat(core): gathering, depletion/respawn, fishing relocation`.

### Task 11: Banking + drop

**Files:** Modify `packages/core/src/tick.ts`; Create `packages/core/test/banking.test.ts`

**Interfaces:** Consumes Task 8 bank helpers. Produces bank behavior inside `tick`.

- [ ] Failing tests: `openBank` far from chest paths to adjacent tile then sets `action = {type:'bank', open:true}`; deposit single slot moves item; `deposit all` empties inventory into bank; withdraw fills inventory up to free slots and clamps; deposit/withdraw ignored (message "You aren't at the bank.") when action isn't open bank; any moveTo closes the bank; drop clears slot with message.
- [ ] Implement. Tests pass. Commit `feat(core): bank chest interaction and item drop`.

### Task 12: Serialization + determinism proof

**Files:** Create `packages/core/src/serialize.ts`, `packages/core/test/serialize.test.ts`, `packages/core/test/determinism.test.ts`

**Interfaces:** Produces `serialize(state: GameState): string`, `deserialize(json: string): GameState | null` (null on parse error or `schemaVersion !== 1`).

- [ ] Failing tests: round-trip → deep-equal state; tampered version → null; garbage → null.
- [ ] Determinism test: script of ~200 ticks mixing moveTo/interact/deposit commands at fixed tick indices; run from `createInitialState(1234)` twice; assert `serialize` output byte-identical at EVERY tick. Also: deserialize a mid-run snapshot and continue → identical to uninterrupted run.
- [ ] Implement (JSON round-trip; deserialize validates shape minimally: version, tick number, player present). Tests pass. Commit `feat(core): serialization and determinism guarantee`.

### Task 13: Client scaffold — terrain, player, click-to-move

**Files:** Create `packages/client/package.json` (name `@claudescape/client`, deps `three`, `@claudescape/core`; devDeps `vite`, `typescript`, `@types/three`), `packages/client/tsconfig.json`, `packages/client/index.html`, `packages/client/src/main.ts`, `src/scene.ts`, `src/camera.ts`, `src/input.ts`, `src/style.css`; Modify root `package.json` (`"dev": "npm run dev -w @claudescape/client"`, extend typecheck)

**Interfaces:** Consumes `createInitialState`, `tick`, `EMBERBROOK`, types. Produces module contract used by Tasks 14–17: `main.ts` owns `let state: GameState`, `let prevState: GameState`, `const pending: Command[] = []`, and a rAF loop with a 600ms accumulator that calls `state = tick(state, pending.splice(0))` and keeps `prevState` for interpolation; exposes `enqueue(cmd: Command)` passed to input/UI modules.

- [ ] Scene: ground plane colored per-tile with an `InstancedMesh` of unit quads (grass/water/cliff colors from a small palette const); player = capsule mesh; camera 45° pitch follow with wheel zoom clamp (8–30 units); window resize handler.
- [ ] Input: pointer click raycasts the ground; hit tile → `enqueue({type:'moveTo', tile})`.
- [ ] Interpolation: player mesh position lerps `prevState.player.tile → state.player.tile` by `accumulator/600` each frame.
- [ ] Verify: `npm run dev`, walk around Emberbrook in the browser, movement smooth, water/cliffs block. `npm run typecheck` green. Commit `feat(client): three.js scene, follow camera, click-to-move`.

### Task 14: Node meshes + interactions

**Files:** Create `packages/client/src/assets.ts`; Modify `src/scene.ts`, `src/input.ts`

**Interfaces:** Produces `buildNodeMesh(kind: NodeKindId): Object3D` — primitive builders (tree = cylinder+cone tinted per tier, rock = dodecahedron, fishing spot = animated ring on water, bank chest = box, campfire = cones) — routed through `assets.ts`: `getModel(kind)` returns a GLTF clone if the manifest loaded one, else the primitive. Mesh `userData = { nodeId }` / `{ bank: true }`.

- [ ] Scene renders every node from `state.nodes` (skip/regrow visual when `depletedUntilTick > state.tick` — depleted trees show a stump-height cylinder, rocks turn dull grey); fishing nodes move when their tile changes; chest at `bankTile`, campfire at `campfireTile`.
- [ ] Input: raycast against node meshes first — node hit → `enqueue({type:'interact', nodeId})`; chest hit → `enqueue({type:'openBank'})`; else ground → moveTo.
- [ ] Verify in browser: chop a greenoak, node depletes and respawns; fishing ring hops. Commit `feat(client): resource node rendering and interaction`.

### Task 15: UI overlay

**Files:** Create `packages/client/src/ui.ts`; Modify `src/main.ts`, `src/style.css`, `index.html`

**Interfaces:** Produces `initUI(enqueue)` returning `{ render(state: GameState): void }` called once per completed tick. Reads `state.events` for log lines, XP floaters, level-up toast.

- [ ] Panels (dark RS-adjacent styling, DOM only): inventory grid 4×6 (item initial + tooltip name; click = drop with confirm-free single click → `{type:'drop', slot}`), skills panel (3 skills: level big, xp/next on hover title), message log (last 8, scrollback), XP floaters rising above player screen position (project player world pos to screen), level-up toast banner.
- [ ] Verify in browser: gather to a level-up, see floaters/toast/log. Commit `feat(client): HUD overlay — inventory, skills, log, xp drops`.

### Task 16: Bank modal

**Files:** Modify `packages/client/src/ui.ts`, `src/style.css`

**Interfaces:** Consumes `state.player.action` — modal visible iff `action?.type === 'bank' && action.open`.

- [ ] Modal: bank grid (item + count, click withdraws 1, shift-click withdraws 5), inventory strip (click deposits slot), Deposit All button → `{type:'deposit', slot:'all'}`. Closes automatically when action changes (walking away).
- [ ] Verify in browser: full loop — gather to full pack, "Your pack is full.", walk to chest, deposit all, withdraw some back. Commit `feat(client): bank modal`.

### Task 17: Persistence

**Files:** Create `packages/client/src/save.ts`; Modify `src/main.ts`

**Interfaces:** Produces `loadSave(): GameState | null`, `startAutosave(getState)` — serialize to `localStorage['claudescape-save']` every 10 ticks and on `visibilitychange` hidden.

- [ ] Boot: `loadSave() ?? createInitialState(seed from crypto.getRandomValues — outside core, allowed)`; `deserialize` returning null (bad/old save) → clear key, fresh state, toast "Save was from an older world — fresh start!".
- [ ] Verify in browser: gather, reload page, XP/inventory persist; corrupt the key in devtools, reload → clean reset + notice. Commit `feat(client): localStorage persistence with version gate`.

### Task 18: CC0 asset pass

**Files:** Create `ASSETS.md`, `packages/client/public/assets/` (models if obtainable); Modify `packages/client/src/assets.ts`

- [ ] Attempt to fetch CC0 low-poly GLBs (Quaternius Ultimate Nature / Kenney nature kit) via direct download; wire into the manifest for trees/rocks/chest/player. **If downloads aren't cleanly scriptable, ship v1 on the primitive builders** — they are the designed fallback — and note in ASSETS.md which slots await models.
- [ ] ASSETS.md lists every asset source + CC0 statement (or notes the all-procedural state). Apply one consistent flat palette const across all materials either way.
- [ ] Verify in browser. Commit `feat(client): asset pipeline and credits`.

### Task 19: Docs + server placeholder

**Files:** Create `LICENSE` (MIT, "ClaudeScape contributors"), `README.md`, `GDD.md`, `CONTRIBUTING.md`, `packages/server/README.md`

- [ ] README: pitch (original open-source browser MMO, old-school feel, zero Jagex IP), screenshot, quickstart (`npm install && npm run dev`), architecture diagram (core/client/server), roadmap (v2 horizon from spec §7), naming note. GDD: distilled from spec (world, skills, tables, tick model) as the living design doc. CONTRIBUTING: workspace layout, determinism rules for core PRs, test requirements. Server README: the tick()-behind-WebSockets plan.
- [ ] Commit `docs: README, GDD, contributing guide, server plan`.

### Task 20: Final verify + publish

**Files:** none new

- [ ] `npm run typecheck` + `npm test` green; `npm run build -w @claudescape/client` succeeds (add `"build": "vite build"` / `"preview": "vite preview"` if missing).
- [ ] Browser smoke of the REAL flow end-to-end (verify skill): move → gather each skill → level up → full pack → bank → reload persists.
- [ ] `gh repo create davidolverson/claudescape --public --source . --push` (confirm gh auth first). Verify CI goes green on GitHub.
- [ ] Commit any final fixes, push. Report LIVE state.
