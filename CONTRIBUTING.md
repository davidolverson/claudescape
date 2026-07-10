# Contributing to ClaudeScape

## Layout

npm workspaces monorepo:

- `packages/core` — the whole game simulation. Pure TypeScript, no DOM, no three.js.
- `packages/client` — Vite + three.js view layer.
- `packages/server` — v2 placeholder.

```bash
npm install
npm test           # core test suite (vitest)
npm run typecheck  # both packages, strict
npm run dev        # play at localhost:5173
```

## The determinism rules (hard requirements for core PRs)

The core is a pure reducer: `tick(state, commands) → state`. Any PR touching `packages/core` must keep these invariants — CI runs a test that replays a 200-tick session twice and requires **byte-identical serialized state at every tick**:

1. No `Date.now()`, `new Date()`, `Math.random()`, or any other ambient nondeterminism. Randomness goes through `rng.ts` with state carried in `GameState.rngState`.
2. Integers only: tile coordinates, tick counts, XP, per-1000 probabilities. Floats belong to the client.
3. `tick()` never mutates its input state.
4. Every new `GameState` field must survive `serialize`/`deserialize` and bump considerations for `schemaVersion` if the shape changes.

## Tests

New core behavior ships with tests. The suite is headless and fast — write the failing test first. Client changes are verified by playing (`npm run dev`).

## Style

TypeScript strict everywhere. Small focused modules. Original names only — no third-party game IP in names, data, art, or code.
