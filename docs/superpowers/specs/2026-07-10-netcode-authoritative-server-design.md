# ClaudeScape Netcode — Authoritative Server (design spec)

**Date:** 2026-07-10 · **Status:** Approved (David: multiplayer-server lane, transport-first scope)
**Branch:** `feat/netcode-server` (isolated worktree — built against committed core `033f87a`, no core edits)

## Goal

Prove the load-bearing architectural bet from the v1 design: *"v2 server = the same `tick()` behind WebSockets, no rewrite."* Move the authoritative simulation from the browser to a Node server that runs core's **unmodified** single-player `tick()` at 600ms, streams state snapshots to a thin client, and becomes the source of truth (replacing client localStorage).

**Scope: transport-first.** One authoritative `GameState` per room, **one player per room** (core `GameState` is single-player today). The room/connection layer is built shared-world-ready so that when core later becomes multi-player, a room holds N players with **no protocol change**. Shared-world (players seeing each other) is explicitly out of scope here — it requires a multi-player core refactor tracked separately.

## Why this is collision-free

The faction terminal has `tick.ts`, `types.ts`, `serialize.ts`, `world.ts`, `map-emberbrook.ts`, `index.ts`, `gods.ts` checked out. This milestone **imports** those via `@claudescape/core` and never edits them. All new code lives in:

- `packages/server/**` (greenfield)
- `packages/client/src/net.ts` (greenfield)
- `packages/client/src/sim.ts` (greenfield — extracts the driver)
- a minimal, additive edit to `packages/client/src/main.ts` (driver selection)

Core's public surface I build against (verified against `033f87a`):

```ts
createInitialState(seed: number): GameState
tick(state: GameState, commands: Command[]): GameState   // pure, never mutates input
serialize(state: GameState): string
deserialize(json: string): GameState | null              // null on schema/parse mismatch
type Command = moveTo | interact | openBank | deposit | withdraw | drop
interface GameState { schemaVersion; tick; rngState; player; nodes; events }
```

When the faction work merges (schemaVersion → 2, new `Command`s, `player.faction`), the server recompiles against the new core and **just works** — it treats `GameState`/`Command` as opaque values threaded through `tick()`/`serialize()`. This is the payoff of the pure-reducer design; the spec relies on it.

## Architecture

```
Browser (thin client)                    Node server (authoritative)
┌────────────────────┐                   ┌──────────────────────────────┐
│ scene / camera / ui│  cmd (WS) ──────▶ │ Connection ── Room            │
│ interpolation loop │                   │              owns GameState  │
│ NetSim  ◀── snapshot(WS) ───────────── │  tick(state, cmdBuffer) @600ms│
│ (or LocalSim)      │                   │  serialize → disk persistence │
└────────────────────┘                   └──────────────────────────────┘
```

### Server (`packages/server`)

- **Runtime:** Node + `ws` (WebSocket) + native `http` for a `/health` endpoint. TypeScript, ESM, same tsconfig style as core/client. No framework.
- **`Room`** — owns one `GameState` (from `createInitialState(seed)` or loaded from disk). Buffers inbound `Command[]`. A single wall-clock interval (`setInterval`, 600ms) advances **all** rooms (one shared clock keeps ticks aligned and avoids per-room timer drift). Each tick: `state = tick(state, buffer.splice(0))`, then broadcast a snapshot to the room's connections. Currently max 1 connection/room; the connection set is a `Map` so N is a config change, not a redesign.
- **`Connection`** — wraps one WS socket. On connect: assign/resume a room (see sessions), send `hello`, send the current snapshot immediately (so a fresh client renders without waiting up to 600ms). Validates and enqueues inbound commands onto its room's buffer.
- **Sessions & persistence** — a client presents a `sessionId` (opaque token it stores in localStorage; generated server-side on first connect and returned in `hello`). Server maps `sessionId → Room`. Room state is serialized (core `serialize`) to `data/<sessionId>.json` every N ticks and on graceful disconnect; loaded via `deserialize` on resume (null → fresh world, mirroring the client's existing stale-save behavior). **The server is now the source of truth**; client localStorage keeps only the `sessionId` (+ optional offline snapshot for LocalSim mode).
- **Authority** — server owns tick counter and RNG; clients send only intents. A malicious client cannot desync or cheat the sim because it never runs it. Command validation rejects malformed/oversized/unknown messages without throwing.
- **Lifecycle** — clean interval teardown on shutdown; flush all dirty rooms to disk on SIGINT/SIGTERM. Idle rooms (no connection for M minutes) are flushed and evicted from memory (state stays on disk for resume).

### Protocol (JSON over WS, versioned)

`protocol.ts` is shared shape definitions imported by both server and client (lives in `packages/server` and is imported by the client, or duplicated as a tiny typed module — decided in the plan; single source preferred).

Server → client:
- `{ t: 'hello', protocol: 1, sessionId, playerId, tickMs: 600, tick }`
- `{ t: 'snapshot', tick, state: GameState }` — full state each tick (deltas are a later optimization, explicitly deferred)
- `{ t: 'error', code, message }` — non-fatal (e.g. rejected command); fatal errors close the socket with a code

Client → server:
- `{ t: 'hello', protocol: 1, sessionId?: string }` — first frame; `sessionId` omitted on first ever connect
- `{ t: 'cmd', cmd: Command }` — one intent; server buffers it for the next tick
- `{ t: 'ping' }` / server `{ t: 'pong' }` — liveness (optional; heartbeat)

Rules: unknown `t` → `error`, no crash. Oversized frames (> cap) → `error` + drop. `protocol` mismatch → fatal close. Server never trusts client `tick`/`state` fields (there are none in the inbound schema).

### Client (`packages/client`)

- **`sim.ts`** — extracts a `Sim` interface from today's inline loop: `{ enqueue(cmd), state, prevState, onTick(cb), start(), stop() }`.
  - **`LocalSim`** — today's exact behavior: owns state, fixed-timestep `tick()`, localStorage autosave. Default when no server configured. Preserves offline play.
  - **`NetSim`** (`net.ts`) — connects to the server, `enqueue` sends `{t:'cmd'}` immediately, incoming `snapshot` sets `prevState = state; state = snapshot; fire onTick`. Interpolation in the render loop is unchanged (snapshots arrive ~every 600ms, same cadence as local ticks). Handles reconnect with backoff; on reconnect the server's first snapshot re-syncs the client.
- **`main.ts`** (minimal edit) — choose `NetSim` when a server is configured (`?server=<url>` query param, or `VITE_SERVER_URL` build env), else `LocalSim`. The render/interpolation/UI code is untouched — it consumes `sim.state`/`sim.prevState` exactly as before.

## Error handling

- **Server:** every inbound frame parsed in a try/catch; parse failure or schema violation → `error` frame, never a throw that kills the tick loop. Per-connection command buffer is capped (drop-oldest) to bound memory against a flooding client. `tick()` is pure and total over valid `GameState`, so it cannot throw on server-generated state. Disk I/O failures are logged and retried on the next persistence cycle; they never block the tick loop (writes are fire-and-forget with the last-known-good kept in memory).
- **Client:** WS disconnect → `NetSim` shows a "reconnecting" toast and retries with capped exponential backoff; the last snapshot stays on screen (frozen, not cleared). If the server is unreachable at startup, fall back to `LocalSim` with a notice. Malformed server frames are ignored with a console warning.

## Testing

Vitest, new `packages/server/test` + additions under client:

1. **Determinism parity (the headline test):** feed an identical command stream to (a) a bare `tick()` replay loop and (b) the server's room tick path; assert **byte-identical** `serialize(state)` at every tick. This proves the server adds no nondeterminism.
2. **Protocol round-trips:** every message shape serializes/parses losslessly; `GameState` in a `snapshot` survives `serialize`→WS-string→`deserialize` identically.
3. **Command validation:** unknown `t`, missing fields, oversized frame, wrong `protocol`, non-Command `cmd` → correct `error`/close, tick loop survives, no throw.
4. **Sessions/resume:** connect → gather → level → disconnect → reconnect with same `sessionId` → server serves resumed state (deep-equal to pre-disconnect, modulo ticks elapsed while connected).
5. **Room isolation:** two rooms driven by different command streams never cross-contaminate state or RNG.
6. **Idle eviction:** an idle room flushes to disk and evicts; reconnect reloads it.
7. **Client sim swap:** `LocalSim` still autosaves + resumes (regression); `NetSim` applies snapshots to `state`/`prevState` and fires `onTick`.

## Verification (browser)

Real client (`?server=ws://localhost:8080`) against the running server:
gather → level-up → bank deposit/withdraw → **reload the page → resume from server state** (not localStorage). Confirm two browser tabs get **independent** rooms (transport-first: they do not see each other — that's expected and correct for this milestone).

## Deploy (follow-up, not tonight)

Node Dockerfile for `packages/server`; deploy to **Coolify** (hard rule — never Vercel). Persistent volume for `data/`. Client build points `VITE_SERVER_URL` at the deployed WS endpoint. Tracked as a follow-up task; tonight's definition of done is a browser-verified local server.

## Definition of done

- `npm test` green across core (unchanged) + new server/client tests, including determinism parity.
- Browser-verified resume-from-server loop.
- Adversarial verification pass (determinism, protocol/DoS, reconnect, concurrency) clean.
- Branch pushed; CI green; PR opened for David. No core files touched — merges cleanly alongside the faction work.

## Out of scope (recorded)

Shared-world / multi-player core · snapshot deltas & client-side prediction · authentication/accounts · matchmaking · the Coolify deploy itself (spec'd, executed later).
