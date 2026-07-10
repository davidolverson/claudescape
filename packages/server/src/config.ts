export const CONFIG = {
  /** Game tick length; matches the core/client 600ms tick. */
  TICK_MS: 600,
  /** HTTP/WS listen port (override with env PORT). */
  PORT: Number(process.env.PORT ?? 8080),
  /** Persist a room to disk every N ticks (plus on disconnect/shutdown). */
  PERSIST_EVERY_TICKS: 25,
  /** Evict an idle (connectionless) room from memory after this long; state stays on disk. */
  IDLE_EVICT_MS: 5 * 60_000,
  /** Reject inbound WS frames larger than this (bytes) — flood/DoS guard. */
  MAX_FRAME_BYTES: 4_096,
  /** Cap on buffered commands per room per tick — drop-oldest beyond this. */
  CMD_BUFFER_CAP: 64,
  /** Directory for persisted room state. */
  DATA_DIR: process.env.CLAUDESCAPE_DATA_DIR ?? 'data',
  /** Wire protocol version. */
  PROTOCOL: 1,
} as const;
