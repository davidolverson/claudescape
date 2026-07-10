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

  it('encodes a snapshot round-trip', () => {
    const msg: ServerMsg = { t: 'snapshot', tick: 3, state: { schemaVersion: 1 } as never };
    expect(JSON.parse(encode(msg))).toEqual(msg);
  });
});
