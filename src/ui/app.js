// Wires the simulation, renderer, effects, audio and DOM together.
// Everything browser-specific is passed in, so tests can run this in Node with a fake DOM.
import {createGame} from '../sim/game.js';
import {TARGET_LABELS} from '../data/towers.js';
import {DIFFICULTIES, ENEMY_ORDER} from '../data/enemies.js';
import {createRenderer2D} from '../render/scene.js';
import {createSound, attachSound} from '../audio/sound.js';
import {siteAt} from './hit-test.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const TYPE_TAG = {physical: '<span class="tag physical">PHYSICAL</span>', magic: '<span class="tag magic">MAGIC</span>'};

// createRenderer: (options) => renderer. Defaults to the 2D canvas view; main.js passes the 3D one.
export function createApp({document, window, level, seed = 1, difficulty = 'soldier', now = () => 0, requestFrame = () => {}, pixelRatio = 1,
  createRenderer = createRenderer2D, storage = null}) {
  const $ = s => document.querySelector(s);
  const $$ = s => [...(document.querySelectorAll(s) ?? [])];
  const canvas = $('#game');
  if (!DIFFICULTIES[difficulty]) difficulty = 'soldier';
  const game = createGame(level, {seed, difficulty});
  const types = game.towerTypes, maxLevel = game.rules.maxLevel, step = game.rules.rangePerLevel;
  const spellIds = Object.keys(game.spells);
  const audio = createSound(window, storage);
  attachSound(game, audio);
  const renderer = createRenderer({canvas, createCanvas: () => document.createElement('canvas'), game, pixelRatio, document, window});

  // UI-only state. mode: null | {kind: 'rally', towerId} | {kind: 'spell', id}
  const ui = {choice: 0, selected: null, hoverSite: -1, hoverPoint: null, menuSite: null, upgradePreview: false, paused: false, speed: 1,
    toastTime: 0, dirty: true, mode: null};
  let selectionKey = '', previewKey = '';

  // ---- Static level text ---------------------------------------------------
  const setText = (selector, value) => { const el = $(selector), text = String(value); if (el && el.textContent !== text) el.textContent = text; };
  const setHtml = (selector, html) => { const el = $(selector); if (el && el.innerHTML !== html) el.innerHTML = html; };
  const diff = DIFFICULTIES[difficulty];
  setText('#mapRegion', String(level.number).padStart(2, '0') + ' / ' + level.region.toUpperCase());
  setText('#mapName', level.name);
  setHtml('#mapDifficulty', '● '.repeat(diff.pips) + '<i>' + '● '.repeat(4 - diff.pips) + '</i> &nbsp; ' + diff.name.toUpperCase());
  setText('#guideWaves', game.waveCount);
  setText('#footerTip', level.text.tip);
  setText('#towerCount', String(types.length).padStart(2, '0') + ' TYPES');
  const diffSelect = $('#difficulty');
  if (diffSelect) {
    diffSelect.innerHTML = Object.entries(DIFFICULTIES).map(([id, d]) => `<option value="${id}" ${id === difficulty ? 'selected' : ''} title="${esc(d.desc)}">${d.name}</option>`).join('');
    diffSelect.value = difficulty;
    diffSelect.onchange = () => { storage?.setItem('towerRush.difficulty', diffSelect.value); window.location?.reload(); };
  }
  setHtml('#guideCodex', '<h3>Bestiary</h3>' + ENEMY_ORDER.map(id => {
    const e = game.enemyTypes[id];
    const tags = [e.flying && '<span class="tag air">FLYING</span>', e.armor >= .3 && `<span class="tag physical">${Math.round(e.armor * 100)}% ARMOR</span>`,
      e.magicResist >= .3 && `<span class="tag magic">${Math.round(e.magicResist * 100)}% RESIST</span>`].filter(Boolean).join('');
    return `<div class="entry"><i style="background:${e.body}"></i><div><strong>${esc(e.name)}</strong>${tags}<small>${esc(e.desc)}</small></div></div>`;
  }).join('') + '<h3>Specializations</h3>' + types.map((t, i) => `<div class="entry"><i style="background:${t.color}"></i><div><strong>${esc(t.name)}</strong><small>`
    + game.specs[i].map(s => `<b>${esc(s.name)}</b>: ${esc(s.desc)}`).join('<br>') + '</small></div></div>').join(''));

  // ---- Helpers -------------------------------------------------------------
  function message(title, body, small = '') { const b = $('#banner'); b.innerHTML = `<span>${title}</span><strong>${body}</strong><small>${small}</small>`; b.style.display = 'block'; }
  function notify(text, time = 3) { const t = $('#toast'); t.textContent = text; t.hidden = false; ui.toastTime = time; }
  const selectedTower = () => ui.selected === null ? undefined : game.towerAt(ui.selected);
  const menuTower = () => ui.menuSite === null ? undefined : game.towerAt(ui.menuSite);
  const canSpec = t => !!t && t.level === maxLevel && t.spec === null;
  const pips = n => '◆ ' + n;

  // ---- Panel rendering -----------------------------------------------------
  function refresh() {
    ui.dirty = false;
    setText('#gold', game.gold); setText('#lives', game.lives);
    setHtml('#wave', `${game.wave}<span>/${game.waveCount}</span>`);
    const next = game.nextWave();
    setText('#nextTitle', next ? `${String(game.wave + 1).padStart(2, '0')} · ${next.name}` : 'The last stand');
    renderPreview(next);
    $$('.tower-card').forEach((el, i) => {
      el.classList.toggle('active', ui.choice === i && ui.selected === null);
      el.querySelector('.price').style.opacity = game.gold < types[i].cost ? '.4' : '1';
    });
    renderSelection(); refreshMenu(); refreshBattle();
  }

  function renderPreview(next) {
    const key = next ? game.wave : -1;
    if (key === previewKey) return;
    previewKey = key;
    if (!next) { setHtml('#wavePreview', ''); return; }
    const counts = {};
    for (const g of next.groups) counts[g.enemy] = (counts[g.enemy] ?? 0) + g.count;
    setHtml('#wavePreview', Object.entries(counts).map(([id, n]) => {
      const e = game.enemyTypes[id], fresh = !game.seen.has(id);
      return `<span class="chip${fresh ? ' new' : ''}" title="${esc(e.name + ': ' + e.desc)}"><i style="background:${e.body}"></i>${n}× ${esc(e.name)}${fresh ? ' <b>NEW</b>' : ''}</span>`;
    }).join(''));
  }

  // Rebuilds the selection box only when what it shows changes, so buttons keep hover and focus.
  function renderSelection() {
    const box = $('#selected'), t = selectedTower();
    if (ui.selected !== null && !t) ui.selected = null;
    if (!t) {
      const spec = types[ui.choice], poor = game.gold < spec.cost, key = 'choice|' + ui.choice + '|' + poor;
      if (key === selectionKey) return;
      selectionKey = key;
      const stats = spec.soldiers ? `${spec.soldiers.count} soldiers · ${spec.soldiers.hp[0]} health each` : 'Range ' + spec.range + ' · Damage ' + spec.damage;
      box.innerHTML = '<div class="selection-icon">⌖</div><strong>' + spec.name + ' · ' + spec.cost + ' gold</strong>'
        + '<div>' + (TYPE_TAG[spec.damageType] ?? '') + (spec.air ? '<span class="tag air">HITS AIR</span>' : '') + '</div>'
        + '<p>' + (poor ? 'Earn more gold by defeating enemies.' : 'Hover a plot to preview its reach.') + '<br>' + stats + '</p>';
      return;
    }
    const barracks = game.isBarracks(t), sp = game.specOf(t);
    const cost = game.upgradeCost(t), canUp = game.canUpgrade(t), refund = game.refundValue(t);
    const specAfford = game.specs[t.type].map((_, i) => game.canSpecialize(t, i));
    const key = ['tower', t.id, t.level, t.spec, t.target, cost, canUp, refund, specAfford, game.ended, ui.mode?.kind].join('|');
    if (key === selectionKey) return;
    selectionKey = key;
    let stats;
    if (barracks) {
      const s = game.soldierStats(t);
      stats = `<span><b>${s.count}</b> ${s.ranged ? 'RANGERS' : 'SOLDIERS'}</span><span><b>${s.hp}</b> HEALTH</span><span><b>${Math.round(s.damage)}</b> DAMAGE</span>`;
    } else {
      stats = `<span><b>${Math.round(game.towerDamage(t))}</b> DAMAGE</span><span><b>${game.towerRange(t)}</b> RANGE</span><span><b>${game.towerInterval(t).toFixed(2)}s</b> ATTACK</span>`;
    }
    const tags = (barracks ? '<span class="tag physical">BLOCKS ROAD</span>' : (TYPE_TAG[types[t.type].damageType] ?? '')) + (types[t.type].air || sp?.ranged ? '<span class="tag air">HITS AIR</span>' : '');
    let growth;
    if (canSpec(t)) {
      growth = '<div class="spec-choices">' + game.specs[t.type].map((s, i) => `<button id="spec${'AB'[i]}" ${specAfford[i] ? '' : 'disabled'}><b>★ ${esc(s.name)} <span>${pips(s.cost)}</span></b>${esc(s.desc)}</button>`).join('') + '</div>';
    } else if (sp) {
      growth = `<div class="spec-badge"><strong>★ ${esc(sp.name)}</strong><small>${esc(sp.desc)}</small></div>`;
    } else {
      growth = `<button id="upgrade" ${!canUp ? 'disabled' : ''}>↑ Upgrade ${pips(cost)}</button>`;
    }
    const levelLabel = sp ? '★' : 'LV ' + t.level;
    box.innerHTML = '<div class="tower-detail-heading"><strong>' + (sp ? sp.name : types[t.type].name) + '</strong><span class="level-badge">' + levelLabel + '</span></div>'
      + '<div>' + tags + '</div><div class="tower-stats">' + stats + '</div>' + growth
      + '<div class="actions"><button id="sell" ' + (game.ended ? 'disabled' : '') + '>Dismantle ' + pips(refund) + '</button>'
      + (barracks
        ? '<button class="target" id="target" ' + (game.ended ? 'disabled' : '') + '>' + (ui.mode?.kind === 'rally' ? 'Click the road…' : '⚑ Move rally point') + '</button>'
        : '<button class="target" id="target" ' + (game.ended ? 'disabled' : '') + '>⌖ ' + TARGET_LABELS[t.target] + ' ⇄</button>') + '</div>'
      + '<p class="shortcut-hint">' + (t.level < maxLevel ? 'U upgrade · ' : '') + 'X dismantle · ' + (barracks ? 'R rally' : 'T targeting') + ' · Right-click for actions</p>';
    const up = $('#upgrade');
    if (up && t.level < maxLevel) {
      up.onclick = () => upgradeTower(t);
      up.onpointerenter = up.onfocus = () => { ui.upgradePreview = true; };
      up.onpointerleave = up.onblur = () => { ui.upgradePreview = false; };
    }
    if (canSpec(t)) game.specs[t.type].forEach((_, i) => { const b = $('#spec' + 'AB'[i]); if (b) b.onclick = () => specializeTower(t, i); });
    $('#sell').onclick = () => sellTower(t);
    $('#target').onclick = () => barracks ? beginRally(t) : cycleTarget(t);
  }

  function refreshMenu() {
    if (ui.menuSite === null) return;
    const t = menuTower();
    if (!t || game.ended) { closeMenu(); return; }
    const barracks = game.isBarracks(t), sp = game.specOf(t), choose = canSpec(t);
    setText('#menuName', sp ? sp.name : types[t.type].name); setText('#menuLevel', sp ? 'SPECIALIZED' : 'LEVEL ' + t.level);
    const up = $('#menuUpgrade');
    up.hidden = choose;
    if (!choose) {
      const cost = game.upgradeCost(t), max = t.level >= maxLevel;
      up.disabled = !game.canUpgrade(t);
      setText('#menuUpgrade', max ? '★ Fully upgraded' : '↑ Upgrade · ' + pips(cost));
      up.title = max ? 'Maximum level' : game.gold < cost ? 'Not enough gold' : 'Increase damage and reach by ' + step;
    }
    game.specs[t.type].forEach((s, i) => {
      const b = $('#menuSpec' + 'AB'[i]);
      if (!b) return;
      b.hidden = !choose;
      if (choose) { setText('#menuSpec' + 'AB'[i], '★ ' + s.name + ' · ' + pips(s.cost)); b.disabled = !game.canSpecialize(t, i); b.title = s.desc; }
    });
    setText('#menuTarget', barracks ? '⚑ Move rally point' : '⌖ ' + TARGET_LABELS[t.target] + ' ⇄');
    setText('#menuSell', '× Dismantle · refund ' + pips(game.refundValue(t)));
    setText('#menuHelp', (t.level < maxLevel ? 'U upgrade · ' : '') + (barracks ? 'R rally' : 'T target') + ' · X dismantle · Esc close');
  }

  function refreshBattle() {
    const left = game.remaining();
    setText('#killCount', game.kills); setText('#enemyCount', game.active ? left : '—');
    $('#waveProgress').style.width = (game.waveTotal ? Math.min(100, (game.waveTotal - left) / game.waveTotal * 100) : 0) + '%';
    setText('#progressLabel', game.ended ? (game.lives ? 'PASS SECURED' : 'CAMPAIGN ENDED') : game.active ? 'WAVE ' + game.wave + ' · ' + left + ' REMAINING' : game.autoWave && game.intermission > 0 ? 'NEXT WAVE IN ' + Math.ceil(game.intermission) + 's' : 'SCOUT · BUILD · DEFEND');
    setText('#autoWave', 'Auto waves ' + (game.autoWave ? 'ON' : 'OFF')); $('#autoWave').setAttribute('aria-pressed', String(game.autoWave));
    $('#autoWave').title = `Automatically send the next wave after a ${level.autoWaveDelay} second build break. Calling it early pays bonus gold.`;
    const start = $('#start'), bonus = game.earlyBonus();
    start.disabled = game.active || game.ended || game.wave >= game.waveCount;
    setHtml('#start', game.ended ? 'Campaign complete' : game.active ? 'Wave in progress…' : bonus > 0 ? `Call wave early <b>+${bonus} ◆</b> <span>→</span>`
      : `${game.wave ? 'Send next wave' : 'Send the first wave'} <span>→</span>`);
    setText('#status', game.ended ? (game.lives ? 'PASS SECURED' : 'KINGDOM FALLEN') : ui.paused ? 'BATTLE PAUSED' : ui.mode ? (ui.mode.kind === 'rally' ? 'CHOOSE A RALLY POINT' : 'CHOOSE A TARGET') : game.active ? 'DEFENDING THE PASS' : 'PREPARING DEFENSES');
    refreshSpells();
  }

  function refreshSpells() {
    for (const id of spellIds) {
      const b = $('#spell-' + id);
      if (!b || !b.classList) continue;
      const s = game.spells[id], cd = Math.max(0, game.spellCooldowns[id]);
      b.classList.toggle('ready', cd <= 0 && !game.ended);
      b.classList.toggle('armed', ui.mode?.kind === 'spell' && ui.mode.id === id);
      b.disabled = game.ended;
      b.style.setProperty?.('--cd', String(cd / s.cooldown));
      const secs = b.querySelector('.secs');
      if (secs) { const text = cd > 0 ? String(Math.ceil(cd)) : ''; if (secs.textContent !== text) secs.textContent = text; }
    }
  }

  // ---- Commands --------------------------------------------------------------
  function upgradeTower(t) {
    if (!t || canSpec(t) || !game.upgrade(t)) return;
    ui.upgradePreview = false;
    notify(types[t.type].name + ' upgraded to level ' + t.level + (t.level === maxLevel ? ' · choose a specialization!' : '')); audio.play('upgrade'); refresh();
  }
  function specializeTower(t, i) {
    if (!game.specialize(t, i)) { if (t && canSpec(t)) { notify('Need ' + (game.specCost(t, i) - game.gold) + ' more gold'); audio.play('error'); } return; }
    notify('★ ' + game.specOf(t).name + ' unlocked'); refresh();
  }
  function sellTower(t) {
    if (!t || !game.towers.includes(t) || game.ended) return;
    const refund = game.sell(t);
    ui.selected = null; cancelMode(); closeMenu(); notify('Tower dismantled · +' + refund + ' gold'); audio.play('sell'); refresh();
  }
  function cycleTarget(t) { if (!t) return; if (game.isBarracks(t)) { beginRally(t); return; } game.cycleTarget(t); audio.play('click'); refresh(); }
  function beginRally(t) {
    if (!t || !game.isBarracks(t) || game.ended) return;
    closeMenu(); ui.selected = t.site; ui.mode = {kind: 'rally', towerId: t.id};
    document.body?.classList?.toggle('targeting', true);
    notify('Click the road inside the barracks range to rally its soldiers'); audio.play('click'); refresh();
  }
  function armSpell(id) {
    if (game.ended || !game.spells[id]) return;
    if (ui.mode?.kind === 'spell' && ui.mode.id === id) { cancelMode(); return; }
    const cd = game.spellCooldowns[id];
    if (cd > 0) { notify(game.spells[id].name + ' ready in ' + Math.ceil(cd) + 's'); audio.play('error'); return; }
    closeMenu(); ui.mode = {kind: 'spell', id};
    document.body?.classList?.toggle('targeting', true);
    notify(game.spells[id].name + ': click the battlefield' + (id === 'militia' ? ' near the road' : '') + ' · Esc cancels'); audio.play('click'); refresh();
  }
  function cancelMode() {
    if (!ui.mode) return;
    ui.mode = null; document.body?.classList?.toggle('targeting', false); ui.dirty = true;
  }
  function useMode(point) {
    const mode = ui.mode;
    if (!mode || !point) return;
    if (mode.kind === 'rally') {
      const t = game.towers.find(x => x.id === mode.towerId);
      if (!t) { cancelMode(); return; }
      if (game.setRally(t, point.x, point.y)) { cancelMode(); refresh(); } else { notify('Rally points must be on the road, inside the barracks range'); audio.play('error'); }
      return;
    }
    const r = game.castSpell(mode.id, point.x, point.y);
    if (r.ok) { cancelMode(); refresh(); } else { notify(r.reason === 'target' ? 'Call to Arms needs a spot on the road' : 'Not ready yet'); audio.play('error'); }
  }
  function closeMenu() { ui.menuSite = null; ui.upgradePreview = false; $('#towerMenu').hidden = true; }
  function openMenu(i, e) {
    ui.selected = i; ui.menuSite = i; refresh();
    const menu = $('#towerMenu'); menu.hidden = false;
    const rect = $('.battlefield').getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(e.clientX - rect.left + 12, rect.width - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(e.clientY - rect.top - 20, rect.height - menu.offsetHeight - 8)) + 'px';
    $('#menuClose').focus({preventScroll: true});
  }
  function togglePause() {
    if (game.ended) return;
    ui.paused = !ui.paused;
    $('#pause').textContent = ui.paused ? '▶' : 'Ⅱ';
    $('#pause').setAttribute('aria-label', ui.paused ? 'Resume game' : 'Pause game');
    refresh();
  }
  function restart() {
    closeMenu(); cancelMode(); game.reset();
    Object.assign(ui, {toastTime: 0, paused: false, selected: null, choice: 0, speed: 1});
    previewKey = ''; selectionKey = '';
    $('#toast').hidden = true; $('#speed').textContent = '1×'; $('#pause').textContent = 'Ⅱ'; $('#pause').setAttribute('aria-label', 'Pause game');
    message('THE CALM BEFORE THE STORM', 'Your kingdom is counting on you.', 'Choose a tower, then click an empty building site.');
    refresh();
  }
  function build(site) {
    const result = game.build(site, ui.choice), spec = types[ui.choice];
    if (!result.ok) { if (result.reason === 'gold') { notify('Need ' + result.missing + ' more gold to build ' + spec.name); audio.play('error'); } return; }
    ui.selected = site; notify(spec.name + ' ready · right-click for actions'); audio.play('build'); refresh();
  }

  // ---- Simulation events -----------------------------------------------------
  const markDirty = () => { ui.dirty = true; };
  game.on('change', markDirty);
  game.on('waveStarted', () => { closeMenu(); $('#banner').style.display = 'none'; previewKey = ''; });
  game.on('newEnemy', ({kind}) => { const e = game.enemyTypes[kind]; if (e) notify('New enemy · ' + e.name + ': ' + e.desc, 5); });
  game.on('enraged', () => notify('The Troll Warlord is enraged! Reinforcements incoming.', 4));
  game.on('earlyCall', ({bonus}) => notify('Called early · +' + bonus + ' gold'));
  game.on('spellReady', markDirty);
  game.on('waveCleared', ({wave, bonus}) => message(`WAVE ${wave} COMPLETE · +${bonus} GOLD`, 'A moment to catch your breath.', 'Upgrade your towers, then send the next wave.'));
  game.on('victory', ({lives}) => { cancelMode(); message(level.text.victory[0], level.text.victory[1], `${lives} lives remain on ${diff.name}. Your kingdom will remember this day.`); });
  game.on('defeat', () => { cancelMode(); message('THE PASS HAS FALLEN', 'Even legends begin with a defeat.', 'Start a new campaign and rethink your defenses.'); });

  // ---- DOM wiring --------------------------------------------------------------
  $('#towerList').innerHTML = types.map((t, i) => `<button class="tower-card ${i === 0 ? 'active' : ''}" data-type="${i}" title="${t.name} (${i + 1})"><span class="tower-art">${t.icon}</span><span class="tower-name"><strong>${t.name}</strong><small>${t.sub}</small></span><span class="price"><small>◆</small> ${t.cost}</span></button>`).join('');
  $$('.tower-card').forEach((b, i) => b.onclick = () => selectChoice(i));
  function selectChoice(i) { ui.choice = i; ui.selected = null; cancelMode(); closeMenu(); audio.play('click'); refresh(); }

  const bar = $('#spellBar');
  if (bar) {
    bar.innerHTML = spellIds.map(id => { const s = game.spells[id]; return `<button class="spell" id="spell-${id}" title="${esc(s.name + ' (' + s.key.toUpperCase() + '): ' + s.desc + ' Cooldown ' + s.cooldown + 's.')}" aria-label="${esc(s.name)}"><span class="cd"></span><span class="icon">${s.icon}</span><span class="secs"></span><span class="key">${s.key.toUpperCase()}</span></button>`; }).join('');
    for (const id of spellIds) { const b = $('#spell-' + id); if (b) b.onclick = () => { audio.unlock(); armSpell(id); }; }
  }

  $('#menuClose').onclick = () => { closeMenu(); canvas.focus({preventScroll: true}); };
  $('#menuUpgrade').onclick = () => upgradeTower(menuTower());
  for (const [i, k] of [[0, 'A'], [1, 'B']]) { const b = $('#menuSpec' + k); if (b) b.onclick = () => specializeTower(menuTower(), i); }
  $('#menuSell').onclick = () => sellTower(menuTower());
  $('#menuTarget').onclick = () => cycleTarget(menuTower());
  $('#menuUpgrade').onpointerenter = $('#menuUpgrade').onfocus = () => { const t = menuTower(); ui.upgradePreview = !!t && t.level < maxLevel; };
  $('#menuUpgrade').onpointerleave = $('#menuUpgrade').onblur = () => { ui.upgradePreview = false; };
  $('#autoWave').onclick = () => { game.setAutoWave(!game.autoWave); refreshBattle(); };
  document.addEventListener('pointerdown', e => { if (ui.menuSite !== null && !e.target.closest('#towerMenu') && e.target !== canvas) closeMenu(); });
  window.addEventListener('resize', closeMenu);

  $('#start').onclick = () => game.startWave();
  $('#pause').onclick = togglePause;
  $('#speed').onclick = () => { ui.speed = ui.speed === 1 ? 2 : ui.speed === 2 ? 3 : 1; $('#speed').textContent = `${ui.speed}×`; };
  const soundLabels = () => {
    $('#sound').textContent = audio.enabled ? '♪ ON' : '♪ OFF';
    $('#sound').setAttribute('aria-pressed', String(audio.enabled));
    const music = $('#music');
    if (music) { music.textContent = audio.musicOn ? '♫ MUSIC' : '♫ OFF'; music.setAttribute('aria-pressed', String(audio.musicOn)); music.disabled = !audio.enabled; }
  };
  $('#sound').onclick = () => { audio.setEnabled(!audio.enabled); audio.play('click'); soundLabels(); };
  document.addEventListener('pointerdown', () => audio.unlock(), {once: true});
  if ($('#music')) $('#music').onclick = () => { audio.setMusic(!audio.musicOn); soundLabels(); };
  soundLabels();
  const viewBtn = $('#viewToggle');
  if (viewBtn) {
    viewBtn.textContent = renderer.kind === '3d' ? '2D' : '3D';
    viewBtn.title = renderer.kind === '3d' ? 'Switch to the classic 2D view' : 'Switch to the 3D view';
    viewBtn.onclick = () => { storage?.setItem('towerRush.view', renderer.kind === '3d' ? '2d' : '3d'); window.location?.reload(); };
  }
  $('#guideBtn').onclick = () => $('#guide').showModal();
  $('#closeGuide').onclick = $('#gotIt').onclick = () => $('#guide').close();
  $('#restart').onclick = restart;

  const pickAt = e => renderer.pick(e, canvas.getBoundingClientRect());
  canvas.onpointermove = e => {
    const p = pickAt(e);
    ui.hoverSite = p.site; ui.hoverPoint = p.point;
    canvas.style.cursor = ui.mode ? 'crosshair' : ui.hoverSite >= 0 ? 'pointer' : 'default';
  };
  canvas.onpointerleave = () => { ui.hoverSite = -1; ui.hoverPoint = null; };
  canvas.oncontextmenu = e => {
    e.preventDefault(); if (game.ended) return;
    if (ui.mode) { cancelMode(); refresh(); return; }
    const i = pickAt(e).site;
    if (i >= 0 && game.towerAt(i)) { openMenu(i, e); return; }
    closeMenu(); ui.selected = null; refresh();
  };
  canvas.onclick = e => {
    closeMenu(); if (game.ended) return;
    audio.unlock();
    const p = pickAt(e);
    if (ui.mode) { useMode(p.point); return; }
    const i = p.site;
    if (i < 0) { ui.selected = null; refresh(); return; }
    if (game.towerAt(i)) { ui.selected = i; refresh(); return; }
    build(i);
  };

  document.addEventListener('keydown', e => {
    if ($('#guide').open || e.target.closest?.('input,textarea,select')) return;
    if (e.key === 'Escape') { if (ui.mode) { cancelMode(); refresh(); return; } closeMenu(); ui.selected = null; refresh(); canvas.focus({preventScroll: true}); return; }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { if (e.target.closest?.('button')) return; e.preventDefault(); $('#pause').click(); }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= types.length) selectChoice(n - 1);
    const t = selectedTower(), key = e.key.toLowerCase();
    const spell = spellIds.find(id => game.spells[id].key === key);
    if (spell) armSpell(spell);
    if (key === 'u') upgradeTower(t);
    if (key === 'x') sellTower(t);
    if (key === 't') cycleTarget(t);
    if (key === 'r') beginRally(t && game.isBarracks(t) ? t : undefined);
    if (key === 'n') game.startWave();
  });

  // ---- Main loop -----------------------------------------------------------------
  function targeting() {
    const m = ui.mode, p = ui.hoverPoint;
    if (!m) return null;
    if (m.kind === 'rally') {
      const t = game.towers.find(x => x.id === m.towerId);
      if (!t) return null;
      return {kind: 'rally', towerId: t.id, x: p?.x, y: p?.y, valid: !!p && game.canRallyAt(t, p.x, p.y), radius: 14};
    }
    const s = game.spells[m.id];
    return {kind: 'spell', id: m.id, x: p?.x, y: p?.y, valid: !!p && game.canCastAt(m.id, p.x, p.y), radius: s.radius};
  }
  function draw(realDt = 0) {
    renderer.draw({selected: ui.selected, hovered: ui.mode ? -1 : ui.hoverSite, choice: ui.choice, upgradePreview: ui.upgradePreview, paused: ui.paused,
      time: game.time, targeting: targeting()}, realDt);
  }
  // Advance the game by `realDt` seconds of wall-clock time, then draw.
  function tick(realDt) {
    const dt = Math.min(realDt, .1);
    if (!ui.paused && !$('#guide').open) { game.advance(dt * ui.speed); renderer.update(dt * ui.speed); }
    if (ui.toastTime > 0) { ui.toastTime -= dt; if (ui.toastTime <= 0) $('#toast').hidden = true; }
    if (ui.dirty) refresh(); else refreshBattle();
    audio.setPaused?.(ui.paused);
    draw(dt);
  }
  let last = now();
  function frame(t) { tick((t - last) / 1000); last = t; requestFrame(frame); }

  refresh();
  requestFrame(frame);
  return {game, ui, renderer, audio, refresh, draw, tick, closeMenu, armSpell, beginRally, useMode, cancelMode, specializeTower,
    siteAt: p => siteAt(game, p)};
}
