// UGAO SPACE — plants, planters, soil and stand built in the browser with three.js.
// Conventions (same as the Unity rig):
//   foliage  : base at y = 0; mature height ≈ 1. Call f.userData.setAge(a) (0..1) to grow it:
//              shoots are "born" one by one, unfold from their base and push new leaves.
//              setAge returns { height, radius } of what is visible, in the foliage's own units.
//              Every shoot is a Group with userData.shoot = true, for the sway physics in app.js.
//   planter  : diameter 1, height 1, base at y = 0  → scaled (d, ph, d)
//   stand    : diameter 1, height 1                 → scaled (d·1.15, 0.25 m, d·1.15)
import * as THREE from 'three';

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
  } else { // round
    ctx.moveTo(cx, h * 0.97);
    ctx.bezierCurveTo(cx - w * 0.6, h * 0.95, cx - w * 0.56, h * 0.05, cx, h * 0.02);
    ctx.bezierCurveTo(cx + w * 0.56, h * 0.05, cx + w * 0.6, h * 0.95, cx, h * 0.97);
  }
  ctx.closePath();
}

const LOOKS = {
  monstera:      { shape: 'heart', base: '#2f6f27', tip: '#1d4c19', edge: '#163d13', vein: 'rgba(160,200,110,.5)', veins: 9 },
  monsteraYoung: { shape: 'heart', base: '#4f9a3a', tip: '#3a7f2c', edge: '#2b6322', vein: 'rgba(190,225,140,.5)', veins: 7 },
  pothos:        { shape: 'heart', base: '#5c9a39', tip: '#3c7a2a', edge: '#2e6421', vein: 'rgba(235,225,130,.55)', veins: 6 },
  snake:         { shape: 'sword', base: '#3e5c35', tip: '#22381f', edge: '#d8cf63', vein: null, veins: 0 },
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
  if (kind === 'snake') {
    for (let y = 10; y < H; y += 26) {
      ctx.strokeStyle = bump ? 'rgba(90,90,90,.6)' : 'rgba(150,185,120,.38)'; ctx.lineWidth = 7; ctx.beginPath();
      for (let x = 0; x <= W; x += 20) ctx.lineTo(x, y + (x / 20 % 2 ? 8 : -8));
      ctx.stroke();
    }
    if (!bump) { leafPath(ctx, W, H, 'sword'); ctx.strokeStyle = L.edge; ctx.lineWidth = 30; ctx.stroke(); }
  } else if (kind === 'calathea') {
    for (let i = 1; i < 13; i++) {
      const y = H * (0.05 + i * 0.072);
      ctx.strokeStyle = bump ? 'rgba(80,80,80,.7)' : 'rgba(228,238,214,.85)'; ctx.lineWidth = bump ? 6 : 10;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx, y); ctx.quadraticCurveTo(cx + s * W * 0.3, y - 34, cx + s * W * 0.6, y - 84); ctx.stroke(); }
    }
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
  if (kind === 'monstera') { // splits from the edge and holes beside the midrib
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000'; ctx.fillStyle = '#000'; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const y = H * (0.2 + i * 0.11);
      ctx.lineWidth = 11;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(cx + s * W * 0.2, y + 10); ctx.lineTo(cx + s * W * 0.62, y - 70); ctx.stroke();
        if (i > 0 && i < 5) { ctx.beginPath(); ctx.ellipse(cx + s * W * 0.08, y + 40, 8, 20, s * 0.6, 0, 7); ctx.fill(); }
      }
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
    const glossy = { zz: 0.8, monstera: 0.45, monsteraYoung: 0.5, snake: 0.3, pothos: 0.35 }[kind] || 0.1;
    leafMats.set(kind, new THREE.MeshPhysicalMaterial({
      map, bumpMap: bump, bumpScale: 1.2, alphaTest: 0.5, side: THREE.DoubleSide,
      roughness: kind === 'zz' ? 0.32 : kind === 'calathea' ? 0.7 : 0.55, metalness: 0,
      clearcoat: glossy, clearcoatRoughness: 0.35,
      sheen: kind === 'calathea' ? 0.6 : 0, sheenColor: new THREE.Color(0xe6f2dd), sheenRoughness: 0.6,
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
const caneMat = new THREE.MeshStandardMaterial({ color: 0x9aa84f, roughness: 0.5 });
const mossMat = new THREE.MeshStandardMaterial({ color: 0x6b5638, roughness: 1 });

/** A leaf: a bent, cupped strip with a folded midrib, along +Y (length), width across X, top surface +Z. */
function leafGeometry(L, W, bend = 0.2, cup = 0.15, twist = 0, fold = 0.08, wave = 0) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 16);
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

function leafMesh(mat, pos, dir, upHint, L, W, bend, cup, twist, fold, wave) {
  const m = new THREE.Mesh(leafGeometry(L, W, bend, cup, twist, fold, wave), mat);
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
    const n = 14;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r() * 0.3;
      const young = k < 0.2;
      const tilt = 0.95 - k * 0.45 + r() * 0.3;
      const { dir, top, out } = yawTilt(yaw, tilt);
      const rad = 0.1 + (1 - k) * 0.25 + r() * 0.08, hgt = 0.3 + k * 0.42 + r() * 0.12;
      const end = out.clone().multiplyScalar(rad).add(v3(0, hgt, 0));
      const s = makeShoot(g, k * 0.95, O);
      s.add(tube([v3(0, 0, 0), out.clone().multiplyScalar(rad * 0.25).add(v3(0, hgt * 0.6, 0)), end], 0.011, stemMat).mesh);
      const L = (young ? 0.22 : 0.32) + k * 0.12 + r() * 0.06;
      s.add(leafMesh(leafMaterial(young ? 'monsteraYoung' : 'monstera', r, young), end, dir, top, L, L * 0.95, 0.24, 0.1, (r() - 0.5) * 0.5, 0.1, 0.2));
      s.grp.userData.stiff = 0.8;
    }
  },
  snakeplant(g, r) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), yaw = i * GOLD + r();
      const { dir, top, out } = yawTilt(yaw, 0.04 + (1 - k) * 0.22 + r() * 0.08);
      const L = 0.55 + k * 0.4 + r() * 0.1;
      const base = out.clone().multiplyScalar(0.015 + (1 - k) * 0.06);
      const s = makeShoot(g, k * 0.95, base);
      s.add(leafMesh(leafMaterial('snake', r), base, dir, top, L, 0.085 + r() * 0.04, (r() - 0.4) * 0.05, 0.3, (r() - 0.5) * 1.4, 0.05, 0.05));
      s.grp.userData.stiff = 2.2;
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
};
const SOIL = { cylinder: [0.46, 0.88], tapered: [0.43, 0.88], egg: [0.3, 0.9], bowl: [0.44, 0.86], basket: [0.45, 0.88] };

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
