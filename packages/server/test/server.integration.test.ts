import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { startServer, type RunningServer } from '../src/server';

let srv: RunningServer;
let port: number;

beforeAll(async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cscape-srv-'));
  srv = startServer({ port: 0, dataDir });
  port = await srv.ready;
});
afterAll(() => srv.close());

function connect(): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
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
