# ClaudeScape

**An original, open-source, browser-first MMORPG that captures old-school adventure-game feel** — tick-based simulation, click-to-move, skill grinding — built in public by vibe-coding with AI.

100% original IP: original world, names, art, and code. Inspired by the *feel* of classic tick-based MMOs, containing zero third-party game assets or code.

## Play it

```bash
npm install
npm run dev
```

Open http://localhost:5173 — click to move, click a tree/rock/fishing spot to gather, click the bank chest to store your haul. Progress saves automatically in your browser.

## What's in v1 (the skilling vertical slice)

- **Emberbrook Grove** — a 64×64 riverside zone with a campfire hub and bank chest
- **Three gathering skills**: Forestry (trees), Prospecting (rock outcrops), Angling (fishing spots that wander the river)
- **The Pantheon** — pledge to Vaelor, Drumgar, or Maris at their shrines; earn reputation through divine offerings and tasks, climb Initiate → Exalted, unlock god perks (double yield, tree-sparing grace, gather favor)
- XP curve, levels 1–50, level-up fanfare
- 24-slot inventory + stacking bank
- Resource depletion & respawn on game ticks
- Auto-save to localStorage

## Architecture — built for multiplayer from commit one

```
packages/
  core/    ← the ENTIRE game simulation. Pure, deterministic, headless.
  client/  ← three.js renderer + HTML UI. Renders state, sends commands.
  server/  ← (v2) the same core tick() behind WebSockets.
```

The core is a pure reducer: `tick(state, commands) → state`. Integers only, seeded RNG stored *inside* the game state, no `Date.now()`, fully serializable. The test suite proves that two identical runs produce **byte-identical state at every tick** — which is exactly the property that makes server-authoritative multiplayer a wiring job instead of a rewrite.

- 600ms game tick (the cadence that makes it feel right); the client interpolates between ticks at display refresh rate
- BFS pathfinding, 8-directional, no corner cutting
- 65+ headless tests on the sim (`npm test`)

## Roadmap (v2 horizon)

Run energy · combat + first monsters · crafting sinks · the Node WebSocket server · hosted deploy · accounts

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The one hard rule: **the core stays deterministic** — the determinism test must pass byte-identical.

## License

MIT — see [LICENSE](LICENSE). Art is procedural (see [ASSETS.md](ASSETS.md)).

*ClaudeScape is a community open-source project and is not affiliated with Anthropic or Jagex.*
