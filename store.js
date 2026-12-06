// UGAO SPACE — the store: gardening products modelled in three.js, and a small wooden potting shed you stand in
// and look around (turn your phone, or drag). Every product sits on a shelf; tapping one picks it up.
//   product(id)  : a product model, base at y = 0, real size in metres
//   buildShop()  : { room, items: [{ product, obj, home }] } — the shed with every product on a shelf
import * as THREE from 'three';
import * as M from './models.js';
import * as D from './data.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const lathe = (pts, mat, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);
function tube(points, r, mat) { return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, r, 8, false), mat); }

// ---------- materials ----------
const copper = new THREE.MeshPhysicalMaterial({ color: 0xb8734a, metalness: 0.9, roughness: 0.32, clearcoat: 0.4 });
const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.95, roughness: 0.28 });
const brass = new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.9, roughness: 0.3 });
const teak = new THREE.MeshPhysicalMaterial({ color: 0x8a5a33, roughness: 0.5, clearcoat: 0.3 });
const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transmission: 0.92, thickness: 0.01, ior: 1.45, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
const cork = new THREE.MeshStandardMaterial({ color: 0xb0875a, roughness: 0.9 });
const rubberRed = new THREE.MeshStandardMaterial({ color: 0xb73a2e, roughness: 0.6 });
const blackPlastic = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4 });
const liquid = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, transmission: 0.3, thickness: 0.05, transparent: true, opacity: 0.9 });

function label(text, sub, bg = '#f3ead7', ink = '#2a3b2a', w = 256, h = 160) {
  return new THREE.MeshStandardMaterial({ roughness: 0.85, map: tex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.strokeStyle = ink; c.lineWidth = 4; c.strokeRect(8, 8, w - 16, h - 16);
    c.fillStyle = ink; c.textAlign = 'center'; c.font = `600 ${Math.round(h * 0.2)}px Outfit, sans-serif`; c.fillText(text, w / 2, h * 0.47);
    if (sub) { c.font = `400 ${Math.round(h * 0.12)}px Outfit, sans-serif`; c.fillText(sub, w / 2, h * 0.72); }
  }) });
}

// ---------- products ----------
const B = {
  'watering-can'() {
    const g = new THREE.Group();
    const body = lathe([[0, 0], [0.075, 0], [0.08, 0.01], [0.082, 0.16], [0.07, 0.19], [0.03, 0.2], [0, 0.2]], copper); g.add(body);
    g.add(tube([v3(0.06, 0.03, 0), v3(0.15, 0.12, 0), v3(0.24, 0.24, 0)], 0.011, copper));
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.013, 0.035, 20), copper); rose.position.set(0.25, 0.25, 0); rose.rotation.z = -0.8; g.add(rose);
    g.add(tube([v3(-0.07, 0.17, 0), v3(-0.1, 0.27, 0), v3(0.0, 0.3, 0), v3(0.05, 0.2, 0)], 0.009, copper));
    return g;
  },
  trowel() {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.12, 12), teak); h.position.y = 0.06; g.add(h);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.05, 8), steel); neck.position.y = 0.145; g.add(neck);
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.012, 0.15, 20, 1, true, -Math.PI / 2, Math.PI), steel);
    blade.material = steel.clone(); blade.material.side = THREE.DoubleSide; blade.position.y = 0.24; blade.rotation.y = Math.PI; g.add(blade);
    return g;
  },
  fork() {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.12, 12), teak); h.position.y = 0.06; g.add(h);
    for (const x of [-0.022, 0, 0.022]) g.add(tube([v3(0, 0.12, 0), v3(x * 0.6, 0.17, 0.01), v3(x, 0.22, 0.02), v3(x, 0.28, 0.0)], 0.0045, steel));
    return g;
  },
  shears() {
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      g.add(tube([v3(0, 0.12, 0), v3(s * 0.025, 0.06, 0.004 * s), v3(s * 0.035, 0.0, 0.004 * s)], 0.009, rubberRed));
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.09, 3), steel); blade.scale.z = 0.25;
      blade.position.set(s * 0.006, 0.17, 0); blade.rotation.z = s * 0.12; g.add(blade);
    }
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 12), brass); pivot.rotation.x = Math.PI / 2; pivot.position.y = 0.125; g.add(pivot);
    return g;
  },
  mister() {
    const g = new THREE.Group();
    g.add(lathe([[0, 0], [0.04, 0], [0.042, 0.01], [0.042, 0.12], [0.02, 0.15], [0.014, 0.165], [0, 0.165]], glass));
    g.add(lathe([[0, 0.004], [0.037, 0.004], [0.038, 0.07], [0, 0.07]], liquid(0xbfe3e8)));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.03, 16), brass); top.position.y = 0.18; g.add(top);
    const pump = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), brass); pump.position.y = 0.205; g.add(pump);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 8), brass); noz.rotation.z = Math.PI / 2; noz.position.set(0.025, 0.205, 0); g.add(noz);
    return g;
  },
  seaweed: () => flask(0x5fae4a, 'Seaweed', 'tonic'),
  npk: () => flask(0x3f86c8, 'NPK', 'liquid feed'),
  neem() {
    const g = new THREE.Group();
    g.add(lathe([[0, 0], [0.03, 0], [0.031, 0.13], [0.012, 0.16], [0.011, 0.19], [0, 0.19]], glass));
    g.add(lathe([[0, 0.004], [0.027, 0.004], [0.028, 0.12], [0, 0.12]], liquid(0xc9922e)));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.025, 12), cork); c.position.y = 0.2; g.add(c);
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0315, 0.0315, 0.06, 24, 1, true, -1.2, 2.4), label('Neem', 'cold-pressed')); l.position.y = 0.065; g.add(l);
    return g;
  },
  'potting-mix'() {
    const g = new THREE.Group();
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.08, 4, 6, 2), [
      kraft, kraft, kraft, kraft, label('ugaoo', 'potting mix · 5 kg', '#2f6b3f', '#f3ead7', 256, 360), kraft]);
    const p = bag.geometry.attributes.position;   // puff the bag out a little
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) * (1 + 0.6 * (1 - (x / 0.11) ** 2) * (1 - (y / 0.15) ** 2))); }
    bag.geometry.computeVertexNormals(); bag.position.y = 0.15; g.add(bag);
    return g;
  },
  cocopeat() {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, map: tex(128, 128, (c, w, h) => { const r = rng(4); c.fillStyle = '#6b4a2e'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { c.strokeStyle = r() < 0.5 ? '#8a6240' : '#4d3420'; c.lineWidth = 1; c.beginPath(); const x = r() * w, y = r() * h; c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 14, y + (r() - 0.5) * 14); c.stroke(); } }) });
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), m); b.position.y = 0.04;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.202, 0.03, 0.202), label('cocopeat', '', '#f3ead7', '#5a3d22', 256, 64)); band.position.y = 0.04;
    const g = new THREE.Group(); g.add(b, band); return g;
  },
  pebbles() {
    const g = new THREE.Group();
    g.add(lathe([[0, 0], [0.06, 0], [0.062, 0.01], [0.062, 0.14], [0.05, 0.15], [0, 0.15]], glass));
    const r = rng(9), mats = [0xd9d3c7, 0xa9a39a, 0x7d776f, 0xc9b9a0].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
    for (let i = 0; i < 46; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.011 + r() * 0.006, 10, 8), mats[i % 4]); s.scale.y = 0.6;
      const a = r() * 6.28, d = Math.sqrt(r()) * 0.045; s.position.set(Math.cos(a) * d, 0.01 + Math.floor(i / 9) * 0.017 + r() * 0.006, Math.sin(a) * d); g.add(s);
    }
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 24), cork); lid.position.y = 0.16; g.add(lid);
    return g;
  },
  'moss-pole'() {
    const moss = new THREE.MeshStandardMaterial({ roughness: 1, map: tex(128, 256, (c, w, h) => { const r = rng(6); c.fillStyle = '#5b5a2c'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) { c.fillStyle = ['#6f7036', '#47461f', '#7d7a43', '#3d4a1f'][i % 4]; c.fillRect(r() * w, r() * h, 2 + r() * 4, 1 + r() * 3); } }) });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.6, 16), moss); m.position.y = 0.3;
    const g = new THREE.Group(); g.add(m); return g;
  },
  stand() { const s = M.stand(); s.scale.set(0.26, 0.25, 0.26); const g = new THREE.Group(); g.add(s); return g; },
  'grow-light'() {
    const g = new THREE.Group();
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.04), blackPlastic); clip.position.y = 0.015; g.add(clip);
    g.add(tube([v3(0, 0.03, 0), v3(0.01, 0.15, 0), v3(0.05, 0.25, 0), v3(0.11, 0.27, 0)], 0.005, blackPlastic));
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 32), blackPlastic); head.position.set(0.13, 0.26, 0); head.rotation.z = 0.3; g.add(head);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.045, 32), new THREE.MeshBasicMaterial({ color: 0xffd6f5 }));
    glow.position.set(0.127, 0.249, 0); glow.rotation.set(Math.PI / 2, 0, 0.3); glow.rotateX(Math.PI); g.add(glow);
    return g;
  },
  twine() {
    const m = new THREE.MeshStandardMaterial({ color: 0xc2a06a, roughness: 1, map: tex(64, 64, (c, w, h) => { c.fillStyle = '#c2a06a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#9c7c48'; for (let y = 0; y < h; y += 4) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 3); c.stroke(); } }, [1, 6]) });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 24), m); b.position.y = 0.04;
    const g = new THREE.Group(); g.add(b); return g;
  },
};
const kraft = new THREE.MeshStandardMaterial({ color: 0xb48a5a, roughness: 0.95 });
function flask(color, name, sub) {
  const g = new THREE.Group();
  const pts = [[0, 0]]; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI * 0.85; pts.push([Math.cos(a) * 0.06, 0.06 + Math.sin(a) * 0.06]); }
  g.add(lathe(pts.concat([[0.016, 0.15], [0.016, 0.2], [0, 0.2]]), glass));
  const lp = [[0, 0.004]]; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + i / 8 * Math.PI * 0.55; lp.push([Math.cos(a) * 0.056, 0.06 + Math.sin(a) * 0.056]); }
  g.add(lathe(lp.concat([[0, 0.06 + Math.sin(-Math.PI / 2 + Math.PI * 0.55) * 0.056]]), liquid(color)));
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.015, 0.03, 12), cork); c.position.y = 0.205; g.add(c);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.045), label(name, sub)); tag.position.set(0, 0.06, 0.061); g.add(tag);
  return g;
}

const cache = new Map();
/** The model of a product (cloned), real size, base at y = 0. */
export function product(p) {
  if (!cache.has(p.id)) {
    let g;
    if (p.planter) {   // a planter at size M with a little soil
      g = new THREE.Group(); const pot = M.planter(p.planter);
      const d = D.diameterCm(1) / 100; pot.scale.set(d, D.planterHeightCm(p.planter, 1) / 100, d); g.add(pot);
    } else g = (B[p.id] || B.trowel)();
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    cache.set(p.id, g);
  }
  return cache.get(p.id).clone(true);
}

// ---------- the shed ----------
function planks(base, dark, w = 512, h = 512, vertical = true) {
  return tex(w, h, (c) => {
    const r = rng(base.length * 13 + (vertical ? 1 : 2)); const n = 8, s = (vertical ? w : h) / n;
    for (let i = 0; i < n; i++) {
      const l = 0.85 + r() * 0.3; c.fillStyle = shade(base, l);
      if (vertical) c.fillRect(i * s, 0, s, h); else c.fillRect(0, i * s, w, s);
      for (let k = 0; k < 40; k++) {   // grain
        c.strokeStyle = `rgba(40,22,10,${0.05 + r() * 0.1})`; c.lineWidth = 1 + r() * 2; c.beginPath();
        if (vertical) { const x = i * s + r() * s; c.moveTo(x, 0); c.bezierCurveTo(x + (r() - 0.5) * 10, h * 0.3, x + (r() - 0.5) * 10, h * 0.7, x, h); }
        else { const y = i * s + r() * s; c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 10, w * 0.7, y + (r() - 0.5) * 10, w, y); }
        c.stroke();
      }
      if (r() < 0.5) { c.fillStyle = 'rgba(40,20,8,.35)'; c.beginPath(); c.ellipse(vertical ? i * s + s / 2 : r() * w, vertical ? r() * h : i * s + s / 2, 5, 8, 0, 0, 7); c.fill(); }
      c.fillStyle = dark; if (vertical) c.fillRect(i * s, 0, 3, h); else c.fillRect(0, i * s, w, 3);
    }
  });
}
function shade(hex, l) { const c = new THREE.Color(hex); c.multiplyScalar(l); return '#' + c.getHexString(); }
function sign(text, w = 1.3, h = 0.32) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, map: tex(1024, 256, (c, W, H) => {
    c.fillStyle = '#7a5232'; c.fillRect(0, 0, W, H);
    const r = rng(text.length); for (let i = 0; i < 60; i++) { c.strokeStyle = `rgba(40,20,8,${0.08 + r() * 0.1})`; c.beginPath(); const y = r() * H; c.moveTo(0, y); c.bezierCurveTo(W * 0.3, y + 6, W * 0.6, y - 6, W, y); c.stroke(); }
    c.strokeStyle = 'rgba(30,15,5,.6)'; c.lineWidth = 10; c.strokeRect(5, 5, W - 10, H - 10);
    c.fillStyle = '#f5e6c4'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '500 120px Outfit, sans-serif'; c.fillText(text, W / 2, H / 2 + 6);
  }) });
  const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), [m, m, m, m, m, m].map((x, i) => i === 4 ? x : new THREE.MeshStandardMaterial({ color: 0x5e3d22, roughness: 0.8 })));
  return s;
}
function priceTag(p) {
  const m = new THREE.MeshBasicMaterial({ map: tex(256, 112, (c, W, H) => {
    c.fillStyle = '#f6ecd6'; c.beginPath(); c.roundRect(2, 2, W - 4, H - 4, 14); c.fill();
    c.fillStyle = '#2b3a2a'; c.textAlign = 'center'; c.font = '500 30px Outfit, sans-serif';
    const name = p.name.length > 18 ? p.name.slice(0, 17) + '…' : p.name; c.fillText(name, W / 2, 44);
    c.font = '600 34px Outfit, sans-serif'; c.fillStyle = '#2f6b3f'; c.fillText(D.rupees(p.price), W / 2, 88);
  }), transparent: true });
  return new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.07), m);
}

/** The shed: 4.4 m square, a shelf wall on each side with signs, a pendant lamp; every product on a shelf. */
export function buildShop() {
  const room = new THREE.Group(), items = [];
  const R = 2.2, H = 3;
  const wallTex = planks('#8a6440', 'rgba(30,15,5,.55)'); wallTex.wrapS = THREE.RepeatWrapping; wallTex.repeat.set(3, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });
  const floorTex = planks('#6e4a2c', 'rgba(20,10,4,.6)', 512, 512, false); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(2, 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; room.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; room.add(ceil);
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.8 });
  for (const x of [-1.2, 0, 1.2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, R * 2), beamMat); b.position.set(x, H - 0.09, 0); room.add(b); }

  // pendant lamp over the middle
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7), blackPlastic); cord.position.y = H - 0.35; room.add(cord);
  const shadeM = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.18, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x2f4a36, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }));
  shadeM.position.y = H - 0.75; room.add(shadeM);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 16), new THREE.MeshBasicMaterial({ color: 0xfff1c9 })); bulb.position.y = H - 0.84; room.add(bulb);
  const lamp = new THREE.PointLight(0xffd9a0, 9, 9, 1.4); lamp.position.y = H - 0.9; lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.002; room.add(lamp);
  room.add(new THREE.HemisphereLight(0xffe7c4, 0x3a2614, 1.1));

  const shelfMat = new THREE.MeshPhysicalMaterial({ color: 0x9a6a3e, roughness: 0.6, clearcoat: 0.2, map: planks('#9a6a3e', 'rgba(30,15,5,.4)', 256, 256, false) });
  const groups = [
    ['Pots & planters', D.potProducts()],
    ['Tools', D.PRODUCTS.filter(p => p.cat === 'tools')],
    ['Plant tonics', D.PRODUCTS.filter(p => p.cat === 'care' || p.cat === 'soil')],
    ['Support', D.PRODUCTS.filter(p => p.cat === 'support')],
  ];
  const rows = [0.62, 1.12, 1.62];
  groups.forEach(([title, list], wi) => {
    const wall = new THREE.Group(); wall.rotation.y = -wi * Math.PI / 2;   // wall 0 straight ahead, then to the right
    const back = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, H), wallMat); back.position.set(0, H / 2, -R); back.receiveShadow = true; wall.add(back);
    const sg = sign(title); sg.position.set(0, 2.35, -R + 0.05); wall.add(sg);
    for (const y of rows) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.035, 0.34), shelfMat); board.position.set(0, y, -R + 0.17); board.castShadow = board.receiveShadow = true; wall.add(board);
      for (const x of [-1.4, 0, 1.4]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.26), shelfMat); br.position.set(x, y - 0.085, -R + 0.13); wall.add(br); }
    }
    // spread the products over the rows, front of the shelf, evenly
    const perRow = Math.ceil(list.length / rows.length);
    list.forEach((p, i) => {
      const row = Math.floor(i / perRow), n = Math.min(perRow, list.length - row * perRow), col = i - row * perRow;
      const x = (col - (n - 1) / 2) * Math.min(0.7, 3 / n);
      const obj = product(p);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
      const fit = Math.min(1.6, 0.42 / Math.max(size.x, size.y, size.z));   // small things are shown a bit bigger on the shelf
      obj.scale.multiplyScalar(Math.max(1, fit * 0.85));
      obj.position.set(x, rows[row] + 0.0175, -R + 0.19);
      obj.rotation.y = (p.id.length % 3 - 1) * 0.3;
      const pivot = new THREE.Group(); pivot.add(obj); wall.add(pivot);
      const tag = priceTag(p); tag.position.set(x, rows[row] - 0.03, -R + 0.345); wall.add(tag);
      // a generous invisible box makes small things easy to tap
      const b2 = new THREE.Box3().setFromObject(obj), hs = b2.getSize(new THREE.Vector3());
      const hit = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.3, hs.x + 0.08), Math.max(0.3, hs.y + 0.08), 0.3), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(x, rows[row] + Math.max(0.3, hs.y + 0.08) / 2, -R + 0.19); hit.userData.item = items.length; wall.add(hit);
      items.push({ product: p, obj, hit, wall });
    });
    room.add(wall);
  });
  // a few plants standing in the corners
  [['monstera', 'aged-stone'], ['birdofparadise', 'sand-concrete'], ['olive', 'oat-matte'], ['fiddleleaf', 'charcoal-granite']].forEach(([id, pot], i) => {
    const plant = D.PLANTS.find(p => p.id === id), planter = D.PLANTERS.find(p => p.id === pot);
    const g = new THREE.Group(), d = 0.32, ph = D.planterHeightCm(planter, 3) / 100 * 1.15;
    const pt = M.planter(planter); pt.scale.set(d, ph, d); g.add(pt);
    const f = M.foliage(id); f.userData.setAge(0.85); f.position.y = ph * 0.92; f.scale.setScalar(1.25); g.add(f);
    const a = Math.PI / 4 + i * Math.PI / 2; g.position.set(-Math.sin(a) * (R - 0.35) * 1.18, 0, -Math.cos(a) * (R - 0.35) * 1.18);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    room.add(g);
  });
  return { room, items };
}
