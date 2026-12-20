#!/usr/bin/env node
// Balance bot: plays each level headlessly with scripted strategies and reports the outcome.
//   node tools/balance.js                 table for every level and difficulty
//   node tools/balance.js --json          machine-readable output
//   node tools/balance.js --level whispering-pass --difficulty veteran
//   node tools/balance.js --check         exit with an error if any balance target is missed
import {pathToFileURL} from 'node:url';
import {createGame} from '../src/sim/game.js';
import {LEVELS, levelById} from '../src/data/levels/index.js';
import {DIFFICULTIES} from '../src/data/enemies.js';

// Greedy strategies cycle through tower types when building. Once every plot is taken they upgrade
// their cheapest tower. They never sell, specialize, move rally points or cast spells.
export const STRATEGIES = {
  nothing: {label: 'Build nothing', build: []},
  greedyArchers: {label: 'Archers only', build: [0]},
  greedyArcane: {label: 'Arcane only', build: [1]},
  greedyBombard: {label: 'Bombard only', build: [2]},
  greedyFrost: {label: 'Frost only', build: [3]},
  greedyBarracks: {label: 'Barracks only', build: [4]},
  greedyMixed: {label: 'All five in rotation', build: [0, 1, 2, 3, 4]},
  upgradeFirst: {label: 'Four towers, upgrade early', build: [0, 1, 2, 4], maxPlots: 4},
  planned: {label: 'Planned build + spells', planned: true},
};

// Plots ordered by how early the road passes them, so greedy bots defend the entrance first.
function siteOrder(game) {
  const progress = ([x, y]) => {
    let best = Infinity, bestD = 0;
    for (let d = 0; d <= game.path.total; d += 5) {
      const p = game.path.pointAt(d), dist = Math.hypot(p.x - x, p.y - y);
      if (dist < best) { best = dist; bestD = d; }
    }
    return bestD;
  };
  return game.sites.map((s, i) => [i, progress(s)]).sort((a, b) => a[1] - b[1]).map(([i]) => i);
}

// A counter-aware plan: a list of steps carried out in order as gold allows.
function plannedSteps(level) {
  return level.botPlan ?? [];
}

// Cast spells the way a reasonable player would: meteor on the densest group, militia at the front.
function castSpells(game) {
  if (!game.active || !game.enemies.length) return;
  if (game.spellCooldowns.meteor === 0) {
    let best = null, bestScore = 0;
    for (const e of game.enemies) {
      const score = game.enemies.filter(o => Math.hypot(o.x - e.x, o.y - e.y) < 60).reduce((a, o) => a + o.hp, 0);
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (best && bestScore > game.enemies[0].max * 2.5) game.castSpell('meteor', best.x, best.y);
  }
  if (game.spellCooldowns.militia === 0) {
    const front = game.enemies.filter(e => !e.flying).sort((a, b) => b.d - a.d)[0];
    if (front && front.d > game.path.total * .45) {
      const p = game.path.pointAt(Math.min(game.path.total - 10, front.d + 40));
      game.castSpell('militia', p.x, p.y);
    }
  }
}

export function runStrategy(level, strategy, {seed = 1, dt = .05, thinkEvery = 10, difficulty = 'soldier'} = {}) {
  const game = createGame(level, {seed, difficulty});
  const order = siteOrder(game).slice(0, strategy.maxPlots ?? Infinity);
  const steps = strategy.planned ? plannedSteps(level) : [];
  let built = 0, stepIndex = 0, plotsFullAtWave = null;

  function spendGreedy() {
    if (!strategy.build?.length) return;
    for (;;) {
      const free = order.find(s => !game.towerAt(s));
      if (free !== undefined) {
        if (!game.build(free, strategy.build[built % strategy.build.length]).ok) return;
        built++;
        continue;
      }
      plotsFullAtWave ??= game.wave;
      const cheapest = game.towers.filter(t => t.level < game.rules.maxLevel).sort((a, b) => game.upgradeCost(a) - game.upgradeCost(b))[0];
      if (!game.upgrade(cheapest)) return;
    }
  }
  function spendPlanned() {
    while (stepIndex < steps.length) {
      const [action, site, arg] = steps[stepIndex], t = game.towerAt(site);
      let ok = false;
      if (action === 'build') ok = t ? true : game.build(site, arg).ok;
      if (action === 'up') ok = t && (t.level > arg || game.upgrade(t));
      if (action === 'spec') ok = t && (t.spec !== null || game.specialize(t, arg));
      if (action === 'rally') ok = t && (game.setRally(t, arg[0], arg[1]) || true);
      if (!ok) return;
      stepIndex++;
    }
  }
  const think = () => { if (strategy.planned) { spendPlanned(); castSpells(game); } else spendGreedy(); };

  const waves = [];
  while (!game.ended && game.wave < game.waveCount) {
    think();
    game.startWave();
    game.runWave(dt, 60000, i => { if (i % thinkEvery === 0) think(); });
    waves.push({wave: game.wave, lives: game.lives, gold: game.gold, towers: game.towers.length});
  }
  return {
    level: level.id, difficulty, strategy: strategy.label, won: game.won, wave: game.wave, lives: game.lives, maxLives: Math.round(level.lives * game.diff.lives),
    goldLeft: game.gold, towers: game.towers.length, plots: game.sites.length, plotsFullAtWave, waves,
  };
}

export function runLevel(level, opts) { return Object.values(STRATEGIES).map(s => runStrategy(level, s, opts)); }

// Balance targets from the improvement plan.
export function assess(results, difficulty) {
  const by = key => results.find(r => r.strategy === STRATEGIES[key].label);
  const fails = [];
  if (by('nothing').won) fails.push('Building nothing wins.');
  if (difficulty !== 'recruit') {
    for (const k of ['greedyArchers', 'greedyArcane', 'greedyBombard', 'greedyFrost', 'greedyBarracks']) if (by(k).won) fails.push(`${STRATEGIES[k].label} wins on ${difficulty}.`);
    const mixed = by('greedyMixed');
    if (mixed.won && mixed.lives === mixed.maxLives) fails.push('The greedy mixed bot wins without losing a life.');
  }
  const planned = by('planned');
  if (difficulty === 'recruit' || difficulty === 'soldier') {
    if (!planned.won) fails.push(`The planned build loses on ${difficulty}.`);
    else if (planned.lives < planned.maxLives * .5) fails.push(`The planned build only keeps ${planned.lives}/${planned.maxLives} lives on ${difficulty}.`);
  }
  if (difficulty === 'veteran' && !planned.won) fails.push('The planned build loses on Veteran.');
  return fails;
}

function printTable(results) {
  const rows = results.map(r => [r.strategy, r.won ? 'WIN' : 'LOSS', r.wave, `${r.lives}/${r.maxLives}`, `${r.towers}/${r.plots}`, r.goldLeft]);
  const head = ['Strategy', 'Result', 'Wave', 'Lives', 'Plots used', 'Gold left'];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length)));
  const line = cells => cells.map((c, i) => String(c).padEnd(widths[i])).join('  ');
  console.log(line(head)); console.log(widths.map(w => '-'.repeat(w)).join('  '));
  rows.forEach(r => console.log(line(r)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), json = args.includes('--json'), check = args.includes('--check');
  const arg = name => args.includes(name) ? args[args.indexOf(name) + 1] : null;
  const levels = arg('--level') ? [levelById(arg('--level'))].filter(Boolean) : LEVELS;
  const diffs = arg('--difficulty') ? [arg('--difficulty')] : Object.keys(DIFFICULTIES);
  if (!levels.length) { console.error('Unknown level: ' + arg('--level')); process.exit(1); }
  const report = [];
  for (const level of levels) for (const difficulty of diffs) {
    const results = runLevel(level, {difficulty});
    report.push({level: level.id, difficulty, results, fails: assess(results, difficulty)});
  }
  if (json) console.log(JSON.stringify(report, null, 2));
  else for (const r of report) {
    console.log(`\n${levelById(r.level).name} · ${DIFFICULTIES[r.difficulty].name}\n`);
    printTable(r.results);
    console.log(r.fails.length ? '\n' + r.fails.map(n => '! ' + n).join('\n') : '\nAll balance targets met.');
  }
  if (check && report.some(r => r.fails.length)) process.exit(1);
}
