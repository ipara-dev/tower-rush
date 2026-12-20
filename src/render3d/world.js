// The static battlefield: painted ground, animated river, forest, rocks, castle, sign, plots.
import * as THREE from 'three';
import {paintTerrain} from '../render/terrain.js';
import {mat, mesh, merge, at, seeded} from './kit.js';

// Distance test against a polyline extended `extend` px past both ends.
function nearPolyline(pts, x, y, r, extend) {
  const ext = [...pts];
  const push = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy); return [a[0] + dx / l * extend, a[1] + dy / l * extend]; };
  ext.unshift(push(pts[0], pts[1])); ext.push(push(pts.at(-1), pts.at(-2)));
  for (let i = 0; i < ext.length - 1; i++) {
    const [ax, ay] = ext[i], [bx, by] = ext[i + 1], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < r) return true;
  }
  return false;
}

export function buildWorld({scene, game, createCanvas}) {
  const level = game.level, {w: W, h: H} = level.size, T = level.terrain;
  const toWorld = (x, y) => new THREE.Vector3(x - W / 2, 0, y - H / 2);
  const uniforms = {uTime: {value: 0}};
  const animated = [];

  // ---- Ground: the 2D painter supplies road, water bed and grass detail as a texture ----
  const canvas = createCanvas(), scale = 2;
  canvas.width = W * scale; canvas.height = H * scale;
  const g = canvas.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const {forest, rocks} = paintTerrain(g, level, game.path, {scenery: false, vignette: false});
  const groundTex = new THREE.CanvasTexture(canvas);
  groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.anisotropy = 8;
  const ground = mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({map: groundTex, roughness: 1}), {rx: -Math.PI / 2, cast: false});
  scene.add(ground);

  // Surrounding land so the perspective camera never sees the edge of the world.
  const outerTex = (() => {
    const c = createCanvas(); c.width = c.height = 256;
    const o = c.getContext('2d'), r = seeded(99);
    o.fillStyle = '#4a633e'; o.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { o.fillStyle = ['#57704740', '#6c80432f', '#324f3640'][i % 3]; o.beginPath(); o.ellipse(r() * 256, r() * 256, 6 + r() * 26, 4 + r() * 14, 0, 0, 7); o.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 10); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const outer = mesh(new THREE.PlaneGeometry(W * 4, H * 4), new THREE.MeshStandardMaterial({map: outerTex, roughness: 1}), {rx: -Math.PI / 2, y: -.6, cast: false});
  scene.add(outer);
  // The road continues off-map at both ends.
  const roadMat = new THREE.MeshStandardMaterial({color: '#c3ad7b', roughness: 1});
  const [p0, p1] = level.path, [q0, q1] = level.path.slice(-2);
  for (const [a, b] of [[p1, p0], [q0, q1]]) {
    const dir = new THREE.Vector2(b[0] - a[0], b[1] - a[1]).normalize(), len = 400, start = toWorld(...b);
    const road = mesh(new THREE.PlaneGeometry(len, 49), roadMat, {rx: -Math.PI / 2, y: -.4, cast: false});
    road.rotation.z = -Math.atan2(dir.y, dir.x);
    road.position.set(start.x + dir.x * len / 2, -.4, start.z + dir.y * len / 2);
    scene.add(road);
  }

  // ---- River: a ribbon along the painted water with a flowing shader ----
  if (T.water) {
    const pts = T.water.map(([x, y]) => toWorld(x, y));
    const first = pts[0].clone().sub(pts[1]).normalize().multiplyScalar(300).add(pts[0]);
    const last = pts.at(-1).clone().sub(pts.at(-2)).normalize().multiplyScalar(400).add(pts.at(-1));
    const curve = new THREE.CatmullRomCurve3([first, ...pts, last]);
    const samples = 160, width = 40, positions = [], uvs = [], index = [];
    for (let i = 0; i <= samples; i++) {
      const t = i / samples, p = curve.getPoint(t), tan = curve.getTangent(t), side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      for (const s of [-1, 1]) { const v = p.clone().addScaledVector(side, s * width / 2); positions.push(v.x, .8, v.z); uvs.push(s < 0 ? 0 : 1, t * 40); }
      if (i < samples) { const a = i * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);
    const water = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `
        uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float edge = smoothstep(0., .22, vUv.x) * smoothstep(1., .78, vUv.x);
          vec2 p = vec2(vUv.x * 3., vUv.y - uTime * .9);
          float ripple = n(p * vec2(2., 1.4)) * .6 + n(p * 4.3 + 3.1) * .4;
          vec3 deep = vec3(.29,.47,.45), light = vec3(.55,.72,.68);
          vec3 col = mix(deep, light, ripple * .8 + (1. - edge) * .3);
          float sparkle = step(.86, n(p * 9. + uTime * .3)) * edge;
          col += sparkle * .35;
          col = mix(vec3(.80,.86,.78), col, smoothstep(.02, .16, edge)); // foam at the banks
          gl_FragColor = vec4(col, .92 * smoothstep(0., .06, edge + .02));
          #include <colorspace_fragment>
        }`,
    }));
    water.renderOrder = 1;
    scene.add(water);
  }

  // ---- Timber bridge ----
  if (T.bridge) {
    const b = new THREE.Group(), wood = mat('#91794c'), dark = mat('#584a31');
    for (let i = 0; i < 9; i++) b.add(mesh(new THREE.BoxGeometry(34, 2.4, 6.2), i % 2 ? mat('#a38b57') : wood, {y: 4 + Math.sin(i / 8 * Math.PI) * 4, z: -28 + i * 7}));
    for (const x of [-18, 18]) {
      b.add(mesh(new THREE.BoxGeometry(2.5, 2.5, 66), dark, {x, y: 12, rx: 0}));
      for (let i = 0; i < 4; i++) b.add(mesh(new THREE.BoxGeometry(3, 12, 3), dark, {x, y: 6, z: -27 + i * 18}));
    }
    const p = toWorld(T.bridge.x, T.bridge.y);
    b.position.copy(p); b.rotation.y = -T.bridge.angle;
    scene.add(b);
  }

  // ---- Forest: instanced low-poly pines that sway in the wind ----
  const rand = seeded(T.seed + 17);
  const trees = forest.map(([x, y, s]) => ({x, y, s}));
  // Extra trees around the map edge, outside the playfield.
  for (let i = 0; i < 520; i++) {
    const x = -260 + rand() * (W + 520), y = -240 + rand() * (H + 420);
    if (x > -10 && x < W + 10 && y > -10 && y < H + 10) continue;
    if (Math.abs(y - level.path[0][1]) < 60 && x < 0) continue;     // keep the entry road clear
    if (Math.abs(y - level.path.at(-1)[1]) < 70 && x > W - 60) continue;
    if (T.water && nearPolyline(T.water, x, y, 70, 400)) continue;     // and the river
    trees.push({x, y, s: 20 + rand() * 20});
  }
  const foliageGeo = merge([0, 1, 2].map(i => ({geometry: new THREE.ConeGeometry(.6 - i * .1, .95, 7), color: ['#2a4a37', '#335a40', '#3f6a46'][i], matrix: at(0, 1.05 + i * .45, 0)})));
  const trunkGeo = new THREE.CylinderGeometry(.08, .12, 1, 6).translate(0, .5, 0);
  const swayMat = new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: .9});
  swayMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 base = instanceMatrix * vec4(0., 0., 0., 1.);
      float sway = sin(uTime * 1.4 + base.x * .03 + base.z * .05) + .5 * sin(uTime * 2.3 + base.z * .07);
      transformed.x += sway * .035 * transformed.y * transformed.y;`);
  };
  const foliage = new THREE.InstancedMesh(foliageGeo, swayMat, trees.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat('#5a4a33'), trees.length);
  const tint = new THREE.Color();
  trees.forEach((t, i) => {
    const p = toWorld(t.x, t.y), s = t.s * 1.25;
    const m = at(p.x, 0, p.z, 0, rand() * 6.28, 0, s, s * (.9 + rand() * .3), s);
    foliage.setMatrixAt(i, m); trunks.setMatrixAt(i, m);
    foliage.setColorAt(i, tint.setHSL(.28 + rand() * .06, .25 + rand() * .15, .45 + rand() * .2));
  });
  for (const im of [foliage, trunks]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }

  // ---- Rocks, grass tufts, flowers and mushrooms ----
  const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat('#8a9078'), rocks.length * 2);
  let ri = 0;
  for (const [x, y] of rocks) {
    const p = toWorld(x, y);
    rockMesh.setMatrixAt(ri++, at(p.x, 2, p.z, rand(), rand() * 6, rand() * .4, 9 + rand() * 4, 5 + rand() * 3, 8 + rand() * 3));
    rockMesh.setMatrixAt(ri++, at(p.x + 8, 1, p.z + 4, rand(), rand() * 6, 0, 4, 3, 4));
  }
  rockMesh.castShadow = rockMesh.receiveShadow = true; scene.add(rockMesh);

  const tufts = [];
  for (let i = 0; i < 900 && tufts.length < 420; i++) {
    const x = rand() * W, y = rand() * H;
    if (game.path.distanceTo(x, y) > 40 && game.sites.every(s => Math.hypot(s[0] - x, s[1] - y) > 36)) tufts.push([x, y]);
  }
  const tuftGeo = merge([-.5, 0, .5].map(r => ({geometry: new THREE.ConeGeometry(.18, 1, 3), color: '#7d9a55', matrix: at(r * .4, .5, 0, 0, 0, r * .6)})));
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, swayMat, tufts.length);
  tufts.forEach(([x, y], i) => { const p = toWorld(x, y); tuftMesh.setMatrixAt(i, at(p.x, 0, p.z, 0, rand() * 6, 0, 7 + rand() * 5)); tuftMesh.setColorAt(i, tint.setHSL(.22 + rand() * .08, .35, .45 + rand() * .15)); });
  tuftMesh.receiveShadow = true; scene.add(tuftMesh);

  const flowerGeo = new THREE.IcosahedronGeometry(1.4, 0), flowerCount = 140;
  const flowers = new THREE.InstancedMesh(flowerGeo, mat('#ffffff', {roughness: .6}), flowerCount);
  for (let i = 0, n = 0; i < 600 && n < flowerCount; i++) {
    const x = rand() * W, y = rand() * H;
    if (game.path.distanceTo(x, y) < 38 || game.sites.some(s => Math.hypot(s[0] - x, s[1] - y) < 36)) continue;
    const p = toWorld(x, y);
    flowers.setMatrixAt(n, at(p.x, 1.5, p.z)); flowers.setColorAt(n, tint.set(['#f2d36b', '#e9a0c4', '#f4f1e6', '#b8a6f0'][n % 4])); n++;
  }
  scene.add(flowers);

  for (const [x, y] of T.mushrooms ?? []) {
    const p = toWorld(x, y), m = new THREE.Group();
    m.add(mesh(new THREE.CylinderGeometry(1.4, 1.8, 7, 6), mat('#d9cfae'), {y: 3.5}));
    m.add(mesh(new THREE.SphereGeometry(5, 8, 5, 0, 6.28, 0, 1.6), mat('#b8543f'), {y: 7}));
    for (let i = 0; i < 4; i++) m.add(mesh(new THREE.SphereGeometry(.8, 5, 4), mat('#f4ecd8'), {x: Math.cos(i * 1.7) * 3, y: 10.5, z: Math.sin(i * 1.7) * 3, s: [1, .4, 1]}));
    m.position.copy(p); scene.add(m);
  }

  // ---- Entry sign ----
  if (T.sign) {
    const s = new THREE.Group(), p = toWorld(T.sign.x, T.sign.y + 30);
    s.add(mesh(new THREE.BoxGeometry(3.5, 34, 3.5), mat('#6d5335'), {y: 17}));
    s.add(mesh(new THREE.BoxGeometry(34, 11, 2.5), mat('#ae8d54'), {y: 30}));
    s.add(mesh(new THREE.ConeGeometry(6.5, 6, 3), mat('#ae8d54'), {x: 19, y: 30, rz: -Math.PI / 2, s: [1, 1, .4]}));
    s.add(mesh(new THREE.BoxGeometry(16, 2, .6), mat('#503d2a'), {y: 30, z: 1.5}));
    s.add(mesh(new THREE.ConeGeometry(3, 4, 3), mat('#503d2a'), {x: 9, y: 30, z: 1.5, rz: -Math.PI / 2, s: [1, 1, .2]}));
    s.position.copy(p); scene.add(s);
  }

  // ---- Castle at the end of the road, gate facing the incoming enemies ----
  const castle = new THREE.Group(), flagGeo = new THREE.PlaneGeometry(26, 15, 12, 4);
  if (T.castle) {
    const stone = mat('#b5b79b'), stoneDark = mat('#8c937f'), roof = mat('#385850'), darkWood = mat('#263b32');
    castle.add(mesh(new THREE.BoxGeometry(70, 54, 84), stone, {y: 27}));
    for (let i = 0; i < 7; i++) for (const z of [-40, 40]) castle.add(mesh(new THREE.BoxGeometry(7, 8, 5), stone, {x: -30 + i * 10, y: 58, z}));
    for (let i = 0; i < 8; i++) for (const x of [-33, 33]) castle.add(mesh(new THREE.BoxGeometry(5, 8, 7), stone, {x, y: 58, z: -35 + i * 10}));
    for (const z of [-46, 46]) {
      castle.add(mesh(new THREE.CylinderGeometry(15, 17, 96, 10), stoneDark, {x: -30, y: 48, z}));
      castle.add(mesh(new THREE.ConeGeometry(20, 40, 10), roof, {x: -30, y: 116, z}));
      for (let i = 0; i < 3; i++) castle.add(mesh(new THREE.BoxGeometry(2, 9, 5), darkWood, {x: -45.5, y: 40 + i * 22, z}));
    }
    // Inner keep with its own tower
    castle.add(mesh(new THREE.CylinderGeometry(14, 16, 110, 10), stone, {x: 10, y: 55}));
    castle.add(mesh(new THREE.ConeGeometry(19, 44, 10), roof, {x: 10, y: 132}));
    // Gate
    castle.add(mesh(new THREE.BoxGeometry(4, 34, 30), darkWood, {x: -35.5, y: 17}));
    castle.add(mesh(new THREE.CylinderGeometry(15, 15, 4, 12, 1, false, 0, Math.PI), darkWood, {x: -35.5, y: 34, rz: Math.PI / 2, ry: 0}));
    for (let i = 0; i < 4; i++) castle.add(mesh(new THREE.BoxGeometry(1, 32, 1.4), mat('#5a5f58', {metalness: .6, roughness: .4}), {x: -37.8, y: 17, z: -10 + i * 6.6}));
    // Flag
    castle.add(mesh(new THREE.CylinderGeometry(.8, .8, 40, 5), mat('#d4df9d'), {x: 10, y: 172}));
    const flag = mesh(flagGeo, mat('#d2df8b', {side: THREE.DoubleSide, flatShading: false}), {x: 23, y: 184});
    castle.add(flag);
    const p = toWorld(T.castle.x, T.castle.y - 24);
    castle.position.copy(p); castle.position.x += 22;
    scene.add(castle);
    const base = flagGeo.attributes.position.array.slice();
    animated.push(time => {
      const a = flagGeo.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) { const u = (base[i] + 13) / 26; a[i + 2] = Math.sin(base[i] * .25 - time * 5) * 3 * u; a[i + 1] = base[i + 1] + Math.sin(base[i] * .2 - time * 4) * u * 1.2; }
      flagGeo.attributes.position.needsUpdate = true; flagGeo.computeVertexNormals();
    });
  }
  const gate = T.castle ? toWorld(T.castle.x - 60, level.path.at(-1)[1]) : toWorld(...level.path.at(-1));

  // ---- Build plots ----
  const plots = game.sites.map(([x, y]) => {
    const p = toWorld(x, y), grp = new THREE.Group();
    grp.add(mesh(new THREE.CylinderGeometry(27, 29, 4, 16), mat('#92967b'), {y: 1}));
    grp.add(mesh(new THREE.CylinderGeometry(21, 21, 4.4, 16), mat('#657551'), {y: 1.2}));
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; grp.add(mesh(new THREE.BoxGeometry(5, 2.2, 3), mat('#b5bc93'), {x: Math.cos(a) * 24, y: 3.6, z: Math.sin(a) * 24, ry: -a})); }
    const plusMat = new THREE.MeshStandardMaterial({color: '#c4ce9c', emissive: '#e0efaa', emissiveIntensity: .15, flatShading: true});
    const plus = new THREE.Group();
    plus.add(mesh(new THREE.BoxGeometry(12, 1.6, 3), plusMat)); plus.add(mesh(new THREE.BoxGeometry(3, 1.6, 12), plusMat));
    plus.position.y = 4;
    grp.add(plus);
    grp.position.copy(p);
    scene.add(grp);
    return {group: grp, plus, plusMat, hover: 0};
  });

  function update(time, view, occupied) {
    uniforms.uTime.value = time;
    for (const fn of animated) fn(time);
    plots.forEach((plot, i) => {
      plot.group.visible = !occupied(i);
      const target = view.hovered === i ? 1 : 0;
      plot.hover += (target - plot.hover) * .2;
      plot.group.position.y = plot.hover * 2;
      plot.plusMat.emissiveIntensity = .15 + plot.hover * 1.2 + Math.sin(time * 3 + i) * .05;
      plot.plus.rotation.y = plot.hover * Math.PI / 4;
    });
  }

  return {update, toWorld, gate, castle, ground};
}
