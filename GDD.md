# ClaudeScape — Game Design Document (living)

*Distilled from the v1 spec (`docs/superpowers/specs/2026-07-10-claudescape-v1-design.md`). This file evolves with the game.*

## Vision

An original browser MMORPG capturing old-school tick-based adventure feel: deliberate pacing, click-to-move, skills that reward the grind, a world you bank out of. Zero third-party IP.

## The tick

Everything happens on a **600ms game tick**. Commands (move, interact, bank) queue and apply at the next tick boundary. Walking is 1 tile/tick. Gathering rolls once per tick. The tick is why the game feels the way it does — protect it.

## World

**Emberbrook Grove** (64×64 tiles): grass meadow ringed by cliffs, a river down the east side, a southern cliff shelf with rock outcrops, and a campfire hub with the bank chest and player spawn. Authored as an ASCII map (`packages/core/src/map-emberbrook.ts`).

## Skills (v1)

XP to reach level L: `floor(40 × (L−1)²)` — level 2 = 40 XP, level 50 (cap) = 96,040 XP.

Gather success per tick: `clamp(300 + (level − req) × 15, 150, 900)` per-1000.

| Skill | Node | Req | XP | Item | Depletes | Respawn |
|---|---|---|---|---|---|---|
| Forestry | Greenoak tree | 1 | 25 | Greenoak timber | every harvest | 15 ticks |
| Forestry | Silverpine tree | 15 | 68 | Silverpine timber | ~1 in 4 | 25 ticks |
| Forestry | Emberwillow tree | 30 | 135 | Emberwillow timber | ~1 in 6 | 40 ticks |
| Prospecting | Copperstone outcrop | 1 | 30 | Rough copperstone | every harvest | 20 ticks |
| Prospecting | Ironvein outcrop | 20 | 80 | Ironvein chunk | every harvest | 30 ticks |
| Prospecting | Deepslate outcrop | 35 | 160 | Deepslate core | every harvest | 50 ticks |
| Angling | Rippling spot | 1 | 22 | River dace | never — relocates | — |
| Angling | Glinting spot | 15 | 60 | Silver perch | never — relocates | — |
| Angling | Shadowed spot | 30 | 120 | Duskfin trout | never — relocates | — |

Fishing spots hop to a new river anchor every 100–200 ticks.

## Inventory & bank

- Pack: 24 slots, raw resources do **not** stack — the grind is the game.
- Bank chest: stacks everything, 200 distinct item slots, must stand adjacent.

## Design principles

1. **Deterministic core.** The sim is a pure reducer over integer state with in-state RNG. This is the multiplayer strategy.
2. **The client is a dumb terminal.** It renders state and emits commands. If a feature needs client-side game logic, the design is wrong.
3. **Original everything.** Mechanics-feel homage is fine; names, art, data, and code are ours.
4. **YAGNI.** v1 has no combat, quests, NPCs, or networking — they arrive when the loop underneath them is proven fun.

## v2 horizon

Run energy · combat + first monsters (HP, melee, drops) · crafting sinks for raw resources · `packages/server` (same `tick()` behind WebSockets, clients thin) · hosted deploy · accounts.
