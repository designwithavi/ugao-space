// UGAO SPACE — plants, planters, soil and stand built in the browser with three.js.
// Conventions (same as the Unity rig):
//   foliage  : base at y = 0; mature height ≈ 1. Call f.userData.setAge(a) (0..1) to grow it:
//              shoots are "born" one by one, unfold from their base and push new leaves.
//              setAge returns { height, radius } of what is visible, in the foliage's own units.
//              Every shoot is a Group with userData.shoot = true, for the sway physics in app.js.
//   planter  : diameter 1, height 1, base at y = 0  → scaled (d, ph, d)
//   stand    : diameter 1, height 1                 → scaled (d·1.15, 0.25 m, d·1.15)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- helpers ----------
function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------- leaf textures: colour + bump (veins as grooves). Base at the bottom, tip at the top ----------
function leafPath(ctx, w, h, shape) {
  const cx = w / 2;
  ctx.beginPath();
  if (shape === 'heart') {
    ctx.moveTo(cx, h * 0.9);
    ctx.bezierCurveTo(cx - w * 0.2, h * 1.0, cx - w * 0.52, h * 0.82, cx - w * 0.47, h * 0.55);
    ctx.bezierCurveTo(cx - w * 0.42, h * 0.3, cx - w * 0.12, h * 0.1, cx, h * 0.02);
    ctx.bezierCurveTo(cx + w * 0.12, h * 0.1, cx + w * 0.42, h * 0.3, cx + w * 0.47, h * 0.55);
    ctx.bezierCurveTo(cx + w * 0.52, h * 0.82, cx + w * 0.2, h * 1.0, cx, h * 0.9);
  } else if (shape === 'sword') {
    ctx.moveTo(cx - w * 0.36, h);
    ctx.bezierCurveTo(cx - w * 0.5, h * 0.5, cx - w * 0.3, h * 0.12, cx, 0);
    ctx.bezierCurveTo(cx + w * 0.3, h * 0.12, cx + w * 0.5, h * 0.5, cx + w * 0.36, h);
  } else if (shape === 'oval') {
    ctx.moveTo(cx, h);
    ctx.bezierCurveTo(cx - w * 0.55, h * 0.8, cx - w * 0.5, h * 0.2, cx, 0);
    ctx.bezierCurveTo(cx + w * 0.5, h * 0.2, cx + w * 0.55, h * 0.8, cx, h);
  } else if (shape === 'lance') {
    ctx.moveTo(cx, h);
    ctx.bezierCurveTo(cx - w * 0.5, h * 0.75, cx - w * 0.3, h * 0.2, cx, 0);
    ctx.bezierCurveTo(cx + w * 0.3, h * 0.2, cx + w * 0.5, h * 0.75, cx, h);
  } else if (shape === 'violin') {    // fiddle leaf: broad, rounded top, pinched waist, narrow base
    ctx.moveTo(cx, h);
    ctx.bezierCurveTo(cx - w * 0.2, h * 0.95, cx - w * 0.3, h * 0.72, cx - w * 0.38, h * 0.55);
    ctx.bezierCurveTo(cx - w * 0.52, h * 0.3, cx - w * 0.45, h * 0.04, cx, h * 0.02);
    ctx.bezierCurveTo(cx + w * 0.45, h * 0.04, cx + w * 0.52, h * 0.3, cx + w * 0.38, h * 0.55);
    ctx.bezierCurveTo(cx + w * 0.3, h * 0.72, cx + w * 0.2, h * 0.95, cx, h);
  } else if (shape === 'paddle') {   // Bird of Paradise: long oval blade, blunt tip
    ctx.moveTo(cx, h);
    ctx.bezierCurveTo(cx - w * 0.3, h * 0.97, cx - w * 0.5, h * 0.72, cx - w * 0.48, h * 0.42);
    ctx.bezierCurveTo(cx - w * 0.46, h * 0.14, cx - w * 0.16, h * 0.01, cx, 0);
    ctx.bezierCurveTo(cx + w * 0.16, h * 0.01, cx + w * 0.46, h * 0.14, cx + w * 0.48, h * 0.42);
    ctx.bezierCurveTo(cx + w * 0.5, h * 0.72, cx + w * 0.3, h * 0.97, cx, h);
  } else if (shape === 'monstera') {  // broad heart, deep sinus at the stalk
    ctx.moveTo(cx, h * 0.86);
    ctx.bezierCurveTo(cx - w * 0.12, h * 1.0, cx - w * 0.5, h * 0.95, cx - w * 0.49, h * 0.6);
    ctx.bezierCurveTo(cx - w * 0.48, h * 0.3, cx - w * 0.22, h * 0.04, cx, h * 0.01);
    ctx.bezierCurveTo(cx + w * 0.22, h * 0.04, cx + w * 0.48, h * 0.3, cx + w * 0.49, h * 0.6);
    ctx.bezierCurveTo(cx + w * 0.5, h * 0.95, cx + w * 0.12, h * 1.0, cx, h * 0.86);
  } else { // round
    ctx.moveTo(cx, h * 0.97);
    ctx.bezierCurveTo(cx - w * 0.6, h * 0.95, cx - w * 0.56, h * 0.05, cx, h * 0.02);
    ctx.bezierCurveTo(cx + w * 0.56, h * 0.05, cx + w * 0.6, h * 0.95, cx, h * 0.97);
  }
  ctx.closePath();
}

const LOOKS = {
  monstera:      { shape: 'monstera', base: '#3f7d2e', tip: '#326a25', edge: '#21481a', vein: 'rgba(150,190,100,.42)', veins: 8 },
  monsteraYoung: { shape: 'heart', base: '#4c8f35', tip: '#3d7a2b', edge: '#2b6322', vein: 'rgba(190,225,140,.45)', veins: 6 },
  strelitzia:    { shape: 'paddle', base: '#5c9a3e', tip: '#4a8533', edge: '#2d5c20', vein: null, veins: 0 },
  peace:         { shape: 'lance', base: '#2f6a2a', tip: '#24561f', edge: '#1a4216', vein: 'rgba(120,170,90,.45)', veins: 8 },
  spathe:        { shape: 'lance', base: '#f2f5ea', tip: '#fbfcf6', edge: '#d8e2c6', vein: 'rgba(200,210,180,.6)', veins: 5 },
  anthLeaf:      { shape: 'heart', base: '#2d5d24', tip: '#24501d', edge: '#183c14', vein: 'rgba(140,180,100,.45)', veins: 6 },
  anthSpathe:    { shape: 'heart', base: '#c8172b', tip: '#b01224', edge: '#860c18', vein: 'rgba(250,140,140,.4)', veins: 7 },
  orchidLeaf:    { shape: 'oval', base: '#43733a', tip: '#3a6531', edge: '#2b5024', vein: null, veins: 0 },
  orchidPetal:   { shape: 'round', base: '#f3d9ec', tip: '#fdf7fb', edge: '#e7bfd9', vein: 'rgba(214,120,180,.35)', veins: 5 },
  hibPetal:      { shape: 'round', base: '#7d0a18', tip: '#e3283c', edge: '#c81c30', vein: 'rgba(255,150,150,.35)', veins: 6 },
  hibLeaf:       { shape: 'oval', base: '#2f6b25', tip: '#285c20', edge: '#1d4a18', vein: 'rgba(130,180,100,.4)', veins: 5 },
  rubber:        { shape: 'oval', base: '#24432a', tip: '#1d3822', edge: '#3d2a24', vein: 'rgba(190,80,70,.55)', veins: 0 },
  fiddle:        { shape: 'violin', base: '#3e7c2d', tip: '#336b26', edge: '#24521c', vein: 'rgba(190,220,140,.55)', veins: 7 },
  olive:         { shape: 'lance', base: '#7a8f69', tip: '#6c8160', edge: '#5a6d50', vein: 'rgba(200,210,180,.5)', veins: 0 },
  pothos:        { shape: 'heart', base: '#5c9a39', tip: '#3c7a2a', edge: '#2e6421', vein: 'rgba(235,225,130,.55)', veins: 6 },
  snake:         { shape: 'sword', base: '#4f7a3c', tip: '#3b6430', edge: '#d9c94a', vein: null, veins: 0 },
  zz:            { shape: 'oval',  base: '#3a7b2b', tip: '#1d4a18', edge: '#163d13', vein: 'rgba(120,170,90,.35)', veins: 6 },
  areca:         { shape: 'lance', base: '#8fb84f', tip: '#5f8c33', edge: '#4e7a2a', vein: 'rgba(210,230,150,.5)', veins: 0 },
  calathea:      { shape: 'round', base: '#86ad66', tip: '#5d8b45', edge: '#4c7838', vein: null, veins: 0 },
};

function drawLeaf(kind, ctx, W, H, bump) {
  const L = LOOKS[kind], cx = W / 2, r = rng(kind.length * 31);
  leafPath(ctx, W, H, L.shape);
  if (bump) { ctx.fillStyle = '#c8c8c8'; ctx.fill(); }
  else {
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, L.base); g.addColorStop(1, L.tip);
    ctx.fillStyle = g; ctx.fill();
  }
  ctx.save(); ctx.clip();
  if (!bump) { // soft mottling so the surface is not flat colour
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(${r() < 0.5 ? '255,255,220' : '0,30,0'},${0.03 + r() * 0.04})`;
      ctx.beginPath(); ctx.ellipse(r() * W, r() * H, 6 + r() * 26, 4 + r() * 18, r() * 3, 0, 7); ctx.fill();
    }
  }
  if (kind === 'snake') {   // 'Laurentii': dark wavy cross-bands, grey-green between, wide golden margins
    for (let y = 6; y < H; y += 16 + r() * 22) {
      const dark = r() < 0.62, amp = 4 + r() * 9, step = 14 + r() * 10, ph = r() * 9;
      ctx.strokeStyle = bump ? `rgba(${dark ? 100 : 230},${dark ? 100 : 230},${dark ? 100 : 230},.5)` : dark ? `rgba(24,48,22,${0.45 + r() * 0.3})` : `rgba(170,190,150,${0.25 + r() * 0.2})`;
      ctx.lineWidth = dark ? 4 + r() * 8 : 6 + r() * 10; ctx.lineCap = 'round'; ctx.beginPath();
      for (let x = -10; x <= W + 10; x += step) ctx.lineTo(x, y + Math.sin(x / step * 2.1 + ph) * amp + (x - cx) * (x - cx) / W * 0.06);
      ctx.stroke();
    }
    if (!bump) {
      leafPath(ctx, W, H, 'sword');
      const g = ctx.createLinearGradient(0, H, 0, 0); g.addColorStop(0, '#c9bb3f'); g.addColorStop(0.5, '#e2d364'); g.addColorStop(1, '#d6c650');
      ctx.strokeStyle = g; ctx.lineWidth = 64; ctx.stroke();
      ctx.strokeStyle = 'rgba(60,80,30,.5)'; ctx.lineWidth = 70; ctx.globalCompositeOperation = 'destination-over'; ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
    }
  } else if (kind === 'calathea') {
    for (let i = 1; i < 13; i++) {
      const y = H * (0.05 + i * 0.072);
      ctx.strokeStyle = bump ? 'rgba(80,80,80,.7)' : 'rgba(228,238,214,.85)'; ctx.lineWidth = bump ? 6 : 10;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + s * W * 0.3, y - 34, cx + s * W * 0.6, y - 84); ctx.stroke(); }
    }
  } else if (kind === 'strelitzia') {   // dense parallel veins running out from the midrib
    for (let y = H * 0.97; y > H * 0.03; y -= 7) {
      ctx.strokeStyle = bump ? 'rgba(90,90,90,.35)' : `rgba(${r() < 0.5 ? '200,230,150' : '20,50,15'},${0.08 + r() * 0.08})`; ctx.lineWidth = bump ? 2 : 1.5 + r() * 2;
      for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + sg * W * 0.25, y - 40, cx + sg * W * 0.55, y - 70); ctx.stroke(); }
    }
    ctx.strokeStyle = bump ? 'rgba(235,235,235,.9)' : '#c9d98f'; ctx.lineCap = 'round';
    ctx.lineWidth = bump ? 22 : 16; ctx.beginPath(); ctx.moveTo(cx, H); ctx.lineTo(cx, H * 0.05); ctx.stroke();
  } else if (kind === 'pothos' && !bump) {
    for (let i = 0; i < 30; i++) {
      ctx.strokeStyle = `rgba(238,222,120,${0.25 + r() * 0.35})`; ctx.lineWidth = 3 + r() * 9; ctx.lineCap = 'round';
      ctx.beginPath(); const x = r() * W, y = r() * H; ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 120, y - 50 - r() * 90); ctx.stroke();
    }
  }
  // midrib and side veins (grooves in the bump map)
  if (L.vein || bump) {
    ctx.strokeStyle = bump ? 'rgba(40,40,40,.9)' : L.vein || 'rgba(0,0,0,0)'; ctx.lineWidth = bump ? 12 : 8;
    ctx.beginPath(); ctx.moveTo(cx, H); ctx.lineTo(cx, H * 0.04); ctx.stroke();
    ctx.lineWidth = bump ? 5 : 3;
    const n = L.veins || 0;
    for (let i = 1; i <= n; i++) {
      const y = H * (0.08 + i * (0.86 / (n + 1)));
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + s * W * 0.2, y - 30, cx + s * W * 0.46, y - 90); ctx.stroke(); }
    }
  }
  ctx.restore();
  if (!bump) { // darker rim
    leafPath(ctx, W, H, L.shape);
    ctx.strokeStyle = kind === 'snake' ? 'rgba(0,0,0,0)' : L.edge; ctx.lineWidth = 6; ctx.globalAlpha = 0.6; ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (kind === 'monstera' || kind === 'strelitzia') { // monstera: deep splits + holes; strelitzia: a few wind tears
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
    const cut = (s, y, x0, dy, w0, w1) => {   // a tapered slit from x0 (inside) out past the edge, rising by dy
      const x1 = cx + s * W * 0.62, xm = cx + s * (x0 + (W * 0.62 - x0) * 0.5);
      ctx.beginPath(); ctx.moveTo(cx + s * x0, y - w0);
      ctx.quadraticCurveTo(xm, y - dy * 0.45 - w1 * 0.6, x1, y - dy - w1);
      ctx.lineTo(x1, y - dy + w1); ctx.quadraticCurveTo(xm, y - dy * 0.45 + w1 * 0.6, cx + s * x0, y + w0); ctx.fill();
    };
    if (kind === 'monstera') {
      for (let i = 0; i < 7; i++) for (const sg of [-1, 1]) {
        const y = H * (0.2 + i * 0.095) + (r() - 0.5) * 16;
        cut(sg, y, W * (0.17 + r() * 0.08), H * (0.1 + i * 0.012), 3, 9 + r() * 12);
        if (i > 0 && i < 6 && r() < 0.8) { ctx.beginPath(); ctx.ellipse(cx + sg * W * (0.085 + r() * 0.03), y + H * 0.045, 7 + r() * 4, 18 + r() * 10, sg * 0.7, 0, 7); ctx.fill(); }
      }
    } else {
      for (let i = 0; i < 6; i++) { const sg = r() < 0.5 ? -1 : 1; cut(sg, H * (0.15 + r() * 0.75), W * (0.05 + r() * 0.3), 55, 1, 2 + r() * 2); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

const leafMats = new Map();
function baseLeafMaterial(kind) {
  if (!leafMats.has(kind)) {
    const W = 512, H = 1024;
    const map = canvasTex(W, H, (c, w, h) => drawLeaf(kind, c, w, h, false));
    const bump = canvasTex(W, H, (c, w, h) => { c.fillStyle = '#c8c8c8'; c.fillRect(0, 0, w, h); drawLeaf(kind, c, w, h, true); }, false);
    const glossy = { zz: 0.8, monstera: 0.55, monsteraYoung: 0.5, snake: 0.35, pothos: 0.35, strelitzia: 0.3, peace: 0.6, anthLeaf: 0.6, anthSpathe: 1, orchidLeaf: 0.7, rubber: 0.9, fiddle: 0.6, hibLeaf: 0.5 }[kind] || 0.1;
    leafMats.set(kind, new THREE.MeshPhysicalMaterial({
      map, bumpMap: bump, bumpScale: 1.2, alphaTest: 0.5, side: THREE.DoubleSide,
      roughness: kind === 'zz' ? 0.32 : kind === 'calathea' ? 0.7 : 0.55, metalness: 0,
      clearcoat: glossy, clearcoatRoughness: 0.35,
      sheen: kind === 'calathea' ? 0.6 : kind === 'olive' ? 0.45 : 0, sheenColor: new THREE.Color(kind === 'olive' ? 0xc9d4bd : 0xe6f2dd), sheenRoughness: 0.6,
    }));
  }
  return leafMats.get(kind);
}
/** A slightly different shade per shoot, so a plant is not one flat green. */
function leafMaterial(kind, r, young) {
  const m = baseLeafMaterial(kind).clone();
  const l = 0.86 + r() * 0.14;
  m.color.setRGB(l * (young ? 1.0 : 0.97), l, l * (young ? 0.9 : 0.97));
  return m;
}
const stemMat = new THREE.MeshStandardMaterial({ color: 0x4c7a33, roughness: 0.6 });
const petioleMat = new THREE.MeshPhysicalMaterial({ color: 0x5f8f3c, roughness: 0.45, clearcoat: 0.3 });
const barkMat = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 0.95 });
const fruitMat = new THREE.MeshPhysicalMaterial({ color: 0x2a2330, roughness: 0.3, clearcoat: 0.8 });
const spadixMat = new THREE.MeshStandardMaterial({ color: 0xe9e0b0, roughness: 0.8 });
const anthSpadixMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.6 });
const stamenMat = new THREE.MeshStandardMaterial({ color: 0xf4d35e, roughness: 0.5 });
const sheathMat = new THREE.MeshPhysicalMaterial({ color: 0xb2403a, roughness: 0.4, clearcoat: 0.6 });
/** A flower: n petals radiating around `face` from `at`; cup > 0 tips them towards the face (a bowl). */
function flower(mat, at, face, n, L, W, cup, bend, spin = 0) {
  const f = face.clone().normalize(), u = new THREE.Vector3().crossVectors(f, Math.abs(f.y) < 0.9 ? UP : v3(1, 0, 0)).normalize(), w = new THREE.Vector3().crossVectors(f, u);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = spin + i / n * Math.PI * 2, rad = u.clone().multiplyScalar(Math.cos(a)).add(w.clone().multiplyScalar(Math.sin(a)));
    out.push(leafMesh(mat, at, rad.add(f.clone().multiplyScalar(cup)), f, L, W, bend, 0.2, 0, 0.05, 0.1, 0.5));
  }
  return out;
}
/** Many small meshes (in plant coordinates) as one, so a tree of leaves is a single draw. */
function merged(meshes, mat) {
  const geos = meshes.map(m => { m.updateMatrix(); return m.geometry.applyMatrix4(m.matrix); });
  const m = new THREE.Mesh(mergeGeometries(geos), mat); m.userData.absGeo = true; return m;
}
const caneMat = new THREE.MeshStandardMaterial({ color: 0x9aa84f, roughness: 0.5 });
const mossMat = new THREE.MeshStandardMaterial({ color: 0x6b5638, roughness: 1 });

/** A leaf: a bent, cupped strip with a folded midrib, along +Y (length), width across X, top surface +Z. */
function leafGeometry(L, W, bend = 0.2, cup = 0.15, twist = 0, fold = 0.08, wave = 0, segs = 1) {
  const g = new THREE.PlaneGeometry(1, 1, Math.max(2, Math.round(8 * segs)), Math.max(3, Math.round(16 * segs)));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = p.getY(i) + 0.5;
    const z = -bend * L * t * t + cup * W * 0.5 * (4 * x * x) + fold * W * Math.abs(x) + wave * W * Math.sin(t * 22 + x * 3) * Math.abs(x) * 0.15;
    p.setXYZ(i, x * W, t * L, z);
  }
  if (twist) g.rotateY(twist);
  g.computeVertexNormals();
  return g;
}

function leafMesh(mat, pos, dir, upHint, L, W, bend, cup, twist, fold, wave, segs) {
  const m = new THREE.Mesh(leafGeometry(L, W, bend, cup, twist, fold, wave, segs), mat);
  const y = dir.clone().normalize();
  let z = upHint.clone().sub(y.clone().multiplyScalar(upHint.dot(y)));
  if (z.lengthSq() < 1e-6) z = v3(0, 0, 1).sub(y.clone().multiplyScalar(y.z));
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  m.position.copy(pos);
  return m;
}
function yawTilt(yaw, tilt) {
  const out = v3(Math.sin(yaw), 0, Math.cos(yaw));
  const dir = out.clone().multiplyScalar(Math.sin(tilt)).add(v3(0, Math.cos(tilt), 0));
  const top = out.clone().multiplyScalar(-Math.cos(tilt)).add(v3(0, Math.sin(tilt), 0));
  return { dir, top, out };
}
function tube(points, r0, mat) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, 16, r0, 6, false);
  // taper towards the tip
  const p = g.attributes.position, n = 17, radial = 7;
  for (let i = 0; i < n; i++) {
    const c = curve.getPoint(i / 16), k = 1 - 0.45 * (i / 16);
    for (let j = 0; j < radial; j++) {
      const idx = i * radial + j;
      const vx = p.getX(idx) - c.x, vy = p.getY(idx) - c.y, vz = p.getZ(idx) - c.z;
      p.setXYZ(idx, c.x + vx * k, c.y + vy * k, c.z + vz * k);
    }
  }
  g.computeVertexNormals();
  return { mesh: new THREE.Mesh(g, mat), curve };
}

/** A shoot: grows from `origin`. Everything added is given in plant coordinates. */
function makeShoot(g, birth, origin) {
  const grp = new THREE.Group();
  grp.position.copy(origin);
  grp.userData = { shoot: true, birth, stiff: 1 };
  g.add(grp);
  return {
    grp,
    add(mesh) { // move a mesh built in plant coordinates into the shoot's local space
      if (mesh.geometry.type === 'TubeGeometry' || mesh.userData.absGeo) mesh.geometry.translate(-origin.x, -origin.y, -origin.z);
      else mesh.position.sub(origin);
      grp.add(mesh); return mesh;
    },
  };
}

// ---------- plants (births are 0..1: the order leaves appear in) ----------
const GOLD = Math.PI * (3 - Math.sqrt(5));
const O = v3(0, 0, 0);
const PLANTS = {
  monstera(g, r) {
    // a few big split leaves held high on long stalks, and small uncut young leaves low down
    const n = 11;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.4;
      const young = i < 3;
      const lean = young ? 0.5 + r() * 0.3 : 0.12 + r() * 0.32;
      const { out } = yawTilt(yaw, lean);
      const hgt = young ? 0.2 + r() * 0.12 : 0.45 + k * 0.38 + r() * 0.1;
      const reach = Math.sin(lean) * hgt * 1.25;
      const end = out.clone().multiplyScalar(reach).add(v3(0, hgt, 0));
      const s = makeShoot(g, young ? i * 0.06 : Math.min(0.95, 0.1 + k * 0.62), O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.35).add(v3(0, hgt * 0.55, 0)), end], young ? 0.008 : 0.012, petioleMat).mesh);
      // the blade faces out and up, its tip drooping
      const face = out.clone().multiplyScalar(0.75).add(v3(0, young ? 0.6 : 0.45 + r() * 0.4, 0)).normalize();
      const L = young ? 0.18 + r() * 0.05 : 0.46 + k * 0.16 + r() * 0.06;
      s.add(leafMesh(leafMaterial(young ? 'monsteraYoung' : 'monstera', r, young), end, face, v3(0, 1, 0), L, L * 1.02, 0.3, 0.06, (r() - 0.5) * 0.4, 0.1, 0.15));
      s.grp.userData.stiff = young ? 1.2 : 0.7;
    }
  },
  snakeplant(g, r) {
    // a tight upright clump of thick, channelled sword leaves
    const n = 17;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.5;
      const { dir, top, out } = yawTilt(yaw, 0.03 + (1 - k) * 0.28 + r() * 0.07);
      const L = 0.5 + k * 0.45 + r() * 0.1;
      const base = out.clone().multiplyScalar(0.02 + (1 - k) * 0.07);
      const s = makeShoot(g, Math.min(0.95, k * 0.72), base);
      s.add(leafMesh(leafMaterial('snake', r), base, dir, top, L, 0.11 + r() * 0.05, (r() - 0.35) * 0.06, 0.42, (r() - 0.5) * 1.1, 0.06, 0.08));
      s.grp.userData.stiff = 2.4;
    }
  },
  birdofparadise(g, r) {
    // long stalks fanning up from the soil, each ending in a paddle leaf with a pale midrib
    const n = 15;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.3;
      const lean = 0.08 + (1 - k) * 0.42 + r() * 0.1;
      const { out } = yawTilt(yaw, lean);
      const hgt = 0.3 + k * 0.32 + r() * 0.08, reach = Math.sin(lean) * hgt;
      const end = out.clone().multiplyScalar(reach).add(v3(0, hgt, 0));
      const s = makeShoot(g, Math.min(0.95, k * 0.7), O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.45).add(v3(0, hgt * 0.5, 0)), end], 0.011, petioleMat).mesh);
      const { dir, top } = yawTilt(yaw + (r() - 0.5) * 0.3, lean + 0.12 + r() * 0.3);
      const L = 0.32 + k * 0.1 + r() * 0.06;
      s.add(leafMesh(leafMaterial('strelitzia', r), end, dir, top, L, L * 0.42, 0.14, 0.1, (r() - 0.5) * 0.6, 0.16, 0.25));
      s.grp.userData.stiff = 1.1;
    }
  },
  olive(g, r) {
    // a slim trunk that forks into three, small silver-green leaves along every branch, a few olives
    const leafMat = leafMaterial('olive', r);
    const trunk = makeShoot(g, 0, O);
    const fork = v3(0.015, 0.4, 0);
    trunk.add(tube([v3(0, 0, 0), v3(-0.01, 0.15, 0.005), fork], 0.022, barkMat).mesh);
    trunk.grp.userData.stiff = 6;
    const leavesOn = (curve, from, list, fruits) => {
      for (let t = from; t <= 1; t += 0.022 + r() * 0.014) {
        const p = curve.getPoint(t), tan = curve.getTangent(t);
        const side = new THREE.Vector3().crossVectors(tan, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
        const spin = r() * 6.28, sideR = side.clone().applyAxisAngle(tan, spin);
        for (const sg of [-1, 1]) {
          const dir = sideR.clone().multiplyScalar(sg).add(tan.clone().multiplyScalar(0.6)).add(v3(0, 0.1 - r() * 0.3, 0)).normalize();
          const L = 0.055 + r() * 0.03;
          list.push(leafMesh(leafMat, p, dir, UP, L, L * 0.27, 0.2, 0.2, 0, 0.05, 0, 0.25));
        }
        if (fruits && r() < 0.06) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6).scale(1, 1.3, 1), fruitMat); o.position.copy(p).add(sideR.clone().multiplyScalar(0.012)); fruits.push(o); }
      }
    };
    for (let b = 0; b < 3; b++) {
      const yaw = b * 2.1 + r() * 0.5, { out } = yawTilt(yaw, 0.45 + r() * 0.15);
      const top = fork.clone().add(out.clone().multiplyScalar(0.2 + r() * 0.06)).add(v3(0, 0.46 + r() * 0.1, 0));
      const s = makeShoot(g, 0.05 + b * 0.15, fork);
      const { mesh, curve } = tube([fork, fork.clone().lerp(top, 0.5).add(out.clone().multiplyScalar(0.03)), top], 0.011, barkMat);
      s.add(mesh);
      const leaves = [], fruits = [];
      leavesOn(curve, 0.3, leaves, fruits);
      for (let j = 0; j < 5; j++) {   // twigs
        const t = 0.25 + j * 0.15, p = curve.getPoint(t);
        const { out: o2 } = yawTilt(yaw + (j % 2 ? 1 : -1) * (0.7 + r() * 0.9), 1.0 + r() * 0.35);
        const tip = p.clone().add(o2.clone().multiplyScalar(0.13 + r() * 0.09)).add(v3(0, 0.06 + r() * 0.06, 0));
        const tw = tube([p, p.clone().lerp(tip, 0.5).add(v3(0, 0.02, 0)), tip], 0.0045, barkMat);
        s.add(tw.mesh); leavesOn(tw.curve, 0.15, leaves, fruits);
      }
      s.add(merged(leaves, leafMat));
      fruits.forEach(f => s.add(f));
      s.grp.userData.stiff = 1.3;
    }
  },
  peacelily(g, r) {
    // a fountain of glossy lance leaves; white spathes on stalks just above them
    const n = 20;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.4, lean = 0.25 + (1 - k) * 0.6 + r() * 0.15;
      const { out } = yawTilt(yaw, lean);
      const hgt = 0.28 + k * 0.25 + r() * 0.06, end = out.clone().multiplyScalar(Math.sin(lean) * hgt * 0.8).add(v3(0, hgt, 0));
      const s = makeShoot(g, Math.min(0.95, k * 0.7), O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(Math.sin(lean) * hgt * 0.3).add(v3(0, hgt * 0.6, 0)), end], 0.006, petioleMat).mesh);
      const { dir, top } = yawTilt(yaw, lean + 0.35);
      s.add(leafMesh(leafMaterial('peace', r), end, dir, top, 0.34 + r() * 0.08, 0.14, 0.3, 0.15, 0, 0.12, 0.15));
      s.grp.userData.stiff = 1;
    }
    for (let i = 0; i < 4; i++) {
      const yaw = i * 1.7 + 0.4, { out } = yawTilt(yaw, 0.12 + r() * 0.12);
      const top = out.clone().multiplyScalar(0.12).add(v3(0, 0.78 + r() * 0.12, 0));
      const s = makeShoot(g, 0.1 + i * 0.1, O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(0.05).add(v3(0, 0.4, 0)), top], 0.004, petioleMat).mesh);
      const face = out.clone().add(v3(0, 0.3, 0)).normalize();
      s.add(leafMesh(leafMaterial('spathe', r), top, v3(0, 1, 0).add(out.clone().multiplyScalar(0.25)), face, 0.2, 0.1, -0.12, 0.6, 0, 0.1, 0));
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.08, 8), spadixMat); sp.position.copy(top).add(face.clone().multiplyScalar(0.015)).add(v3(0, 0.04, 0)); sp.lookAt(sp.position.clone().add(v3(0, 1, 0))); sp.rotateX(Math.PI / 2);
      s.add(sp); s.grp.userData.stiff = 1.5;
    }
  },
  anthurium(g, r) {
    // dark heart leaves on stalks; glossy red spathes, each with a yellow spike
    const n = 11;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.4, lean = 0.25 + (1 - k) * 0.5 + r() * 0.12;
      const { out } = yawTilt(yaw, lean);
      const hgt = 0.35 + k * 0.3 + r() * 0.06, end = out.clone().multiplyScalar(Math.sin(lean) * hgt).add(v3(0, hgt, 0));
      const s = makeShoot(g, Math.min(0.95, k * 0.7), O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(Math.sin(lean) * hgt * 0.4).add(v3(0, hgt * 0.6, 0)), end], 0.006, petioleMat).mesh);
      const face = out.clone().multiplyScalar(0.8).add(v3(0, -0.5, 0)).normalize();
      s.add(leafMesh(leafMaterial('anthLeaf', r), end, face, out.clone().add(v3(0, 1.2, 0)).normalize(), 0.22 + r() * 0.05, 0.16, 0.12, 0.1, 0, 0.12, 0.05));
      s.grp.userData.stiff = 1;
    }
    for (let i = 0; i < 5; i++) {
      const yaw = i * 1.31 + 0.2, lean = 0.2 + r() * 0.2, { out } = yawTilt(yaw, lean);
      const hgt = 0.6 + r() * 0.2, top = out.clone().multiplyScalar(Math.sin(lean) * hgt).add(v3(0, hgt, 0));
      const s = makeShoot(g, 0.05 + i * 0.08, O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(Math.sin(lean) * hgt * 0.4).add(v3(0, hgt * 0.6, 0)), top], 0.0045, petioleMat).mesh);
      const face = out.clone().add(v3(0, 0.6, 0)).normalize();
      s.add(leafMesh(leafMaterial('anthSpathe', r), top, out.clone().multiplyScalar(0.7).add(v3(0, 0.4, 0)), face, 0.2, 0.17, 0.05, 0.05, 0, 0.06, 0));
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.11, 8), anthSpadixMat);
      sp.position.copy(top).add(face.clone().multiplyScalar(0.02)).add(v3(0, 0.06, 0)); sp.rotation.set(-0.3, yaw, 0.2);
      s.add(sp); s.grp.userData.stiff = 1.6;
    }
  },
  orchid(g, r) {
    // broad leaves lying low around the crown, two arching spikes of flowers
    for (let i = 0; i < 6; i++) {
      const yaw = i * 2.4 + r() * 0.3, { dir, top } = yawTilt(yaw, 1.15 + r() * 0.25);
      const s = makeShoot(g, i * 0.05, v3(0, 0.02, 0));
      s.add(leafMesh(leafMaterial('orchidLeaf', r), v3(0, 0.02, 0), dir, top, 0.4 + r() * 0.08, 0.16, 0.25, 0.25, 0, 0.18, 0));
      s.grp.userData.stiff = 2.5;
    }
    const petal = leafMaterial('orchidPetal', r);
    for (let b = 0; b < 2; b++) {
      const yaw = b * 2.6 + 0.5, { out } = yawTilt(yaw, 1);
      const pts = [v3(0, 0.03, 0), out.clone().multiplyScalar(0.02).add(v3(0, 0.45, 0)), out.clone().multiplyScalar(0.1).add(v3(0, 0.78, 0)),
        out.clone().multiplyScalar(0.26).add(v3(0, 0.88, 0)), out.clone().multiplyScalar(0.4).add(v3(0, 0.8, 0))];
      const s = makeShoot(g, 0.15 + b * 0.2, O);
      const { mesh, curve } = tube(pts, 0.005, petioleMat); s.add(mesh);
      const parts = [];
      for (let j = 0; j < 6; j++) {
        const t = 0.55 + j * 0.085, p = curve.getPoint(t), face = out.clone().add(v3(0, -0.15, 0)).normalize();
        const sz = 0.1 - j * 0.006;
        parts.push(...flower(petal, p.clone().add(v3(0, -0.02, 0)), face, 5, sz, sz * 0.75, 0.1, -0.05, r()));
      }
      s.add(merged(parts, petal));
      s.grp.userData.stiff = 1.4;
    }
  },
  hibiscus(g, r) {
    // a leafy shrub of thin stems; big red five-petal flowers with a long yellow stamen
    const leafMat = leafMaterial('hibLeaf', r), petal = leafMaterial('hibPetal', r);
    for (let b = 0; b < 7; b++) {
      const yaw = b * GOLD * 1.3, lean = 0.3 + r() * 0.35, { out } = yawTilt(yaw, lean);
      const hgt = 0.7 + r() * 0.3, top = out.clone().multiplyScalar(Math.sin(lean) * hgt + 0.05).add(v3(0, hgt, 0));
      const s = makeShoot(g, Math.min(0.9, b * 0.08), O);
      const { mesh, curve } = tube([v3(0, 0, 0), out.clone().multiplyScalar(0.1).add(v3(0, hgt * 0.5, 0)), top], 0.008, barkMat); s.add(mesh);
      const leaves = [], flowers = [];
      for (let t = 0.2; t <= 1; t += 0.045 + r() * 0.03) {
        const p = curve.getPoint(t), { dir, top: tp } = yawTilt(r() * 6.28, 0.8 + r() * 0.6);
        leaves.push(leafMesh(leafMat, p, dir, tp, 0.15 + r() * 0.04, 0.1, 0.2, 0.15, 0, 0.1, 0.1, 0.4));
      }
      for (let f = 0; f < 2; f++) {
        const t = 0.6 + f * 0.35, p = curve.getPoint(Math.min(1, t)), face = out.clone().add(v3(0, 0.5 + r() * 0.5, 0)).normalize();
        flowers.push(...flower(petal, p, face, 5, 0.12, 0.11, 0.45, -0.15, r()));
        const st = tube([p, p.clone().add(face.clone().multiplyScalar(0.07)), p.clone().add(face.clone().multiplyScalar(0.13))], 0.0035, stamenMat);
        s.add(st.mesh);
      }
      s.add(merged(leaves, leafMat)); s.add(merged(flowers, petal));
      s.grp.userData.stiff = 1.2;
    }
  },
  rubberplant(g, r) {
    // one upright stem; big oval leaves alternating up it, smaller towards the top, a red sheath at the tip
    const s0 = makeShoot(g, 0, O);
    const { mesh, curve } = tube([v3(0, 0, 0), v3(0.01, 0.5, 0), v3(-0.01, 1, 0.01)], 0.012, petioleMat); s0.add(mesh); s0.grp.userData.stiff = 4;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), t = 0.08 + k * 0.88, p = curve.getPoint(t), yaw = i * 2.4;
      const { out } = yawTilt(yaw, 1);
      const s = makeShoot(g, Math.min(0.95, k * 0.75), p);
      const end = p.clone().add(out.clone().multiplyScalar(0.04)).add(v3(0, 0.02, 0));
      s.add(tube([p, end], 0.004, petioleMat).mesh);
      const { dir, top } = yawTilt(yaw, 0.9 - k * 0.5);
      const L = 0.36 - k * 0.12 + r() * 0.03;
      s.add(leafMesh(leafMaterial('rubber', r), end, dir, top, L, L * 0.52, 0.12, 0.1, 0, 0.08, 0));
      s.grp.userData.stiff = 1.6;
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.07, 8), sheathMat); tip.position.copy(curve.getPoint(1)).add(v3(0, 0.03, 0)); s0.add(tip);
  },
  fiddleleaf(g, r) {
    // a trunk with big wavy violin leaves crowded along its upper half
    const s0 = makeShoot(g, 0, O);
    const { mesh, curve } = tube([v3(0, 0, 0), v3(0.02, 0.45, 0), v3(0, 1, 0.01)], 0.014, barkMat); s0.add(mesh); s0.grp.userData.stiff = 5;
    const n = 18;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), t = 0.3 + k * 0.68, p = curve.getPoint(t), yaw = i * GOLD;
      const s = makeShoot(g, Math.min(0.95, k * 0.72), p);
      const { dir, top } = yawTilt(yaw, 0.75 - k * 0.35 + r() * 0.2);
      const L = 0.3 - k * 0.08 + r() * 0.04;
      s.add(leafMesh(leafMaterial('fiddle', r), p, dir, top, L, L * 0.72, 0.18, 0.18, (r() - 0.5) * 0.3, 0.1, 0.3));
      s.grp.userData.stiff = 1.5;
    }
  },
  moneyplant(g, r) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.95, 12), mossMat);
    pole.position.y = 0.475; g.add(pole);
    const n = 24;
    for (let i = 0; i < n; i++) { // climbing the moss stick, lowest first
      const y = 0.06 + i * 0.037, yaw = i * 2.2 + r() * 0.5, k = i / (n - 1);
      const { dir, top, out } = yawTilt(yaw, 1.05 + r() * 0.45);
      const at = out.clone().multiplyScalar(0.03).add(v3(0, y, 0));
      const s = makeShoot(g, 0.15 + k * 0.85, at);
      const L = 0.17 + r() * 0.05 - k * 0.04;
      const petiole = out.clone().multiplyScalar(0.03 + L * 0.25).add(v3(0, y + 0.01, 0));
      s.add(tube([at, at.clone().lerp(petiole, 0.5).add(v3(0, 0.01, 0)), petiole], 0.004, stemMat).mesh);
      s.add(leafMesh(leafMaterial('pothos', r), petiole, dir, top, L, L * 0.78, 0.16, 0.1, 0, 0.12, 0.1));
      s.grp.userData.stiff = 1.4;
    }
    for (let i = 0; i < 8; i++) { // vines spilling over the rim
      const yaw = i * GOLD, { out } = yawTilt(yaw, 1);
      const s = makeShoot(g, i / 8 * 0.9, O);
      const { mesh, curve } = tube([v3(0, 0.02, 0), out.clone().multiplyScalar(0.17).add(v3(0, 0.07, 0)),
        out.clone().multiplyScalar(0.3).add(v3(0, -0.02, 0)), out.clone().multiplyScalar(0.36).add(v3(0, -0.14, 0))], 0.005, stemMat);
      s.add(mesh);
      for (let j = 1; j <= 4; j++) {
        const p = curve.getPoint(j / 4.4);
        const { dir, top } = yawTilt(yaw + (j % 2 ? 0.7 : -0.7), 1.5 + j * 0.12);
        s.add(leafMesh(leafMaterial('pothos', r), p, dir, top, 0.11 - j * 0.008, 0.085, 0.15, 0.1, 0, 0.1, 0.1));
      }
      s.grp.userData.stiff = 0.6;
    }
  },
  zzplant(g, r) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.3, tilt = 0.1 + (1 - k) * 0.3 + r() * 0.12;
      const { out } = yawTilt(yaw, tilt);
      const hgt = 0.55 + k * 0.4 + r() * 0.08;
      const s = makeShoot(g, k * 0.95, O);
      const { mesh, curve } = tube([v3(0, 0, 0), out.clone().multiplyScalar(hgt * Math.sin(tilt) * 0.5).add(v3(0, hgt * 0.5, 0)),
        out.clone().multiplyScalar(hgt * Math.sin(tilt) * 1.2).add(v3(0, hgt, 0))], 0.013, stemMat);
      s.add(mesh);
      for (let j = 0; j < 8; j++) {
        const t = 0.25 + j * 0.095, p = curve.getPoint(t), tan = curve.getTangent(t);
        const side = new THREE.Vector3().crossVectors(tan, UP).normalize();
        for (const sgn of [-1, 1]) {
          const dir = side.clone().multiplyScalar(sgn).add(tan.clone().multiplyScalar(0.7)).add(v3(0, 0.12, 0));
          s.add(leafMesh(leafMaterial('zz', r), p, dir, UP, 0.085 + j * 0.003, 0.042, 0.05, 0.22, 0, 0.06, 0));
        }
      }
      s.add(leafMesh(leafMaterial('zz', r), curve.getPoint(1), curve.getTangent(1), UP, 0.08, 0.04, 0.05, 0.2, 0, 0.06, 0));
      s.grp.userData.stiff = 1.6;
    }
  },
  arecapalm(g, r) {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.3, lean = 0.06 + (1 - k) * 0.25;
      const { out } = yawTilt(yaw, lean);
      const hgt = 0.5 + k * 0.38 + r() * 0.08, reach = 0.22 + (1 - k) * 0.2 + r() * 0.08;
      const s = makeShoot(g, k * 0.95, O);
      const { mesh, curve } = tube([v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.3).add(v3(0, hgt * 0.75, 0)),
        out.clone().multiplyScalar(reach * 0.75).add(v3(0, hgt, 0)), out.clone().multiplyScalar(reach * 1.25).add(v3(0, hgt * 0.8, 0))], 0.009, caneMat);
      s.add(mesh);
      const mat = leafMaterial('areca', r);
      for (let j = 0; j < 22; j++) {
        const t = 0.32 + j * 0.031, p = curve.getPoint(t), tan = curve.getTangent(t);
        const side = new THREE.Vector3().crossVectors(tan, UP).normalize();
        const L = 0.18 * (1 - Math.abs(t - 0.62) * 0.95);
        for (const sgn of [-1, 1]) {
          const dir = side.clone().multiplyScalar(sgn).add(tan.clone().multiplyScalar(0.55)).add(v3(0, -0.28, 0));
          s.add(leafMesh(mat, p, dir, UP, L, 0.024, 0.3, 0.1, 0, 0.3, 0));
        }
      }
      s.grp.userData.stiff = 0.5;
    }
  },
  calathea(g, r) {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD;
      const { dir, top, out } = yawTilt(yaw, 1.05 - k * 0.5 + r() * 0.2);
      const rad = 0.05 + (1 - k) * 0.2, hgt = 0.3 + k * 0.3 + r() * 0.08;
      const end = out.clone().multiplyScalar(rad).add(v3(0, hgt, 0));
      const s = makeShoot(g, k * 0.95, O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(rad * 0.4).add(v3(0, hgt * 0.6, 0)), end], 0.007, stemMat).mesh);
      const L = 0.28 + r() * 0.07;
      s.add(leafMesh(leafMaterial('calathea', r, k > 0.8), end, dir, top, L, L * 0.92, 0.12, 0.22, 0, 0.05, 0.35));
      s.grp.userData.stiff = 0.9;
    }
  },
};

/** Grow a foliage group to age a (0..1). Shoots born later than `a` are hidden; recent ones are still unfolding. */
function setAge(root, a) {
  const inner = root.children[0];
  inner.traverse(o => {
    if (!o.userData?.shoot) return;
    const s = smooth((a - o.userData.birth) / 0.16);
    o.visible = s > 0.02;
    o.scale.setScalar(Math.max(0.0001, s));
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  inner.traverseVisible(o => { if (o.isMesh) { o.geometry.boundingBox || o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld.clone().premultiply(new THREE.Matrix4().copy(root.matrixWorld).invert()))); } });
  const height = Math.max(0.05, box.max.y);
  const radius = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z);
  return { height, radius };
}

const plantCache = new Map();
/** Foliage of one plant: mature height ≈ 1, base at y = 0. Grow it with userData.setAge(a). */
export function foliage(id) {
  if (!plantCache.has(id)) {
    const g = new THREE.Group();
    (PLANTS[id] || PLANTS.monstera)(g, rng(id.length * 9301 + id.charCodeAt(0)));
    const box = new THREE.Box3().setFromObject(g);
    const root = new THREE.Group(); g.scale.setScalar(1 / Math.max(0.01, box.max.y)); root.add(g);
    plantCache.set(id, root);
  }
  const f = plantCache.get(id).clone(true);
  f.userData.setAge = a => setAge(f, a);
  f.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return f;
}

// ---------- planters ----------
const PROFILES = {
  cylinder: [[0, 0], [0.47, 0], [0.5, 0.03], [0.5, 0.97], [0.49, 1], [0.46, 1], [0.46, 0.88], [0, 0.88]],
  tapered:  [[0, 0], [0.34, 0], [0.36, 0.02], [0.45, 0.82], [0.5, 0.84], [0.5, 0.985], [0.49, 1], [0.45, 1], [0.43, 0.88], [0, 0.88]],
  egg:      (() => { const p = [[0, 0]]; for (let i = 0; i <= 14; i++) { const y = i / 14; p.push([0.3 + 0.2 * Math.sin(Math.PI * (y * 0.9 + 0.05)), y]); } return p.concat([[0.3, 1], [0.3, 0.9], [0, 0.9]]); })(),
  bowl:     (() => { const p = [[0, 0]]; for (let i = 0; i <= 12; i++) { const y = i / 12; p.push([0.28 + 0.22 * Math.sqrt(y), y]); } return p.concat([[0.46, 1], [0.44, 0.86], [0, 0.86]]); })(),
  basket:   [[0, 0], [0.42, 0], [0.44, 0.03], [0.5, 0.94], [0.47, 0.94], [0.45, 0.88], [0, 0.88]],
  // belly pot, narrower at the rim (stone, oat)
  round:    (() => { const p = [[0, 0], [0.34, 0], [0.38, 0.015]]; for (let i = 1; i <= 16; i++) { const y = i / 16; p.push([0.38 + 0.12 * Math.sin(Math.PI * (0.08 + 0.78 * y)), 0.02 + y * 0.98]); } return p.concat([[0.39, 1], [0.38, 0.9], [0, 0.9]]); })(),
  // tapered tub on a small recessed foot (concrete)
  flared:   [[0, 0], [0.39, 0], [0.4, 0.05], [0.43, 0.065], [0.44, 0.08], [0.5, 0.985], [0.49, 1], [0.46, 1], [0.455, 0.9], [0, 0.9]],
  // tall U-shaped vase (granite)
  tall:     (() => { const p = [[0, 0]]; for (let i = 0; i <= 16; i++) { const y = i / 16; p.push([0.5 * (1 - 0.55 * Math.pow(1 - y, 2.4)), y]); } return p.concat([[0.47, 1], [0.465, 0.93], [0, 0.93]]); })(),
};
const SOIL = { cylinder: [0.46, 0.88], tapered: [0.43, 0.88], egg: [0.3, 0.9], bowl: [0.44, 0.86], basket: [0.45, 0.88], round: [0.38, 0.9], flared: [0.455, 0.9], tall: [0.465, 0.93] };

// stone, concrete and granite: colour maps painted once (also used as their bump maps)
const finishes = {};
function finishTexture(kind) {
  if (finishes[kind]) return finishes[kind];
  const r = rng(kind.length * 77);
  const t = canvasTex(1024, 512, (ctx, w, h) => {
    const blot = (n, cols, a0, a1, s0, s1) => { for (let i = 0; i < n; i++) { ctx.fillStyle = cols[Math.floor(r() * cols.length)]; ctx.globalAlpha = a0 + r() * (a1 - a0);
      ctx.beginPath(); ctx.ellipse(r() * w, r() * h, s0 + r() * s1, (s0 + r() * s1) * (0.4 + r() * 0.8), r() * 3, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; };
    if (kind === 'stone') {          // aged, weathered beige with lichen-dark speckles
      ctx.fillStyle = '#b3a88f'; ctx.fillRect(0, 0, w, h);
      blot(260, ['#d2c8b2', '#9a8f76', '#c4b99e', '#8d826a'], 0.08, 0.3, 10, 70);
      for (let c = 0; c < 70; c++) { const x = r() * w, y = r() * h; for (let i = 0; i < 40; i++) { ctx.fillStyle = r() < 0.5 ? 'rgba(70,64,50,.55)' : 'rgba(120,110,80,.45)'; ctx.fillRect(x + (r() - 0.5) * 60, y + (r() - 0.5) * 40, 1 + r() * 3, 1 + r() * 3); } }
      blot(40, ['#e0d8c6'], 0.15, 0.3, 4, 20);
    } else if (kind === 'concrete') { // smooth sand-grey with fine pores
      ctx.fillStyle = '#ccc7bb'; ctx.fillRect(0, 0, w, h);
      blot(120, ['#d8d4ca', '#bdb8ac'], 0.08, 0.2, 20, 90);
      for (let i = 0; i < 9000; i++) { ctx.fillStyle = r() < 0.7 ? 'rgba(120,114,102,.35)' : 'rgba(245,242,235,.5)'; ctx.fillRect(r() * w, r() * h, 1 + r() * 1.5, 1 + r() * 1.5); }
    } else {                          // charcoal granite with grey and white flecks
      ctx.fillStyle = '#272727'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 14000; i++) { const v = r(); ctx.fillStyle = v < 0.5 ? 'rgba(15,15,15,.8)' : v < 0.85 ? 'rgba(95,95,95,.7)' : 'rgba(170,170,165,.75)';
        ctx.beginPath(); ctx.moveTo(r() * w, r() * h); const x = r() * w, y = r() * h; ctx.ellipse(x, y, 0.8 + r() * 3.2, 0.6 + r() * 2.2, r() * 3, 0, 7); ctx.fill(); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (finishes[kind] = t);
}

let weave, grain, soilTex;
function weaveTexture() {
  if (!weave) {
    weave = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) {
        const odd = ((x + y) / 16) % 2;
        ctx.fillStyle = odd ? '#d9d2c4' : '#f3efe6';
        ctx.fillRect(x + 1, y + 1, 14, 14);
        ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(x, y + (odd ? 0 : 14), 16, 2);
      }
    });
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(8, 3);
  }
  return weave;
}
function grainTexture() { // fine clay/glaze grain, used as a bump map
  if (!grain) {
    const r = rng(5);
    grain = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 4000; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},.08)`; ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    }, false);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(6, 3);
  }
  return grain;
}
function soilTexture() {
  if (!soilTex) {
    const r = rng(11);
    soilTex = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3a2a1d'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const c = r() < 0.1 ? '#a59479' : r() < 0.5 ? '#2a1d13' : '#56402c';
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(r() * w, r() * h, 0.6 + r() * 2.4, 0, 7); ctx.fill();
      }
    });
  }
  return soilTex;
}

/** A planter of unit diameter and height, in its colour. */
export function planter(p) {
  const pts = PROFILES[p.shape].map(([x, y]) => new THREE.Vector2(x, y));
  const mat = new THREE.MeshPhysicalMaterial({ color: p.color, roughness: 1 - p.gloss * 0.75, metalness: 0,
    clearcoat: p.gloss > 0.4 ? 0.6 : 0, clearcoatRoughness: 0.2, bumpMap: grainTexture(), bumpScale: p.gloss > 0.4 ? 0.15 : 0.6 });
  if (p.shape === 'basket') { mat.map = weaveTexture(); mat.bumpMap = weaveTexture(); }
  if (p.finish) {
    const t = finishTexture(p.finish);
    mat.color.set(0xffffff); mat.map = t; mat.bumpMap = t; mat.bumpScale = p.finish === 'granite' ? 0.4 : 1.4;
    mat.roughness = p.finish === 'granite' ? 0.5 : 0.92; mat.clearcoat = p.finish === 'granite' ? 0.35 : 0; mat.clearcoatRoughness = 0.4;
  }
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), mat); body.castShadow = true; body.receiveShadow = true; g.add(body);
  if (p.shape === 'basket') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.485, 0.025, 8, 56), mat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.94; rim.castShadow = true; g.add(rim);
  }
  const [sr, sy] = SOIL[p.shape];
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, 0.03, 48),
    new THREE.MeshStandardMaterial({ map: soilTexture(), roughness: 1, bumpMap: soilTexture(), bumpScale: 2 }));
  soil.position.y = sy + 0.015; soil.receiveShadow = true; g.add(soil);
  return g;
}

// ---------- teak stand ----------
const teak = new THREE.MeshPhysicalMaterial({ color: 0x8a5a33, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 });
export function stand() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.48, 0.08, 48), teak); top.position.y = 0.96; g.add(top);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.94, 10), teak);
    leg.position.set(Math.sin(a) * 0.36, 0.47, Math.cos(a) * 0.36); g.add(leg);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 8, 48), teak);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.32; g.add(ring);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------- soft contact shadow (under the pot, adds weight in the camera view) ----------
let shadowTex;
export function contactShadow() {
  shadowTex ||= canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(0.5, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.002; m.renderOrder = -1;
  return m;
}
