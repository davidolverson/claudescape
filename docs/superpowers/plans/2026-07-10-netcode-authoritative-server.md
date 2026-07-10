# Netcode Authoritative Server — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `packages/server` — a Node WebSocket server that runs core's unmodified single-player `tick()` at 600ms as the authoritative sim and streams snapshots to a thin client, plus a client `NetSim` transport that swaps in for the local sim without touching render code.

**Architecture:** Server owns one `GameState` per room (1 player/room, transport-first), buffers inbound `Command`s, advances all rooms on one shared 600ms clock, and broadcasts full-state snapshots. Client extracts its inline loop into a `Sim` interface with two backends: `LocalSim` (today's behavior) and `NetSim` (WS-backed). No core files are edited — this branch merges cleanly alongside the faction terminal's work.

**Tech Stack:** TypeScript (ESM, strict), `ws` (server WebSocket), native browser `WebSocket` (client), `tsx` (run TS in Node), `vitest` (tests). Core consumed as TS source via `@claudescape/core`.

## Global Constraints

- **No edits to `packages/core/**` or the faction terminal's files.** New files only, plus additive edits to `packages/client/src/main.ts` and root `package.json`. (`feedback_no_git_add_all_multi_terminal`, `feedback_rival_git_clean_wipes_untracked`)
- **Tick = 600ms.** One shared server clock for all rooms (no per-room timers).
- **Server is authoritative:** clients send only intents (`Command`); the inbound schema has no `tick`/`state`/`rngState` fields to trust.
- **Determinism is sacred:** the server must add zero nondeterminism — server-driven state must be byte-identical to a bare `tick()` replay of the same command stream.
- **`tick()` is pure** (`structuredClone` inside, never mutates input) — never re-implement it; always thread state through it.
- **Protocol version = 1.** `protocol.ts` is node-free (no `ws`/`fs` imports) so the client can import it safely.
- **Deploy target is Coolify, never Vercel** (`feedback_all_projects_coolify_not_vercel`) — deploy is a documented follow-up, not in this plan.
- All commits end with `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

### Task 1: Server package scaffold

**Files:**
- Create: `packages/server/package.json`
- Create: `packages/server/tsconfig.json`
- Create: `packages/server/src/config.ts`
- Create: `packages/server/src/index.ts` (temporary stub, replaced in Task 7)

**Interfaces:**
- Produces: `config.ts` exports `CONFIG` (all tunables); consumed by every later server task.

- [ ] **Step 1: Write `packages/server/package.json`**

```json
{
  "name": "@claudescape/server",
  "version": "0.1.0",
  "type": "module",
  "private": true,
  "main": "src/index.ts",
  "types": "src/index.ts",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "tsx src/index.ts",
    "test": "vitest run",
    "typecheck": "tsc -p ."
  },
  "dependencies": {
    "@claudescape/core": "*",
    "ws": "^8.18.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/ws": "^8.5.0",
    "tsx": "^4.19.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0"
  }
}
```

- [ ] **Step 2: Write `packages/server/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["node"],
    "lib": ["ES2022"]
  },
  "include": ["src", "test"]
}
```

- [ ] **Step 3: Write `packages/server/src/config.ts`**

```ts
export const CONFIG = {
  /** Game tick length; matches the core/client 600ms tick. */
  TICK_MS: 600,
  /** HTTP/WS listen port (override with env PORT). */
  PORT: Number(process.env.PORT ?? 8080),
  /** Persist a room to disk every N ticks (plus on disconnect/shutdown). */
  PERSIST_EVERY_TICKS: 25,
  /** Evict an idle (connectionless) room from memory after this long; state stays on disk. */
  IDLE_EVICT_MS: 5 * 60_000,
  /** Reject inbound WS frames larger than this (bytes) — flood/DoS guard. */
  MAX_FRAME_BYTES: 4_096,
  /** Cap on buffered commands per room per tick — drop-oldest beyond this. */
  CMD_BUFFER_CAP: 64,
  /** Directory for persisted room state. */
  DATA_DIR: process.env.CLAUDESCAPE_DATA_DIR ?? 'data',
  /** Wire protocol version. */
  PROTOCOL: 1,
} as const;
```

- [ ] **Step 4: Write temporary `packages/server/src/index.ts` stub**

```ts
import { CONFIG } from './config';
console.log(`@claudescape/server scaffold — tick ${CONFIG.TICK_MS}ms, port ${CONFIG.PORT}`);
```

- [ ] **Step 5: Install and typecheck**

Run: `npm install && npm run typecheck -w @claudescape/server`
Expected: install adds `ws`/`tsx`; typecheck passes with no errors.

- [ ] **Step 6: Commit**

```bash
git add packages/server/package.json packages/server/tsconfig.json packages/server/src/config.ts packages/server/src/index.ts package-lock.json
git commit -m "feat(server): scaffold @claudescape/server package"
```

---

### Task 2: Protocol module

**Files:**
- Create: `packages/server/src/protocol.ts`
- Test: `packages/server/test/protocol.test.ts`

**Interfaces:**
- Produces:
  - Types `ClientMsg`, `ServerMsg`, `HelloClient`, `HelloServer`, `CmdMsg`, `SnapshotMsg`, `ErrorMsg`.
  - `parseClientMsg(raw: string, maxBytes: number): { ok: true; msg: ClientMsg } | { ok: false; code: string; message: string }` — node-free, never throws.
  - `encode(msg: ServerMsg): string`.
- Consumes: `Command`, `GameState` from `@claudescape/core` (type-only).

- [ ] **Step 1: Write the failing test `packages/server/test/protocol.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { encode, parseClientMsg } from '../src/protocol';
import type { ServerMsg } from '../src/protocol';

describe('protocol', () => {
  it('parses a valid cmd message', () => {
    const raw = JSON.stringify({ t: 'cmd', cmd: { type: 'openBank' } });
    const r = parseClientMsg(raw, 4096);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.msg).toEqual({ t: 'cmd', cmd: { type: 'openBank' } });
  });

  it('parses a hello with and without sessionId', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1 }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: 'abc' }), 4096).ok).toBe(true);
  });

  it('rejects oversized frames', () => {
    const big = JSON.stringify({ t: 'cmd', cmd: { type: 'moveTo', tile: { x: 1, y: 1 } }, pad: 'x'.repeat(5000) });
    const r = parseClientMsg(big, 4096);
    expect(r.ok).toBe(false);
  });

  it('rejects unknown message type', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'nope' }), 4096).ok).toBe(false);
  });

  it('rejects malformed json without throwing', () => {
    expect(parseClientMsg('{not json', 4096).ok).toBe(false);
  });

  it('rejects cmd with non-object/unknown command', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'launchNukes' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: 42 }), 4096).ok).toBe(false);
  });

  it('encodes a snapshot round-trip', () => {
    const msg: ServerMsg = { t: 'snapshot', tick: 3, state: { schemaVersion: 1 } as never };
    expect(JSON.parse(encode(msg))).toEqual(msg);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- protocol`
Expected: FAIL — `protocol.ts` not found / exports missing.

- [ ] **Step 3: Write `packages/server/src/protocol.ts`**

```ts
import type { Command, GameState } from '@claudescape/core';

export interface HelloClient { t: 'hello'; protocol: number; sessionId?: string }
export interface CmdMsg { t: 'cmd'; cmd: Command }
export interface PingMsg { t: 'ping' }
export type ClientMsg = HelloClient | CmdMsg | PingMsg;

export interface HelloServer { t: 'hello'; protocol: number; sessionId: string; playerId: string; tickMs: number; tick: number }
export interface SnapshotMsg { t: 'snapshot'; tick: number; state: GameState }
export interface ErrorMsg { t: 'error'; code: string; message: string }
export interface PongMsg { t: 'pong' }
export type ServerMsg = HelloServer | SnapshotMsg | ErrorMsg | PongMsg;

const COMMAND_TYPES = new Set(['moveTo', 'interact', 'openBank', 'deposit', 'withdraw', 'drop']);

function isCommand(v: unknown): v is Command {
  if (typeof v !== 'object' || v === null) return false;
  const type = (v as { type?: unknown }).type;
  return typeof type === 'string' && COMMAND_TYPES.has(type);
}

type ParseResult = { ok: true; msg: ClientMsg } | { ok: false; code: string; message: string };

/** Node-free, never throws. Structural validation only — `tick()` tolerates any well-typed Command. */
export function parseClientMsg(raw: string, maxBytes: number): ParseResult {
  if (raw.length > maxBytes) return { ok: false, code: 'too_large', message: 'frame exceeds size cap' };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, code: 'bad_json', message: 'invalid JSON' }; }
  if (typeof parsed !== 'object' || parsed === null) return { ok: false, code: 'bad_shape', message: 'not an object' };
  const t = (parsed as { t?: unknown }).t;
  if (t === 'hello') {
    const p = (parsed as HelloClient).protocol;
    if (typeof p !== 'number') return { ok: false, code: 'bad_hello', message: 'missing protocol' };
    const sid = (parsed as HelloClient).sessionId;
    if (sid !== undefined && typeof sid !== 'string') return { ok: false, code: 'bad_hello', message: 'bad sessionId' };
    return { ok: true, msg: { t: 'hello', protocol: p, ...(sid !== undefined ? { sessionId: sid } : {}) } };
  }
  if (t === 'cmd') {
    const cmd = (parsed as { cmd?: unknown }).cmd;
    if (!isCommand(cmd)) return { ok: false, code: 'bad_cmd', message: 'unknown or malformed command' };
    return { ok: true, msg: { t: 'cmd', cmd } };
  }
  if (t === 'ping') return { ok: true, msg: { t: 'ping' } };
  return { ok: false, code: 'unknown_type', message: `unknown message type: ${String(t)}` };
}

export function encode(msg: ServerMsg): string { return JSON.stringify(msg); }
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/server -- protocol`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/protocol.ts packages/server/test/protocol.test.ts
git commit -m "feat(server): versioned WS protocol with node-free validation"
```

---

### Task 3: Room (the headline determinism test)

**Files:**
- Create: `packages/server/src/room.ts`
- Test: `packages/server/test/room.test.ts`

**Interfaces:**
- Produces: class `Room`:
  - `constructor(sessionId: string, state: GameState)`
  - `enqueue(cmd: Command): void` — appends to buffer, drop-oldest past `CONFIG.CMD_BUFFER_CAP`
  - `tickOnce(): void` — `this.state = tick(this.state, this.buffer.splice(0))`
  - `snapshot(): SnapshotMsg` — `{ t:'snapshot', tick: state.tick, state }`
  - readonly `sessionId`; getter `state`; getter `ticksSincePersist`; `markPersisted(): void`
- Consumes: `tick`, `Command`, `GameState` from core; `SnapshotMsg` from `./protocol`; `CONFIG`.

- [ ] **Step 1: Write the failing test `packages/server/test/room.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { createInitialState, serialize, tick, type Command } from '@claudescape/core';
import { Room } from '../src/room';

// A scripted command stream exercising movement, gather, bank.
function script(): Command[][] {
  const perTick: Command[][] = [];
  perTick[0] = [{ type: 'openBank' }];
  perTick[5] = [{ type: 'moveTo', tile: { x: 10, y: 10 } }];
  perTick[12] = [{ type: 'drop', slot: 0 }];
  return perTick;
}

describe('Room', () => {
  it('is byte-identical to a bare tick() replay (determinism parity)', () => {
    const seed = 123456;
    const cmds = script();
    const TICKS = 200;

    // Reference: bare tick loop.
    let ref = createInitialState(seed);
    for (let i = 1; i <= TICKS; i++) ref = tick(ref, cmds[i] ?? []);

    // Server room: enqueue then tickOnce each tick.
    const room = new Room('s1', createInitialState(seed));
    for (let i = 1; i <= TICKS; i++) {
      for (const c of cmds[i] ?? []) room.enqueue(c);
      room.tickOnce();
    }

    expect(serialize(room.state)).toBe(serialize(ref));
  });

  it('drops oldest commands past the buffer cap', () => {
    const room = new Room('s2', createInitialState(1));
    for (let i = 0; i < 500; i++) room.enqueue({ type: 'drop', slot: i });
    // Should not throw and should still tick.
    expect(() => room.tickOnce()).not.toThrow();
  });

  it('snapshot reflects current tick and state', () => {
    const room = new Room('s3', createInitialState(1));
    room.tickOnce();
    const snap = room.snapshot();
    expect(snap.t).toBe('snapshot');
    expect(snap.tick).toBe(room.state.tick);
    expect(snap.state).toBe(room.state);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- room`
Expected: FAIL — `Room` not found.

- [ ] **Step 3: Write `packages/server/src/room.ts`**

```ts
import { tick, type Command, type GameState } from '@claudescape/core';
import { CONFIG } from './config';
import type { SnapshotMsg } from './protocol';

export class Room {
  readonly sessionId: string;
  private _state: GameState;
  private buffer: Command[] = [];
  private _ticksSincePersist = 0;

  constructor(sessionId: string, state: GameState) {
    this.sessionId = sessionId;
    this._state = state;
  }

  get state(): GameState { return this._state; }
  get ticksSincePersist(): number { return this._ticksSincePersist; }
  markPersisted(): void { this._ticksSincePersist = 0; }

  enqueue(cmd: Command): void {
    this.buffer.push(cmd);
    if (this.buffer.length > CONFIG.CMD_BUFFER_CAP) this.buffer.shift();
  }

  tickOnce(): void {
    this._state = tick(this._state, this.buffer.splice(0));
    this._ticksSincePersist += 1;
  }

  snapshot(): SnapshotMsg {
    return { t: 'snapshot', tick: this._state.tick, state: this._state };
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/server -- room`
Expected: PASS (3 tests). The parity test proves the server adds no nondeterminism.

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/room.ts packages/server/test/room.test.ts
git commit -m "feat(server): Room with byte-identical determinism parity to tick()"
```

---

### Task 4: Persistence

**Files:**
- Create: `packages/server/src/persistence.ts`
- Test: `packages/server/test/persistence.test.ts`

**Interfaces:**
- Produces:
  - `async saveState(dir: string, sessionId: string, state: GameState): Promise<void>` — atomic write (`.tmp` then rename).
  - `async loadState(dir: string, sessionId: string): Promise<GameState | null>` — null on absent/corrupt (uses core `deserialize`).
- Consumes: core `serialize`/`deserialize`; node `fs/promises`, `path`.

- [ ] **Step 1: Write the failing test `packages/server/test/persistence.test.ts`**

```ts
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInitialState, tick } from '@claudescape/core';
import { loadState, saveState } from '../src/persistence';

const dir = await mkdtemp(join(tmpdir(), 'cscape-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('persistence', () => {
  it('saves and loads a state losslessly', async () => {
    let s = createInitialState(999);
    for (let i = 0; i < 5; i++) s = tick(s, []);
    await saveState(dir, 'sess-a', s);
    const loaded = await loadState(dir, 'sess-a');
    expect(loaded).not.toBeNull();
    expect(loaded!.tick).toBe(s.tick);
    expect(loaded!.rngState).toBe(s.rngState);
  });

  it('returns null for an unknown session', async () => {
    expect(await loadState(dir, 'nope')).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- persistence`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `packages/server/src/persistence.ts`**

```ts
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deserialize, serialize, type GameState } from '@claudescape/core';

function fileFor(dir: string, sessionId: string): string {
  // sessionId is server-generated (uuid) — safe, but strip path separators defensively.
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(dir, `${safe}.json`);
}

export async function saveState(dir: string, sessionId: string, state: GameState): Promise<void> {
  await mkdir(dir, { recursive: true });
  const path = fileFor(dir, sessionId);
  const tmp = `${path}.tmp`;
  await writeFile(tmp, serialize(state), 'utf8');
  await rename(tmp, path); // atomic swap
}

export async function loadState(dir: string, sessionId: string): Promise<GameState | null> {
  let raw: string;
  try { raw = await readFile(fileFor(dir, sessionId), 'utf8'); } catch { return null; }
  return deserialize(raw);
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/server -- persistence`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/persistence.ts packages/server/test/persistence.test.ts
git commit -m "feat(server): atomic disk persistence via core serialize/deserialize"
```

---

### Task 5: RoomManager

**Files:**
- Create: `packages/server/src/rooms.ts`
- Test: `packages/server/test/rooms.test.ts`

**Interfaces:**
- Produces: class `RoomManager`:
  - `constructor(opts?: { dataDir?: string; now?: () => number })` — `now` injectable for deterministic idle tests.
  - `async acquire(sessionId: string | undefined): Promise<Room>` — new uuid session if undefined; loads from disk if known, else fresh world (`createInitialState` seeded from a server RNG). Marks the room active.
  - `release(sessionId: string): void` — marks room idle (no connection).
  - `tickAll(): void` — `tickOnce()` every live room (the shared clock calls this).
  - `async persistDue(): Promise<void>` — save rooms whose `ticksSincePersist >= PERSIST_EVERY_TICKS`.
  - `async evictIdle(): Promise<void>` — persist + drop rooms idle longer than `IDLE_EVICT_MS`.
  - `async flushAll(): Promise<void>` — persist every live room (shutdown).
  - getter `liveCount: number`.
- Consumes: `Room`; `createInitialState` from core; `loadState`/`saveState`; `CONFIG`; node `crypto.randomUUID`.

- [ ] **Step 1: Write the failing test `packages/server/test/rooms.test.ts`**

```ts
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RoomManager } from '../src/rooms';

const dataDir = await mkdtemp(join(tmpdir(), 'cscape-rm-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));

describe('RoomManager', () => {
  it('keeps two sessions isolated', async () => {
    const rm = new RoomManager({ dataDir });
    const a = await rm.acquire(undefined);
    const b = await rm.acquire(undefined);
    expect(a.sessionId).not.toBe(b.sessionId);
    a.enqueue({ type: 'openBank' });
    rm.tickAll();
    // b never got the command; its state diverges only by the shared tick count.
    expect(a.state.player.action).not.toEqual(b.state.player.action);
  });

  it('resumes a session from disk after eviction', async () => {
    let now = 0;
    const rm = new RoomManager({ dataDir, now: () => now });
    const room = await rm.acquire(undefined);
    const sid = room.sessionId;
    for (let i = 0; i < 30; i++) rm.tickAll();
    await rm.persistDue();
    rm.release(sid);
    now += 10 * 60_000; // advance past idle window
    await rm.evictIdle();
    expect(rm.liveCount).toBe(0);
    const resumed = await rm.acquire(sid);
    expect(resumed.state.tick).toBeGreaterThanOrEqual(25);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- rooms`
Expected: FAIL — `RoomManager` not found.

- [ ] **Step 3: Write `packages/server/src/rooms.ts`**

```ts
import { randomUUID } from 'node:crypto';
import { createInitialState } from '@claudescape/core';
import { CONFIG } from './config';
import { loadState, saveState } from './persistence';
import { Room } from './room';

interface Entry { room: Room; idleSince: number | null }

export class RoomManager {
  private rooms = new Map<string, Entry>();
  private dataDir: string;
  private now: () => number;
  private seedRng: number;

  constructor(opts?: { dataDir?: string; now?: () => number; seed?: number }) {
    this.dataDir = opts?.dataDir ?? CONFIG.DATA_DIR;
    this.now = opts?.now ?? (() => Date.now());
    this.seedRng = (opts?.seed ?? 0x9e3779b9) >>> 0;
  }

  private nextSeed(): number {
    // Small LCG just to vary fresh-world seeds; not gameplay RNG (that lives in-state).
    this.seedRng = (Math.imul(this.seedRng, 1664525) + 1013904223) >>> 0;
    return this.seedRng;
  }

  get liveCount(): number { return this.rooms.size; }

  async acquire(sessionId: string | undefined): Promise<Room> {
    const sid = sessionId ?? randomUUID();
    const existing = this.rooms.get(sid);
    if (existing) { existing.idleSince = null; return existing.room; }
    const persisted = sessionId ? await loadState(this.dataDir, sid) : null;
    const state = persisted ?? createInitialState(this.nextSeed());
    const room = new Room(sid, state);
    this.rooms.set(sid, { room, idleSince: null });
    return room;
  }

  release(sessionId: string): void {
    const e = this.rooms.get(sessionId);
    if (e) e.idleSince = this.now();
  }

  tickAll(): void {
    for (const { room } of this.rooms.values()) room.tickOnce();
  }

  async persistDue(): Promise<void> {
    for (const { room } of this.rooms.values()) {
      if (room.ticksSincePersist >= CONFIG.PERSIST_EVERY_TICKS) {
        await saveState(this.dataDir, room.sessionId, room.state);
        room.markPersisted();
      }
    }
  }

  async evictIdle(): Promise<void> {
    const cutoff = this.now() - CONFIG.IDLE_EVICT_MS;
    for (const [sid, e] of this.rooms) {
      if (e.idleSince !== null && e.idleSince <= cutoff) {
        await saveState(this.dataDir, sid, e.room.state);
        this.rooms.delete(sid);
      }
    }
  }

  async flushAll(): Promise<void> {
    for (const { room } of this.rooms.values()) {
      await saveState(this.dataDir, room.sessionId, room.state);
      room.markPersisted();
    }
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/server -- rooms`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/rooms.ts packages/server/test/rooms.test.ts
git commit -m "feat(server): RoomManager — sessions, isolation, persistence, idle eviction"
```

---

### Task 6: Connection

**Files:**
- Create: `packages/server/src/connection.ts`
- Test: `packages/server/test/connection.test.ts`

**Interfaces:**
- Produces:
  - Interface `Socket { send(data: string): void; close(code?: number): void; on(event: 'message' | 'close', cb: (arg: never) => void): void }` — the subset of `ws` we use (lets tests use a fake).
  - class `Connection`:
    - `constructor(socket: Socket, manager: RoomManager)`
    - `async onHello(msg: HelloClient): Promise<void>` — validate protocol, acquire room, send `hello` + first snapshot, subscribe to broadcasts.
    - `handleRaw(raw: string): Promise<void>` — parse+route; cmd → `room.enqueue`; hello → onHello; bad → `error` frame.
    - `pushSnapshot(): void` — send current room snapshot (called by the server clock after tickAll).
    - `onClose(): void` — release room.
    - getter `room: Room | null`.
- Consumes: `RoomManager`, `Room`, `parseClientMsg`/`encode`/protocol types, `CONFIG`.

- [ ] **Step 1: Write the failing test `packages/server/test/connection.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RoomManager } from '../src/rooms';
import { Connection, type Socket } from '../src/connection';

function fakeSocket() {
  const sent: string[] = [];
  const sock: Socket = { send: (d) => sent.push(d), close: vi.fn(), on: () => {} };
  return { sock, sent };
}

describe('Connection', () => {
  it('handshakes: sends hello then a snapshot', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx-')) });
    const { sock, sent } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1 }));
    const msgs = sent.map((s) => JSON.parse(s));
    expect(msgs[0].t).toBe('hello');
    expect(msgs[1].t).toBe('snapshot');
    expect(cx.room).not.toBeNull();
  });

  it('routes a cmd into the room buffer', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx2-')) });
    const { sock } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 1 }));
    await cx.handleRaw(JSON.stringify({ t: 'cmd', cmd: { type: 'openBank' } }));
    manager.tickAll();
    expect(cx.room!.state.player.action?.type).toBe('bank');
  });

  it('sends an error frame on garbage without throwing', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx3-')) });
    const { sock, sent } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw('{ broken');
    expect(JSON.parse(sent[sent.length - 1]!).t).toBe('error');
  });

  it('closes on protocol mismatch', async () => {
    const manager = new RoomManager({ dataDir: await mkdtemp(join(tmpdir(), 'cscape-cx4-')) });
    const { sock } = fakeSocket();
    const cx = new Connection(sock, manager);
    await cx.handleRaw(JSON.stringify({ t: 'hello', protocol: 999 }));
    expect(sock.close).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- connection`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `packages/server/src/connection.ts`**

```ts
import { randomUUID } from 'node:crypto';
import { CONFIG } from './config';
import { encode, parseClientMsg, type HelloClient } from './protocol';
import type { Room } from './room';
import type { RoomManager } from './rooms';

export interface Socket {
  send(data: string): void;
  close(code?: number): void;
  on(event: 'message' | 'close', cb: (arg: never) => void): void;
}

export class Connection {
  private _room: Room | null = null;
  private readonly playerId = randomUUID();

  constructor(private socket: Socket, private manager: RoomManager) {}

  get room(): Room | null { return this._room; }

  private send = (msg: Parameters<typeof encode>[0]) => this.socket.send(encode(msg));
  private fail = (code: string, message: string) => this.send({ t: 'error', code, message });

  async handleRaw(raw: string): Promise<void> {
    const r = parseClientMsg(raw, CONFIG.MAX_FRAME_BYTES);
    if (!r.ok) { this.fail(r.code, r.message); return; }
    const msg = r.msg;
    if (msg.t === 'hello') { await this.onHello(msg); return; }
    if (msg.t === 'ping') { this.send({ t: 'pong' }); return; }
    if (msg.t === 'cmd') {
      if (!this._room) { this.fail('no_room', 'send hello first'); return; }
      this._room.enqueue(msg.cmd);
    }
  }

  async onHello(msg: HelloClient): Promise<void> {
    if (msg.protocol !== CONFIG.PROTOCOL) {
      this.fail('protocol', `server speaks protocol ${CONFIG.PROTOCOL}`);
      this.socket.close(4001);
      return;
    }
    this._room = await this.manager.acquire(msg.sessionId);
    this.send({
      t: 'hello', protocol: CONFIG.PROTOCOL, sessionId: this._room.sessionId,
      playerId: this.playerId, tickMs: CONFIG.TICK_MS, tick: this._room.state.tick,
    });
    this.pushSnapshot();
  }

  pushSnapshot(): void {
    if (this._room) this.send(this._room.snapshot());
  }

  onClose(): void {
    if (this._room) this.manager.release(this._room.sessionId);
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/server -- connection`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/server/src/connection.ts packages/server/test/connection.test.ts
git commit -m "feat(server): Connection — handshake, command routing, error frames"
```

---

### Task 7: Server bootstrap (integration)

**Files:**
- Create: `packages/server/src/server.ts`
- Modify: `packages/server/src/index.ts` (replace Task 1 stub)
- Test: `packages/server/test/server.integration.test.ts`

**Interfaces:**
- Produces: `startServer(opts?: { port?: number; dataDir?: string }): { close(): Promise<void>; port: number }` — starts http+ws, one shared clock, wires connections.
- Consumes: `ws` (`WebSocketServer`), node `http`, `RoomManager`, `Connection`, `CONFIG`.

- [ ] **Step 1: Write the failing integration test `packages/server/test/server.integration.test.ts`**

```ts
import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../src/server';

const dataDir = await mkdtemp(join(tmpdir(), 'cscape-srv-'));
const srv = startServer({ port: 0, dataDir });
afterAll(() => srv.close());

function connect(): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
  return new Promise((res) => ws.on('open', () => res(ws)));
}
function nextMsg(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((res) => ws.once('message', (d) => res(JSON.parse(d.toString()))));
}

describe('server integration', () => {
  it('completes the handshake and streams a snapshot', async () => {
    const ws = await connect();
    ws.send(JSON.stringify({ t: 'hello', protocol: 1 }));
    const hello = await nextMsg(ws);
    expect(hello.t).toBe('hello');
    const snap = await nextMsg(ws);
    expect(snap.t).toBe('snapshot');
    ws.close();
  });

  it('advances the tick over the wire (~600ms)', async () => {
    const ws = await connect();
    ws.send(JSON.stringify({ t: 'hello', protocol: 1 }));
    await nextMsg(ws); // hello
    const first = await nextMsg(ws); // snapshot @ join
    const later = await new Promise<Record<string, unknown>>((res) => {
      const onMsg = (d: WebSocket.RawData) => {
        const m = JSON.parse(d.toString());
        if (m.t === 'snapshot' && (m.tick as number) > (first.tick as number)) {
          ws.off('message', onMsg); res(m);
        }
      };
      ws.on('message', onMsg);
    });
    expect(later.tick as number).toBeGreaterThan(first.tick as number);
    ws.close();
  }, 4000);

  it('resumes state on reconnect with the same sessionId', async () => {
    const ws1 = await connect();
    ws1.send(JSON.stringify({ t: 'hello', protocol: 1 }));
    const hello = await nextMsg(ws1);
    const sid = hello.sessionId as string;
    // let a few ticks pass
    await new Promise((r) => setTimeout(r, 1400));
    ws1.close();
    const ws2 = await connect();
    ws2.send(JSON.stringify({ t: 'hello', protocol: 1, sessionId: sid }));
    const hello2 = await nextMsg(ws2);
    expect(hello2.sessionId).toBe(sid);
    expect(hello2.tick as number).toBeGreaterThan(0);
    ws2.close();
  }, 6000);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/server -- integration`
Expected: FAIL — `startServer` not found.

- [ ] **Step 3: Write `packages/server/src/server.ts`**

```ts
import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { CONFIG } from './config';
import { Connection, type Socket } from './connection';
import { RoomManager } from './rooms';

export function startServer(opts?: { port?: number; dataDir?: string }): { close(): Promise<void>; port: number } {
  const manager = new RoomManager({ dataDir: opts?.dataDir });
  const http: Server = createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200).end('ok'); return; }
    res.writeHead(426).end('websocket only');
  });
  const wss = new WebSocketServer({ server: http });
  const connections = new Set<Connection>();

  wss.on('connection', (ws: WebSocket) => {
    const sock: Socket = {
      send: (d) => ws.readyState === ws.OPEN && ws.send(d),
      close: (code) => ws.close(code),
      on: (event, cb) => ws.on(event, cb as never),
    };
    const cx = new Connection(sock, manager);
    connections.add(cx);
    ws.on('message', (data) => { void cx.handleRaw(data.toString()); });
    ws.on('close', () => { cx.onClose(); connections.delete(cx); });
    ws.on('error', () => { /* ignore; close will follow */ });
  });

  // One shared clock drives every room, then pushes snapshots.
  const clock = setInterval(() => {
    manager.tickAll();
    for (const cx of connections) cx.pushSnapshot();
    void manager.persistDue();
    void manager.evictIdle();
  }, CONFIG.TICK_MS);

  const port = opts?.port ?? CONFIG.PORT;
  http.listen(port);

  return {
    port: (http.address() as { port: number }).port,
    async close() {
      clearInterval(clock);
      await manager.flushAll();
      wss.close();
      await new Promise<void>((r) => http.close(() => r()));
    },
  };
}
```

- [ ] **Step 4: Write `packages/server/src/index.ts` (replace stub)**

```ts
import { CONFIG } from './config';
import { startServer } from './server';

const srv = startServer();
console.log(`@claudescape/server listening on :${srv.port} (tick ${CONFIG.TICK_MS}ms)`);

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    console.log(`\n${sig} — flushing rooms…`);
    void srv.close().then(() => process.exit(0));
  });
}
```

- [ ] **Step 5: Run to verify pass**

Run: `npm test -w @claudescape/server -- integration`
Expected: PASS (3 tests).

- [ ] **Step 6: Manual smoke**

Run: `npm run start -w @claudescape/server` then in another shell `curl -s localhost:8080/health`
Expected: prints listening line; curl returns `ok`. Ctrl-C prints the flush line.

- [ ] **Step 7: Commit**

```bash
git add packages/server/src/server.ts packages/server/src/index.ts packages/server/test/server.integration.test.ts
git commit -m "feat(server): http+ws bootstrap, shared 600ms clock, graceful shutdown"
```

---

### Task 8: Client Sim extraction (LocalSim)

**Files:**
- Create: `packages/client/src/sim.ts`
- Modify: `packages/client/src/main.ts`
- Test: `packages/client/test/sim.test.ts`
- Modify: `packages/client/package.json` (add `vitest` devDep + `test` script; add `@claudescape/server` devDep for protocol types used in Task 9)

**Interfaces:**
- Produces:
  - `interface Sim { readonly state: GameState; readonly prevState: GameState; enqueue(cmd: Command): void; onTick(cb: () => void): void; start(): void; stop(): void; }`
  - `class LocalSim implements Sim` — constructor `(initial: GameState, opts?: { onPersist?: (s: GameState) => void; persistEvery?: number })`; internally advances on a fixed 600ms accumulator via `requestAnimationFrame`, exposing `state`/`prevState`.
  - `createLocalSim(loaded: GameState | null): LocalSim` helper.
- Consumes: core `createInitialState`, `tick`, `Command`, `GameState`.

- [ ] **Step 1: Add vitest to `packages/client/package.json`**

Add to `devDependencies`: `"vitest": "^2.0.0"`, `"@claudescape/server": "*"`. Add to `scripts`: `"test": "vitest run"`, `"typecheck": "tsc -p ."`. (A `tsconfig.json` extending base already governs the client; if absent, create one mirroring the server's without `types:["node"]`.)

- [ ] **Step 2: Write the failing test `packages/client/test/sim.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import { createInitialState } from '@claudescape/core';
import { LocalSim } from '../src/sim';

describe('LocalSim', () => {
  it('advances state when the clock is pumped and fires onTick', () => {
    const sim = new LocalSim(createInitialState(7), { persistEvery: 1000 });
    const cb = vi.fn();
    sim.onTick(cb);
    const before = sim.state.tick;
    sim.step(); // test-only manual tick pump
    expect(sim.state.tick).toBe(before + 1);
    expect(cb).toHaveBeenCalled();
  });

  it('applies enqueued commands on the next step', () => {
    const sim = new LocalSim(createInitialState(7));
    sim.enqueue({ type: 'openBank' });
    sim.step();
    expect(sim.state.player.action?.type).toBe('bank');
  });

  it('calls onPersist on the configured cadence', () => {
    const onPersist = vi.fn();
    const sim = new LocalSim(createInitialState(7), { onPersist, persistEvery: 3 });
    for (let i = 0; i < 3; i++) sim.step();
    expect(onPersist).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npm test -w @claudescape/client -- sim`
Expected: FAIL — `LocalSim` not found.

- [ ] **Step 4: Write `packages/client/src/sim.ts`**

```ts
import { createInitialState, tick, type Command, type GameState } from '@claudescape/core';

export interface Sim {
  readonly state: GameState;
  readonly prevState: GameState;
  enqueue(cmd: Command): void;
  onTick(cb: () => void): void;
  start(): void;
  stop(): void;
}

const TICK_MS = 600;
const MAX_CATCHUP_TICKS = 3;

export class LocalSim implements Sim {
  private _state: GameState;
  private _prev: GameState;
  private pending: Command[] = [];
  private cbs: (() => void)[] = [];
  private raf = 0;
  private acc = 0;
  private last = 0;
  private ticksSincePersist = 0;
  private onPersist?: (s: GameState) => void;
  private persistEvery: number;

  constructor(initial: GameState, opts?: { onPersist?: (s: GameState) => void; persistEvery?: number }) {
    this._state = initial;
    this._prev = initial;
    this.onPersist = opts?.onPersist;
    this.persistEvery = opts?.persistEvery ?? 10;
  }

  get state(): GameState { return this._state; }
  get prevState(): GameState { return this._prev; }
  enqueue(cmd: Command): void { this.pending.push(cmd); }
  onTick(cb: () => void): void { this.cbs.push(cb); }

  /** Advance exactly one tick (used by the render loop and by tests). */
  step(): void {
    this._prev = this._state;
    this._state = tick(this._state, this.pending.splice(0));
    if (++this.ticksSincePersist >= this.persistEvery) {
      this.onPersist?.(this._state);
      this.ticksSincePersist = 0;
    }
    for (const cb of this.cbs) cb();
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      this.acc = Math.min(this.acc + (now - this.last), TICK_MS * MAX_CATCHUP_TICKS);
      this.last = now;
      while (this.acc >= TICK_MS) { this.acc -= TICK_MS; this.step(); }
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void { cancelAnimationFrame(this.raf); }
}

export function createLocalSim(loaded: GameState | null): LocalSim {
  return new LocalSim(loaded ?? createInitialState(crypto.getRandomValues(new Uint32Array(1))[0]!));
}
```

> Note: `main.ts` keeps its *own* rendering RAF loop for interpolation; `LocalSim.start()` runs the fixed-timestep sim clock. To avoid two RAF loops, `main.ts` instead calls `sim.step()`-equivalent through the sim by reading `sim.state`/`sim.prevState` after pumping. Implementation detail resolved in Step 5: `main.ts` drives ticks by calling an exposed `pump(dtMs)` OR simply lets the sim own its clock and the render loop only reads state + interpolates. Choose sim-owns-clock: render loop reads `sim.state`/`sim.prevState`, and interpolation alpha is derived from a timestamp the sim exposes. Keep it simple — see Step 5.

- [ ] **Step 5: Refactor `packages/client/src/main.ts` to use the sim**

Replace the inline state + tick loop (lines ~16-23 and ~62-97) so that: `const sim = createLocalSim(loaded.state); sim.onTick(() => { gameScene.syncNodes(sim.state); ui.render(sim.state, playerScreenPos()); }); sim.start();` and the render RAF reads `sim.state`/`sim.prevState` for interpolation. `enqueue` becomes `(cmd) => sim.enqueue(cmd)`. `saveNow` is wired via `createLocalSim`→`LocalSim` `onPersist`. Keep `interpolatedPlayerPos` reading `sim.prevState`/`sim.state`. Alpha: expose `sim.alpha()` (fraction of current tick elapsed) from `LocalSim` for the render loop, or keep a render-side accumulator that resets on `onTick`. Use the onTick-reset accumulator to avoid coupling.

- [ ] **Step 6: Run to verify sim tests pass + client still builds**

Run: `npm test -w @claudescape/client -- sim && npm run build -w @claudescape/client`
Expected: sim tests PASS; vite build succeeds.

- [ ] **Step 7: Commit**

```bash
git add packages/client/src/sim.ts packages/client/src/main.ts packages/client/test/sim.test.ts packages/client/package.json package-lock.json
git commit -m "refactor(client): extract Sim interface + LocalSim; main.ts drives via sim"
```

---

### Task 9: Client NetSim

**Files:**
- Create: `packages/client/src/net.ts`
- Test: `packages/client/test/net.test.ts`

**Interfaces:**
- Produces:
  - `class NetSim implements Sim` — constructor `(url: string, opts?: { sessionId?: string; onSession?: (id: string) => void; WebSocketImpl?: typeof WebSocket })`.
  - Sends `{t:'hello',protocol:1,sessionId?}` on open; on `snapshot` sets `_prev=_state; _state=msg.state; fire onTick`; on `hello` stores/reports sessionId; `enqueue` sends `{t:'cmd',cmd}` immediately (buffers while socket not OPEN, flushes on open); reconnects with capped exponential backoff.
- Consumes: `Sim` type from `./sim`; `Command`, `GameState` from core; `ServerMsg` type from `@claudescape/server` protocol (type-only import: `import type { ServerMsg } from '@claudescape/server/src/protocol'`).

- [ ] **Step 1: Write the failing test `packages/client/test/net.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import { createInitialState, serialize } from '@claudescape/core';
import { NetSim } from '../src/net';

// Minimal fake WebSocket driving the NetSim.
class FakeWS {
  static OPEN = 1; static CLOSED = 3;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  constructor(public url: string) {}
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = FakeWS.CLOSED; this.onclose?.(); }
  open() { this.readyState = FakeWS.OPEN; this.onopen?.(); }
  deliver(obj: unknown) { this.onmessage?.({ data: JSON.stringify(obj) }); }
}

describe('NetSim', () => {
  it('sends hello on open and applies snapshots', () => {
    let ws!: FakeWS;
    const sim = new NetSim('ws://x', { WebSocketImpl: ((url: string) => (ws = new FakeWS(url))) as never });
    ws.open();
    expect(JSON.parse(ws.sent[0]!).t).toBe('hello');
    const cb = vi.fn(); sim.onTick(cb);
    const s = createInitialState(1);
    ws.deliver({ t: 'snapshot', tick: s.tick, state: s });
    expect(serialize(sim.state)).toBe(serialize(s));
    expect(cb).toHaveBeenCalled();
  });

  it('reports the session id from hello', () => {
    let ws!: FakeWS;
    const onSession = vi.fn();
    new NetSim('ws://x', { onSession, WebSocketImpl: ((url: string) => (ws = new FakeWS(url))) as never });
    ws.open();
    ws.deliver({ t: 'hello', protocol: 1, sessionId: 'sess-9', playerId: 'p', tickMs: 600, tick: 0 });
    expect(onSession).toHaveBeenCalledWith('sess-9');
  });

  it('queues commands before open and flushes them on open', () => {
    let ws!: FakeWS;
    const sim = new NetSim('ws://x', { WebSocketImpl: ((url: string) => (ws = new FakeWS(url))) as never });
    sim.enqueue({ type: 'openBank' });
    ws.open();
    const cmds = ws.sent.map((s) => JSON.parse(s)).filter((m) => m.t === 'cmd');
    expect(cmds[0].cmd.type).toBe('openBank');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @claudescape/client -- net`
Expected: FAIL — `NetSim` not found.

- [ ] **Step 3: Write `packages/client/src/net.ts`**

```ts
import type { Command, GameState } from '@claudescape/core';
import { createInitialState } from '@claudescape/core';
import type { ServerMsg } from '@claudescape/server/src/protocol';
import type { Sim } from './sim';

const PROTOCOL = 1;
const MAX_BACKOFF_MS = 8_000;

export class NetSim implements Sim {
  private _state: GameState = createInitialState(0); // placeholder until first snapshot
  private _prev: GameState = this._state;
  private cbs: (() => void)[] = [];
  private outbox: string[] = [];
  private ws: WebSocket | null = null;
  private backoff = 500;
  private sessionId?: string;
  private onSession?: (id: string) => void;
  private makeWS: (url: string) => WebSocket;
  private closed = false;

  constructor(private url: string, opts?: { sessionId?: string; onSession?: (id: string) => void; WebSocketImpl?: (url: string) => WebSocket }) {
    this.sessionId = opts?.sessionId;
    this.onSession = opts?.onSession;
    this.makeWS = opts?.WebSocketImpl ?? ((u) => new WebSocket(u));
    this.connect();
  }

  get state(): GameState { return this._state; }
  get prevState(): GameState { return this._prev; }
  onTick(cb: () => void): void { this.cbs.push(cb); }
  start(): void { /* connection is the clock */ }
  stop(): void { this.closed = true; this.ws?.close(); }

  enqueue(cmd: Command): void { this.sendOrQueue(JSON.stringify({ t: 'cmd', cmd })); }

  private sendOrQueue(raw: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(raw);
    else this.outbox.push(raw);
  }

  private connect(): void {
    const ws = this.makeWS(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 500;
      ws.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL, ...(this.sessionId ? { sessionId: this.sessionId } : {}) }));
      for (const raw of this.outbox.splice(0)) ws.send(raw);
    };
    ws.onmessage = (e: MessageEvent) => this.onMessage(JSON.parse(String(e.data)) as ServerMsg);
    ws.onclose = () => { if (!this.closed) this.scheduleReconnect(); };
    ws.onerror = () => ws.close();
  }

  private scheduleReconnect(): void {
    setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
  }

  private onMessage(msg: ServerMsg): void {
    if (msg.t === 'hello') {
      this.sessionId = msg.sessionId;
      this.onSession?.(msg.sessionId);
    } else if (msg.t === 'snapshot') {
      this._prev = this._state;
      this._state = msg.state;
      for (const cb of this.cbs) cb();
    }
  }
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm test -w @claudescape/client -- net`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/net.ts packages/client/test/net.test.ts
git commit -m "feat(client): NetSim — WS transport with reconnect + command queueing"
```

---

### Task 10: Driver selection in main.ts

**Files:**
- Modify: `packages/client/src/main.ts`
- Create: `packages/client/src/save.ts` change — store `sessionId` (add `loadSessionId`/`saveSessionId`)

**Interfaces:**
- Consumes: `LocalSim`/`createLocalSim`, `NetSim`, both implement `Sim` — the render loop is agnostic.

- [ ] **Step 1: Add session helpers to `packages/client/src/save.ts`**

```ts
const SESSION_KEY = 'claudescape-session';
export function loadSessionId(): string | undefined {
  return localStorage.getItem(SESSION_KEY) ?? undefined;
}
export function saveSessionId(id: string): void {
  localStorage.setItem(SESSION_KEY, id);
}
```

- [ ] **Step 2: Select the sim in `main.ts`**

```ts
import { NetSim } from './net';
import { createLocalSim } from './sim';
import { loadSave, loadSessionId, saveSessionId } from './save';

const params = new URLSearchParams(location.search);
const serverUrl = params.get('server') ?? import.meta.env.VITE_SERVER_URL;

const sim = serverUrl
  ? new NetSim(serverUrl, { sessionId: loadSessionId(), onSession: saveSessionId })
  : createLocalSim(loadSave().state);
```

Wire `sim.onTick(...)` for scene/ui sync, `sim.start()`, and the render loop reads `sim.state`/`sim.prevState`. In net mode the local stale-save toast is skipped.

- [ ] **Step 3: Typecheck + build**

Run: `npm run typecheck -w @claudescape/client && npm run build -w @claudescape/client`
Expected: both pass.

- [ ] **Step 4: Browser verification (manual, records the DoD)**

1. `npm run start -w @claudescape/server` (server on :8080).
2. `npm run dev -w @claudescape/client`, open `http://localhost:5173/?server=ws://localhost:8080`.
3. Verify: player renders; click-to-move works; gather a Greenoak → XP toast; open bank, deposit; **reload the page** → state resumes from the server (same tick/inventory), not a fresh world.
4. Open a second tab with the same URL → it gets an **independent** world (transport-first; tabs don't see each other — expected).
5. Kill the server → client shows "reconnecting"; restart server → client resumes.

- [ ] **Step 5: Commit**

```bash
git add packages/client/src/main.ts packages/client/src/save.ts
git commit -m "feat(client): choose NetSim via ?server= / VITE_SERVER_URL, else LocalSim"
```

---

### Task 11: Wire root scripts + CI

**Files:**
- Modify: `package.json` (root)

**Interfaces:** none.

- [ ] **Step 1: Update root `package.json` scripts**

```json
"scripts": {
  "test": "npm test -w @claudescape/core && npm test -w @claudescape/server && npm test -w @claudescape/client",
  "typecheck": "tsc -p packages/core && tsc -p packages/client && tsc -p packages/server",
  "dev": "npm run dev -w @claudescape/client",
  "dev:server": "npm run dev -w @claudescape/server",
  "build": "npm run build -w @claudescape/client"
}
```

- [ ] **Step 2: Run the full suite + typecheck**

Run: `npm test && npm run typecheck`
Expected: all core + server + client tests PASS; typecheck clean. (Confirms the CI workflow, which runs `npm test`, now covers server.)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "chore: wire server + client tests and typecheck into root scripts"
```

---

## Self-Review

**Spec coverage:** server package ✓(T1,7) · protocol ✓(T2) · Room + determinism parity ✓(T3) · persistence/source-of-truth ✓(T4) · sessions/resume/idle ✓(T5,7) · authority/validation/DoS caps ✓(T2,3,6) · client Sim/LocalSim/NetSim/offline fallback ✓(T8,9,10) · minimal main.ts hook ✓(T10) · tests incl. all 7 spec test categories ✓ · root/CI wiring ✓(T11) · deploy = documented follow-up (out of plan scope, per spec).

**Placeholder scan:** the only prose-only step is T8 Step 5 (main.ts refactor) and the T8 note — these describe a refactor of existing code whose exact line ranges depend on Task-8-time file state; the interface (`Sim` reads, onTick-reset alpha) is fully specified. Acceptable (editing existing code, not new code needing full listings). No TODO/TBD placeholders.

**Type consistency:** `Sim` shape identical across sim.ts/net.ts/main.ts · `ServerMsg`/`ClientMsg`/`parseClientMsg`/`encode` consistent server↔client · `Room.state`/`snapshot()`/`enqueue`/`tickOnce` consistent T3↔T5↔T6 · `RoomManager.acquire/release/tickAll/persistDue/evictIdle/flushAll/liveCount` consistent T5↔T7 · `Connection.handleRaw/onHello/pushSnapshot/onClose/room` consistent T6↔T7 · `Socket` subset consistent T6↔T7.
