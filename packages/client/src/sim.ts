import { createInitialState, tick, type Command, type GameState } from '@claudescape/core';

export const TICK_MS = 600;
const MAX_CATCHUP_TICKS = 3;

/**
 * A source of authoritative game state for the renderer. Two backends:
 * LocalSim (ticks in-browser) and NetSim (snapshots from the server).
 * The render loop only ever reads `state`/`prevState`/`alpha()` and calls `pump(now)`.
 */
export interface Sim {
  readonly state: GameState;
  readonly prevState: GameState;
  enqueue(cmd: Command): void;
  /** Register a callback fired once per tick boundary (state advanced). */
  onTick(cb: () => void): void;
  /** Advance according to the wall clock; called every animation frame. */
  pump(nowMs: number): void;
  /** Interpolation fraction 0..1 through the current tick, for smooth rendering. */
  alpha(): number;
  start(): void;
  stop(): void;
}

export class LocalSim implements Sim {
  private _state: GameState;
  private _prev: GameState;
  private pending: Command[] = [];
  private cbs: (() => void)[] = [];
  private acc = 0;
  private last = 0;
  private started = false;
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

  /** Advance exactly one tick (used by pump() and by tests). */
  step(): void {
    this._prev = this._state;
    this._state = tick(this._state, this.pending.splice(0));
    if (++this.ticksSincePersist >= this.persistEvery) {
      this.onPersist?.(this._state);
      this.ticksSincePersist = 0;
    }
    for (const cb of this.cbs) cb();
  }

  pump(nowMs: number): void {
    if (!this.started) { this.started = true; this.last = nowMs; }
    this.acc = Math.min(this.acc + (nowMs - this.last), TICK_MS * MAX_CATCHUP_TICKS);
    this.last = nowMs;
    while (this.acc >= TICK_MS) { this.acc -= TICK_MS; this.step(); }
  }

  alpha(): number { return Math.min(this.acc / TICK_MS, 1); }
  start(): void { this.started = false; }
  stop(): void { /* nothing to tear down */ }
}

export function createLocalSim(
  loaded: GameState | null,
  opts?: { onPersist?: (s: GameState) => void },
): LocalSim {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  return new LocalSim(loaded ?? createInitialState(seed), opts);
}
