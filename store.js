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
  'potting-mix': () => sack({ bg: '#2f6b3f', name: 'Potting mix', kg: '5 kg', soil: ['#3b2a1c', '#4a3422', '#2c1f14'], bits: '#f2efe8', kind: 'fine' }),
  'garden-soil': () => sack({ w: 0.26, h: 0.34, d: 0.1, bg: '#8a3b22', name: 'Garden soil', kg: '10 kg', soil: ['#7a3b22', '#94492a', '#5e2c18'], kind: 'fine' }),
  'aroid-mix': () => sack({ bg: '#1f3d33', name: 'Aroid mix', kg: '5 kg', soil: ['#3b2a1c', '#6b4527', '#1c1c1c'], bits: '#efece4', kind: 'chunky' }),
  'cactus-mix': () => sack({ w: 0.2, h: 0.27, bg: '#c49a5c', ink: '#3a2a14', name: 'Cactus mix', kg: '3 kg', soil: ['#a88a62', '#cdb48a', '#7c6446'], bits: '#e9e3d6', kind: 'grit' }),
  'orchid-mix': () => sack({ w: 0.18, h: 0.25, bg: '#5d4680', name: 'Orchid bark', kg: '2 kg', soil: ['#7a4a28', '#9a6236', '#5a3620'], bits: '#7d8a4a', kind: 'chunky' }),
  perlite: () => sack({ w: 0.16, h: 0.22, d: 0.07, bg: '#ecebe6', ink: '#2f6b3f', name: 'Perlite', kg: '2 L', soil: ['#f7f6f2', '#dedcd4', '#ffffff'], kind: 'beads' }),
  vermicompost: () => sack({ bg: '#a87d4e', ink: '#2a1d10', name: 'Vermicompost', kg: '5 kg', soil: ['#2a1c12', '#3a2818', '#1e140c'], kind: 'fine' }),
  'cow-manure': () => sack({ bg: '#55652b', name: 'Cow manure', kg: '5 kg', soil: ['#4a3a24', '#5c4a2e', '#3a2c1a'], bits: '#8a7a4a', kind: 'fine' }),
  'leaf-compost': () => sack({ bg: '#34502a', name: 'Leaf compost', kg: '5 kg', soil: ['#3a2a1a', '#4f3820', '#6b4a24'], bits: '#7a5a2a', kind: 'chunky' }),
  'bone-meal': () => sack({ w: 0.14, h: 0.2, d: 0.06, bg: '#efe4cc', ink: '#5a3d22', name: 'Bone meal', kg: '1 kg', soil: ['#e6dcc6', '#d8ccb0', '#f2ead8'], kind: 'fine', pouch: true }),
  'mustard-cake': () => sack({ w: 0.14, h: 0.2, d: 0.06, bg: '#d39a22', ink: '#3a2a10', name: 'Mustard cake', kg: '1 kg', soil: ['#6a4a22', '#82602e', '#4e3618'], kind: 'grit', pouch: true }),
  cultivator() {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.12, 12), teak); h.position.y = 0.06; g.add(h);
    const fer = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.02, 12), steel); fer.position.y = 0.128; g.add(fer);
    for (const x of [-0.026, 0, 0.026]) g.add(tube([v3(0, 0.135, 0), v3(x * 0.6, 0.18, 0.01), v3(x, 0.235, 0.03), v3(x, 0.265, 0.07), v3(x, 0.25, 0.1)], 0.005, steel));
    return g;
  },
  scoop() {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.17, 28, 1, true, -Math.PI * 0.65, Math.PI * 1.3), m);
    body.rotation.x = Math.PI / 2; body.position.set(0, 0.055, 0.02); g.add(body);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.05, 28, -Math.PI * 1.15, Math.PI * 1.3), m); cap.position.set(0, 0.055, -0.065); g.add(cap);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 12), teak); hd.rotation.x = Math.PI / 2; hd.position.set(0, 0.06, -0.115); g.add(hd);
    g.rotation.y = 0.7; const o = new THREE.Group(); o.add(g); return o;
  },
  dibber() {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.17, 20), teak); c.rotation.x = Math.PI; c.position.y = 0.085; g.add(c);
    for (let i = 1; i <= 4; i++) { const y = 0.17 - i * 0.03, r = new THREE.Mesh(new THREE.TorusGeometry(0.02 * y / 0.17 + 0.0008, 0.0012, 6, 24), brass); r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r); }
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.09, 6, 12), teak); t.rotation.z = Math.PI / 2; t.position.y = 0.19; g.add(t);
    return g;
  },
  'pruning-saw'() {
    const g = new THREE.Group();
    g.add(tube([v3(0, 0.0, 0), v3(0.006, 0.06, 0), v3(0.0, 0.12, 0)], 0.014, rubberRed));
    const sh = new THREE.Shape(); const N = 26;
    for (let i = 0; i <= N; i++) { const t = i / N, y = 0.12 + t * 0.2, x = 0.03 * Math.sin(t * 1.4) - 0.022 * (1 - t * 0.6) - (i % 2 ? 0.005 : 0); i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
    for (let i = N; i >= 0; i--) { const t = i / N, y = 0.12 + t * 0.2, x = 0.03 * Math.sin(t * 1.4) + 0.016 * (1 - t * 0.7); sh.lineTo(x, y); }
    const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.002, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.55, roughness: 0.3 })); blade.position.z = -0.001; g.add(blade);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 12), brass); bolt.rotation.x = Math.PI / 2; bolt.position.y = 0.115; g.add(bolt);
    return g;
  },
  sprayer() {
    const g = new THREE.Group(), plastic = new THREE.MeshPhysicalMaterial({ color: 0xe8efe9, roughness: 0.35, transmission: 0.5, thickness: 0.02, transparent: true, opacity: 0.8 });
    g.add(lathe([[0, 0], [0.055, 0], [0.06, 0.02], [0.06, 0.15], [0.04, 0.18], [0.025, 0.19], [0, 0.19]], plastic));
    g.add(lathe([[0, 0.004], [0.054, 0.004], [0.056, 0.09], [0, 0.09]], liquid(0x9cc46a)));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 20), new THREE.MeshStandardMaterial({ color: 0x2f6b3f, roughness: 0.4 })); neck.position.y = 0.2; g.add(neck);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 10), blackPlastic); pump.position.y = 0.245; g.add(pump);
    const knob = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.05, 4, 10), new THREE.MeshStandardMaterial({ color: 0x2f6b3f, roughness: 0.4 })); knob.rotation.z = Math.PI / 2; knob.position.y = 0.28; g.add(knob);
    g.add(tube([v3(0.02, 0.2, 0), v3(0.07, 0.22, 0), v3(0.12, 0.25, 0)], 0.004, brass));
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.02, 10), brass); tip.position.set(0.125, 0.255, 0); tip.rotation.z = -1.0; g.add(tip);
    return g;
  },
  gloves() {
    const g = new THREE.Group();
    const cloth = new THREE.MeshStandardMaterial({ roughness: 1, map: tex(64, 64, (c, w, h) => { c.fillStyle = '#7fa36a'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(40,60,30,.25)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1); for (let x = 0; x < w; x += 3) c.fillRect(x, 0, 1, h); }, [3, 3]) });
    const cuff = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 1 });
    const grip = new THREE.MeshStandardMaterial({ color: 0x2c4a33, roughness: 0.7 });
    [[-0.025, 0, -0.012, 0.12], [0.03, 0.01, 0.012, -0.1]].forEach(([x, y0, z, tilt], k) => {
      const one = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.05, 20), cuff); c.scale.z = 0.4; c.position.y = 0.025; one.add(c);
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.028, 3, 3, 1), k ? grip : cloth); palm.position.y = 0.1; one.add(palm);
      [[-0.03, 0.055], [-0.01, 0.068], [0.01, 0.064], [0.03, 0.05]].forEach(([fx, L]) => {
        const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, L, 4, 10), k ? grip : cloth); f.position.set(fx, 0.15 + L / 2, 0); one.add(f);
      });
      const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.04, 4, 10), k ? grip : cloth); th.position.set(0.05, 0.1, 0); th.rotation.z = -0.8; one.add(th);
      one.position.set(x, y0, z); one.rotation.z = tilt; if (k) one.scale.x = -1; g.add(one);
    });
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

// a puffed bag of soil or manure, standing up, with a printed front and a window that shows what is inside
function soilPatch(c, x, y, w, h, cols, bits, kind) {
  const r = rng(cols[0].length * 7 + w);
  c.fillStyle = cols[0]; c.fillRect(x, y, w, h);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const n = kind === 'fine' ? 900 : kind === 'grit' ? 700 : kind === 'beads' ? 260 : 140;
  for (let i = 0; i < n; i++) {
    const px = x + r() * w, py = y + r() * h;
    if (kind === 'chunky') { c.fillStyle = cols[i % 3]; c.save(); c.translate(px, py); c.rotate(r() * 3); c.fillRect(-6, -3, 6 + r() * 10, 4 + r() * 5); c.restore(); }
    else if (kind === 'beads') { c.fillStyle = cols[i % 3]; c.beginPath(); c.arc(px, py, 2 + r() * 3, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.08)'; c.stroke(); }
    else { c.fillStyle = cols[i % 3]; c.fillRect(px, py, kind === 'grit' ? 2 + r() * 3 : 1 + r() * 2, kind === 'grit' ? 2 + r() * 3 : 1 + r() * 2); }
  }
  if (bits) for (let i = 0; i < 70; i++) { c.fillStyle = bits; c.beginPath(); c.arc(x + r() * w, y + r() * h, 1.5 + r() * 2, 0, 7); c.fill(); }
  c.restore();
}
function sack({ w = 0.22, h = 0.3, d = 0.08, bg, ink = '#f3ead7', name, kg, soil, bits, kind = 'fine', pouch = false }) {
  const W = 256, H = Math.round(256 * h / w);
  const front = new THREE.MeshStandardMaterial({ roughness: pouch ? 0.45 : 0.8, map: tex(W, H, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(0, 0, W, H * 0.16);
    c.fillStyle = ink; c.textAlign = 'center';
    c.font = `600 ${Math.round(W * 0.11)}px Outfit, sans-serif`; c.fillText('ugaoo', W / 2, H * 0.12);
    c.font = `600 ${Math.round(W * (name.length > 10 ? 0.115 : 0.14))}px Outfit, sans-serif`; c.fillText(name, W / 2, H * 0.3);
    c.font = `400 ${Math.round(W * 0.085)}px Outfit, sans-serif`; c.fillText(kg, W / 2, H * 0.4);
    const px = W * 0.14, py = H * 0.47, pw = W * 0.72, ph = H * 0.38;
    soilPatch(c, px, py, pw, ph, soil, bits, kind);
    c.strokeStyle = ink; c.lineWidth = 3; c.beginPath(); c.roundRect(px, py, pw, ph, 14); c.stroke();
    c.font = `400 ${Math.round(W * 0.06)}px Outfit, sans-serif`; c.fillText('100% organic', W / 2, H * 0.94);
  }) });
  const side = new THREE.MeshStandardMaterial({ color: new THREE.Color(bg).multiplyScalar(0.85), roughness: pouch ? 0.45 : 0.85 });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 6, 8, 2), [side, side, side, side, front, side]);
  const p = bag.geometry.attributes.position;   // puff the middle out and pinch the top and bottom flat
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), ux = x / (w / 2), uy = y / (h / 2);
    const puff = (1 - ux * ux) * (1 - Math.max(0, uy) ** 4 * 0.9) * (1 - Math.max(0, -uy) ** 6 * 0.4);
    p.setZ(i, p.getZ(i) * (0.35 + 0.95 * puff));
    if (uy < 0) p.setX(i, x * (1 + 0.05 * (1 - ux * ux)));
  }
  bag.geometry.computeVertexNormals(); bag.position.y = h / 2;
  const seal = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, h * 0.05, d * 0.32), side); seal.position.y = h * 0.985;
  const g = new THREE.Group(); g.add(bag, seal); return g;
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
  return new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.0875), m);
}

/** The shed: 4.4 m square, a shelf wall on each side with signs, a pendant lamp; every product on a shelf. */
export function buildShop() {
  const room = new THREE.Group(), items = [];
  const R = 1.85, H = 3;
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
    ['Soil & manure', D.PRODUCTS.filter(p => p.cat === 'soil' || p.cat === 'manure')],
    ['Care & support', D.PRODUCTS.filter(p => p.cat === 'care' || p.cat === 'support')],
  ];
  const rows = [0.16, 0.64, 1.12, 1.6];
  groups.forEach(([title, list], wi) => {
    const wall = new THREE.Group(); wall.rotation.y = -wi * Math.PI / 2;   // wall 0 straight ahead, then to the right
    const back = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, H), wallMat); back.position.set(0, H / 2, -R); back.receiveShadow = true; wall.add(back);
    const sg = sign(title); sg.position.set(0, 2.35, -R + 0.05); wall.add(sg);
    for (const y of rows) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.035, 0.34), shelfMat); board.position.set(0, y, -R + 0.17); board.castShadow = board.receiveShadow = true; wall.add(board);
      for (const x of [-1.25, 0, 1.25]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.26), shelfMat); br.position.set(x, y - 0.085, -R + 0.13); wall.add(br); }
    }
    // spread the products over the rows, front of the shelf, evenly (the lower rows take any extra)
    const R4 = rows.length, sizes = rows.map((_, r) => Math.floor(list.length / R4) + (r < list.length % R4 ? 1 : 0));
    list.forEach((p, i) => {
      let row = 0, col = i; while (col >= sizes[row]) col -= sizes[row++];
      const n = sizes[row];
      const x = (col - (n - 1) / 2) * Math.min(0.66, 2.7 / n);
      const obj = product(p);
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
      // every item fills its slot on the shelf: up to 31 cm tall and most of the gap to its neighbours
      const gap = Math.min(0.66, 2.7 / n);
      obj.scale.multiplyScalar(Math.min(0.31 / size.y, gap * 0.62 / Math.max(size.x, size.z), 3));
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
