import { describe, expect, it } from 'vitest';
import { encode, parseClientMsg } from '../src/protocol';
import type { ServerMsg } from '../src/protocol';

describe('protocol', () => {
  it('parses a valid cmd message', () => {
    const raw = JSON.stringify({ t: 'cmd', cmd: { type: 'openBank' } });
    const r = parseClientMsg(raw, 4096);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.msg).toEqual({ t: 'cmd', cmd: { type: 'openBank' } });
  });

  it('parses a hello with and without sessionId', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1 }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: 'abc' }), 4096).ok).toBe(true);
  });

  it('rejects oversized frames', () => {
    const big = JSON.stringify({ t: 'cmd', cmd: { type: 'moveTo', tile: { x: 1, y: 1 } }, pad: 'x'.repeat(5000) });
    const r = parseClientMsg(big, 4096);
    expect(r.ok).toBe(false);
  });

  it('rejects unknown message type', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'nope' }), 4096).ok).toBe(false);
  });

  it('rejects malformed json without throwing', () => {
    expect(parseClientMsg('{not json', 4096).ok).toBe(false);
  });

  it('rejects cmd with non-object/unknown command', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'launchNukes' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: 42 }), 4096).ok).toBe(false);
  });

  it('rejects structurally-valid commands with a missing/invalid payload', () => {
    // The crasher: {type:'moveTo'} with no tile passed the old type-only check
    // and threw inside core tick(). Payload validation must reject it.
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'moveTo' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'moveTo', tile: { x: 1 } } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'interact' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'withdraw', itemId: 'x' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'drop' } }), 4096).ok).toBe(false);
  });

  it('accepts fully-formed payloads', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'moveTo', tile: { x: 3, y: 4 } } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'interact', nodeId: 2 } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'deposit', slot: 'all' } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'withdraw', itemId: 'greenoak_timber', count: 5 } }), 4096).ok).toBe(true);
  });

  it('accepts Pantheon Update faction commands', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'openShrine', god: 'vaelor' } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'worship' } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'offer', slot: 3 } }), 4096).ok).toBe(true);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'offerAll' } }), 4096).ok).toBe(true);
    // still validates payloads
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'openShrine' } }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'cmd', cmd: { type: 'offer' } }), 4096).ok).toBe(false);
  });

  it('rejects a non-file-safe sessionId in hello', () => {
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: 'a.b.c' }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: '../etc' }), 4096).ok).toBe(false);
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: '' }), 4096).ok).toBe(false);
    // A real server-issued uuid is accepted.
    expect(parseClientMsg(JSON.stringify({ t: 'hello', protocol: 1, sessionId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }), 4096).ok).toBe(true);
  });

  it('encodes a snapshot round-trip', () => {
    const msg: ServerMsg = { t: 'snapshot', tick: 3, state: { schemaVersion: 1 } as never };
    expect(JSON.parse(encode(msg))).toEqual(msg);
  });
});
