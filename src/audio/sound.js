// Procedural sound engine (Web Audio): every effect, the music and the ambience are synthesized,
// so there are no audio files to load. Sound is opt-in and remembered between visits.

const SFX_LIMITS = { // minimum gap between plays (s), so big waves don't turn into noise
  arrow: .05, arcane: .07, cannon: .1, frost: .08, hitArrow: .04, hitArcane: .06, explosion: .08, frostHit: .06,
  death: .05, bruteDeath: .08, coin: .05, leak: .2,
  clash: .07, soldierDeath: .12, heal: .25, lightning: .08, split: .15, crit: .08, sapper: .12, shieldBreak: .1, burn: .2, flap: .4,
};

export function createSound(win, storage) {
  const saved = key => storage?.getItem?.('towerRush.' + key);
  let enabled = saved('sound') === 'on', musicOn = saved('music') !== 'off';
  let ctx = null, master, sfxBus, musicBus, ambBus, noiseBuffer, music = null, ambience = null, paused = false;
  const last = new Map();

  function init() {
    if (ctx) return true;
    const AC = win?.AudioContext || win?.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch { return false; }
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = gainNode(.85); master.connect(comp); comp.connect(ctx.destination);
    sfxBus = gainNode(.9); sfxBus.connect(master);
    musicBus = gainNode(0); musicBus.connect(master);
    ambBus = gainNode(0); ambBus.connect(master);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    music = createMusic(); ambience = createAmbience();
    return true;
  }
  function gainNode(v) { const g = ctx.createGain(); g.gain.value = v; return g; }

  // ---- Building blocks ------------------------------------------------------
  // Envelope: quick attack, exponential decay.
  function env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  }
  function tone({type = 'sine', freq = 440, freqEnd, t = ctx.currentTime, dur = .2, gain = .2, attack = .005, detune = 0, dest = sfxBus, filter}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + dur);
    env(g, t, gain, attack, dur);
    let node = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = filter.type || 'lowpass'; f.frequency.value = filter.freq; f.Q.value = filter.Q ?? 1; o.connect(f); node = f; }
    node.connect(g); g.connect(dest);
    o.start(t); o.stop(t + attack + dur + .05);
    return o;
  }
  function noise({t = ctx.currentTime, dur = .2, gain = .2, attack = .002, type = 'lowpass', freq = 1000, freqEnd, Q = 1, dest = sfxBus}) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuffer; src.loop = true;
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = Q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + dur);
    env(g, t, gain, attack, dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + attack + dur + .05);
  }
  const notes = (list, step, fn) => list.forEach((n, i) => fn(n, ctx.currentTime + i * step));
  const vary = (f, amount = .06) => f * (1 + (Math.random() - .5) * amount);

  // ---- Sound effects --------------------------------------------------------------
  const SFX = {
    arrow() { noise({dur: .07, gain: .14, type: 'bandpass', freq: 2600, freqEnd: 900, Q: 2}); tone({type: 'triangle', freq: vary(440), freqEnd: 250, dur: .12, gain: .07}); },
    arcane() {
      const t = ctx.currentTime, f = vary(660);
      tone({freq: f, freqEnd: f * 2, dur: .22, gain: .08, t});
      tone({type: 'triangle', freq: f * 1.5, freqEnd: f * 3, dur: .18, gain: .04, t: t + .03, detune: 8});
    },
    cannon() { tone({freq: 120, freqEnd: 38, dur: .45, gain: .5}); noise({dur: .35, gain: .3, freq: 700, freqEnd: 120}); },
    frost() { notes([1568, 2349, 3136], .025, (f, t) => tone({freq: vary(f, .02), dur: .5, gain: .045, t})); noise({dur: .12, gain: .04, type: 'highpass', freq: 5000}); },
    hitArrow() { noise({dur: .04, gain: .08, type: 'highpass', freq: 2500}); tone({type: 'square', freq: vary(180), freqEnd: 90, dur: .04, gain: .03, filter: {freq: 900}}); },
    hitArcane() { tone({freq: vary(900), freqEnd: 220, dur: .18, gain: .07}); noise({dur: .1, gain: .03, type: 'bandpass', freq: 3000, Q: 4}); },
    explosion() { noise({dur: .7, gain: .45, freq: 1400, freqEnd: 90}); tone({freq: 80, freqEnd: 28, dur: .6, gain: .5}); },
    frostHit() { tone({type: 'triangle', freq: vary(2200), freqEnd: 3200, dur: .12, gain: .05}); noise({dur: .15, gain: .05, type: 'highpass', freq: 6000}); },
    death() { tone({type: 'square', freq: vary(420, .2), freqEnd: 140, dur: .16, gain: .05, filter: {freq: 1600}}); },
    bruteDeath() { tone({type: 'sawtooth', freq: vary(150), freqEnd: 50, dur: .4, gain: .12, filter: {freq: 700}}); noise({dur: .25, gain: .1, freq: 400}); },
    bossRoar() {
      const t = ctx.currentTime;
      tone({type: 'sawtooth', freq: 95, freqEnd: 55, dur: 1.3, gain: .2, attack: .15, t, filter: {freq: 600, Q: 3}});
      tone({type: 'sawtooth', freq: 142, freqEnd: 70, dur: 1.2, gain: .12, attack: .2, t, detune: 15, filter: {freq: 800}});
      noise({dur: 1.1, gain: .15, freq: 500, freqEnd: 200, attack: .2, t});
    },
    coin() { const t = ctx.currentTime; tone({freq: 1318, dur: .08, gain: .05, t}); tone({freq: 1976, dur: .2, gain: .05, t: t + .06}); },
    build() {
      const t = ctx.currentTime;
      tone({freq: 170, freqEnd: 70, dur: .25, gain: .3, t}); noise({dur: .12, gain: .15, type: 'bandpass', freq: 900, Q: 1.5, t});
      tone({type: 'triangle', freq: 784, dur: .35, gain: .06, t: t + .12}); tone({type: 'triangle', freq: 1175, dur: .4, gain: .05, t: t + .2});
    },
    upgrade() { notes([523, 659, 784, 1046, 1318], .06, (f, t) => tone({type: 'triangle', freq: f, dur: .3, gain: .07, t})); },
    sell() { notes([784, 659, 523, 392], .06, (f, t) => tone({type: 'triangle', freq: f, dur: .25, gain: .06, t})); notes([1318, 1760], .08, (f, t) => tone({freq: f, dur: .15, gain: .04, t: t + .25})); },
    waveStart() {
      const t = ctx.currentTime;
      for (const [f, d] of [[147, 0], [220, 4], [294, -3]]) tone({type: 'sawtooth', freq: f, dur: 1.1, gain: .07, attack: .25, t, detune: d, filter: {freq: 900, Q: 2}});
      tone({type: 'sawtooth', freq: 220, freqEnd: 294, dur: .6, gain: .05, attack: .1, t: t + .9, filter: {freq: 1100}});
    },
    waveClear() { notes([587, 740, 880, 1175], .09, (f, t) => tone({type: 'triangle', freq: f, dur: .7, gain: .06, t})); },
    leak() { const t = ctx.currentTime; tone({freq: 90, freqEnd: 40, dur: .35, gain: .4, t}); tone({type: 'sawtooth', freq: 233, dur: .4, gain: .05, t, filter: {freq: 900}}); tone({type: 'sawtooth', freq: 247, dur: .4, gain: .05, t, filter: {freq: 900}}); },
    victory() {
      const seq = [[392, 0, .2], [523, .2, .2], [659, .4, .2], [784, .6, .5], [659, .95, .15], [784, 1.1, 1.2]];
      const t = ctx.currentTime;
      for (const [f, at, d] of seq) { tone({type: 'sawtooth', freq: f, dur: d, gain: .06, t: t + at, filter: {freq: 2200}}); tone({type: 'triangle', freq: f * 2, dur: d, gain: .03, t: t + at}); }
      for (const f of [196, 262, 330]) tone({type: 'sawtooth', freq: f, dur: 1.6, gain: .04, attack: .3, t: t + 1.1, filter: {freq: 1200}});
    },
    defeat() { notes([440, 415, 349, 294], .35, (f, t) => tone({type: 'sawtooth', freq: f, dur: .6, gain: .06, attack: .05, t, filter: {freq: 900}})); },
    lightning() {
      const t = ctx.currentTime;
      noise({dur: .25, gain: .22, type: 'highpass', freq: 3500, t}); noise({dur: .35, gain: .14, type: 'bandpass', freq: 1200, Q: 6, t: t + .02});
      for (let i = 0; i < 4; i++) tone({type: 'sawtooth', freq: vary(90 + i * 37, .3), dur: .05, gain: .05, t: t + i * .03, filter: {freq: 2400}});
    },
    freeze() {
      const t = ctx.currentTime;
      notes([2637, 3136, 3520, 4186, 3520], .035, (f, tt) => tone({freq: f, dur: .7, gain: .035, t: tt}));
      noise({dur: .9, gain: .12, type: 'highpass', freq: 4000, freqEnd: 9000, t}); tone({freq: 120, freqEnd: 60, dur: .5, gain: .2, t});
    },
    clash() { tone({type: 'square', freq: vary(1800, .2), freqEnd: 1200, dur: .06, gain: .03, filter: {type: 'bandpass', freq: 3000, Q: 6}}); noise({dur: .05, gain: .06, type: 'highpass', freq: 4000}); },
    soldierDeath() { tone({type: 'triangle', freq: vary(330), freqEnd: 160, dur: .3, gain: .06}); noise({dur: .15, gain: .06, freq: 500}); },
    heal() { notes([880, 1109, 1319], .05, (f, t) => tone({freq: f, dur: .35, gain: .03, t})); },
    split() { noise({dur: .25, gain: .12, type: 'bandpass', freq: 600, Q: 3}); tone({type: 'square', freq: 220, freqEnd: 90, dur: .2, gain: .03, filter: {freq: 900}}); },
    crit() { tone({type: 'triangle', freq: 1568, freqEnd: 2093, dur: .12, gain: .06}); noise({dur: .06, gain: .08, type: 'highpass', freq: 3000}); },
    sapper() { noise({dur: .4, gain: .3, freq: 1600, freqEnd: 120}); tone({freq: 110, freqEnd: 40, dur: .35, gain: .3}); },
    shieldBreak() { notes([1400, 900, 600], .03, (f, t) => tone({type: 'square', freq: f, dur: .12, gain: .03, t, filter: {freq: 3000}})); noise({dur: .3, gain: .12, type: 'highpass', freq: 2500}); },
    enrage() {
      const t = ctx.currentTime;
      tone({type: 'sawtooth', freq: 70, freqEnd: 140, dur: 1, gain: .22, attack: .1, t, filter: {freq: 700, Q: 4}});
      tone({type: 'sawtooth', freq: 105, freqEnd: 210, dur: .9, gain: .12, attack: .1, t, detune: 20, filter: {freq: 900}});
      noise({dur: 1, gain: .14, freq: 400, freqEnd: 900, attack: .1, t});
    },
    meteorFall() { noise({dur: 1.1, gain: .14, type: 'bandpass', freq: 400, freqEnd: 1800, Q: 2, attack: .3}); tone({type: 'sawtooth', freq: 300, freqEnd: 120, dur: 1, gain: .03, attack: .3, filter: {freq: 600}}); },
    meteor() { noise({dur: 1, gain: .5, freq: 1800, freqEnd: 60}); tone({freq: 70, freqEnd: 24, dur: .9, gain: .6}); },
    horn() {
      const t = ctx.currentTime;
      for (const [f, at, d] of [[294, 0, .25], [392, .22, .5]]) { tone({type: 'sawtooth', freq: f, dur: d, gain: .07, attack: .04, t: t + at, filter: {freq: 1400}}); tone({type: 'sawtooth', freq: f * 1.005, dur: d, gain: .04, attack: .04, t: t + at, filter: {freq: 1200}}); }
    },
    spellReady() { notes([1046, 1568], .07, (f, t) => tone({type: 'triangle', freq: f, dur: .25, gain: .04, t})); },
    rally() { tone({type: 'triangle', freq: 523, dur: .12, gain: .05}); tone({type: 'triangle', freq: 784, dur: .2, gain: .05, t: ctx.currentTime + .09}); },
    specialize() {
      const t = ctx.currentTime;
      for (const [f, at] of [[523, 0], [659, .1], [784, .2], [1046, .3], [1318, .42]]) { tone({type: 'sawtooth', freq: f, dur: .4, gain: .04, t: t + at, filter: {freq: 2600}}); tone({freq: f * 2, dur: .5, gain: .025, t: t + at}); }
      noise({dur: .8, gain: .05, type: 'highpass', freq: 6000, t: t + .3});
    },
    burn() { noise({dur: .5, gain: .08, type: 'bandpass', freq: 900, Q: .7, attack: .05}); },
    flap() { notes([0, 1, 2], .07, (_, t) => noise({dur: .05, gain: .05, type: 'bandpass', freq: 700, Q: 2, t})); },
    click() { tone({type: 'triangle', freq: 1200, freqEnd: 800, dur: .04, gain: .04}); },
    error() { const t = ctx.currentTime; tone({type: 'square', freq: 160, dur: .08, gain: .04, t, filter: {freq: 800}}); tone({type: 'square', freq: 120, dur: .12, gain: .04, t: t + .1, filter: {freq: 800}}); },
  };

  function play(name) {
    if (!enabled || !ctx || !SFX[name]) return;
    const now = ctx.currentTime, gap = SFX_LIMITS[name] ?? .03;
    if (now - (last.get(name) ?? -1) < gap) return;
    last.set(name, now);
    try { SFX[name](); } catch { /* never let audio break the game */ }
  }

  // ---- Music: a small generative score in D minor ----------------------------------------
  function createMusic() {
    const bpm = 84, sixteenth = 60 / bpm / 4;
    const midi = n => 440 * 2 ** ((n - 69) / 12);
    // Chords as MIDI notes: Dm, Bb, F, C, Dm, Gm, Bb, A
    const progression = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55], [50, 53, 57], [43, 46, 50], [46, 50, 53], [45, 49, 52]];
    let step = 0, nextTime = 0, timer = null, intensity = 0, targetIntensity = 0;
    const pattern = [0, 1, 2, 1, 2, 0, 1, 2]; // arpeggio shape over chord tones

    function schedule(t) {
      const bar = Math.floor(step / 16) % progression.length, beat = step % 16, chord = progression[bar];
      if (beat === 0) for (const n of chord) for (const d of [-7, 7]) // warm pad
        tone({type: 'sawtooth', freq: midi(n), dur: sixteenth * 16, attack: .6, gain: .022, t, detune: d, dest: musicBus, filter: {freq: 700 + intensity * 500}});
      if (beat % 2 === 0 && (intensity > .5 || beat % 4 === 0 || Math.random() < .3)) { // plucked arpeggio
        const n = chord[pattern[(beat / 2) % pattern.length]] + 12 + (beat === 14 && Math.random() < .5 ? 12 : 0);
        tone({type: 'triangle', freq: midi(n), dur: sixteenth * 3, gain: .05, t, dest: musicBus});
      }
      if (intensity > .5) { // battle layer: drums and bass
        if (beat === 0 || beat === 8 || beat === 11) tone({freq: 120, freqEnd: 42, dur: .3, gain: .32, t, dest: musicBus});
        if (beat === 4 || beat === 12) noise({t, dur: .16, gain: .07, type: 'bandpass', freq: 1800, Q: .8, dest: musicBus});
        if (beat % 2 === 1) noise({t, dur: .03, gain: .025, type: 'highpass', freq: 7000, dest: musicBus});
        if (beat % 4 === 0) tone({type: 'sawtooth', freq: midi(chord[0] - 12), dur: sixteenth * 3.5, gain: .06, t, dest: musicBus, filter: {freq: 400, Q: 2}});
      }
      step++;
    }
    function loop() {
      intensity += (targetIntensity - intensity) * .2;
      while (nextTime < ctx.currentTime + .15) { schedule(nextTime); nextTime += sixteenth; }
    }
    return {
      start() { if (timer) return; nextTime = ctx.currentTime + .1; step = 0; timer = setInterval(loop, 30); musicBus.gain.setTargetAtTime(paused ? .15 : .4, ctx.currentTime, .8); },
      stop() { if (!timer) return; clearInterval(timer); timer = null; musicBus.gain.setTargetAtTime(0, ctx.currentTime, .3); },
      setIntensity(v) { targetIntensity = v; },
    };
  }

  // ---- Ambience: wind and birdsong --------------------------------------------------------
  function createAmbience() {
    let timer = null, wind = null, calm = true;
    function bird() {
      if (!calm) return;
      const t = ctx.currentTime, base = 2400 + Math.random() * 1600, chirps = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < chirps; i++) tone({freq: base, freqEnd: base * (1.2 + Math.random() * .4), dur: .06, gain: .025, t: t + i * .11, dest: ambBus});
    }
    return {
      start() {
        if (timer) return;
        wind = ctx.createBufferSource(); wind.buffer = noiseBuffer; wind.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
        const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
        lfo.frequency.value = .08; lfoGain.gain.value = 250; lfo.connect(lfoGain); lfoGain.connect(f.frequency);
        const g = gainNode(.08); wind.connect(f); f.connect(g); g.connect(ambBus);
        wind.start(); lfo.start(); wind._lfo = lfo;
        timer = setInterval(() => { if (Math.random() < .35) bird(); }, 2500);
        ambBus.gain.setTargetAtTime(.5, ctx.currentTime, 1);
      },
      stop() { if (!timer) return; clearInterval(timer); timer = null; wind.stop(); wind._lfo.stop(); ambBus.gain.setTargetAtTime(0, ctx.currentTime, .3); },
      setCalm(v) { calm = v; },
    };
  }

  function syncBackground() {
    if (!ctx) return;
    if (enabled && musicOn) music.start(); else music.stop();
    if (enabled) ambience.start(); else ambience.stop();
  }

  return {
    play,
    get enabled() { return enabled; },
    get musicOn() { return musicOn; },
    setEnabled(v) {
      enabled = v; storage?.setItem?.('towerRush.sound', v ? 'on' : 'off');
      if (v && init()) ctx.resume?.();
      syncBackground();
    },
    setMusic(v) { musicOn = v; storage?.setItem?.('towerRush.music', v ? 'on' : 'off'); syncBackground(); },
    // Browsers only allow audio after a user gesture; call this from click handlers.
    unlock() { if (enabled && init()) { ctx.resume?.(); syncBackground(); } },
    setIntensity(v) { music?.setIntensity(v); ambience?.setCalm(v < .5); },
    setPaused(v) {
      if (v === paused) return; paused = v;
      if (ctx && musicBus && enabled && musicOn) musicBus.gain.setTargetAtTime(v ? .15 : .4, ctx.currentTime, .3);
    },
  };
}

// Map simulation events to sounds.
export function attachSound(game, sound) {
  const shotSfx = ['arrow', 'arcane', 'cannon', 'frost'], hitSfx = ['hitArrow', 'hitArcane', 'explosion', 'frostHit'];
  game.on('shot', ({tower}) => sound.play(shotSfx[tower.type] ?? 'arrow'));
  game.on('impact', ({shot, hit, splash}) => {
    if (hit || splash) sound.play(hitSfx[shot.type] ?? 'hitArrow');
    if (shot.crit) sound.play('crit');
    if (splash && shot.spec === 'fire') sound.play('burn');
  });
  game.on('chain', () => sound.play('lightning'));
  game.on('pulse', () => sound.play('freeze'));
  game.on('heal', ({targets}) => { if (targets.length) sound.play('heal'); });
  game.on('shieldBroken', () => sound.play('shieldBreak'));
  game.on('enraged', () => sound.play('enrage'));
  game.on('soldierHit', () => sound.play('clash'));
  game.on('soldierDied', () => sound.play('soldierDeath'));
  game.on('enemyAttack', ({splash}) => sound.play(splash ? 'sapper' : 'clash'));
  game.on('spawned', ({enemy, parent}) => { if (parent && enemy.kind === 'spider') sound.play('split'); if (enemy.kind === 'bat') sound.play('flap'); });
  game.on('spellCast', ({id}) => sound.play(id === 'meteor' ? 'meteorFall' : 'horn'));
  game.on('meteorImpact', () => sound.play('meteor'));
  game.on('spellReady', () => sound.play('spellReady'));
  game.on('specialized', () => sound.play('specialize'));
  game.on('rally', () => sound.play('rally'));
  game.on('killed', ({enemy}) => { sound.play(enemy.kind === 'brute' || enemy.kind === 'boss' ? 'bruteDeath' : 'death'); sound.play('coin'); });
  game.on('spawned', ({enemy}) => { if (enemy.kind === 'boss') sound.play('bossRoar'); });
  game.on('leak', () => sound.play('leak'));
  game.on('waveStarted', () => { sound.play('waveStart'); sound.setIntensity(1); });
  game.on('waveCleared', () => { sound.play('waveClear'); sound.setIntensity(0); });
  game.on('victory', () => { sound.play('victory'); sound.setIntensity(0); });
  game.on('defeat', () => { sound.play('defeat'); sound.setIntensity(0); });
  game.on('reset', () => sound.setIntensity(0));
}
