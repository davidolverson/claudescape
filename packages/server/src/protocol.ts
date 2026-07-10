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

const COMMAND_TYPES = new Set(['moveTo', 'interact', 'openBank', 'deposit', 'withdraw', 'drop']);

function isCommand(v: unknown): v is Command {
  if (typeof v !== 'object' || v === null) return false;
  const type = (v as { type?: unknown }).type;
  return typeof type === 'string' && COMMAND_TYPES.has(type);
}

type ParseResult = { ok: true; msg: ClientMsg } | { ok: false; code: string; message: string };

/** Node-free, never throws. Structural validation only — `tick()` tolerates any well-typed Command. */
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
    if (sid !== undefined && typeof sid !== 'string') return { ok: false, code: 'bad_hello', message: 'bad sessionId' };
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
