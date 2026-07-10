import type { Command, GameState } from '@claudescape/core';

export interface HelloClient { t: 'hello'; protocol: number; sessionId?: string }
export interface CmdMsg { t: 'cmd'; cmd: Command }
export interface PingMsg { t: 'ping' }
export type ClientMsg = HelloClient | CmdMsg | PingMsg;

export interface HelloServer { t: 'hello'; protocol: number; sessionId: string; playerId: string; tickMs: number; tick: number }
export interface SnapshotMsg { t: 'snapshot'; tick: number; state: GameState }
export interface ErrorMsg { t: 'error'; code: string; message: string }
export interface PongMsg { t: 'pong' }
export type ServerMsg = HelloServer | SnapshotMsg | ErrorMsg | PongMsg;

/**
 * File-safe session token shape. Enforced at the protocol boundary so the
 * in-memory room key and the on-disk filename are always identical — no
 * many-to-one sanitization collisions (see persistence.fileFor).
 */
export const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function isTile(v: unknown): v is { x: number; y: number } {
  return typeof v === 'object' && v !== null
    && typeof (v as { x?: unknown }).x === 'number'
    && typeof (v as { y?: unknown }).y === 'number';
}

/**
 * Validate a command's full payload — not just the `type` discriminant.
 * The core reducer trusts its Command inputs (e.g. `moveTo` dereferences
 * `cmd.tile`), so a structurally-invalid command would throw inside the tick
 * loop. Rejecting here keeps malformed input off the buffer entirely.
 */
function isCommand(v: unknown): v is Command {
  if (typeof v !== 'object' || v === null) return false;
  const c = v as { type?: unknown; tile?: unknown; nodeId?: unknown; slot?: unknown; itemId?: unknown; count?: unknown; god?: unknown };
  switch (c.type) {
    case 'moveTo': return isTile(c.tile);
    case 'interact': return typeof c.nodeId === 'number';
    case 'openBank': return true;
    case 'deposit': return c.slot === 'all' || typeof c.slot === 'number';
    case 'withdraw': return typeof c.itemId === 'string' && typeof c.count === 'number';
    case 'drop': return typeof c.slot === 'number';
    // Pantheon Update (v1.1) faction commands.
    case 'openShrine': return typeof c.god === 'string';
    case 'worship': return true;
    case 'offer': return typeof c.slot === 'number';
    case 'offerAll': return true;
    default: return false;
  }
}

type ParseResult = { ok: true; msg: ClientMsg } | { ok: false; code: string; message: string };

/** Node-free, never throws. Full structural validation of untrusted client input. */
export function parseClientMsg(raw: string, maxBytes: number): ParseResult {
  if (raw.length > maxBytes) return { ok: false, code: 'too_large', message: 'frame exceeds size cap' };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { ok: false, code: 'bad_json', message: 'invalid JSON' }; }
  if (typeof parsed !== 'object' || parsed === null) return { ok: false, code: 'bad_shape', message: 'not an object' };
  const t = (parsed as { t?: unknown }).t;
  if (t === 'hello') {
    const p = (parsed as HelloClient).protocol;
    if (typeof p !== 'number') return { ok: false, code: 'bad_hello', message: 'missing protocol' };
    const sid = (parsed as HelloClient).sessionId;
    if (sid !== undefined && (typeof sid !== 'string' || !SESSION_ID_RE.test(sid))) {
      return { ok: false, code: 'bad_hello', message: 'bad sessionId' };
    }
    return { ok: true, msg: { t: 'hello', protocol: p, ...(sid !== undefined ? { sessionId: sid } : {}) } };
  }
  if (t === 'cmd') {
    const cmd = (parsed as { cmd?: unknown }).cmd;
    if (!isCommand(cmd)) return { ok: false, code: 'bad_cmd', message: 'unknown or malformed command' };
    return { ok: true, msg: { t: 'cmd', cmd } };
  }
  if (t === 'ping') return { ok: true, msg: { t: 'ping' } };
  return { ok: false, code: 'unknown_type', message: `unknown message type: ${String(t)}` };
}

export function encode(msg: ServerMsg): string { return JSON.stringify(msg); }
