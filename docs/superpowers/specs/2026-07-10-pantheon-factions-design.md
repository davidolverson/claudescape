# ClaudeScape v1.1 — The Pantheon Update (design spec)

**Date:** 2026-07-10 · **Status:** Approved (David: "use the pantheon concept like the factions and stuff"; 3 skill-aligned gods option chosen)
**Provenance:** System adapted from David's Pantheon RSPS faction design (rep ranks, divine offerings, aligned resources, daily quests, scaling perks). God names/lore are **original** — Pantheon's gods are Jagex IP and are not used.

## The Pantheon (original gods)

| God | Title | Domain | Aligned skill | Perk |
|---|---|---|---|---|
| **Vaelor** | the Verdant Warden | Growth, forests | Forestry | *Verdant Grace* — chance trees don't deplete on harvest |
| **Drumgar** | the Deepfather | Stone, ore, the underearth | Prospecting | *Deepfather's Bounty* — chance of double ore |
| **Maris** | the Tidecaller | Rivers, tides, fortune | Angling | *Tide's Gift* — chance of double fish |

All gods also grant **Favor** on their aligned skill: bonus gather success chance.

Perk scaling is by rank index R (0–5): aligned success +`R × 10` per-1000; Verdant Grace `R × 20` per-1000; double-yield perks `R × 25` per-1000 (double yield skipped when the pack is full).

## Ranks (Pantheon ladder, verbatim)

Initiate 0 · Devotee 500 · Zealot 2,000 · Champion 5,000 · Avatar 15,000 · Exalted 50,000 reputation.

## Shrines & membership

Three shrine obelisks in Emberbrook Grove (map chars `V`, `D`, `M` — blocked tiles, walkable neighbor, placed near each god's domain: grove, cliff shelf, riverbank). Clicking a shrine walks you adjacent and opens it (bank-style action `{type:'shrine', god, open}`).

- **Worship** at a shrine to join that god (command `worship`). Joining another god later is allowed but **resets reputation and task to zero** ("You forsake …").
- Shrine panel (own god): make offerings, see rep/rank/task.

## Divine Offerings (rep source #1)

Offer inventory items at your own god's shrine (`offer {slot}` / `offerAll`):
- Aligned item (matches god's skill), tier 1/2/3 → **3 / 6 / 10 rep** (Pantheon's Basic/Intermediate/Advanced values)
- Non-aligned item → **1 rep**
No daily caps in v1.1 (caps are a real-time concept; the core is tick-pure — revisit with the server).

## Divine Tasks (rep source #2)

One active task, auto-assigned on worship and after each completion. Task list per god = their three resource tiers: gather **15 / 10 / 8** of tier 1/2/3 for **60 / 90 / 120 rep**. Rotation: cycle `completedCount % 3`, skipping tasks whose node reqLevel exceeds the player's skill level (deterministic from state). Progress counts matching items gathered while the task is active.

## Core changes

- `GameState.schemaVersion` → **2** (old saves reset with the existing stale-save notice).
- `player.faction: null | { god: GodId; rep: number; taskIndex: number; taskProgress: number; tasksCompleted: number }`
- New commands: `worship`, `offer {slot}`, `offerAll`. New action: `{type:'shrine', god, open}` (movement closes it, like the bank).
- New events: `{type:'rep', amount}`, `{type:'rankUp', rank}` (+ messages).
- Gather pipeline hooks: aligned success bonus → success → double-yield roll → task progress → Verdant Grace before the deplete roll. All RNG draws in fixed order through the in-state RNG.

## Client changes

- Shrine meshes: stone obelisk with god-colored glow crystal (green / bronze / blue-teal); pickable → `openShrine` intent.
- Faction panel in HUD: god + rank, rep bar to next rank, active task with progress.
- Shrine modal (own god): rep/rank summary, Offer-All button, inventory strip where click = offer slot. Other god: lore blurb + Worship button (with forsake warning text when switching).

## Out of scope (recorded for the combat update)

Faction wars, Council-style raids, God's Trial champions, faction armor/set bonuses, prestige stars, offering daily caps — all Pantheon concepts that need combat and/or real-time; they land after combat exists.
