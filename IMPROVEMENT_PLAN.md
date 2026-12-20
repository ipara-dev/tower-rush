# Tower Rush: Improvement Plan

_Analysis and roadmap, December 2026. No game code was changed to produce this plan._

**Goal:** grow Tower Rush from a single, 10-wave map into a multi-level campaign with real difficulty choices and deeper strategy. The direction is classic fantasy tower defense (build plots, upgrade paths, soldiers that block the road, commander spells), mixed with lane-battle dynamics from MOBA games (several lanes, steady creep waves, allied troops that push back, outer towers to protect, map objectives). The player never controls a single hero unit. They command the whole battlefield.

---

## 1. Where the game stands today

### What it is

| Area | Today |
|---|---|
| Files | `game.js` (185 lines, about 28 KB, written in a dense, minified style), `index.html`, `style.css`, `serve.cjs` (static server), `verify.cjs` (headless tests) |
| Map | One map, *Whispering Pass*: one path, 12 fixed build plots, castle at the right edge |
| Towers | Archer, Arcane Spire, Bombard, Frost. 3 levels each. Targeting: first, strongest, last, nearest |
| Enemies | Goblin, Runner (wave 2+), Brute (wave 3+), one Boss at the end of wave 10 |
| Waves | 10 waves, `7 + wave*3` enemies, HP `38 + wave*13`, types picked by `spawnIndex % n` |
| Economy | 240 starting gold, 9/18/100 gold per kill, `30 + wave*5` wave bonus, 65% refund on sell |
| Win / lose | 20 lives, boss leak costs 5 lives, win after wave 10 |
| Extras | Auto waves, 1x/2x speed, pause, opt-in sound, keyboard shortcuts, right-click tower menu, range previews, bounded particle system |

### Strengths worth keeping

- **The look and feel is already polished.** Painted terrain cached on a separate canvas, y-sorted drawing, clean UI panel, toast messages and a strong visual identity.
- **Good UX details:** range preview on hover, upgrade-radius preview, keyboard shortcuts (1-4, U, X, T, N, Space, Esc), touch fallback, ARIA labels, `prefers-reduced-motion` handling.
- **No dependencies and a working test harness.** `node verify.cjs` passes both suites today (checked on a copy of the code).
- **Performance guardrails** already exist (particle cap of 850, time-based emission).

### Balance probe: the game is currently too easy

I ran a simple bot against the real game code, headless. It builds on the nearest free plot whenever it can afford a tower and upgrades the cheapest tower once all plots are full. There is no placement smarts at all.

| Bot strategy | Result |
|---|---|
| Archers only | **Wins with 20/20 lives.** All 12 plots full by wave 4, 636 gold unspent at the end |
| Mixed (all 4 towers in rotation) | **Wins with 20/20 lives.** All plots full by wave 5 |
| Build nothing | Loses on wave 2 (sanity check) |

What this means: the economy outpaces the threat, there are more plots than the player needs, and no choice really matters. A single tower type wins flawlessly, so tower variety and targeting have no strategic weight yet. **Difficulty and depth are the biggest gaps, before content.**

### Gameplay gaps

1. **Armor isn't real.** The Arcane Spire is sold as "armor-piercing", but there is no armor stat. The only resistance in the code is archers doing 70% damage to Brutes (`game.js:144`). Magic damage has no reason to exist.
2. **Thin tower identity.** Upgrades only add +65% damage, +18 range and +12% fire rate. There are no specializations, no level 4, and no abilities. The Frost slow is a fixed 50% for 2.1s at every level.
3. **No blocking units.** The defining mechanic of the fantasy TD genre (soldiers that hold enemies in place while towers fire) is missing. So positioning only means "range coverage".
4. **Formulaic waves.** Wave contents come from modulo rules (`game.js:117`), not authored compositions. There are no flying, healing, spawning, shielded or tower-attacking enemies.
5. **No player agency during a wave** beyond building and selling. There are no spells, no reinforcements and no active choices.
6. **One map, one path, one difficulty.** The "STANDARD" difficulty pips in the header are decorative. "10 waves" is hard-coded in three places (`game.js:13`, `game.js:146`, `index.html`).
7. **No progression or persistence.** Nothing is saved: no stars, no unlocks, no settings.

### Code and quality gaps

| # | Issue | Where | Impact |
|---|---|---|---|
| C1 | Everything is global mutable state in one file, written minified (one-letter names, 500+ character lines) | whole `game.js` | Hard to extend. Every new feature touches everything |
| C2 | Simulation and rendering are mixed, and the sim touches the DOM (`refresh()` inside `update()`) | `game.js:141-146` | Tests need a fake DOM built from a `Proxy`. Hard to run balance sims |
| C3 | `refresh()` runs on **every kill and every leak** and rebuilds the side panel with `innerHTML` | `game.js:13, 38, 141, 145` | DOM churn in heavy waves. The Upgrade button is recreated mid-hover, which breaks the hover preview and loses keyboard focus |
| C4 | Variable timestep: `dt` is clamped to 0.05s, then multiplied by speed, so 2x speed runs 0.1s steps | `game.js:184` | Fine at 2x, but 3x/4x speed or fast enemies will tunnel and results aren't reproducible |
| C5 | `Math.random()` everywhere, no seeded RNG | effects, spawns | Replays, daily challenges and deterministic balance tests are impossible |
| C6 | Map data (path, plots, scenery exclusions, castle position) is hard-coded inside drawing code | `game.js:2-3, 152-161` | Adding a second level means copy-pasting the painter |
| C7 | Canvas isn't scaled for high-DPI screens | `index.html` canvas 1100x720 | Blurry on laptops and phones |
| C8 | Shots at a target that died fly to its last position and do nothing (except Bombard) | `game.js:144` | Wasted damage feels unfair, and targeting can't retarget |
| C9 | Bombard area damage has no falloff and no armor interaction | `game.js:144` | Cannons become a one-size answer once armor exists |
| C10 | Google Fonts are loaded from the network | `style.css:1` | Falls back fine offline, but the font flashes when it loads |
| C11 | Tests check mechanics, but not balance or difficulty | `verify.cjs` | The "too easy" problem was invisible to CI |

---

## 2. Design vision

> **Tower Rush: Lanes of the Realm.** You are the commander, not a hero. Hold several lanes against relentless creep waves, raise towers and barracks, send your own troops to push back, protect your outer watchtowers, and break the enemy's siege before your Keep falls.

### Pillars

1. **Every decision costs something.** Fewer plots than you'd like, real counters (armor vs magic, flyers vs ground), and specializations you can't undo cheaply.
2. **The battlefield breathes.** Lanes push and pull. Allied troops meet enemy waves in the middle. Pressure moves between lanes, and you respond.
3. **Command, don't control.** Spells, rally points, reinforcements and timing calls (send early for bonus gold, hold the glyph for the big push), all without micro-managing a unit.
4. **Readable difficulty.** Each level teaches one new idea, and each difficulty mode changes clear, listed numbers.

### What we borrow from lane-battle (MOBA) games, adapted for "no hero"

| MOBA idea | Tower Rush version |
|---|---|
| Three lanes, creep waves on a clock | Levels with 1-3 lanes. Enemy waves spawn every N seconds on each lane, with a bigger "siege wave" every few cycles |
| Your own creeps fight theirs | **Allied gatehouses** spawn militia that march out and fight enemy creeps. Lane equilibrium shifts based on your towers and upgrades |
| Tier 1/2/3 towers protecting the base | **Pre-placed watchtowers** with HP along each lane. Enemies that reach them attack them. Losing one removes nearby build plots and pushes the front line back |
| Barracks / mega creeps | If the enemy destroys a lane's gatehouse, that lane's enemy waves get stronger. If you destroy an **enemy war camp** (late-level objective), their waves on that lane weaken |
| Ancient / base HP | Your **Keep** has HP instead of abstract lives (damage depends on what leaks: a goblin chips, an ogre smashes). The classic "lives" counter stays as an option on easier modes |
| Glyph of fortification | **Bastion** command: all your structures become invulnerable for 5s, long cooldown |
| Runes in the river | **Relic shrines** appear at fixed spots. Claim one by keeping a tower firing in range: haste, double gold, arcane surge |
| Neutral jungle camps | Optional **wild camps** off the road. Clear them with towers for gold and XP, at the cost of attention and range |
| Big boss pit with a drop | Optional **lair boss** mid-level. Defeat it for a *Second Wind* relic that restores Keep HP once |
| Hero levels and talents | **Tower veterancy:** towers earn XP from kills and gain small passives (no single unit to control). Plus a **Commander talent tree** across the campaign |
| Day/night | Some maps cycle day and night. At night ranges shrink by 15% except for Arcane towers and torch-lit plots |

> Keep names, art, characters and level layouts original. Use the mechanics as inspiration, not copies of any specific game's content.

---

## 3. The roadmap

Priority: **P0** = required for the vision, **P1** = strongly recommended, **P2** = nice to have. Effort: **S** = under a day, **M** = 1-3 days, **L** = about a week (one developer, rough estimates).

### Phase 0: Foundations (refactor, no gameplay change)

> **Status: done (2026-12-19).** All P0 items plus 0.7 (high-DPI) are complete, with ES modules + `serve.cjs` (Option A). 0.11 (self-hosted fonts) is still open. The simulation matches v1 exactly, and the balance bot confirms the game is too easy (4 strategies win with 20/20 lives).

_Why first:_ every later phase adds maps, enemy types and systems. In a single global file, each one makes the next one harder. This phase pays for itself by Phase 2.

| # | Task | Pri | Effort |
|---|---|---|---|
| 0.1 | Split `game.js` into modules: `sim/` (state, enemies, towers, projectiles, waves, economy), `render/` (terrain, entities, effects), `ui/` (panel, menu, HUD, input), `data/` (towers, enemies, levels), `audio/` | P0 | M |
| 0.2 | **Pure simulation:** `update()` touches no DOM. It emits events (`enemyKilled`, `lifeLost`, `waveCleared`) and the UI listens. This fixes C2 and C3 | P0 | M |
| 0.3 | Fixed timestep (for example 30 ticks/s) with an accumulator. Speed 1x/2x/3x runs more ticks, not bigger ones (fixes C4) | P0 | S |
| 0.4 | Seeded RNG (for example mulberry32) for all gameplay randomness. Visual-only effects can keep `Math.random` | P0 | S |
| 0.5 | Data-driven definitions: towers, enemies and levels as plain JS/JSON objects. Hard-coded `10` waves and `/10` come from level data | P0 | M |
| 0.6 | Level-driven terrain painter: path(s), plots, water, castle and scenery read from level data. Keep the current hand-painted style | P0 | M |
| 0.7 | High-DPI canvas (scale by `devicePixelRatio`) (fixes C7) | P1 | S |
| 0.8 | Panel updates diffed or throttled (at most about 10 per second), and buttons kept between updates so hover and focus survive (fixes C3) | P0 | S |
| 0.9 | Port `verify.cjs` to import the pure sim directly. Keep every existing assertion | P0 | S |
| 0.10 | **Balance bot** (`tools/balance.cjs`): headless runs of scripted strategies (greedy, archer-only, "smart" placement) for each level x difficulty, printing lives left, gold unspent and plots used. It becomes a CI gate | P0 | M |
| 0.11 | Self-host the fonts (or use a system font stack) (fixes C10) | P2 | S |

**Decision needed (0.1):** ES modules don't load from `file://`, so opening `index.html` directly would stop working.
- **Option A (recommended): ES modules + the existing `serve.cjs`.** Still zero dependencies. You run `node serve.cjs` (already documented). `npm start` can wrap it.
- **Option B: Vite.** A dev dependency, but you get hot reload, bundling to a single file that still opens from disk, and an easy TypeScript path later.
- **Option C: keep one script file**, organized into internal sections. Least change, but it stays hard to grow.

**Done when:** the game plays identically, `verify.cjs` passes, and the balance bot reproduces the "greedy bot wins 20/20" finding.

### Interlude: 3D graphics, effects and sound (done 2026-12-19)

Requested ahead of Phase 1. A Three.js 3D view now sits on top of the unchanged simulation: procedural low-poly towers (3 tiers each) and enemies with animations, projectiles, particles, bloom, shadows, a living environment, plus a synthesized sound engine with music and ambience. The 2D view stays available as a fallback. This also covers most of plan items 4.1 to 4.3.

### Phase 1: Combat depth (make choices matter on the existing map)

**Status: done 2026-12-20.** Everything below is in, in both the 2D and 3D views, with sounds and tests (`npm test`: 26 simulation and 10 UI checks). Differences from the plan:
- 1.3: a specialization is one purchase (170-230 gold) rather than abilities leveled separately. Leveling abilities can come later if the economy needs another gold sink.
- 1.4: the Sapper throws bombs that hurt every soldier nearby; it doesn't attack towers yet (that fits Phase 2's structures). The Shield Bearer's shield absorbs physical damage from any side.
- 1.9: the map still has its original plots; gold is the bottleneck. Balance (`npm run balance -- --check`, all targets met): on Soldier every single-tower bot, the greedy mixes and the "upgrade early" bot lose, while the planned build with spells wins with 20/20 lives. On Recruit three different mixes win. On Veteran the planned build barely wins (2 lives), and on Legend it falls at wave 12.
- 1.10: the Field Guide lists every enemy and specialization from the start (unlocking on first sight is a small follow-up). New enemies get a toast when they first appear, and the wave preview marks them NEW.
- Also added: difficulty selector (Recruit / Soldier / Veteran / Legend), 3× speed, a spell bar with cooldown dials, keys Q/W/R.

| # | Task | Pri | Effort |
|---|---|---|---|
| 1.1 | **Damage types and resistances:** Physical (Archer, Bombard, soldiers), Magic (Arcane), True (some spells). Enemies get `armor` and `magicResist` (0-80%). This makes the Arcane Spire's description true | P0 | S |
| 1.2 | **Barracks tower** (5th tower): trains 3 soldiers that block the road at a movable rally point within its range. Enemies stop and fight them. Soldiers respawn. This is the core genre mechanic | P0 | L |
| 1.3 | **Upgrade paths:** levels 1-3 as now, then level 4 = choose 1 of 2 specializations per tower (examples below). Each specialization has 1-2 abilities that can be leveled with gold | P0 | L |
| 1.4 | **Enemy roster v2** (see table below): armored, magic-resistant, flying, healer, shielded, splitter, sapper (attacks soldiers and structures), fast, boss with phases | P0 | M |
| 1.5 | **Commander spells** (cooldowns, no hero): *Meteor Volley* (area damage), *Call to Arms* (drop 2 militia anywhere on the road), and later *Bastion* (see Phase 2) | P0 | M |
| 1.6 | **Authored waves:** each wave is a list of groups `{enemy, count, interval, delay, lane}` instead of modulo rules. Show a wave preview icon strip before sending | P0 | S |
| 1.7 | **Early-call bonus:** sending the next wave before the timer runs out pays gold based on the time left | P1 | S |
| 1.8 | Frost scales with level (slow 30/40/50%). Bombard gets falloff (100% center, 50% edge). Shots retarget if their target dies (fixes C8, C9) | P1 | S |
| 1.9 | **Economy retune** using the balance bot. Target: greedy bot loses on Normal, a "smart" bot wins with 10-17 lives. Fewer plots per level (8-10), with gold as the bottleneck | P0 | M |
| 1.10 | Encyclopedia ("Field Guide" grows into tower and enemy pages, unlocked when first seen) | P1 | S |

**Example specializations** (original names):

| Tower | Spec A | Spec B |
|---|---|---|
| Archer | **Longbow Watch:** huge range, crit shots against the farthest enemy | **Volley Loft:** fires 3 arrows per attack, short range |
| Arcane Spire | **Stormcaller:** chain lightning that jumps between up to 4 enemies | **Hexwright:** curses targets so they take +25% damage from everything |
| Bombard | **Siege Mortar:** very long range, slow, big blast, can't hit near targets | **Firebrand:** leaves burning ground that hurts over time |
| Frost | **Glacier Heart:** periodic freeze pulse, stops enemies for 1.5s | **Rime Lance:** high single-target damage, shatters slowed armor |
| Barracks | **Shieldwall:** 3 heavy soldiers with high armor | **Rangers:** 2 soldiers who also shoot when not blocking |

**Enemy roster v2:**

| Enemy | Role | Counter |
|---|---|---|
| Goblin | Basic fodder | Anything |
| Wolf Rider | Fast, low HP | Frost, Archers |
| Orc Brute | High armor (50%) | Arcane |
| Shaman | Heals nearby enemies, magic resist | Archers, focus fire |
| Bat Swarm | **Flying:** ignores soldiers, only hit by Archer, Arcane and Frost | Air-capable towers |
| Shield Bearer | Frontal shield blocks projectiles until stunned or flanked | Bombard, Frost freeze |
| Broodmother | Splits into 4 spiderlings on death | Area damage |
| Sapper | Attacks soldiers and watchtowers | Ranged burst |
| Troll Warlord (boss) | Phases: enrages at 50% HP, summons goblins | Mixed defense, spells |

**Done when:** on the current map the greedy bot no longer wins flawlessly, at least 3 different tower mixes can clear it, and each enemy has a clear counter.

### Phase 2: Lanes and the living battlefield (the MOBA-inspired layer)

| # | Task | Pri | Effort |
|---|---|---|---|
| 2.1 | **Multi-path engine:** each level has several spawn points and paths that can fork and merge. Each enemy group gets a lane. Lane warning arrows before waves | P0 | M |
| 2.2 | **Keep HP** replaces lives (leak damage per enemy type: goblin 1, brute 3, boss 10). "Classic lives" stays as an option on Recruit difficulty | P1 | S |
| 2.3 | **Watchtowers** (pre-placed structures with HP on each lane): they shoot back weakly. Sappers and bosses attack them. If one falls, its nearby plots lock and the lane's enemies speed up a little | P0 | M |
| 2.4 | **Allied gatehouses:** spawn militia every N seconds that march up the lane and fight the enemy (lane push and pull). Gatehouse upgrades: more troops, better troops, faster spawns | P0 | L |
| 2.5 | **Continuous creep clock** (as an alternative level type to classic "send wave"): small waves every 25-30s on each lane, a siege wave every 4th cycle, an announced boss wave at the end. The level ends when the clock runs out or the objective is met | P0 | M |
| 2.6 | **Bastion command:** all your structures and soldiers are invulnerable for 5s, 90s cooldown | P1 | S |
| 2.7 | **Relic shrines** (claimable map buffs on a timer) | P1 | M |
| 2.8 | **Wild camps** (optional neutrals for gold) and a **lair boss** with a *Second Wind* drop | P2 | M |
| 2.9 | **Enemy war camps** on late levels: destroy them by pushing your militia (with tower and spell support) to finish the level early and earn bonus stars | P1 | L |
| 2.10 | **Tower veterancy:** towers earn XP from kills, up to 3 chevrons, each +5% damage and a small perk | P2 | S |
| 2.11 | **Day/night cycle** on selected maps | P2 | M |
| 2.12 | Minimap or lane pressure bars: show which lane is under pressure, so multi-lane maps stay readable | P0 | S |

**Done when:** a 3-lane test map plays as a tug-of-war, the player has to spread attention, and the balance bot's single-lane strategy loses.

### Phase 3: Campaign, levels and difficulty

| # | Task | Pri | Effort |
|---|---|---|---|
| 3.1 | **Level data schema:** id, name, region, lanes/paths, plots, pre-placed structures, starting gold, Keep HP, available towers and spells, waves or creep clock, objectives, star thresholds, terrain theme and scenery | P0 | S |
| 3.2 | **Campaign map screen:** regions and level nodes, lock and unlock, stars shown per level | P0 | M |
| 3.3 | **Difficulty modes** selected per attempt (see table) | P0 | S |
| 3.4 | **Star rating:** 3 stars for at least 90% Keep HP, 2 stars for at least 50%, 1 star for a win | P0 | S |
| 3.5 | **Challenge modes** per level after first clear: *Iron Line* (1 Keep HP, no spells), *Limited Arsenal* (2 tower types), *Endless* (scaling waves, high score) | P1 | M |
| 3.6 | **Meta progression:** spend stars on a Commander talent tree (for example +5% Archer range, Meteor cooldown -10%, +1 starting soldier) | P1 | M |
| 3.7 | **Save system:** `localStorage` with versioned save data (progress, stars, talents, settings). Export and import to a file | P0 | S |
| 3.8 | **Terrain themes:** forest (current), river marsh, snowy pass, volcanic keep, each with its own painter palette and scenery set | P1 | L |
| 3.9 | Level 1 tutorial overlay with step-by-step prompts. Each later level introduces one new idea with an intro card | P1 | M |

**Difficulty modes:**

| Mode | Enemy HP | Enemy speed | Start gold | Keep HP / lives | Bounty | Other |
|---|---|---|---|---|---|---|
| Recruit | 80% | 90% | +25% | 30 lives (classic) | 110% | Wave previews show counters |
| Soldier (Normal) | 100% | 100% | 100% | 20 | 100% | |
| Veteran | 130% | 105% | 90% | 15 | 90% | Extra elite enemies in late waves |
| Legend | 160% | 110% | 80% | 10 | 85% | Spells start on cooldown. Elites get one random modifier (shielded, hasted, regenerating) |

**Proposed campaign (12 levels, 4 regions):**

| # | Level | Region | Lanes | Teaches | Format |
|---|---|---|---|---|---|
| 1 | Whispering Pass (current map, re-tuned) | Greenwood | 1 | Building, upgrading, targeting | Classic waves |
| 2 | Mossbridge Crossing | Greenwood | 1 (fork) | Barracks and blocking | Classic |
| 3 | Hollow Oak Ruins | Greenwood | 2 | Armor vs magic, Meteor Volley | Classic |
| 4 | Reedmarsh Ford | Fenlands | 2 | Flying enemies | Classic |
| 5 | Lantern Causeway | Fenlands | 2 | Watchtowers, Keep HP | Creep clock |
| 6 | Drowned Abbey | Fenlands | 2 + wild camps | Allied gatehouses, lane push | Creep clock |
| 7 | Frostfang Gate | Highlands | 2 | Shield bearers, specializations | Classic |
| 8 | Cairn of Echoes | Highlands | 3 | Three-lane tug-of-war, relic shrines | Creep clock |
| 9 | Whiteveil Summit | Highlands | 3 | Day/night, lair boss | Creep clock |
| 10 | Cinder Approach | Ember Wastes | 3 | Sappers, Bastion | Creep clock |
| 11 | The Burning Bastions | Ember Wastes | 3 | Enemy war camps (siege win) | Creep clock + objective |
| 12 | Throne of Ash | Ember Wastes | 3 | Multi-phase final boss | Boss level |

**Done when:** all 12 levels are playable from the campaign map on all 4 difficulties, progress persists, and the balance bot's targets pass for every level x difficulty.

### Phase 4: Polish, feel and reach

| # | Task | Pri | Effort |
|---|---|---|---|
| 4.1 | Sound pass: per-tower attack sounds, enemy death sounds, ambient loop per region, music toggle (Web Audio, still procedural or small audio files) | P1 | M |
| 4.2 | Enemy art pass: distinct silhouettes per type, a hit flash, death animations, an armor-break effect | P1 | M |
| 4.3 | Speed 3x. Settings screen (volume, effects quality, colorblind-safe range colors, reduced motion) | P1 | S |
| 4.4 | Performance: pre-rendered tower and enemy sprites (draw once, then `drawImage`), a spatial grid for range queries, object pools for shots and particles. Target 60 fps with 150 enemies | P1 | M |
| 4.5 | Mobile layout: pinch-zoom and pan for bigger maps, a larger touch radial menu | P1 | M |
| 4.6 | Level editor (dev tool): click to draw paths and place plots, then export level JSON | P2 | L |
| 4.7 | Daily seeded challenge and local high scores (uses the seeded RNG from 0.4) | P2 | S |
| 4.8 | Package as a PWA (offline install) | P2 | S |

---

## 4. Testing and balance strategy

- **Keep `verify.cjs`** and grow it alongside the sim: damage/resistance math, blocking, specializations, multi-lane routing, save/load round trip, difficulty modifiers.
- **Balance bot as a gate.** For every level x difficulty, run 3 bot strategies with fixed seeds:
  - *Greedy* (today's bot) must **lose** on Soldier and above.
  - *Single-type* (one tower type only) must lose on Veteran and above.
  - *Smart* (scripted, counter-aware build per level) must win Soldier with at least 50% Keep HP, and win Legend sometimes but not always.
- **Determinism test:** the same seed and the same inputs give the same final state (needs 0.3 and 0.4).
- **Performance budget test:** simulate a 150-enemy wave headless and assert the average tick time stays under a budget.
- **Manual playtest checklist** per level: a new idea is introduced clearly, there is no plot without a purpose, and there is no dominant single strategy.

---

## 5. Suggested order and milestones

| Milestone | Contents | Player-visible result |
|---|---|---|
| **M1: Solid ground** | Phase 0 (all P0) | Same game, sharper on high-DPI, no UI flicker, balance numbers in CI |
| **M2: Real tactics** | Phase 1 P0 items, plus 3.3 and 3.7 | The current map becomes properly challenging: barracks, specs, new enemies, spells, 4 difficulty modes, saved settings |
| **M3: First campaign slice** | 3.1, 3.2, 3.4, levels 1-4, 2.1, 2.12 | A playable 4-level campaign with stars and a 2-lane map |
| **M4: Lane war** | Phase 2 P0 and P1, levels 5-8 | Watchtowers, allied troops, creep clock, 3-lane maps |
| **M5: Full campaign** | Levels 9-12, challenge modes, talent tree, themes | Complete 12-level campaign |
| **M6: Polish** | Phase 4 | Sound, art, performance, mobile, editor |

M1 and M2 alone fix today's biggest problem (the game is too easy and too shallow) before investing in content.

---

## 6. Open decisions for John

1. **Module approach (Phase 0):** ES modules + `serve.cjs` (recommended), Vite, or keep one file?
2. **Lives vs Keep HP:** switch to Keep HP with per-enemy damage (recommended), or keep classic lives?
3. **How far toward the MOBA lane-war:** allied militia and watchtowers on later levels only (recommended), on every level, or not at all (pure tower defense with multiple lanes)?
4. **Art direction:** stay fully procedural on canvas (current, no asset files), or add sprite/image assets later?
5. **Language:** stay in JavaScript, or move to TypeScript during Phase 0 (easier with Vite)?
