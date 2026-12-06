// UGAO SPACE — a room around the plant on the plant page, so its size reads against things everyone knows:
// a sofa (seat 44 cm, back 84 cm) in the living room, a bed and a bedside table in the bedroom.
// Real sizes in metres. The plant stands at the origin; the back wall is behind it, a tall window in the
// left wall lets the sun in from one side.
//   buildRoom(kind) → THREE.Group with userData.place(radius) to keep the furniture clear of a wide plant
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const ROOM_KINDS = [['living', 'Living room'], ['bedroom', 'Bedroom'], ['none', 'Plain']];
export const WALL_Z = -0.75, WIN_X = -1.6;   // back wall, left (window) wall
export const SUN_POS = new THREE.Vector3(-3.6, 2.5, 1.25);   // low afternoon sun through the window

// ---------- the time of day: where the sun is, how warm it is, what the window shows ----------
// The window faces the sun's path: it rises low on the back-left (morning), climbs, and sets low on the front-left.
export const DAY = { from: 6, to: 21, start: 15 };
const C = (h) => new THREE.Color(h);
const SKY = [[5.5, C(0x1d2a44)], [6.3, C(0xffc9a8)], [8, C(0xfff0dc)], [12.5, C(0xeef4ff)], [16.5, C(0xfff0d8)], [18.4, C(0xffb27a)], [19.2, C(0x5a4a6a)], [20, C(0x1d2a44)], [22, C(0x1d2a44)]];
function ramp(stops, t) {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const [t0, a] = stops[i - 1], [t1, b] = stops[i]; return a.clone().lerp(b, (t - t0) / (t1 - t0)); }
  return stops[stops.length - 1][1].clone();
}
export function timeLabel(t) {
  const h = Math.floor(t), mm = Math.round((t - h) * 60), h12 = ((h + 11) % 12) + 1;
  const part = t < 11 ? 'Morning' : t < 14 ? 'Midday' : t < 18 ? 'Afternoon' : t < 19.3 ? 'Sunset' : 'Night';
  return `${h12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'} · ${part}`;
}
/** Light for an hour of the day (6 … 21). */
export function lightAt(t) {
  const f = (t - 6.2) / 13, up = f > 0 && f < 1 ? Math.sin(f * Math.PI) : 0;   // sun up 6:12 → 19:12
  const el = THREE.MathUtils.degToRad(7 + 50 * up);
  const z = THREE.MathUtils.lerp(-0.9, 2.6, Math.min(1, Math.max(0, f)));   // evening sun comes from the front-left and lands on the back wall
  const sunPos = new THREE.Vector3(-3.6, Math.min(5, 3.6 * Math.tan(el)) + 0.4, z);
  const strength = THREE.MathUtils.smoothstep(up, 0, 0.1);                 // fades in at sunrise, out at sunset
  const sunColor = C(0xff7a30).lerp(C(0xfff4e6), THREE.MathUtils.smoothstep(up, 0.08, 0.55));
  const night = 1 - THREE.MathUtils.smoothstep(up, 0, 0.12) * (f > 0 && f < 1 ? 1 : 0);
  return {
    sunPos, sunColor, sunI: 3.2 * strength,
    hemiI: 0.05 + 0.55 * (1 - night) * (0.55 + 0.45 * up), hemiSky: C(0x5a6c96).lerp(C(0xffffff), 1 - night),
    envI: 0.03 + 0.25 * (1 - night) * (0.5 + 0.5 * up), sky: ramp(SKY, t), night,
  };
}
/** Show a time of day in the room: the window glows the colour of the sky and the lights come on after dark. */
export function setRoomTime(room, t) { const L = lightAt(t); mats().sky.color.copy(L.sky); room?.userData.night?.(L.night); return L; }

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function tex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const mat = (color, rough = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
function box(w, h, d, m, x, y, z, r = 0) {
  const g = r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o;
}

// ---------- materials, made once ----------
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const oak = tex(1024, 1024, (c, w, h) => {      // oak boards, 18 cm wide, staggered joints
    const r = rng(11), n = 8, s = h / n;
    for (let i = 0; i < n; i++) {
      let x = -r() * w;
      while (x < w) {
        const L = w * (0.45 + r() * 0.5), l = 0.9 + r() * 0.18;
        c.fillStyle = `rgb(${Math.round(196 * l)},${Math.round(160 * l)},${Math.round(118 * l)})`; c.fillRect(x, i * s, L, s);
        for (let k = 0; k < 26; k++) {
          c.strokeStyle = `rgba(110,72,38,${0.05 + r() * 0.09})`; c.lineWidth = 1 + r() * 1.5; c.beginPath();
          const y = i * s + r() * s; c.moveTo(x, y); c.bezierCurveTo(x + L * 0.3, y + (r() - 0.5) * 6, x + L * 0.6, y + (r() - 0.5) * 6, x + L, y); c.stroke();
        }
        c.fillStyle = 'rgba(70,45,22,.45)'; c.fillRect(x, i * s, 2, s);
        x += L;
      }
      c.fillStyle = 'rgba(70,45,22,.4)'; c.fillRect(0, i * s, w, 2);
    }
  }, [3, 3]);
  const plaster = tex(256, 256, (c, w, h) => {
    const r = rng(3); c.fillStyle = '#ddd3c3'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '150,130,100'},${0.03 + r() * 0.04})`; c.fillRect(r() * w, r() * h, 2, 2); }
  }, [6, 3]);
  const weave = (base, seed) => tex(128, 128, (c, w, h) => {
    const r = rng(seed); c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; c.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { c.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`; c.fillRect(x, 0, 1, h); }
  }, [6, 6]);
  const rug = tex(512, 512, (c, w, h) => {
    c.fillStyle = '#d9cdb8'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#b9a789'; c.lineWidth = 10; c.strokeRect(26, 26, w - 52, h - 52);
    c.lineWidth = 3; c.strokeRect(48, 48, w - 96, h - 96);
    const r = rng(8); for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '110,90,60'},${0.05 + r() * 0.06})`; c.fillRect(r() * w, r() * h, 2, 2); }
  });
  const art = tex(512, 360, (c, w, h) => {            // a calm abstract print: hills and a sun
    c.fillStyle = '#efe6d4'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d49b6a'; c.beginPath(); c.arc(w * 0.68, h * 0.36, h * 0.15, 0, 7); c.fill();
    c.fillStyle = '#7d9a78'; c.beginPath(); c.moveTo(0, h * 0.75); c.bezierCurveTo(w * 0.3, h * 0.45, w * 0.55, h * 0.6, w, h * 0.52); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    c.fillStyle = '#2f5a40'; c.beginPath(); c.moveTo(0, h * 0.88); c.bezierCurveTo(w * 0.35, h * 0.7, w * 0.6, h * 0.92, w, h * 0.78); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  });
  MATS = {
    floor: new THREE.MeshStandardMaterial({ map: oak, roughness: 0.55 }),
    wall: new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 }),
    skirting: mat(0xf3eee6, 0.6),
    frame: mat(0xf7f3ec, 0.5),
    sky: new THREE.MeshBasicMaterial({ color: 0xfff3dc }),
    sheer: new THREE.MeshStandardMaterial({ color: 0xfaf6ee, roughness: 1, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    sofa: new THREE.MeshStandardMaterial({ map: weave('#c9bfae', 5), roughness: 1 }),
    cushionA: new THREE.MeshStandardMaterial({ map: weave('#c07a52', 6), roughness: 1 }),
    cushionB: new THREE.MeshStandardMaterial({ map: weave('#3f6b4d', 7), roughness: 1 }),
    teak: mat(0x7a4e2c, 0.55),
    darkWood: mat(0x4a3322, 0.6),
    linen: new THREE.MeshStandardMaterial({ map: weave('#f4f0e8', 9), roughness: 1 }),
    duvet: new THREE.MeshStandardMaterial({ map: weave('#a9b8a0', 10), roughness: 1 }),
    throwM: new THREE.MeshStandardMaterial({ map: weave('#d8b98c', 12), roughness: 1 }),
    headboard: new THREE.MeshStandardMaterial({ map: weave('#8a9a86', 13), roughness: 1 }),
    rug: new THREE.MeshStandardMaterial({ map: rug, roughness: 1 }),
    art: new THREE.MeshStandardMaterial({ map: art, roughness: 0.8 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.85, roughness: 0.3 }),
    shade: new THREE.MeshStandardMaterial({ color: 0xf6ead2, roughness: 0.9, emissive: 0xffd9a0, emissiveIntensity: 0.35, side: THREE.DoubleSide }),
    book: [0x2f5a40, 0xc07a52, 0xe6dcc6].map(c => mat(c, 0.8)),
  };
  return MATS;
}

// ---------- the shell: floor, back wall, left wall with a tall window, ceiling ----------
function shell(m) {
  const g = new THREE.Group(), H = 2.8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), m.floor);
  floor.position.set(1.5, 0, 2.5); floor.receiveShadow = true; g.add(floor);
  const back = box(9, H, 0.1, m.wall, 1.5, H / 2, WALL_Z - 0.05); g.add(back);
  g.add(box(9, 0.09, 0.02, m.skirting, 1.5, 0.045, WALL_Z + 0.01));
  // left wall, built around the window opening (z −0.55 … 0.95, y 0.35 … 2.35)
  const z0 = -0.55, z1 = 0.95, y0 = 0.35, y1 = 2.35, T = 0.12, x = WIN_X - T / 2;
  const zMin = WALL_Z, zMax = 5;
  g.add(box(T, H, z0 - zMin, m.wall, x, H / 2, (zMin + z0) / 2));
  g.add(box(T, H, zMax - z1, m.wall, x, H / 2, (z1 + zMax) / 2));
  g.add(box(T, y0, z1 - z0, m.wall, x, y0 / 2, (z0 + z1) / 2));
  g.add(box(T, H - y1, z1 - z0, m.wall, x, (H + y1) / 2, (z0 + z1) / 2));
  g.add(box(0.02, 0.09, zMax - z1, m.skirting, WIN_X + 0.01, 0.045, (z1 + zMax) / 2));
  // window frame, mullions and a sill
  const fw = 0.05, fz = (z0 + z1) / 2, fl = z1 - z0, fh = y1 - y0, fy = (y0 + y1) / 2;
  for (const zz of [z0 + fw / 2, z1 - fw / 2, fz]) g.add(box(0.07, fh, zz === fz ? 0.035 : fw, m.frame, WIN_X - 0.03, fy, zz));
  for (const yy of [y0 + fw / 2, y1 - fw / 2, y0 + fh * 0.62]) g.add(box(0.07, yy === y0 + fh * 0.62 ? 0.035 : fw, fl, m.frame, WIN_X - 0.03, yy, fz));
  g.add(box(0.2, 0.035, fl + 0.12, m.frame, WIN_X + 0.04, y0 - 0.01, fz));
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(fl * 3, fh * 2).rotateY(Math.PI / 2), m.sky); sky.position.set(WIN_X - 0.9, fy, fz); g.add(sky);
  // a sheer curtain gathered at the back edge of the window
  const cg = new THREE.PlaneGeometry(0.42, 2.45, 24, 1), p = cg.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 38) * 0.025);
  cg.rotateY(Math.PI / 2); cg.computeVertexNormals();
  const curtain = new THREE.Mesh(cg, m.sheer); curtain.position.set(WIN_X + 0.09, 1.3, z0 - 0.06); curtain.castShadow = true; g.add(curtain);
  g.add(box(0.025, 0.025, fl + 0.7, m.brass, WIN_X + 0.1, 2.55, fz - 0.1));
  // ceiling: keeps the sun out except through the window
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(Math.PI / 2), mat(0xf3eee6, 1)); ceil.position.set(1.5, H, 2.5); ceil.castShadow = true; g.add(ceil);
  return g;
}

// ---------- furniture ----------
function sofa(m) {
  const g = new THREE.Group(), W = 2.0, D = 0.9;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.04, 0.1, 0.04, m.teak, sx * (W / 2 - 0.08), 0.05, sz * (D / 2 - 0.08)));
  g.add(box(W, 0.18, D, m.sofa, 0, 0.19, 0, 0.03));                       // frame
  for (const sx of [-1, 1]) g.add(box(0.18, 0.42, D, m.sofa, sx * (W / 2 - 0.09), 0.39, 0, 0.06));   // arms, 62 cm
  g.add(box(W - 0.36, 0.58, 0.2, m.sofa, 0, 0.55, -D / 2 + 0.1, 0.07)); // back, 84 cm
  for (const sx of [-1, 1]) {
    g.add(box((W - 0.36) / 2 - 0.01, 0.15, D - 0.24, m.sofa, sx * (W - 0.36) / 4, 0.355, 0.1, 0.06));   // seat cushions, 44 cm
    const back = box((W - 0.36) / 2 - 0.03, 0.4, 0.16, m.sofa, sx * (W - 0.36) / 4, 0.63, -D / 2 + 0.26, 0.07); back.rotation.x = -0.12; g.add(back);
  }
  const c1 = box(0.42, 0.42, 0.13, m.cushionA, -0.6, 0.6, -0.17, 0.06); c1.rotation.set(-0.25, 0.25, 0.1); g.add(c1);
  const c2 = box(0.4, 0.4, 0.13, m.cushionB, 0.62, 0.6, -0.17, 0.06); c2.rotation.set(-0.25, -0.2, -0.08); g.add(c2);
  const th = box(0.5, 0.025, 0.7, m.throwM, 0.55, 0.445, 0.12, 0.01); th.rotation.y = 0.15; g.add(th);
  g.userData.width = W; g.userData.depth = D;
  return g;
}
function sideTable(m, h = 0.55) {
  const g = new THREE.Group();
  g.add(box(0.46, 0.035, 0.4, m.teak, 0, h - 0.0175, 0, 0.008));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.03, h - 0.035, 0.03, m.teak, sx * 0.19, (h - 0.035) / 2, sz * 0.16));
  g.add(box(0.4, 0.02, 0.34, m.teak, 0, 0.14, 0));
  return g;
}
function lamp(m) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 24), m.brass); base.position.y = 0.01; g.add(base);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 10), m.brass); stem.position.y = 0.16; g.add(stem);
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.18, 32, 1, true), m.shade); sh.position.y = 0.36; g.add(sh);
  const glow = new THREE.PointLight(0xffd29a, 0.6, 1.6, 2); glow.position.y = 0.33; g.add(glow); g.userData.light = glow;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function books(m) {
  const g = new THREE.Group();
  [[0.24, 0.035, 0.17], [0.21, 0.03, 0.15], [0.19, 0.04, 0.14]].forEach(([w, h, d], i) => {
    const b = box(w, h, d, m.book[i], 0, 0.0175 + i * 0.037, 0, 0.004); b.rotation.y = (i - 1) * 0.12; g.add(b);
  });
  return g;
}
function bed(m) {   // a queen bed, 160 × 205 cm, mattress top at 55 cm, headboard 110 cm
  const g = new THREE.Group(), W = 1.6, L = 2.05;
  g.add(box(W + 0.08, 0.26, L, m.darkWood, 0, 0.17, 0, 0.02));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.05, 0.05, 0.05, m.darkWood, sx * (W / 2 - 0.02), 0.025, sz * (L / 2 - 0.05)));
  g.add(box(W + 0.12, 1.1, 0.1, m.headboard, 0, 0.55, -L / 2 - 0.02, 0.04));
  g.add(box(W, 0.24, L - 0.04, m.linen, 0, 0.42, 0, 0.05));                         // mattress
  const duv = box(W + 0.06, 0.08, L * 0.68, m.duvet, 0, 0.56, L * 0.16, 0.035); g.add(duv);
  const fold = box(W + 0.07, 0.06, 0.28, m.linen, 0, 0.6, L * 0.16 - L * 0.34 + 0.12, 0.03); g.add(fold);
  for (const sx of [-1, 1]) { const p = box(0.62, 0.14, 0.4, m.linen, sx * 0.37, 0.62, -L / 2 + 0.28, 0.06); p.rotation.x = -0.35; g.add(p); }
  const c = box(0.4, 0.32, 0.12, m.cushionB, 0.0, 0.7, -L / 2 + 0.48, 0.05); c.rotation.x = -0.4; g.add(c);
  const th = box(W + 0.1, 0.03, 0.42, m.throwM, 0, 0.615, L / 2 - 0.36, 0.012); g.add(th);
  g.userData.width = W; g.userData.length = L;
  return g;
}
function artFrame(m, w, h) {
  const g = new THREE.Group();
  g.add(box(w, h, 0.03, m.darkWood, 0, 0, 0));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), m.art); pic.position.z = 0.016; g.add(pic);
  return g;
}

/** A room around the plant. `place(radius)` slides the furniture so a wide plant never touches it. */
export function buildRoom(kind) {
  const m = mats(), room = new THREE.Group(); room.name = 'room-' + kind;
  room.add(shell(m));
  const slide = new THREE.Group(); room.add(slide);   // everything that moves with the plant's width
  if (kind === 'living') {
    const s = sofa(m); s.position.set(1.0, 0, WALL_Z + s.userData.depth / 2 + 0.02); slide.add(s);
    const a = artFrame(m, 0.9, 0.62); a.position.set(1.0, 1.55, WALL_Z + 0.02); slide.add(a);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.7).rotateX(-Math.PI / 2), m.rug); rug.position.set(0.7, 0.004, 0.75); rug.receiveShadow = true; room.add(rug);
    room.userData.place = r => { slide.position.x = Math.max(0.42, r + 0.14); };
  } else {
    const t = sideTable(m); t.position.set(0.25, 0, WALL_Z + 0.26); slide.add(t);
    const l = lamp(m); l.position.set(0.25, 0.55, WALL_Z + 0.22); slide.add(l);
    const bk = books(m); bk.position.set(0.3, 0.55, WALL_Z + 0.36); slide.add(bk);
    const b = bed(m); b.position.set(0.25 + 0.23 + 0.06 + b.userData.width / 2 + 0.04, 0, WALL_Z + b.userData.length / 2 + 0.02); slide.add(b);
    const a = artFrame(m, 0.7, 0.5); a.position.set(b.position.x, 1.55, WALL_Z + 0.02); slide.add(a);
    room.userData.place = r => { slide.position.x = Math.max(0.12, r - 0.05); };
  }
  // a warm ceiling light, off by day, that comes on as it gets dark
  const ceilingLight = new THREE.PointLight(0xffd6a0, 0, 7, 1.6); ceilingLight.position.set(0.8, 2.6, 0.9); room.add(ceilingLight);
  const lamps = []; room.traverse(o => { if (o.userData.light) lamps.push(o.userData.light); });
  room.userData.night = n => { ceilingLight.intensity = 1.6 * n; for (const l of lamps) l.intensity = 0.6 + 2.4 * n; m.shade.emissiveIntensity = 0.35 + 1.4 * n; };
  room.traverse(o => { if (o.isMesh && o.material !== m.sky) o.receiveShadow = true; });
  return room;
}
