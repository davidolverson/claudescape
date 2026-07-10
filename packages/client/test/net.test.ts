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
