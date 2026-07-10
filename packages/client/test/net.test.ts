import { describe, expect, it, vi } from 'vitest';
import { createInitialState, serialize, tick } from '@claudescape/core';
import { NetSim } from '../src/net';

// Minimal fake WebSocket driving the NetSim.
class FakeWS {
  static OPEN = 1; static CLOSED = 3;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  constructor(public url: string) {}
  send(d: string) { this.sent.push(d); }
  close(code = 1000) { this.readyState = FakeWS.CLOSED; this.onclose?.({ code }); }
  open() { this.readyState = FakeWS.OPEN; this.onopen?.(); }
  deliver(obj: unknown) { this.onmessage?.({ data: JSON.stringify(obj) }); }
  deliverRaw(data: string) { this.onmessage?.({ data }); }
}

function factory(sink: { ws?: FakeWS; all: FakeWS[] }) {
  return ((url: string) => { const w = new FakeWS(url); sink.ws = w; sink.all.push(w); return w; }) as never;
}

describe('NetSim', () => {
  it('sends hello on open and applies snapshots', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const sim = new NetSim('ws://x', { WebSocketImpl: factory(sink) });
    sink.ws!.open();
    expect(JSON.parse(sink.ws!.sent[0]!).t).toBe('hello');
    const cb = vi.fn(); sim.onTick(cb);
    const s = createInitialState(1);
    sink.ws!.deliver({ t: 'snapshot', tick: s.tick, state: s });
    expect(serialize(sim.state)).toBe(serialize(s));
    expect(cb).toHaveBeenCalled();
  });

  it('reports the session id from hello', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const onSession = vi.fn();
    new NetSim('ws://x', { onSession, WebSocketImpl: factory(sink) });
    sink.ws!.open();
    sink.ws!.deliver({ t: 'hello', protocol: 1, sessionId: 'sess-9', playerId: 'p', tickMs: 600, tick: 0 });
    expect(onSession).toHaveBeenCalledWith('sess-9');
  });

  it('queues commands before open and flushes them on open', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const sim = new NetSim('ws://x', { WebSocketImpl: factory(sink) });
    sim.enqueue({ type: 'openBank' });
    sink.ws!.open();
    const cmds = sink.ws!.sent.map((s) => JSON.parse(s)).filter((m) => m.t === 'cmd');
    expect(cmds[0].cmd.type).toBe('openBank');
  });

  it('ignores malformed frames and invalid snapshots without poisoning state', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const sim = new NetSim('ws://x', { WebSocketImpl: factory(sink) });
    sink.ws!.open();
    const cb = vi.fn(); sim.onTick(cb);
    const before = serialize(sim.state);
    expect(() => sink.ws!.deliverRaw('{ not json')).not.toThrow();
    sink.ws!.deliver({ t: 'snapshot', tick: 1, state: {} }); // structurally invalid
    expect(serialize(sim.state)).toBe(before); // unchanged
    expect(cb).not.toHaveBeenCalled();
  });

  it('does not reconnect after a fatal close (4001)', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const onStatus = vi.fn();
    new NetSim('ws://x', { onStatus, WebSocketImpl: factory(sink) });
    sink.ws!.open();
    sink.ws!.deliver({ t: 'error', code: 'protocol', message: 'server updated' });
    sink.ws!.close(4001); // fatal -> closed=true, no reconnect scheduled
    expect(sink.all.length).toBe(1); // no new socket created
    expect(onStatus).toHaveBeenCalledWith('closed');
  });

  it('seeds prevState from the first snapshot so there is no glide on resume', () => {
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const sim = new NetSim('ws://x', { WebSocketImpl: factory(sink) });
    sink.ws!.open();
    // A resumed session far from the placeholder spawn.
    let far = createInitialState(1);
    for (let i = 0; i < 40; i++) far = tick(far, [{ type: 'moveTo', tile: { x: 20, y: 20 } }]);
    sink.ws!.deliver({ t: 'snapshot', tick: far.tick, state: far });
    expect(sim.prevState.player.tile).toEqual(sim.state.player.tile); // no interpolation gap
  });

  it('stop() cancels a pending reconnect (no zombie socket)', () => {
    vi.useFakeTimers();
    const sink: { ws?: FakeWS; all: FakeWS[] } = { all: [] };
    const sim = new NetSim('ws://x', { WebSocketImpl: factory(sink) });
    sink.ws!.open();
    sink.ws!.close(1006); // abnormal close -> schedules reconnect
    sim.stop();
    vi.runAllTimers();
    expect(sink.all.length).toBe(1); // reconnect timer was cancelled
    vi.useRealTimers();
  });
});
