import {createApp} from './ui/app.js';
import {LEVELS} from './data/levels/index.js';

const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const wants3d = (new URLSearchParams(location.search).get('view') ?? storage?.getItem('towerRush.view') ?? '3d') !== '2d';

// The 3D view loads on demand; if WebGL or the module is unavailable we fall back to 2D.
let createRenderer;
if (wants3d) {
  try {
    const mod = await import('./render3d/renderer3d.js');
    if (mod.supportsWebGL(document)) createRenderer = mod.createRenderer3D;
  } catch (err) { console.warn('3D view unavailable, using 2D:', err); }
}

const app = createApp({
  document, window, storage,
  level: LEVELS[0],
  difficulty: new URLSearchParams(location.search).get('difficulty') ?? storage?.getItem('towerRush.difficulty') ?? 'soldier',
  now: () => performance.now(),
  requestFrame: fn => requestAnimationFrame(fn),
  pixelRatio: Math.min(2, window.devicePixelRatio || 1),
  ...(createRenderer && {createRenderer}),
});
// Handy for debugging in the browser console.
window.towerRush = app;
