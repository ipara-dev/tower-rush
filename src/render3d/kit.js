// Shared helpers for the 3D view: materials, geometry merging, canvas text, easing.
import * as THREE from 'three';

const matCache = new Map();
// Cached flat-shaded standard material, keyed by its options.
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({color, flatShading: true, roughness: .85, metalness: 0, ...opts}));
  return matCache.get(key);
}
export const glow = (color, intensity = 2, opts = {}) => mat(color, {emissive: color, emissiveIntensity: intensity, roughness: .4, ...opts});

// A mesh that casts and receives shadows.
export function mesh(geometry, material, {x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, cast = true, receive = true} = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

// Merge geometries (each optionally tinted with a vertex colour) into one non-indexed geometry.
export function merge(parts) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const {geometry, color = '#ffffff', matrix} of parts) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    g.computeVertexNormals();
    c.set(color);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
export const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// Seeded random for scenery placement.
export function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// Text rendered to a canvas texture, cached by content.
const textCache = new Map();
export function textTexture(text, {color = '#f0eee0', bg = null, font = '700 34px "DM Sans", sans-serif', pad = 14, stroke = '#10160f'} = {}) {
  const key = [text, color, bg, font].join('|');
  if (textCache.has(key)) return textCache.get(key);
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + pad * 2, h = 56;
  c.width = w; c.height = h;
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, h, 12); g.fill(); }
  else { g.lineWidth = 7; g.strokeStyle = stroke; g.strokeText(text, w / 2, h / 2 + 2); }
  g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.aspect = w / h;
  if (textCache.size > 200) textCache.clear();
  textCache.set(key, tex);
  return tex;
}

export const ease = {
  outBack: t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; },
  outCubic: t => 1 - (1 - t) ** 3,
  inCubic: t => t * t * t,
};
export const clamp01 = v => Math.max(0, Math.min(1, v));
export function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; }
