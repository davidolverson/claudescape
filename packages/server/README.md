# @claudescape/server (v2 placeholder)

Nothing here yet — on purpose.

The entire game simulation lives in `@claudescape/core` as a pure, deterministic,
serializable reducer: `tick(state, commands) → state`. That was the point of the
architecture: this package's job in v2 is just wiring —

1. Run the same `tick()` in Node on a 600ms interval.
2. Accept player commands over WebSockets, queue them for the next tick.
3. Broadcast (delta-compressed) state to connected clients each tick.
4. Clients become thin views: they render server state and send commands,
   exactly like they already do against the local sim today.

The core's determinism test (byte-identical replay) is the guarantee that
client-side prediction and server reconciliation can share one codebase.
