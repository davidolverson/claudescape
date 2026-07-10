import { createInitialState, type Command, type GameState } from '@claudescape/core';
import type { ServerMsg } from '@claudescape/server/src/protocol';
import { TICK_MS, type Sim } from './sim';

const PROTOCOL = 1;
const MAX_BACKOFF_MS = 8_000;

/** WebSocket-backed Sim: the server is authoritative; snapshots drive state. */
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
  private lastSnapshotAt = 0;

  constructor(
    private url: string,
    opts?: { sessionId?: string; onSession?: (id: string) => void; WebSocketImpl?: (url: string) => WebSocket },
  ) {
    this.sessionId = opts?.sessionId;
    this.onSession = opts?.onSession;
    this.makeWS = opts?.WebSocketImpl ?? ((u) => new WebSocket(u));
    this.connect();
  }

  get state(): GameState { return this._state; }
  get prevState(): GameState { return this._prev; }
  onTick(cb: () => void): void { this.cbs.push(cb); }
  start(): void { /* the connection is the clock */ }
  stop(): void { this.closed = true; this.ws?.close(); }

  enqueue(cmd: Command): void { this.sendOrQueue(JSON.stringify({ t: 'cmd', cmd })); }

  pump(nowMs: number): void {
    // Interpolation only — state advances on snapshots, not here.
    if (this.lastSnapshotAt === 0) this.lastSnapshotAt = nowMs;
    this._alpha = Math.min(Math.max((nowMs - this.lastSnapshotAt) / TICK_MS, 0), 1);
  }

  private _alpha = 0;
  alpha(): number { return this._alpha; }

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
      this.lastSnapshotAt = 0; // reset interpolation baseline on next pump
      this._alpha = 0;
      for (const cb of this.cbs) cb();
    }
  }
}
