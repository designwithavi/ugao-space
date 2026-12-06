// UGAO SPACE — plants, planters, soil and stand built in the browser with three.js.
// Replaces the .glb files the Unity project exported, so the site needs no model files.
// Conventions (same as the Unity rig):
//   foliage  : base at y = 0, height 1, natural width  → scaled (w, h, w) in metres
//   planter  : diameter 1, height 1, base at y = 0      → scaled (d, ph, d)
//   stand    : diameter 1, height 1                     → scaled (d·1.15, 0.25 m, d·1.15)
import * as THREE from 'three';

// ---------- helpers ----------
function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- leaf textures (base at the bottom of the canvas, tip at the top) ----------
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
  } else { // round
    ctx.moveTo(cx, h * 0.97);
    ctx.bezierCurveTo(cx - w * 0.6, h * 0.95, cx - w * 0.56, h * 0.05, cx, h * 0.02);
    ctx.bezierCurveTo(cx + w * 0.56, h * 0.05, cx + w * 0.6, h * 0.95, cx, h * 0.97);
  }
  ctx.closePath();
}

function leafTexture(kind) {
  const W = 256, H = 512;
  return canvasTex(W, H, (ctx) => {
    const cx = W / 2;
    const look = {
      monstera: { shape: 'heart', a: '#3f7f2f', b: '#21511c', vein: 'rgba(170,210,120,.55)' },
      pothos:   { shape: 'heart', a: '#5d9a3a', b: '#3a7428', vein: 'rgba(230,220,120,.55)' },
      snake:    { shape: 'sword', a: '#3c5a34', b: '#22371f', vein: null },
      zz:       { shape: 'oval',  a: '#3b7a2c', b: '#1f4d1a', vein: 'rgba(120,170,90,.4)' },
      areca:    { shape: 'lance', a: '#86b04a', b: '#5d8a32', vein: 'rgba(200,220,140,.5)' },
      calathea: { shape: 'round', a: '#7fa860', b: '#5b8a44', vein: null },
    }[kind];
    leafPath(ctx, W, H, look.shape);
    const g = ctx.createLinearGradient(0, H, W, 0);
    g.addColorStop(0, look.a); g.addColorStop(1, look.b);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip();
    if (kind === 'snake') { // banded leaves with a butter-yellow edge
      for (let y = 10; y < H; y += 22) {
        ctx.strokeStyle = 'rgba(150,180,120,.35)'; ctx.lineWidth = 5; ctx.beginPath();
        for (let x = 0; x <= W; x += 16) ctx.lineTo(x, y + (x / 16 % 2 ? 6 : -6));
        ctx.stroke();
      }
      leafPath(ctx, W, H, 'sword'); ctx.strokeStyle = '#d8cf63'; ctx.lineWidth = 22; ctx.stroke();
    } else if (kind === 'calathea') { // silver stripes along the side veins
      ctx.strokeStyle = 'rgba(225,235,210,.85)'; ctx.lineWidth = 7;
      for (let i = 1; i < 11; i++) {
        const y = H * (0.06 + i * 0.085);
        ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx - W * 0.3, y - 30, cx - W * 0.6, y - 70); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + W * 0.3, y - 30, cx + W * 0.6, y - 70); ctx.stroke();
      }
    } else if (kind === 'pothos') { // golden marbling
      const r = rng(7);
      for (let i = 0; i < 26; i++) {
        ctx.strokeStyle = `rgba(235,220,120,${0.25 + r() * 0.35})`; ctx.lineWidth = 3 + r() * 6;
        ctx.beginPath(); const x = r() * W, y = r() * H; ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 80, y - 40 - r() * 60); ctx.stroke();
      }
    }
    if (look.vein) { // midrib + side veins
      ctx.strokeStyle = look.vein; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx, H); ctx.lineTo(cx, H * 0.04); ctx.stroke();
      ctx.lineWidth = 2.5;
      for (let i = 1; i < 9; i++) {
        const y = H * (0.1 + i * 0.095);
        ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx - W * 0.2, y - 20, cx - W * 0.44, y - 60); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + W * 0.2, y - 20, cx + W * 0.44, y - 60); ctx.stroke();
      }
    }
    ctx.restore();
    if (kind === 'monstera') { // split leaves: slits from the edge and holes by the midrib
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000'; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const y = H * (0.2 + i * 0.11);
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(cx - W * 0.2, y + 6); ctx.lineTo(cx - W * 0.6, y - 40); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + W * 0.2, y + 6); ctx.lineTo(cx + W * 0.6, y - 40); ctx.stroke();
        if (i > 0 && i < 5) {
          ctx.fillStyle = '#000';
          ctx.beginPath(); ctx.ellipse(cx - W * 0.07, y + 22, 5, 11, -0.6, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.ellipse(cx + W * 0.07, y + 22, 5, 11, 0.6, 0, 7); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  });
}

const leafMats = new Map();
function leafMaterial(kind) {
  if (!leafMats.has(kind)) {
    leafMats.set(kind, new THREE.MeshStandardMaterial({
      map: leafTexture(kind), alphaTest: 0.5, side: THREE.DoubleSide,
      roughness: kind === 'zz' ? 0.35 : kind === 'snake' ? 0.5 : 0.65, metalness: 0,
    }));
  }
  return leafMats.get(kind);
}
const stemMat = new THREE.MeshStandardMaterial({ color: 0x4c7a33, roughness: 0.7 });
const caneMat = new THREE.MeshStandardMaterial({ color: 0x9aa84f, roughness: 0.6 });
const mossMat = new THREE.MeshStandardMaterial({ color: 0x6e5a3a, roughness: 1 });

/** A leaf: a bent, cupped strip along +Y (length), width across X, top surface +Z. */
function leafGeometry(L, W, bend = 0.2, cup = 0.15, twist = 0) {
  const g = new THREE.PlaneGeometry(1, 1, 4, 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = p.getY(i) + 0.5;
    p.setXYZ(i, x * W, t * L, -bend * L * t * t + cup * W * 0.5 * (4 * x * x));
  }
  if (twist) g.rotateY(twist);
  g.computeVertexNormals();
  return g;
}

/** Place a leaf at `pos`, pointing along `dir`, with its top facing as near `upHint` as it can. */
function addLeaf(parent, kind, pos, dir, upHint, L, W, bend, cup, twist) {
  const m = new THREE.Mesh(leafGeometry(L, W, bend, cup, twist), leafMaterial(kind));
  const y = dir.clone().normalize();
  let z = upHint.clone().sub(y.clone().multiplyScalar(upHint.dot(y)));
  if (z.lengthSq() < 1e-6) z = v3(0, 0, 1).sub(y.clone().multiplyScalar(y.z));
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  m.position.copy(pos);
  parent.add(m);
  return m;
}
/** Direction from yaw (around Y) and tilt from vertical, plus the "upper side" perpendicular to it. */
function yawTilt(yaw, tilt) {
  const out = v3(Math.sin(yaw), 0, Math.cos(yaw));
  const dir = out.clone().multiplyScalar(Math.sin(tilt)).add(v3(0, Math.cos(tilt), 0));
  const top = out.clone().multiplyScalar(-Math.cos(tilt)).add(v3(0, Math.sin(tilt), 0));
  return { dir, top, out };
}
function stem(parent, points, r, mat = stemMat) {
  const curve = new THREE.CatmullRomCurve3(points);
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, r, 5, false), mat));
  return curve;
}

// ---------- plants ----------
const GOLD = Math.PI * (3 - Math.sqrt(5));
const PLANTS = {
  monstera(g, r) {
    for (let i = 0; i < 10; i++) {
      const yaw = i * GOLD, k = i / 9;
      const tilt = 0.75 + r() * 0.5 - k * 0.3;
      const { dir, top, out } = yawTilt(yaw, tilt);
      const rad = 0.12 + r() * 0.22, hgt = 0.35 + (1 - k) * 0.35 + r() * 0.15;
      const end = out.clone().multiplyScalar(rad).add(v3(0, hgt, 0));
      stem(g, [v3(0, 0, 0), out.clone().multiplyScalar(rad * 0.3).add(v3(0, hgt * 0.6, 0)), end], 0.009);
      const L = 0.36 + r() * 0.12;
      addLeaf(g, 'monstera', end, dir, top, L, L * 0.95, 0.22, 0.12, (r() - 0.5) * 0.4);
    }
  },
  snakeplant(g, r) {
    for (let i = 0; i < 9; i++) {
      const yaw = i * GOLD + r(), tilt = 0.05 + r() * 0.22;
      const { dir, top, out } = yawTilt(yaw, tilt);
      const L = 0.65 + r() * 0.35;
      addLeaf(g, 'snake', out.clone().multiplyScalar(0.02 + r() * 0.05), dir, top, L, 0.09 + r() * 0.04, (r() - 0.4) * 0.06, 0.25, (r() - 0.5) * 1.2);
    }
  },
  moneyplant(g, r) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.9, 10), mossMat);
    pole.position.y = 0.45; g.add(pole);
    for (let i = 0; i < 22; i++) { // climbing the moss stick
      const y = 0.08 + i * 0.038, yaw = i * 2.2 + r() * 0.5;
      const { dir, top, out } = yawTilt(yaw, 1.1 + r() * 0.4);
      const L = 0.13 + r() * 0.05 - i * 0.002;
      addLeaf(g, 'pothos', out.clone().multiplyScalar(0.035).add(v3(0, y, 0)), dir, top, L, L * 0.75, 0.15, 0.1, 0);
    }
    for (let i = 0; i < 8; i++) { // spilling over the rim
      const yaw = i * GOLD;
      const { out } = yawTilt(yaw, 1);
      const c = stem(g, [v3(0, 0.02, 0), out.clone().multiplyScalar(0.18).add(v3(0, 0.06, 0)), out.clone().multiplyScalar(0.3).add(v3(0, -0.02, 0))], 0.006);
      for (let j = 1; j <= 3; j++) {
        const p = c.getPoint(j / 3.2);
        const { dir, top } = yawTilt(yaw + (j % 2 ? 0.6 : -0.6), 1.6);
        addLeaf(g, 'pothos', p, dir, top, 0.11, 0.085, 0.15, 0.1, 0);
      }
    }
  },
  zzplant(g, r) {
    for (let i = 0; i < 8; i++) {
      const yaw = i * GOLD + r() * 0.3, tilt = 0.12 + r() * 0.35;
      const { out } = yawTilt(yaw, tilt);
      const hgt = 0.6 + r() * 0.4;
      const c = stem(g, [v3(0, 0, 0), out.clone().multiplyScalar(hgt * Math.sin(tilt) * 0.5).add(v3(0, hgt * 0.5, 0)),
        out.clone().multiplyScalar(hgt * Math.sin(tilt) * 1.2).add(v3(0, hgt, 0))], 0.011);
      for (let j = 0; j < 7; j++) {
        const t = 0.3 + j * 0.1, p = c.getPoint(t), tan = c.getTangent(t);
        const side = new THREE.Vector3().crossVectors(tan, UP).normalize();
        for (const s of [-1, 1]) {
          const dir = side.clone().multiplyScalar(s).add(tan.clone().multiplyScalar(0.7)).add(v3(0, 0.15, 0));
          addLeaf(g, 'zz', p, dir, UP, 0.09, 0.045, 0.05, 0.2, 0);
        }
      }
      addLeaf(g, 'zz', c.getPoint(1), c.getTangent(1), UP, 0.08, 0.04, 0.05, 0.2, 0);
    }
  },
  arecapalm(g, r) {
    for (let i = 0; i < 8; i++) {
      const yaw = i * GOLD + r() * 0.3, lean = 0.08 + r() * 0.25;
      const { out } = yawTilt(yaw, lean);
      const hgt = 0.55 + r() * 0.3, reach = 0.25 + r() * 0.2;
      const c = stem(g, [v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.3).add(v3(0, hgt * 0.75, 0)),
        out.clone().multiplyScalar(reach * 0.75).add(v3(0, hgt, 0)), out.clone().multiplyScalar(reach * 1.25).add(v3(0, hgt * 0.82, 0))], 0.008, caneMat);
      for (let j = 0; j < 18; j++) {
        const t = 0.35 + j * 0.036, p = c.getPoint(t), tan = c.getTangent(t);
        const side = new THREE.Vector3().crossVectors(tan, UP).normalize();
        const L = 0.17 * (1 - Math.abs(t - 0.6) * 0.9);
        for (const s of [-1, 1]) {
          const dir = side.clone().multiplyScalar(s).add(tan.clone().multiplyScalar(0.55)).add(v3(0, -0.25, 0));
          addLeaf(g, 'areca', p, dir, UP, L, 0.026, 0.25, 0.1, 0);
        }
      }
    }
  },
  calathea(g, r) {
    for (let i = 0; i < 11; i++) {
      const yaw = i * GOLD, k = i / 10;
      const { dir, top, out } = yawTilt(yaw, 0.55 + k * 0.5 + r() * 0.2);
      const rad = 0.05 + k * 0.2, hgt = 0.55 - k * 0.28 + r() * 0.1;
      const end = out.clone().multiplyScalar(rad).add(v3(0, hgt, 0));
      stem(g, [v3(0, 0, 0), out.clone().multiplyScalar(rad * 0.4).add(v3(0, hgt * 0.6, 0)), end], 0.007);
      const L = 0.3 + r() * 0.07;
      addLeaf(g, 'calathea', end, dir, top, L, L * 0.9, 0.12, 0.25, 0);
    }
  },
};

const plantCache = new Map();
/** Foliage of one plant, normalised to height 1 with its base at y = 0. */
export function foliage(id) {
  if (!plantCache.has(id)) {
    const g = new THREE.Group();
    (PLANTS[id] || PLANTS.monstera)(g, rng(id.length * 9301 + id.charCodeAt(0)));
    const box = new THREE.Box3().setFromObject(g);
    const s = 1 / Math.max(0.01, box.max.y);
    const root = new THREE.Group(); root.scale.setScalar(s); root.add(g);
    plantCache.set(id, root);
  }
  return plantCache.get(id).clone(true);
}

// ---------- planters ----------
const PROFILES = {
  cylinder: [[0, 0], [0.47, 0], [0.5, 0.03], [0.5, 1], [0.46, 1], [0.46, 0.88], [0, 0.88]],
  tapered:  [[0, 0], [0.34, 0], [0.36, 0.02], [0.45, 0.82], [0.5, 0.84], [0.5, 1], [0.45, 1], [0.43, 0.88], [0, 0.88]],
  egg:      (() => { const p = [[0, 0]]; for (let i = 0; i <= 12; i++) { const y = i / 12; p.push([0.3 + 0.2 * Math.sin(Math.PI * (y * 0.9 + 0.05)), y]); } return p.concat([[0.3, 1], [0.3, 0.9], [0, 0.9]]); })(),
  bowl:     (() => { const p = [[0, 0]]; for (let i = 0; i <= 10; i++) { const y = i / 10; p.push([0.28 + 0.22 * Math.sqrt(y), y]); } return p.concat([[0.46, 1], [0.44, 0.86], [0, 0.86]]); })(),
  basket:   [[0, 0], [0.42, 0], [0.44, 0.03], [0.5, 0.94], [0.47, 0.94], [0.45, 0.88], [0, 0.88]],
};
const SOIL = { cylinder: [0.46, 0.88], tapered: [0.43, 0.88], egg: [0.3, 0.9], bowl: [0.44, 0.86], basket: [0.45, 0.88] };

let weave;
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

/** A planter of unit diameter and height, in its colour. */
export function planter(p) {
  const pts = PROFILES[p.shape].map(([x, y]) => new THREE.Vector2(x, y));
  const mat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 1 - p.gloss * 0.7, metalness: 0 });
  if (p.shape === 'basket') mat.map = weaveTexture();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 56), mat));
  if (p.shape === 'basket') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.485, 0.025, 8, 56), mat);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.94; g.add(rim);
  }
  const [sr, sy] = SOIL[p.shape];
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, 0.03, 40),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 }));
  soil.position.y = sy + 0.015; g.add(soil);
  return g;
}

// ---------- teak stand ----------
const teak = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.55 });
export function stand() {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.48, 0.08, 40), teak); top.position.y = 0.96; g.add(top);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.94, 8), teak);
    leg.position.set(Math.sin(a) * 0.36, 0.47, Math.cos(a) * 0.36); g.add(leg);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.018, 6, 40), teak);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.32; g.add(ring);
  return g;
}

// ---------- soft contact shadow (works in the 3D view and in AR) ----------
let shadowTex;
export function contactShadow() {
  shadowTex ||= canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.55, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.002; m.renderOrder = -1;
  return m;
}
