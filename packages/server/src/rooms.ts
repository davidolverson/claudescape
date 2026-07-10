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
  /** Single-flight guard: persistDue and evictIdle never overlap themselves or each other. */
  private ioBusy = false;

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
    // A concurrent acquire may have inserted this sid during the loadState await.
    const raced = this.rooms.get(sid);
    if (raced) { raced.idleSince = null; return raced.room; }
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
    // One malformed room must never abort the shared clock cycle. Command
    // payloads are validated upstream, so a throw here is not expected — this is
    // defense-in-depth so every other room still ticks + snapshots.
    for (const { room } of this.rooms.values()) {
      try { room.tickOnce(); } catch (e) { console.error(`tick failed for ${room.sessionId}:`, e); }
    }
  }

  async persistDue(): Promise<void> {
    if (this.ioBusy) return;
    this.ioBusy = true;
    try {
      for (const { room } of this.rooms.values()) {
        if (room.ticksSincePersist >= CONFIG.PERSIST_EVERY_TICKS) {
          try {
            await saveState(this.dataDir, room.sessionId, room.state);
            room.markPersisted();
          } catch (e) { console.error(`persist failed for ${room.sessionId}:`, e); }
        }
      }
    } finally { this.ioBusy = false; }
  }

  async evictIdle(): Promise<void> {
    if (this.ioBusy) return;
    this.ioBusy = true;
    try {
      const cutoff = this.now() - CONFIG.IDLE_EVICT_MS;
      for (const [sid, e] of this.rooms) {
        if (e.idleSince !== null && e.idleSince <= cutoff) {
          try {
            await saveState(this.dataDir, sid, e.room.state);
          } catch (err) { console.error(`evict-save failed for ${sid}:`, err); continue; }
          // A reconnect during the await may have re-acquired this room
          // (idleSince reset to null). Only delete if it's still the same, still-idle entry.
          if (this.rooms.get(sid) === e && e.idleSince !== null && e.idleSince <= cutoff) {
            this.rooms.delete(sid);
          }
        }
      }
    } finally { this.ioBusy = false; }
  }

  async flushAll(): Promise<void> {
    for (const { room } of this.rooms.values()) {
      try {
        await saveState(this.dataDir, room.sessionId, room.state);
        room.markPersisted();
      } catch (e) { console.error(`flush failed for ${room.sessionId}:`, e); }
    }
  }
}
