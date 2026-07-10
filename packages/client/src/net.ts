import { createInitialState, type Command, type GameState } from '@claudescape/core';
import type { ServerMsg } from '@claudescape/server/src/protocol';
import { TICK_MS, type Sim } from './sim';

const PROTOCOL = 1;
const MAX_BACKOFF_MS = 8_000;
/** ws close code the server uses to reject a client it will never accept (protocol skew). */
const FATAL_CLOSE = 4001;
/** WebSocket.OPEN — hardcoded (spec-guaranteed 1) so we don't touch a global that
 *  the test runner's Node may not define. */
const WS_OPEN = 1;

/** Structural guard for a server snapshot before we trust it as render state. */
function isValidState(v: unknown): v is GameState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as { player?: { tile?: { x?: unknown; y?: unknown } }; nodes?: unknown };
  const tile = s.player?.tile;
  return !!tile && typeof tile.x === 'number' && typeof tile.y === 'number' && Array.isArray(s.nodes);
}

/** WebSocket-backed Sim: the server is authoritative; snapshots drive state. */
export class NetSim implements Sim {
  private _state: GameState = createInitialState(0); // placeholder until first snapshot
  private _prev: GameState = this._state;
  private cbs: (() => void)[] = [];
  private outbox: string[] = [];
  private ws: WebSocket | null = null;
  private backoff = 500;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionId?: string;
  private onSession?: (id: string) => void;
  private onStatus?: (s: 'open' | 'closed', detail?: string) => void;
  private makeWS: (url: string) => WebSocket;
  private closed = false;
  private hasSnapshot = false;
  private lastSnapshotAt = 0;
  private _alpha = 0;

  constructor(
    private url: string,
    opts?: {
      sessionId?: string;
      onSession?: (id: string) => void;
      onStatus?: (s: 'open' | 'closed', detail?: string) => void;
      WebSocketImpl?: (url: string) => WebSocket;
    },
  ) {
    this.sessionId = opts?.sessionId;
    this.onSession = opts?.onSession;
    this.onStatus = opts?.onStatus;
    this.makeWS = opts?.WebSocketImpl ?? ((u) => new WebSocket(u));
    this.connect();
  }

  get state(): GameState { return this._state; }
  get prevState(): GameState { return this._prev; }
  onTick(cb: () => void): void { this.cbs.push(cb); }
  start(): void { /* the connection is the clock */ }

  stop(): void {
    this.closed = true;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.ws?.close();
  }

  enqueue(cmd: Command): void { this.sendOrQueue(JSON.stringify({ t: 'cmd', cmd })); }

  pump(nowMs: number): void {
    // Interpolation only — state advances on snapshots, not here.
    if (this.lastSnapshotAt === 0) this.lastSnapshotAt = nowMs;
    this._alpha = Math.min(Math.max((nowMs - this.lastSnapshotAt) / TICK_MS, 0), 1);
  }

  alpha(): number { return this._alpha; }

  private sendOrQueue(raw: string): void {
    if (this.ws && this.ws.readyState === WS_OPEN) this.ws.send(raw);
    else this.outbox.push(raw);
  }

  private connect(): void {
    if (this.closed) return;
    const ws = this.makeWS(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 500;
      ws.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL, ...(this.sessionId ? { sessionId: this.sessionId } : {}) }));
      for (const raw of this.outbox.splice(0)) ws.send(raw);
      this.onStatus?.('open');
    };
    ws.onmessage = (e: MessageEvent) => {
      let msg: ServerMsg;
      try { msg = JSON.parse(String(e.data)) as ServerMsg; } catch { return; }
      this.onMessage(msg);
    };
    ws.onclose = (e: CloseEvent) => {
      this.onStatus?.('closed');
      if (e.code === FATAL_CLOSE) this.closed = true;
      if (!this.closed) this.scheduleReconnect();
    };
    ws.onerror = () => ws.close();
  }

  private scheduleReconnect(): void {
    this.reconnectTimer = setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
  }

  private onMessage(msg: ServerMsg): void {
    if (msg == null || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      this.sessionId = msg.sessionId;
      this.onSession?.(msg.sessionId);
    } else if (msg.t === 'snapshot') {
      if (!isValidState(msg.state)) return; // drop garbage, never poison render state
      // On the first snapshot, seed prevState = state so there's no visible glide
      // from the seed-0 placeholder spawn (matters on a resumed, far-from-spawn session).
      this._prev = this.hasSnapshot ? this._state : msg.state;
      this.hasSnapshot = true;
      this._state = msg.state;
      this.lastSnapshotAt = 0; // rebaseline interpolation on next pump
      this._alpha = 0;
      for (const cb of this.cbs) cb();
    } else if (msg.t === 'error') {
      this.onStatus?.('closed', msg.message);
    }
  }
}
