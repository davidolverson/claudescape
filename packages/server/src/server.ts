import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { CONFIG } from './config';
import { Connection, type Socket } from './connection';
import { RoomManager } from './rooms';

export interface RunningServer {
  /** Resolves with the actually-bound port once listening (relevant for port 0). */
  ready: Promise<number>;
  /** Bound port, or 0 until `ready` resolves. */
  readonly port: number;
  close(): Promise<void>;
}

export function startServer(opts?: { port?: number; dataDir?: string }): RunningServer {
  const manager = new RoomManager({ dataDir: opts?.dataDir });
  const http: Server = createServer((req, res) => {
    if (req.url === '/health') { res.writeHead(200).end('ok'); return; }
    res.writeHead(426).end('websocket only');
  });
  // Reject oversized frames at the transport layer (close 1009) before ws buffers
  // the whole payload — the app-layer cap in parseClientMsg is defense-in-depth.
  const wss = new WebSocketServer({ server: http, maxPayload: CONFIG.MAX_FRAME_BYTES });
  const connections = new Set<Connection>();

  wss.on('connection', (ws: WebSocket) => {
    const sock: Socket = {
      send: (d) => { if (ws.readyState === ws.OPEN) ws.send(d); },
      close: (code) => ws.close(code),
      on: (event, cb) => ws.on(event, cb as never),
    };
    const cx = new Connection(sock, manager);
    connections.add(cx);
    // Serialize per-connection frame handling so hello's async room acquisition
    // completes (and _room is set) before any following command frame is processed;
    // otherwise a command coalesced with hello would be dropped as `no_room`.
    let handling: Promise<void> = Promise.resolve();
    ws.on('message', (data) => {
      handling = handling.then(() => cx.handleRaw(data.toString())).catch((e) => console.error('handleRaw:', e));
    });
    ws.on('close', () => { cx.onClose(); connections.delete(cx); });
    ws.on('error', () => { /* ignore; close will follow */ });
  });

  // One shared clock drives every room, then pushes snapshots. Persistence is
  // fire-and-forget but self-guarded (RoomManager.ioBusy) and .catch-ed so a
  // disk error can never become a process-killing unhandled rejection.
  const clock = setInterval(() => {
    manager.tickAll();
    for (const cx of connections) cx.pushSnapshot();
    manager.persistDue().catch((e) => console.error('persistDue:', e));
    manager.evictIdle().catch((e) => console.error('evictIdle:', e));
  }, CONFIG.TICK_MS);

  let boundPort = 0;
  const ready = new Promise<number>((resolve) => {
    http.listen(opts?.port ?? CONFIG.PORT, () => {
      boundPort = (http.address() as { port: number }).port;
      resolve(boundPort);
    });
  });

  return {
    ready,
    get port() { return boundPort; },
    async close() {
      clearInterval(clock);
      await manager.flushAll();
      wss.close();
      await new Promise<void>((r) => http.close(() => r()));
    },
  };
}
