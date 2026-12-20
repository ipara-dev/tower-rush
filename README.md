# Tower Rush

An original, self-contained browser tower defense game inspired by classic fantasy lane defense games. Five tower types (including Barracks whose soldiers block the road), three upgrade levels plus a choice of two specializations per tower, two commander spells, ten enemy types with armor, magic resist, shields, flyers, healers and splitters, twelve authored waves with a boss, and four difficulties.

Run `node serve.cjs` (or `npm start`) and visit `http://localhost:8080`. The game uses ES modules, which browsers won't load from `file://`, so opening `index.html` directly no longer works; any static server (for example `python -m http.server 8080`) is fine too. No build step or dependencies. Fonts fall back to system fonts when offline.

Select a tower and click a stone circle to build. Click built towers to upgrade, sell, or change targeting. Start waves with the green button. Keys 1–5 select towers; Space pauses. Audio is opt-in.

## Strategy

- **Damage types.** Archers, Bombards and soldiers deal physical damage, which armor reduces. Arcane and Frost deal magic damage, which magic resist reduces. Flyers (Cave Bats) ignore soldiers and can't be hit by Bombards. Shield Bearers absorb physical hits until the shield breaks; explosions break it twice as fast.
- **Barracks** train three soldiers who stand on the road and block melee enemies. Press **R** (or "Move rally point") and click the road inside the barracks range to move them. Fallen soldiers return after 9 seconds.
- **Specializations.** At level 3 each tower offers two upgrades that change how it fights: Longbow Watch (range and critical hits) or Volley Loft (3 targets); Stormcaller (chain lightning) or Hexwright (curse: +30% damage taken); Siege Mortar (huge range, no close targets) or Firebrand (burning ground); Glacier Heart (freezing pulse) or Rime Lance (heavy shards that shred armor); Shieldwall (tanky soldiers) or Rangers (archers who also hit flyers).
- **Commander spells.** **Q** Meteor Volley (three meteors, true damage) and **W** Call to Arms (two militia on the road for 20 s). Click a spell, then the battlefield; Esc or right-click cancels.
- **Waves.** The panel previews the next wave's enemies and marks new ones. With Auto waves on, calling the next wave early (N) pays bonus gold for the time you skip.
- **Difficulty.** Recruit, Soldier, Veteran and Legend change enemy health and speed, starting gold, lives and bounties (Legend also starts spells on cooldown). The choice is remembered, or use `?difficulty=veteran`.
- The Field Guide lists every enemy and specialization.

## Tactical controls

- Click a tower to show its attack radius. Hover another build plot to compare coverage. Hover Upgrade to preview its expanded radius.
- Right-click a tower (including its roof) for upgrade, targeting, and dismantling actions. Dismantling refunds 60% of all gold invested. On touch screens, tap a tower and use the same actions in the side panel.
- U upgrades the selected tower, X dismantles it, T cycles first / strongest / last / nearest targeting, R moves a barracks rally point, Q and W arm spells, and Escape cancels or closes the menu and clears selection. The speed button cycles 1×, 2× and 3×.
- N sends a wave. Optional Auto waves adds a 20-second build break between waves. The countdown follows game speed and stops while paused.
- The battle panel shows defeated enemies, enemies remaining (including those still spawning), and wave completion progress.
- Projectiles have spark, arcane, ember/smoke, and frost trails with expanding impact rings. Particle counts are bounded to keep the battlefield responsive.

## 3D view, effects and sound

The battlefield renders in 3D by default (Three.js, bundled in `vendor/three`, so there is still nothing to install). Everything is built in code: low-poly towers with three visual tiers each, animated enemies with walk cycles, hit flashes and death animations, arcing projectiles with trails, explosions, shockwaves, bloom glow, swaying forest, a flowing river, a waving castle flag, victory fireworks and screen shake. Phase 1 added the barracks hall, soldiers, rangers and militia with their own animations, rally banners, new enemy models (flapping bats, skittering spiders, shamans with glowing staffs, shield bearers, sappers with bomb packs), a gilded look and ornament for every specialization, chain lightning, burning ground, freezing pulses, curse marks, heal sparkles, falling meteors and a red-glowing enraged boss. The **2D** button switches to the classic canvas view (remembered between visits, or use `?view=2d`). Browsers without WebGL fall back to 2D automatically, and the 3D view lowers its resolution and effects by itself if frames get slow. `prefers-reduced-motion` turns off screen shake and camera motion.

Sound is synthesized with Web Audio (no audio files): a distinct sound for every tower and impact, enemy deaths, coins, sword clashes, lightning, freezing pulses, meteors, the rally horn, spell-ready chimes, a war horn when a wave starts, a generative soundtrack in D minor that adds drums and bass during battle, and forest ambience with wind and birdsong. **♪** turns all sound on or off and **♫** toggles the music; both are remembered.

## Development

| Command | What it does |
|---|---|
| `npm start` (`node serve.cjs`) | Local server on port 8080 (`PORT=9000 npm start` to change) |
| `npm test` (`node verify.cjs`) | Simulation and UI regression checks, headless |
| `npm run balance` (`node tools/balance.js`) | Balance bot: plays every level and difficulty with scripted strategies (single-tower spam, greedy mixes, a planned build that uses spells) and checks the targets: lazy strategies must lose on Soldier, the planned build must win. Add `--check`, `--json`, `--level <id>` or `--difficulty <id>` |

Requires Node 18 or newer. `window.towerRush` exposes the running game in the browser console for debugging.

### Project structure

```
src/
  main.js                 browser entry point
  data/                   towers.js, enemies.js, levels/ (one file per level: path, plots, waves, terrain)
  sim/                    pure simulation, no DOM: game.js (state, commands, soldiers, spells, fixed-timestep step), combat.js (damage rules), path.js, rng.js, events.js
  render/                 2D view: terrain.js (painted once per level; also the 3D ground texture), scene.js, effects.js
  render3d/               3D view: renderer3d.js (scene, camera, post-processing, picking), world.js, towers.js,
                          enemies.js, units.js (soldiers, rally flags), effects3d.js (particles, rings, lightning, lights, text), kit.js
  audio/sound.js          synthesized sound effects, music and ambience, mapped to game events
  ui/                     app.js (DOM panels, input, main loop), hit-test.js
vendor/three/             Three.js 0.187 (MIT), loaded through the import map in index.html
tools/balance.js          balance bot
legacy/game.v1.js         the original single-file version, kept for reference
```

Both views implement the same small renderer interface (`draw`, `update`, `pick`), so gameplay code doesn't know which one is active. The simulation runs at a fixed 60 ticks per second, so results don't depend on frame rate or game speed, and it only talks to the rest of the game through events (`built`, `shot`, `killed`, `waveCleared`, `victory`, ...). To add a level, copy `src/data/levels/whispering-pass.js`, change the path, plots, waves and terrain, and register it in `src/data/levels/index.js`.

See `IMPROVEMENT_PLAN.md` for the roadmap.
