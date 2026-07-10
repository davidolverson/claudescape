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
