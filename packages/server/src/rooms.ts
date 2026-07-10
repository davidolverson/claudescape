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
