import { randomUUID } from 'node:crypto';
import { CONFIG } from './config';
import { encode, parseClientMsg, type HelloClient, type ServerMsg } from './protocol';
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

  private send = (msg: ServerMsg) => this.socket.send(encode(msg));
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
    if (this._room) {
      // A socket joins exactly one room; re-hello would orphan the prior room
      // (never released, never evicted) — an unbounded-room DoS vector.
      this.fail('already_hello', 'already joined a room');
      return;
    }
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
