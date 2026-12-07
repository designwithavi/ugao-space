// UGAO SPACE web AR — everything happens inside this one page.
//  • 3D stage: the chosen plant + planter (+ stand), built in the browser at true scale (metres).
//  • "View in your space" opens the camera *in this page*:
//      Android Chrome (ARCore)  → WebXR immersive-ar with floor hit-testing; our controls float over the camera (DOM overlay).
//      iPhone / iPad Safari     → live camera + motion sensors; the plant is placed on the floor at true scale,
//                                 assuming the phone's height above the floor (Sitting / Standing).
//    Apple's own AR viewer stays available as an optional link for iPhone users who want walk-around tracking.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import * as D from './data.js';
import * as M from './models.js';
import { FloorTracker } from './track.js';
import * as S from './store.js';
import * as R from './room.js';

const $ = id => document.getElementById(id);

// ---------- State (kept in the URL so a look can be shared) ----------
const state = {
  plant: D.PLANTS[0], size: 1, planter: D.PLANTERS.find(x => x.id === D.PLANTS[0].pot), stand: false, years: 0,
  quiz: { room: 0, light: 'bright', care: 1, pets: false, clearance: 160 },
  phoneHeight: 1.4,
};
try { const ph = +localStorage.getItem('ugao.phoneH'); if (ph === 1 || ph === 1.4) state.phoneHeight = ph; } catch { /* private mode */ }
(function readUrl() {
  const u = new URLSearchParams(location.search);
  const p = D.PLANTS.find(x => x.id === u.get('plant')); if (p) { state.plant = p; state.planter = D.PLANTERS.find(x => x.id === p.pot); }
  const pl = D.PLANTERS.find(x => x.id === u.get('planter')); if (pl) state.planter = pl;
  const s = +u.get('size'); if (u.has('size') && s >= 0 && s <= 3) state.size = s;
  if (u.get('stand') === '1') state.stand = true;
})();
function writeUrl() {
  const u = new URLSearchParams({ plant: state.plant.id, size: state.size, planter: state.planter.id, stand: state.stand ? 1 : 0 });
  history.replaceState(history.state, '', `${location.pathname}?${u}${location.hash}`);   // keep our page depth
  renderQr();
}

// ---------- Renderer, scene, lights ----------
const viewer = $('viewer');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.xr.enabled = true;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewer.append(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const hemi = new THREE.HemisphereLight(0xffffff, 0x7a6a55, 1.3); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e0, 2.3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;

// anchor = where the look stands (origin on the stage, a floor point in AR)
const anchor = new THREE.Group(); scene.add(anchor);

// a room around the plant on the plant page (never in AR): a sofa or a bed beside it shows how big it really is
const roomHolder = new THREE.Group(); scene.add(roomHolder);
const rooms = {};
let roomKind = (() => { try { const k = localStorage.getItem('ugao.roomView'); if (R.ROOM_KINDS.some(r => r[0] === k)) return k; } catch { /* private mode */ } return null; })();
const roomOn = () => roomKind !== 'none' && !arMode;
let roomTime = R.DAY.start;
function setRoom(kind) {
  roomKind = kind; try { localStorage.setItem('ugao.roomView', kind); } catch { /* private mode */ }
  roomHolder.clear();
  if (kind !== 'none') { rooms[kind] ||= R.buildRoom(kind); roomHolder.add(rooms[kind]); }
  frameKey = ''; applyLookInfo(); frameStage();
}
const shadow = M.contactShadow(); anchor.add(shadow);
// the sun travels with the plant, so its shadow falls the same way wherever it is placed
sun.position.set(1.1, 3, 1.5); anchor.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.2 }));
ground.receiveShadow = true; ground.position.y = 0.0015; anchor.add(ground);
const limitBar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 0.006),
  new THREE.MeshBasicMaterial({ color: 0xD29B3C, transparent: true, opacity: 0.85 }));
anchor.add(limitBar);
let look = null, lookInfo = { total: 0.6, radius: 0.2 };

const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.15, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);

const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false; controls.enableDamping = true;
controls.minPolarAngle = THREE.MathUtils.degToRad(35); controls.maxPolarAngle = THREE.MathUtils.degToRad(92);
renderer.domElement.style.touchAction = 'pan-y'; // vertical swipes still scroll the page on phones

// ---------- Build the look (same assembly as the Unity PlantRig; metres) ----------
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
function buildLook(s) {
  const { plant, planter } = s;
  const root = new THREE.Group(); root.name = 'UgaoSpaceLook';
  const standH = s.stand ? D.STAND.heightCm / 100 : 0;
  const d = D.diameterCm(s.size) / 100, ph = D.planterHeightCm(planter, s.size) / 100;
  if (s.stand) { const st = M.stand(); st.scale.set(d * 1.15, standH, d * 1.15); root.add(st); }
  const pot = M.planter(planter); pot.position.y = standH; pot.scale.set(d, ph, d); root.add(pot);
  const base = standH + ph * 0.92;
  const f = M.foliage(plant.id); f.position.y = base; root.add(f);
  const { total, fr } = growFoliage(f, s, base, standH);
  root.userData = { foliage: f, base, standH, d };
  return { root, total, radius: Math.max(d * 0.6, fr) };
}
// Growing adds leaves: older plants have more shoots (and the newest are still unfolding), then the whole plant
// is scaled to the height the care data predicts.
const ageFor = s => Math.min(1, 0.5 + 0.14 * s.size / 3 + 0.36 * s.years / 2);
function growFoliage(f, s, base, standH) {
  const total = D.heightAt(s.plant, s.size, s.years) / 100 + standH;
  const h = Math.max(0.05, total - base);
  const { height, radius } = f.userData.setAge(ageFor(s));
  const k = h / height; f.scale.setScalar(k);
  return { total, fr: radius * k };
}

let frameKey = '';
function refreshModel() {
  if (look) anchor.remove(look);
  const { root, total, radius } = buildLook(state);
  look = root; lookInfo = { total, radius }; anchor.add(look);
  collectShoots();
  applyLookInfo();
  frameStage();
}
// Grow slider: grow the plant that is already there (keeps its sway going) instead of rebuilding it
function growNow() {
  if (!look) return refreshModel();
  const u = look.userData, { total, fr } = growFoliage(u.foliage, state, u.base, u.standH);
  lookInfo = { total, radius: Math.max(u.d * 0.6, fr) };
  applyLookInfo();
}
function applyLookInfo() {
  const { total, radius } = lookInfo;
  shadow.scale.setScalar(Math.max(0.25, radius * 2.6));
  const inRoom = roomOn(), sc = sun.shadow.camera;
  roomHolder.visible = inRoom; ground.visible = !inRoom;
  if (inRoom) rooms[roomKind]?.userData.place(radius);
  // in a room the sun comes low through the window on the left; on the plain stage it stays high and to the right
  if (inRoom) {   // the room follows the time of day picked on the slider
    const L = R.setRoomTime(rooms[roomKind], roomTime);
    sun.position.copy(L.sunPos); sun.color.copy(L.sunColor); sun.intensity = L.sunI;
    hemi.intensity = L.hemiI; hemi.color.copy(L.hemiSky); scene.environmentIntensity = L.envI;
  } else {
    sun.position.set(1.1, 3, 1.5); sun.color.set(0xfff4e0); sun.intensity = 2.3;
    hemi.intensity = 1.3; hemi.color.set(0xffffff); scene.environmentIntensity = 0.55;
  }
  const e = inRoom ? 3.4 : Math.max(0.8, total * 0.75, radius * 1.6);
  sc.left = sc.bottom = -e; sc.right = sc.top = e; sc.near = 0.1; sc.far = inRoom ? 12 : 4 + total * 2; sc.updateProjectionMatrix();
  const showLimit = state.quiz.clearance < 250 && state.years > 0;
  limitBar.visible = showLimit;
  limitBar.position.set(0, state.quiz.clearance / 100, 0); limitBar.scale.x = radius * 2 + 0.2;
  for (const id of ['limitTag', 'arLimitTag']) { $(id).hidden = !showLimit; $(id).textContent = `Your space · ${state.quiz.clearance} cm`; }
  for (const id of ['heightTag', 'arHeightTag']) $(id).textContent = `${Math.round(total * 100)} cm`;
}
function frameStage() {

  // Keep the camera fixed while the plant grows, so Grow-Ahead reads as growth
  const key = `${state.plant.id}${state.size}${state.stand}${roomKind}`;
  if (key !== frameKey && !arMode) {
    frameKey = key;
    const maxH = D.heightAt(state.plant, state.size, 2) / 100 + (state.stand ? D.STAND.heightCm / 100 : 0);
    const h0 = D.heightAt(state.plant, state.size, 0) / 100 + (state.stand ? D.STAND.heightCm / 100 : 0);
    const frameH = lerp(h0, maxH, 0.35);
    const vh = viewer.getBoundingClientRect().height || 460;   // the pinned stage on phones is shorter: step back to fit
    const inRoom = roomOn();
    // in a room step back far enough to take in the sofa or bed beside the plant, and look a little towards it
    const r = viewer.getBoundingClientRect(), aspect = (r.width || 400) / (r.height || 460), tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // room: wide enough for about 2 m (the plant and most of the sofa or bed), tall enough for the grown plant
    const roomDist = Math.max(1.0 / (tv * aspect), (Math.max(1.1, maxH + 0.35)) / (2 * tv * 0.8));
    const dist = inRoom ? roomDist : Math.max(0.9, frameH * 2.5 * Math.max(1, 480 / vh));
    controls.target.set(inRoom ? 0.4 : 0, inRoom ? 0.05 + maxH * 0.24 : frameH * 0.36, 0);
    // turning towards the window must stop before the camera passes through that wall, even fully zoomed out
    const toWall = (R.WIN_X + 0.25 - 0.4) / (dist * (inRoom ? 1.25 : 1.8));
    controls.minAzimuthAngle = inRoom ? Math.max(THREE.MathUtils.degToRad(-55), Math.asin(Math.max(-1, toWall))) : -Infinity;
    controls.maxAzimuthAngle = inRoom ? THREE.MathUtils.degToRad(70) : Infinity;
    const az = THREE.MathUtils.degToRad(inRoom ? 12 : 25), po = THREE.MathUtils.degToRad(inRoom ? 75 : 78);
    const tg = controls.target;
    camera.position.set(tg.x + dist * Math.sin(po) * Math.sin(az), tg.y + dist * Math.cos(po), tg.z + dist * Math.sin(po) * Math.cos(az));
    controls.minDistance = dist * 0.5; controls.maxDistance = dist * (inRoom ? 1.25 : 1.8);
    controls.update();
  }
}

// ---------- Sway physics: every shoot is a damped spring pushed by a soft breeze and by pokes ----------
let shoots = [];
function collectShoots() {
  shoots = [];
  look.userData.foliage.traverse(o => { if (o.userData.shoot) shoots.push({ o, k: o.userData.stiff || 1, ph: Math.random() * 6.28, ax: 0, az: 0, vx: 0, vz: 0 }); });
}
function sway(dt, t) {
  dt = Math.min(dt, 1 / 30);
  const gust = 0.45 + 0.55 * Math.max(0, Math.sin(t * 0.31) * Math.sin(t * 0.17 + 1.3));
  for (const s of shoots) {
    if (!s.o.visible) continue;
    const k = 34 * s.k, c = 2.4 * Math.sqrt(k) * 0.3;               // stiffer shoots spring back faster
    const wx = (Math.sin(t * 1.6 + s.ph) * 0.6 + Math.sin(t * 3.7 + s.ph * 2.1) * 0.25) * gust / s.k;
    const wz = (Math.cos(t * 1.2 + s.ph * 1.7) * 0.5 + Math.sin(t * 4.3 + s.ph) * 0.2) * gust / s.k;
    s.vx += (wx - k * s.ax - c * s.vx) * dt; s.vz += (wz - k * s.az - c * s.vz) * dt;
    s.ax += s.vx * dt; s.az += s.vz * dt;
    s.o.rotation.set(s.ax, 0, s.az);
  }
}
// Push the shoots away from a touch (point and direction in world space)
const pokeTmp = new THREE.Vector3(), pokeQ = new THREE.Quaternion();
function poke(point, dir, strength = 1) {
  pokeQ.copy(anchor.quaternion).invert();
  const d = dir.clone().setY(0).normalize().applyQuaternion(pokeQ);
  for (const s of shoots) {
    if (!s.o.visible) continue;
    s.o.getWorldPosition(pokeTmp);
    const near = point ? Math.max(0.25, 1 - pokeTmp.setY(point.y).distanceTo(point) / 0.5) : 0.6;
    const f = 2.6 * strength * near / Math.sqrt(s.k) * (0.7 + Math.random() * 0.6);
    s.vx += d.z * f; s.vz -= d.x * f;
  }
}
const pokeRay = new THREE.Raycaster();
function pokeAt(clientX, clientY, el, cam) {
  if (!look) return false;
  const r = el.getBoundingClientRect();
  pokeRay.setFromCamera({ x: (clientX - r.left) / r.width * 2 - 1, y: 1 - (clientY - r.top) / r.height * 2 }, cam);
  const hit = pokeRay.intersectObject(look.userData.foliage, true).find(h => h.object.visible);
  if (!hit) return false;
  poke(hit.point, pokeRay.ray.direction);
  return true;
}
// On the page: tap the plant to brush it (a drag still turns the view)
let stageDown = null;
renderer.domElement.addEventListener('pointerdown', e => { stageDown = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!arMode && stageDown && Math.hypot(e.clientX - stageDown.x, e.clientY - stageDown.y) < 6) pokeAt(e.clientX, e.clientY, renderer.domElement, camera);
  stageDown = null;
});

// ---------- Labels that follow points in 3D ----------
const tmp = new THREE.Vector3();
function placeTag(el, x, y, z, cam, w, h) {
  if (el.hidden) return;
  tmp.set(x, y, z); anchor.localToWorld(tmp); tmp.project(cam);
  const off = tmp.z > 1 || !anchor.visible;
  el.style.visibility = off ? 'hidden' : 'visible';
  if (!off) el.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px, ${((1 - tmp.y) / 2 * h).toFixed(1)}px) translate(-50%, -150%)`;
}

// ---------- Stage sizing ----------
function resize() {
  if (renderer.xr.isPresenting) return;
  if (arMode === 'camera') {
    const { w, h } = arSize();
    renderer.setSize(w, h, false);
    arCam.aspect = w / h; arCam.fov = cameraFov(); arCam.updateProjectionMatrix();
    fitVideo();
  } else {
    const r = viewer.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  }
}
new ResizeObserver(resize).observe(viewer);
addEventListener('resize', resize);

// ---------- Thumbnails: each plant in its own planter on a green pedestal (rendered once, transparent) ----------
const thumbs = {};
const heroPot = p => D.PLANTERS.find(x => x.id === p.pot) || D.PLANTERS[0];
function renderThumbs() {
  const W = 420, H = 520;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(W, H); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const sc = new THREE.Scene();
  sc.environment = scene.environment; sc.environmentIntensity = 0.6;
  sc.add(new THREE.HemisphereLight(0xf2fff0, 0x3c5a43, 2.0));
  const key = new THREE.DirectionalLight(0xfff3df, 2.8); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6; key.shadow.bias = -0.0004;
  sc.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xbfe8c4, 1.4); sc.add(rim);
  const pedMat = new THREE.MeshPhysicalMaterial({ color: 0x2d5f3e, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.5 });
  const cam = new THREE.PerspectiveCamera(24, W / H, 0.01, 40);
  for (const plant of D.PLANTS) {
    const { root, total, radius } = buildLook({ plant, size: 1, planter: heroPot(plant), stand: false, years: 0 });
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const pr = D.diameterCm(1) / 100 * 0.5 * 1.9, slab = pr * 0.14;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 1.02, slab, 64), pedMat);
    ped.position.y = -slab / 2; ped.receiveShadow = true;
    sc.add(root, ped);
    // fit the whole look (pot, leaves, pedestal) in the frame, seen a little from above
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true).union(new THREE.Box3().setFromObject(ped));
    const c = box.getCenter(new THREE.Vector3()), view = new THREE.Vector3(0.18, 0.24, 0.98).normalize();
    let dist = box.getSize(new THREE.Vector3()).length();
    const corner = new THREE.Vector3();
    for (let it = 0; it < 4; it++) {
      cam.position.copy(c).addScaledVector(view, dist); cam.lookAt(c); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      let m = 0;
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
        m = Math.max(m, Math.abs(corner.x) / 1.08, Math.abs(corner.y) / 0.9);   // box corners overshoot the leaves sideways
      }
      dist *= 0.15 + 0.85 * m;
    }
    cam.position.copy(c).addScaledVector(view, dist); cam.lookAt(c);
    key.position.set(total * 1.2, total * 2.6, total * 1.4); key.target.position.set(0, total * 0.3, 0);
    const e = Math.max(total, radius * 2) * 0.8, kc = key.shadow.camera; kc.left = kc.bottom = -e; kc.right = kc.top = e; kc.near = 0.05; kc.far = total * 6; kc.updateProjectionMatrix();
    rim.position.set(-total, total * 1.5, -total * 1.5);
    r.render(sc, cam);
    thumbs[plant.id] = r.domElement.toDataURL('image/png');
    sc.remove(root, ped); ped.geometry.dispose();
  }
  r.dispose(); r.forceContextLoss();
}

// ---------- Saved plants and cart (kept on this device) ----------
const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: keep in memory only */ } },
};
const saved = new Set(store.get('ugao.saved', []));
let cart = store.get('ugao.cart', []); // [{ plant, size, planter, stand, qty }]
const quizSaved = store.get('ugao.space', null);
if (quizSaved) Object.assign(state.quiz, quizSaved);

// Micro-animations: replay a CSS animation class on an element, and let a grid of cards rise in once
function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
function enterGrid(grid) { grid.classList.add('enter'); clearTimeout(grid._enter); grid._enter = setTimeout(() => grid.classList.remove('enter'), 1400); }
let cardsEnter = true, booting = true;   // while the loading screen is up the cards wait to rise
function toggleSaved(id) {
  saved.has(id) ? saved.delete(id) : saved.add(id);
  store.set('ugao.saved', [...saved]);
  toast(saved.has(id) ? 'Saved' : 'Removed from saved');
}

// ---------- Icons ----------
const ICON = {
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>',
  sprout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-9"/><path d="M12 12C12 7 8.5 5 4 5c0 4.5 3 7 8 7Zm0 0c0-4 3-6.5 8-6.5 0 4.5-3.5 6.5-8 6.5Z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11Z"/></svg>',
  hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-1V4.5a1.5 1.5 0 0 1 3 0V12m0-6.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7 6 6 0 0 1-5-2.7L3.4 15a1.5 1.5 0 0 1 2.4-1.8L8 15"/></svg>',
  filter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5L4 5Z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>',
};

// ---------- Helpers ----------
const chip = (label, on, onClick, extra = '') => {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.setAttribute('aria-pressed', on);
  b.innerHTML = label + (extra ? `<small>${extra}</small>` : ''); b.onclick = onClick; return b;
};
const verdictFor = p => D.jagahCheck(p, state.plant === p ? state.size : 1, state.planter, state.stand, state.quiz, false);
const shortVerdict = v => v.level === 0 ? 'Happy here' : v.headline.length > 22 ? (v.level === 1 ? 'Needs a tweak' : 'Not for this spot') : v.headline;
const lookPrice = l => l.plant.prices[l.size] + l.planter.price + (l.stand ? D.STAND.price : 0);
const CARE_TAG = ['Easy care', 'Weekly care', 'Needs regular care'];

// =====================================================================
//  Explore
// =====================================================================
const filters = { lowLight: false, petSafe: false, easy: false, flowering: false, picks: false };
let showSaved = false, query = '';
const FILTERS = [
  ['lowLight', 'Low light', p => p.fit.low === D.FIT.Good],
  ['petSafe', 'Pet-safe', p => p.petSafe],
  ['easy', 'Easy care', p => p.care === 0],
  ['flowering', 'Flowering', p => p.flowering],
  ['picks', 'Jackie’s picks', p => p.jackie],
];

function buildFilters() {
  const host = $('filters'); host.innerHTML = '';
  for (const [key, label] of FILTERS) {
    const b = chip(label + (filters[key] ? ` ${ICON.x}` : ''), filters[key], () => { filters[key] = !filters[key]; buildHome(); });
    host.append(b);
  }
}

function plantCard(p) {
  const v = verdictFor(p);
  const b = document.createElement('div');
  b.className = `card l${v.level}`; b.setAttribute('role', 'listitem'); b.tabIndex = 0; b.dataset.id = p.id;
  b.innerHTML = `<div class="img"><img alt="" src="${thumbs[p.id] || ''}"></div>
    ${p.jackie ? `<span class="pick" title="Jackie’s pick">${ICON.sprout}</span>` : ''}
    <div class="info"><b>${p.name}</b><span class="p">${D.rupees(p.prices[1])}</span><span class="fit"><i></i>${shortVerdict(v)}</span></div>`;
  const fav = document.createElement('button');
  fav.className = 'icon-btn fav'; fav.type = 'button'; fav.innerHTML = ICON.heart;
  fav.setAttribute('aria-label', `Save ${p.name}`); fav.setAttribute('aria-pressed', saved.has(p.id));
  fav.onclick = e => { e.stopPropagation(); toggleSaved(p.id); buildHome(); replay($('grid').querySelector(`[data-id="${p.id}"] .fav`), 'pop'); };
  b.append(fav);
  const open = () => openPlant(p);
  b.onclick = open; b.onkeydown = e => { if (e.key === 'Enter') open(); };
  b.setAttribute('aria-label', `${p.name}, ${shortVerdict(v)}, ${D.rupees(p.prices[1])}`);
  return b;
}

function buildFeature() {
  // Plant of the month: the best fit for the saved spot (Jackie's pick breaks ties)
  const ranked = [...D.PLANTS].sort((a, b) => verdictFor(a).level - verdictFor(b).level || (b.jackie - a.jackie));
  const p = ranked[0], v = verdictFor(p);
  const host = $('feature');
  host.innerHTML = `
    <div class="feature-top">
      <span class="feature-tag glass">${ICON.sprout}<span>Best for<br>your space</span></span>
      <button class="icon-btn glass" type="button" data-fav aria-label="Save ${p.name}" aria-pressed="${saved.has(p.id)}">${ICON.heart}</button>
      <button class="icon-btn" type="button" data-open aria-label="Open ${p.name}">${ICON.arrow}</button>
    </div>
    <img alt="${p.name} in a white planter" src="${thumbs[p.id] || ''}">
    <div class="feature-body">
      <div><h2>${p.name.replace(' ', '<br>')}</h2><p>${v.level === 0 ? 'Happy in your space' : v.headline}</p></div>
      <span class="price">${D.rupees(p.prices[1])}</span>
    </div>`;
  host.onclick = e => {
    if (e.target.closest('[data-fav]')) { toggleSaved(p.id); buildHome(); return; }
    openPlant(p);
  };
}

function buildHome() {
  buildFilters();
  let list = D.PLANTS.filter(p => FILTERS.every(([k, , fn]) => !filters[k] || fn(p)));
  if (showSaved) list = list.filter(p => saved.has(p.id));
  if (query) list = list.filter(p => (p.name + ' ' + p.latin).toLowerCase().includes(query));
  $('feature').hidden = true;   // the grid of cards is the whole page now
  $('homeTitle').innerHTML = showSaved ? 'Saved plants' : 'Plants that fit<br>your space';
  $('gridTitle').textContent = showSaved ? 'Your saved plants' : query ? `Results for “${query}”` : 'All plants';
  $('gridCount').textContent = `${list.length}`;
  const grid = $('grid'); grid.innerHTML = '';
  list.forEach((p, i) => { const c = plantCard(p); c.style.setProperty('--i', Math.min(i, 12)); grid.append(c); });
  if (cardsEnter && !booting) enterGrid(grid);
  cardsEnter = false;
  $('gridEmpty').hidden = list.length > 0;
  $('gridEmpty').textContent = showSaved ? 'Tap the heart on a plant to save it here.' : 'No plants match these filters.';
}

$('searchBtn').onclick = () => {
  const box = $('searchBox'), open = box.hidden;
  box.hidden = !open; $('searchBtn').setAttribute('aria-expanded', open);
  if (open) $('searchInput').focus(); else { query = ''; $('searchInput').value = ''; buildHome(); }
};
$('searchInput').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); buildHome(); });

// =====================================================================
//  Plant detail
// =====================================================================
function openPlant(p) {
  if (p !== state.plant) { state.plant = p; state.years = 0; state.planter = heroPot(p); }
  location.hash = 'plant';
}

function ringBadge(cls, icon, label, sub, pct) {
  const p = Math.max(4, Math.min(100, pct));
  return `<div class="badge ${cls}" style="--p:${p}%">
    <svg class="ring" viewBox="0 0 84 132" preserveAspectRatio="none" aria-hidden="true">
      <rect class="track" x="2" y="2" width="80" height="128" rx="40" pathLength="100"/>
      <rect x="2" y="2" width="80" height="128" rx="40" pathLength="100" stroke-dasharray="${p} 100"/></svg>
    ${icon.replace('<svg', '<svg class="ic"')}<span>${label}</span><em>${sub}</em></div>`;
}

function buildBadges() {
  const p = state.plant, fit = p.fit[state.quiz.light];
  const extra = state.stand ? D.STAND.heightCm : 0;
  const now = Math.round(D.heightAt(p, state.size, state.years) + extra), max = Math.round(D.heightAt(p, state.size, 2) + extra);
  $('badges').innerHTML =
    ringBadge('b-light', ICON.sun, 'Light', ['Good fit', 'Survives', fit === D.FIT.Poor && state.quiz.light === 'low' ? 'Too dark' : 'Too sunny'][fit], [100, 55, 18][fit]) +
    ringBadge('b-water', ICON.drop, 'Water', ['Every 2–3 wks', 'Weekly', '2–3× a week'][p.care], [33, 66, 100][p.care]) +
    ringBadge('b-grow', ICON.sprout, 'Growth', `${now} → ${max} cm`, 100 * state.years / 2 + 8);
}

function buildDetail() {
  const p = state.plant;
  $('careTag').innerHTML = `${ICON.hand}${CARE_TAG[p.care]}`;
  $('dName').textContent = p.name; $('barTitle').textContent = p.name;
  $('dLatin').textContent = p.latin;
  $('dPrice').textContent = D.rupees(p.prices[state.size]);
  $('detailHeart').setAttribute('aria-pressed', saved.has(p.id));
  $('detailHeart').setAttribute('aria-label', `Save ${p.name}`);
  const tags = [];
  if (p.fit.low === D.FIT.Good) tags.push(['Shade-lover']);
  if (p.fit.sun === D.FIT.Good) tags.push(['Sun-lover']);
  tags.push(p.petSafe ? ['Pet-friendly'] : ['Keep from pets', 'warn']);
  if (p.care === 0) tags.push(['Forgiving']);
  if (p.jackie) tags.push(['Jackie’s pick']);
  $('dTags').innerHTML = tags.map(([t, c]) => `<span class="pill ${c || ''}">${t}</span>`).join('');

  roomChips();
  sizeChips($('sizes'), true);
  $('sizeMeta').innerHTML = `<b>${Math.round(D.heightAt(p, state.size, 0))} cm</b> tall with planter · ${p.water}`;
  planterSwatches($('planters'));
  $('planterMeta').textContent = `${state.planter.name} · ${D.rupees(state.planter.price)}${state.planter.drainage ? '' : ' · no drainage hole'}`;
  $('stand').checked = state.stand;
  buildGrow();
  buildBadges();
  const v = buildVerdict();
  $('buyBtn').textContent = `Add to cart · ${D.rupees(lookPrice(state))}`;
  return v;
}

function roomChips() {
  const host = $('roomPick'); host.innerHTML = '';
  for (const [k, label] of R.ROOM_KINDS) host.append(chip(label, k === roomKind, () => { setRoom(k); roomChips(); }));
  $('timeRow').hidden = roomKind === 'none';
  $('roomTime').value = roomTime; $('timeLabel').textContent = R.timeLabel(roomTime);
}
$('roomTime').min = R.DAY.from; $('roomTime').max = R.DAY.to;
$('roomTime').addEventListener('input', e => { roomTime = +e.target.value; $('timeLabel').textContent = R.timeLabel(roomTime); applyLookInfo(); });
function sizeChips(host, withHeights) {
  host.innerHTML = '';
  D.SIZE_NAMES.forEach((n, i) => host.append(chip(n, i === state.size, () => { state.size = i; update(); }, withHeights ? `${state.plant.heights[i]} cm` : '')));
}
function planterSwatches(host) {
  host.innerHTML = '';
  for (const pl of D.PLANTERS) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.type = 'button'; b.style.background = pl.color;
    b.title = `${pl.name} · ${pl.style}`; b.setAttribute('aria-label', `${pl.name}, ${pl.style}, ${D.rupees(pl.price)}`);
    b.setAttribute('aria-pressed', pl === state.planter);
    b.onclick = () => { state.planter = pl; update(); };
    host.append(b);
  }
}

function growText() {
  const extra = state.stand ? D.STAND.heightCm : 0, y = state.years;
  const when = y < 0.05 ? 'Today' : y < 1 ? `In ${Math.round(y * 12)} months` : y >= 1.95 ? 'In 2 years' : Math.abs(y - 1) < 0.05 ? 'In 1 year' : `In ${y.toFixed(1)} years`;
  const h = Math.round(D.heightAt(state.plant, state.size, y) + extra);
  return { when, h, fits: h <= state.quiz.clearance };
}
function buildGrow() {
  const extra = state.stand ? D.STAND.heightCm : 0;
  [0, 0.5, 2].forEach((y, i) => $('g' + i).textContent = `${Math.round(D.heightAt(state.plant, state.size, y) + extra)} cm`);
  const { when, h, fits } = growText();
  $('growMeta').innerHTML = `${when}: <b>${h} cm</b> · ${fits ? `fits your ${state.quiz.clearance} cm of space` : `taller than your ${state.quiz.clearance} cm of space`}`;
  $('arGrowLabel').innerHTML = `Grow-Ahead · ${when}: <b>${h} cm</b>`;
  $('years').value = $('arYears').value = state.years;
}

function buildVerdict() {
  const v = D.jagahCheck(state.plant, state.size, state.planter, state.stand, state.quiz);
  const host = $('verdict');
  host.className = `verdict l${v.level}`;
  host.innerHTML = `<h3><i class="dot l${v.level}"></i>Jagah Check · ${v.headline}</h3><p class="detail">${v.detail}</p><p>${v.tip}</p>` +
    (v.notes.length ? `<ul>${v.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '') +
    (v.level === 0 ? `<div class="guarantee">✓ 30-day spot guarantee for your ${D.spotName(state.quiz).toLowerCase()}</div>` : '');
  const actions = document.createElement('div'); actions.className = 'v-actions';
  if (v.swapTo) {
    const b = document.createElement('button');
    b.className = 'btn dark'; b.type = 'button';
    b.textContent = `Swap to ${v.swapTo.name}`;
    b.title = v.swapReason;
    b.onclick = () => { state.plant = v.swapTo; state.years = 0; update(); toast(`Swapped to ${v.swapTo.name} — ${v.swapReason}`); };
    actions.append(b);
  }
  const edit = document.createElement('a');
  edit.className = 'btn light'; edit.href = '#space'; edit.textContent = 'Edit your space';
  actions.append(edit); host.append(actions);
  for (const id of ['arVerdict']) { const c = $(id); c.className = `verdict-chip lg l${v.level}`; c.querySelector('span').textContent = v.headline; }
  return v;
}

$('detailHeart').onclick = () => { toggleSaved(state.plant.id); $('detailHeart').setAttribute('aria-pressed', saved.has(state.plant.id)); replay($('detailHeart'), 'pop'); };
$('buyBtn').onclick = () => {
  const same = cart.find(l => l.plant === state.plant.id && l.size === state.size && l.planter === state.planter.id && l.stand === state.stand);
  if (same) same.qty++; else cart.push({ plant: state.plant.id, size: state.size, planter: state.planter.id, stand: state.stand, qty: 1 });
  saveCart();
  toast(`Added ${state.plant.name} to your cart`);
};

// =====================================================================
//  Your space (Jagah Check questions)
// =====================================================================
function buildQuiz() {
  const q = state.quiz, host = $('quiz'); host.innerHTML = '';
  const group = (label, items) => {
    const g = document.createElement('div'); g.className = 'q';
    g.innerHTML = `<label>${label}</label>`;
    const c = document.createElement('div'); c.className = 'chips';
    items.forEach(([text, on, fn]) => c.append(chip(text, on, () => { fn(); store.set('ugao.space', state.quiz); update(); })));
    g.append(c); host.append(g);
  };
  group('Which room?', D.ROOMS.map((r, i) => [r, q.room === i, () => q.room = i]));
  group('Light near the spot?', [['Direct sun', 'sun'], ['Bright, indirect', 'bright'], ['Low light', 'low']].map(([t, v]) => [t, q.light === v, () => q.light = v]));
  group('Time for care?', D.CARE.map(c => [c.label, q.care === c.id, () => q.care = c.id]));
  group('Pets or kids?', [['Yes', true], ['No', false]].map(([t, v]) => [t, q.pets === v, () => q.pets = v]));
  group('Space above the spot?', [['Under a sill · 100 cm', 100], ['Shelf · 160 cm', 160], ['Open to ceiling', 270]].map(([t, v]) => [t, q.clearance === v, () => q.clearance = v]));
}
$('spaceDone').onclick = () => { location.hash = ''; };

// =====================================================================
//  Cart
// =====================================================================
function cartLooks() {
  return cart.map((l, i) => ({ ...l, i, plant: D.PLANTS.find(p => p.id === l.plant), planter: D.PLANTERS.find(p => p.id === l.planter) }))
    .filter(l => l.plant && l.planter);
}
// store things (tools, care, pots on their own): { item: id, qty }
function cartItems() {
  const all = D.allProducts();
  return cart.map((l, i) => ({ ...l, i, product: l.item && all.find(p => p.id === l.item) })).filter(l => l.product);
}
function addItem(p) {
  const same = cart.find(l => l.item === p.id);
  if (same) same.qty++; else cart.push({ item: p.id, qty: 1 });
  saveCart(); toast(`Added ${p.name} to your cart`);
}
let cartReady = false;   // no bump for the count shown when the page opens
function saveCart() {
  cart = cart.filter(l => l.qty > 0);
  store.set('ugao.cart', cart);
  const n = cart.reduce((a, l) => a + l.qty, 0), before = +$('cartBadge').textContent || 0;
  $('cartBadge').hidden = !n; $('cartBadge').textContent = n;
  if (n > before && cartReady) replay($('cartBadge'), 'bump');
  if (view === 'cart') buildCart();
}
function buildCart() {
  const looks = cartLooks(), things = cartItems(), n = [...looks, ...things].reduce((a, l) => a + l.qty, 0);
  $('cartCount').textContent = `${n} item${n === 1 ? '' : 's'}`;
  const host = $('cartList'); host.innerHTML = '';
  looks.forEach(l => {
    const row = document.createElement('div'); row.className = 'line';
    row.innerHTML = `<img alt="" src="${thumbs[l.plant.id] || ''}"><div>
      <b>${l.plant.name}</b>
      <span class="size">${D.SIZE_NAMES[l.size]} · ${l.planter.name}${l.stand ? ' · stand' : ''}</span>
      <div class="bottom"><span class="p">${D.rupees(lookPrice(l))}</span>
        <div class="qty"><button class="icon-btn" type="button" data-d="-1" aria-label="One less">${ICON.minus}</button><span>${l.qty}</span>
        <button class="icon-btn" type="button" data-d="1" aria-label="One more">${ICON.plus}</button></div></div></div>`;
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cart[l.i].qty += +b.dataset.d; saveCart(); });
    host.append(row);
  });
  things.forEach(l => {
    const row = document.createElement('div'); row.className = 'line';
    row.innerHTML = `<img alt="" src="${productThumb(l.product)}"><div>
      <b>${l.product.name}</b>
      <span class="size">${D.STORE_CATS.find(c => c[0] === l.product.cat)[1]}</span>
      <div class="bottom"><span class="p">${D.rupees(l.product.price)}</span>
        <div class="qty"><button class="icon-btn" type="button" data-d="-1" aria-label="One less">${ICON.minus}</button><span>${l.qty}</span>
        <button class="icon-btn" type="button" data-d="1" aria-label="One more">${ICON.plus}</button></div></div></div>`;
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cart[l.i].qty += +b.dataset.d; saveCart(); });
    host.append(row);
  });
  const any = looks.length + things.length > 0;
  $('cartEmpty').hidden = any;
  $('cartSummary').hidden = $('checkoutBtn').hidden = !any;
  const sub = looks.reduce((a, l) => a + lookPrice(l) * l.qty, 0) + things.reduce((a, l) => a + l.product.price * l.qty, 0);
  const mix = looks.length ? D.POTTING_MIX : 0;
  const allGreen = looks.every(l => D.jagahCheck(l.plant, l.size, l.planter, l.stand, state.quiz, false).level === 0);
  $('cartSummary').innerHTML = `<div><span>Subtotal</span><span>${D.rupees(sub)}</span></div>
    ${looks.length ? `<div><span>Potting mix 2 kg</span><span>${D.rupees(mix)}</span></div>` : ''}
    <div><span>Delivery</span><span class="free">Free</span></div>
    ${looks.length ? `<div><span>Spot guarantee · 30 days</span><span>${allGreen ? '<span class="free">Included</span>' : 'Green spots only'}</span></div>` : ''}
    <div class="total"><span>Total</span><span>${D.rupees(sub + mix)}</span></div>`;
}
$('checkoutBtn').onclick = () => toast('Prototype: checkout is not connected to a store yet.');

// =====================================================================
//  Views (hash routes: #, #saved, #plant, #space, #cart)
// =====================================================================
let view = 'home';
function route() {
  const h = location.hash.replace('#', '');
  if (lastView) scrollMemo[lastView + (lastView === 'home' && showSaved ? '-saved' : '')] = scrollY;
  view = ['plant', 'space', 'cart', 'store', 'profile'].includes(h) ? h : 'home';
  showSaved = h === 'saved';
  $('viewHome').hidden = view !== 'home';
  $('viewDetail').hidden = view !== 'plant';
  $('viewSpace').hidden = view !== 'space';
  $('viewCart').hidden = view !== 'cart';
  $('viewStore').hidden = view !== 'store';
  $('viewProfile').hidden = view !== 'profile';
  document.body.classList.toggle('in-detail', view === 'plant');
  const tab = view === 'home' ? (showSaved ? 'saved' : 'home') : view;
  document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('on', t.dataset.tab === tab); t.toggleAttribute('aria-current', t.dataset.tab === tab); });
  if (view === 'home') { cardsEnter = true; buildHome(); if (location.search) history.replaceState(history.state, '', location.pathname + location.hash); }   // home's address carries no plant, so it reloads as home
  if (view === 'cart') buildCart();
  if (view === 'space') buildQuiz();
  if (view === 'plant') {
    if (!roomKind || (roomKind !== 'none' && !roomHolder.children.length)) setRoom(roomKind || (state.quiz.room === 1 ? 'bedroom' : 'living'));
    frameKey = ''; update(); requestAnimationFrame(resize);
  }
  if (view === 'profile') buildProfile();
  openStore(view === 'store');
  $('viewDetail').querySelector('.sheet').scrollTop = 0; $('detailBar').classList.remove('scrolled');
  const key = view + (view === 'home' && showSaved ? '-saved' : '');
  const back = view !== 'plant' && lastView === 'plant' || lastView === 'cart';   // returning to a list: keep its place
  lastView = view;
  scrollTo(0, back ? scrollMemo[key] || 0 : 0);
  if (back) { const y = scrollMemo[key] || 0; requestAnimationFrame(() => scrollTo(0, y)); setTimeout(() => scrollTo(0, y), 120); }   // after the cards have laid out
}
// Every page of the site we push gets a depth in history.state, so Back knows whether there is a page of ours
// behind it (go back to it) or not (the page was opened from a link: go home instead of leaving the site).
// Lists also remember where you had scrolled, so coming back lands you where you were.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';   // we put lists back where they were ourselves
// A reload always starts on the home page; a link someone opens still goes where it points
const navType = performance.getEntriesByType?.('navigation')?.[0]?.type;
if (navType === 'reload' && location.hash) history.replaceState(history.state, '', `${location.pathname}${location.search}`);
let depth = history.state?.d ?? 0;
if (history.state?.d == null) history.replaceState({ ...history.state, d: 0 }, '');
const scrollMemo = {};
let lastView = null;
// Back from a plant page changes the query string as well as the hash, and then browsers send popstate but not
// always hashchange: listen to both, and route once per real change of page.
let routedHash = location.hash;
function onNav() {
  if (history.state?.d == null) { depth += 1; history.replaceState({ ...history.state, d: depth }, ''); }
  else depth = history.state.d;
  if (location.hash === routedHash) return;
  routedHash = location.hash; route();
}
addEventListener('hashchange', onNav);
addEventListener('popstate', onNav);
// Plant page: the back button stays on screen; once the 3D view scrolls away the plant's name joins it
const sheetEl = $('viewDetail').querySelector('.sheet');
function barState() {
  if (view !== 'plant') return;
  const past = $('viewer').getBoundingClientRect().bottom < 90 || sheetEl.scrollTop > 60;
  $('detailBar').classList.toggle('scrolled', past);
}
addEventListener('scroll', barState, { passive: true });
sheetEl.addEventListener('scroll', barState, { passive: true });
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { if (depth > 0) history.back(); else location.hash = ''; });

function buildArHud() {
  $('arPlantImg').src = thumbs[state.plant.id] || '';
  $('arPlantName').textContent = state.plant.name;
  $('arPlantMeta').textContent = `Size ${D.SIZE_NAMES[state.size]} · ${growText().h} cm`;
  const host = $('arPlants'); host.innerHTML = '';
  for (const p of D.PLANTS) {
    const b = document.createElement('button');
    b.className = 'ar-plant'; b.type = 'button'; b.setAttribute('role', 'listitem');
    b.setAttribute('aria-pressed', p === state.plant);
    b.innerHTML = `<img alt="" src="${thumbs[p.id] || ''}">${p.name.split(' ')[0]}`;
    b.onclick = () => { state.plant = p; state.years = 0; buildGrow(); update(); };
    host.append(b);
  }
  sizeChips($('arSizes'), false);
  planterSwatches($('arPlanters'));
  $('arStand').checked = state.stand;
  const hh = $('arHeights'); hh.innerHTML = '';
  [['Sitting', 1.0], ['Standing', 1.4]].forEach(([t, v]) => hh.append(chip(t, state.phoneHeight === v, () => { state.phoneHeight = v; store.set('ugao.phoneH', v); buildArHud(); })));
}

function update() {
  if (view === 'plant' || arMode) {
    buildDetail(); buildArHud();
    writeUrl();
    refreshModel();
    scheduleQuickLook();
  }
  if (view === 'home') buildHome();
  if (view === 'space') buildQuiz();
  if (view === 'cart') buildCart();
}

// Grow sliders (page and camera view): rebuild at most once per frame while dragging
let growPending = false;
function setYears(y) {
  state.years = y; buildGrow(); buildBadges();
  $('arPlantMeta').textContent = `Size ${D.SIZE_NAMES[state.size]} · ${growText().h} cm`;
  scheduleQuickLook();
  if (!growPending) { growPending = true; requestAnimationFrame(() => { growPending = false; growNow(); }); }
}
for (const id of ['years', 'arYears']) $(id).addEventListener('input', e => setYears(+e.target.value));
for (const id of ['stand', 'arStand']) $(id).addEventListener('change', e => { state.stand = e.target.checked; update(); });

let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }

async function saveImage(canvas, name) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.92));
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* cancelled */ } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Photo saved');
}

// ---------- "Open on your phone" QR (laptops) ----------
function renderQr() {
  const host = $('qr');
  if (!window.qrcode || $('openOnPhone').hidden) return;
  const qr = window.qrcode(0, 'M'); qr.addData(location.href); qr.make();
  host.innerHTML = qr.createSvgTag({ cellSize: 3, margin: 0 });
}

// =====================================================================
//  In-page AR
// =====================================================================
const arEl = $('ar'), video = $('arVideo'), hint = $('arHint');
const coarse = matchMedia('(pointer: coarse)').matches;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canCamera = !!navigator.mediaDevices?.getUserMedia && window.isSecureContext && coarse;
let xrSupported = false;
const xrCheck = (navigator.xr?.isSessionSupported('immersive-ar') ?? Promise.resolve(false)).catch(() => false)
  .then(v => { xrSupported = v; });
xrCheck.then(() => {
  if (xrSupported || canCamera) return;
  if (matchMedia('(pointer: fine)').matches) { $('openOnPhone').hidden = false; $('arBtn').hidden = true; setTimeout(renderQr, 300); }
  else $('arNote').hidden = false;
});

let arMode = null;           // null | 'xr' | 'camera'
let placed = false, placedAt = 0;
const arCam = new THREE.PerspectiveCamera(60, 1, 0.01, 50);
let stream = null, orient = null, xrSession = null, hitSource = null;

// iPhone / iPad: Apple's own AR viewer (ARKit) — it finds the floor, keeps the plant in place and lets you walk
// around it. The look is exported in the background whenever it changes, so the tap opens it straight away.
const quickLook = isIOS && !!document.createElement('a').relList?.supports?.('ar');
let qlUrl = null, qlKey = '', qlJob = null, qlTimer = 0;
const lookKey = () => `${state.plant.id}|${state.size}|${state.planter.id}|${state.stand}|${state.years.toFixed(2)}`;
function prepareQuickLook() {
  const key = lookKey();
  if (key === qlKey && (qlUrl || qlJob)) return qlJob || Promise.resolve(qlUrl);
  qlKey = key;
  const { root } = buildLook(state);
  addBackFaces(root);
  root.updateMatrixWorld(true);                    // the exporter reads world matrices: make them current (true scale, metres)
  const job = qlJob = new USDZExporter().parseAsync(root, { quickLookCompatible: true }).then(usdz => {
    if (qlKey !== key) return null;                  // the look changed while this was being made
    if (qlUrl) URL.revokeObjectURL(qlUrl);
    qlUrl = URL.createObjectURL(new Blob([usdz], { type: 'model/vnd.usdz+zip' }));
    return qlUrl;
  }).finally(() => { if (qlJob === job) qlJob = null; });
  return job;
}
// Apple's format has no double-sided materials: give leaves a mirrored back face so they don't vanish from behind
const flipped = new WeakMap();
function addBackFaces(root) {
  const add = [], single = new Map();
  root.traverseVisible(o => { if (o.isMesh && o.material.side === THREE.DoubleSide) add.push(o); });
  for (const o of add) {
    let g = flipped.get(o.geometry);
    if (!g) {
      g = o.geometry.clone();
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = t; }
      const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i];
      flipped.set(o.geometry, g);
    }
    let m = single.get(o.material);
    if (!m) { m = o.material.clone(); m.side = THREE.FrontSide; single.set(o.material, m); }
    o.material = m;
    const back = new THREE.Mesh(g, m); back.name = o.name + '_back';
    o.add(back);
  }
}
function scheduleQuickLook() {
  return; // Apple viewer no longer used: everything stays in this page
  clearTimeout(qlTimer); qlTimer = setTimeout(prepareQuickLook, 500);
}
function openQuickLook(url) {
  const a = document.createElement('a');
  a.rel = 'ar'; a.href = url; a.append(document.createElement('img'));
  a.click();
}
async function startQuickLook() {
  if (qlUrl && qlKey === lookKey()) return openQuickLook(qlUrl);
  const btn = $('arBtn'); btn.disabled = true; btn.classList.add('busy');
  try { const url = await prepareQuickLook() || await prepareQuickLook(); if (url) openQuickLook(url); }
  catch { toast('The AR view could not open. Try again.'); }
  finally { btn.disabled = false; btn.classList.remove('busy'); }
}

$('arBtn').onclick = () => {
  // Everything stays in this page: phones with WebXR (Android) track the room themselves; iPhone uses our own
  // camera view with floor tracking (track.js). Apple's viewer is only an optional link in Setup.
  if (xrSupported) startXR();
  else if (canCamera) startCamera();
  else toast('Open this page on a phone or tablet to see the plant in your room.');
};
$('arClose').onclick = () => exitAR();
// Compact controls: one glass dock; "Adjust" opens a small panel above it (and closes it again)
const panel = $('arPanel'), adjustBtn = $('arAdjust');
let pane = 'plant';
function showPane(p) {
  pane = p;
  for (const b of $('arTabs').querySelectorAll('[data-pane]')) b.setAttribute('aria-selected', b.dataset.pane === p);
  for (const el of panel.querySelectorAll('.ar-pane')) el.hidden = el.dataset.pane !== p;
}
function setPanel(open, p) {
  if (p) showPane(p);
  panel.hidden = !open; adjustBtn.setAttribute('aria-expanded', open);
}
adjustBtn.onclick = () => setPanel(panel.hidden);
$('arPlantBtn').onclick = () => setPanel(panel.hidden || pane !== 'plant', 'plant');
$('arTabs').addEventListener('click', e => { const b = e.target.closest('[data-pane]'); if (b) showPane(b.dataset.pane); });
$('arMove').onclick = () => { placed = false; setPanel(false); };

function enterAR(mode) {
  arMode = mode; placed = false;
  arEl.hidden = false; arEl.classList.toggle('xr', mode === 'xr');
  $('arShot').hidden = mode === 'xr';          // WebXR does not let a page read the camera image
  $('arHeightRow').hidden = mode === 'xr';      // WebXR measures the floor itself
  $('arQuickLook').hidden = true;                 // everything stays in this page
  $('arSetupTab').hidden = mode === 'xr';         // nothing to set up when the phone tracks the room
  $('arSetupNote').textContent = 'Walk slowly and keep some floor in view: the camera follows the floor to keep the plant in place. Set how high you hold the phone so its size is right.';
  setPanel(false, 'plant');
  anchor.visible = false; controls.enabled = false; applyLookInfo();   // no room around the plant in AR
  document.body.style.overflow = 'hidden';
  buildArHud();
}

function exitAR() {
  if (xrSession) { const s = xrSession; xrSession = null; s.end().catch(() => {}); }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
  if (videoTex) { bgMesh.material.map = null; videoTex.dispose(); videoTex = null; }
  removeEventListener('deviceorientation', onOrient); orient = null; orientLog.length = 0; tracker.ok = false;
  hitSource = null; arMode = null; placed = false;
  arEl.hidden = true; arEl.classList.remove('xr');
  if (renderer.domElement.parentNode !== viewer) viewer.append(renderer.domElement);
  anchor.position.set(0, 0, 0); anchor.rotation.set(0, 0, 0); anchor.visible = true; reticle.visible = false;
  controls.enabled = true; document.body.style.overflow = '';
  frameKey = ''; refreshModel(); resize();
}

// ---- Android: WebXR with the controls as a DOM overlay ----
async function startXR() {
  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'local-floor'], domOverlay: { root: arEl } });
  } catch (e) {
    if (canCamera) return startCamera();
    return toast('The camera view could not start. Allow camera access and try again.');
  }
  xrSession = session;
  enterAR('xr');
  renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(session);
  const viewerSpace = await session.requestReferenceSpace('viewer');
  // Aim at the middle of the part of the screen the controls don't cover (≈60° tall view)
  const aim = aimNdc(), tanV = Math.tan(THREE.MathUtils.degToRad(30));
  const offsetRay = typeof XRRay !== 'undefined'
    ? new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x: aim.x * tanV * innerWidth / innerHeight, y: aim.y * tanV, z: -1, w: 0 }) : undefined;
  try { hitSource = await session.requestHitTestSource(offsetRay ? { space: viewerSpace, offsetRay } : { space: viewerSpace }); }
  catch { hitSource = await session.requestHitTestSource({ space: viewerSpace }); } // some runtimes only aim straight ahead
  if (!session.domOverlayState) session.addEventListener('select', () => placeNow());
  session.addEventListener('end', () => { if (arMode === 'xr') { xrSession = null; exitAR(); } });
}
arEl.addEventListener('beforexrselect', e => e.preventDefault()); // taps on our controls are not AR taps

const hitPos = new THREE.Vector3(), hitQuat = new THREE.Quaternion(), hitScale = new THREE.Vector3();
let floorHit = false;
function xrFrame(frame) {
  floorHit = false;
  if (!hitSource || !frame) return;
  const hits = frame.getHitTestResults(hitSource);
  if (hits.length) {
    const pose = hits[0].getPose(renderer.xr.getReferenceSpace());
    reticle.matrix.fromArray(pose.transform.matrix);
    reticle.matrix.decompose(hitPos, hitQuat, hitScale);
    floorHit = new THREE.Vector3(0, 1, 0).applyQuaternion(hitQuat).y > 0.8; // horizontal surfaces only
  }
  followReticle(renderer.xr.getCamera());
}

// ---- iPhone / iPad (and any phone without WebXR): live camera + motion sensors ----
async function startCamera() {
  // iOS asks for motion access; it has to be requested straight from the tap
  const orientAsk = typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission
    ? DeviceOrientationEvent.requestPermission().catch(() => 'denied') : Promise.resolve('granted');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch {
    return toast('Camera access is needed to see the plant in your room. Allow it in your browser settings.');
  }
  video.srcObject = stream;
  try { await video.play(); } catch { /* autoplay with muted+playsinline normally succeeds */ }
  if (await orientAsk === 'granted') addEventListener('deviceorientation', onOrient);
  videoTex = new THREE.VideoTexture(video); videoTex.colorSpace = THREE.SRGBColorSpace;
  bgMesh.material.map = videoTex; bgMesh.material.needsUpdate = true;
  enterAR('camera');
  $('arCanvasHost').append(renderer.domElement);
  arCam.position.set(0, state.phoneHeight, 0);
  resize();
  const begin = () => { resize(); tracker.start(video.videoWidth, video.videoHeight, state.phoneHeight); };
  if (video.videoWidth) begin(); else video.addEventListener('loadedmetadata', begin, { once: true });
}

// Motion-sensor readings are a little ahead of the camera picture; draw (and track) with the reading that
// matches the frame on screen, so the plant doesn't swim when you turn.
const SENSOR_LAG = 45; // ms
const orientLog = [];
function onOrient(e) {
  if (e.alpha == null) return;
  orient = e;
  orientLog.push({ t: performance.now(), a: e.alpha, b: e.beta, g: e.gamma });
  if (orientLog.length > 40) orientLog.shift();
}
function orientAt(t) {
  let best = orientLog[orientLog.length - 1];
  for (let i = orientLog.length - 1; i >= 0; i--) { best = orientLog[i]; if (orientLog[i].t <= t) break; }
  return best;
}

// Walk-around: follow the floor texture between camera frames
const tracker = new FloorTracker();
let lastFrameTime = -1, lastTrackT = 0, trackLowSince = 0;
const qPrevCam = new THREE.Quaternion();
let lastCamT = 0;

// The camera picture is drawn inside the 3D view (one canvas, filling the screen, cropped like a photo app),
// so the plant and the room can never drift apart because of page layout.
const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, depthWrite: false }));
bgScene.add(bgMesh);
let videoTex = null;
const arSize = () => ({ w: arEl.clientWidth || innerWidth, h: arEl.clientHeight || innerHeight });
function fitVideo() {
  if (!videoTex) return;
  const { w, h } = arSize(), vw = video.videoWidth || 1920, vh = video.videoHeight || 1080, s = Math.max(w / vw, h / vh);
  const rx = w / (vw * s), ry = h / (vh * s);
  videoTex.repeat.set(rx, ry); videoTex.offset.set((1 - rx) / 2, (1 - ry) / 2);
}
function renderCameraView() {
  renderer.autoClear = false; renderer.clear();
  if (videoTex) renderer.render(bgScene, bgCam);
  renderer.render(scene, arCam);
  renderer.autoClear = true;
}

// Field of view of the phone's main camera (~67° across the long side), as shown with object-fit: cover
let appliedFov = 1;
function cameraFov() {
  const vw = video.videoWidth || 1920, vh = video.videoHeight || 1080, { w, h } = arSize();
  // 67° is a first guess; the tracker measures this phone's real lens as you turn it (fovScale)
  const f = (Math.max(vw, vh) / 2) / Math.tan(THREE.MathUtils.degToRad(67 / 2)) * (tracker.ok ? tracker.fovScale : 1);
  appliedFov = tracker.ok ? tracker.fovScale : 1;
  const s = Math.max(w / vw, h / vh);
  return THREE.MathUtils.radToDeg(2 * Math.atan((h / 2) / (f * s)));
}

const euler = new THREE.Euler(), qScreen = new THREE.Quaternion(), qTarget = new THREE.Quaternion();
const qWorld = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // camera looks out the back of the device
const Z = new THREE.Vector3(0, 0, 1), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ray = new THREE.Raycaster();
function cameraFrame() {
  arCam.position.y = state.phoneHeight;
  if (orient) {
    const d = THREE.MathUtils.degToRad, o = orientAt(performance.now() - SENSOR_LAG);
    euler.set(d(o.b), d(o.a), -d(o.g), 'YXZ');
    qTarget.setFromEuler(euler).multiply(qWorld)
      .multiply(qScreen.setFromAxisAngle(Z, -d(screen.orientation?.angle ?? window.orientation ?? 0)));
    // Follow fast turns at once (so the plant stays put on the floor), smooth only the tiny sensor jitter
    const ang = arCam.quaternion.angleTo(qTarget);
    arCam.quaternion.slerp(qTarget, Math.min(1, 0.35 + ang * 14));
  } else {
    arCam.rotation.set(-0.6, 0, 0); // no motion sensor: assume the phone is tilted towards the floor
  }
  // Walking: move the camera by what the floor tracking measured (metres, from the phone's height)
  const now = performance.now(), dtc = Math.max(0.001, (now - lastCamT) / 1000); lastCamT = now;
  const turning = arCam.quaternion.angleTo(qPrevCam) / dtc; qPrevCam.copy(arCam.quaternion);
  // a new camera frame (its clock moved), or at most ~30 times a second if the clock is coarse
  const newFrame = video.currentTime !== lastFrameTime || now - lastTrackT > 40;
  if (newFrame && tracker.ok && orient && video.readyState >= 2) {
    lastFrameTime = video.currentTime; lastTrackT = now;
    tracker.update(video, qTarget, state.phoneHeight, turning);   // raw sensor orientation for this frame (not the smoothed one)
  }
  if (tracker.ok) arCam.position.set(tracker.pos.x, state.phoneHeight, tracker.pos.z);
  if (tracker.ok && Math.abs(tracker.fovScale - appliedFov) > 0.004) { arCam.fov = cameraFov(); arCam.updateProjectionMatrix(); }
  trackLowSince = tracker.ok && orient && tracker.quality < 0.3 ? (trackLowSince || now) : 0;
  arCam.updateMatrixWorld();
  ray.setFromCamera(aimNdc(), arCam);
  floorHit = !!ray.ray.intersectPlane(floor, hitPos) && hitPos.distanceTo(arCam.position) < 7;
  if (floorHit) reticle.matrix.makeTranslation(hitPos.x, 0.001, hitPos.z);
  followReticle(arCam);
}

// The point to aim at, in normalised screen coords: a little below the middle of the area left uncovered by the controls.
function aimNdc() {
  const r = $('arDock').getBoundingClientRect(), { w: W, h: H } = arSize();
  const side = r.left > W * 0.35;                       // landscape: the dock sits on the right
  const freeW = side ? r.left : W, top = 64, freeH = side ? H : r.top;
  return { x: (freeW / 2) / W * 2 - 1, y: 1 - (top + (freeH - top) * 0.58) / H * 2 };
}

// Before placing, the plant rides on the floor marker; a tap leaves it there.
function followReticle(cam) {
  reticle.visible = floorHit && !placed;
  if (!placed && floorHit) {
    anchor.position.copy(hitPos);
    const c = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    anchor.rotation.set(0, Math.atan2(c.x - hitPos.x, c.z - hitPos.z), 0);
  }
  anchor.visible = placed || floorHit;
  const text = !floorHit && !placed
    ? (arMode === 'camera' && !orient ? 'Hold your phone still, tilted towards the floor' : 'Point at the floor and move your phone slowly')
    : !placed && arMode === 'camera' && tracker.ok && !tracker.calibrated ? 'Turn your phone slowly left and right over the floor'
    : !placed ? 'Tap the screen to place the plant'
    : performance.now() - placedAt < 4000 ? 'Drag sideways to turn it · walk around it slowly'
    : trackLowSince && performance.now() - trackLowSince > 1500 ? 'Keep some floor in view so the plant can stay put' : '';
  if (hint.textContent !== text) hint.textContent = text;
}
function placeNow() {
  if (!floorHit) return;
  placed = true; placedAt = performance.now();
  poke(null, new THREE.Vector3(Math.random() - 0.5, 0, 1), 0.8); // a little settle when it lands
}

// Tap to place, drag sideways to turn
let down = null;
$('arTouch').addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; });
$('arTouch').addEventListener('pointermove', e => {
  if (!down) return;
  const dx = e.clientX - down.x;
  if (Math.abs(dx) > 8) down.moved = true;
  if (down.moved && placed) { anchor.rotation.y += dx * 0.012; down.x = e.clientX; }
});
$('arTouch').addEventListener('pointerup', e => {
  if (down && !down.moved && performance.now() - down.t < 400) {
    if (!panel.hidden) setPanel(false);                 // tapping the room tucks the controls away
    else if (!placed) placeNow();
    else pokeAt(e.clientX, e.clientY, arEl, arMode === 'xr' ? renderer.xr.getCamera() : arCam);
  }
  down = null;
});

// Photo of the camera view with the plant in it
$('arShot').onclick = () => {
  if (arMode !== 'camera') return;
  const vis = reticle.visible; reticle.visible = false;
  renderCameraView();                                   // camera picture + plant, read straight back
  const src = renderer.domElement, c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
  reticle.visible = vis;
  saveImage(c, `ugao-space-${state.plant.id}-in-my-room.jpg`);
};

// Optional on iPhone: hand the same look to Apple's AR viewer (it tracks walking around)
$('arQuickLook').onclick = e => { e.preventDefault(); exitAR(); startQuickLook(); };

// =====================================================================
//  Render loop
// =====================================================================
let lastT = 0;
renderer.setAnimationLoop((t, frame) => {
  if (!arMode && view !== 'plant') return;
  const dt = lastT ? (t - lastT) / 1000 : 1 / 60; lastT = t;
  sway(dt, t / 1000);
  let cam = camera, w, h;
  if (arMode === 'xr') { xrFrame(frame); cam = renderer.xr.getCamera(); w = innerWidth; h = innerHeight; renderer.render(scene, cam); }
  else if (arMode === 'camera') { cameraFrame(); cam = arCam; ({ w, h } = arSize()); renderCameraView(); }
  else { controls.update(); const r = viewer.getBoundingClientRect(); w = r.width; h = r.height; renderer.render(scene, cam); }
  const ids = arMode ? ['arHeightTag', 'arLimitTag'] : ['heightTag', 'limitTag'];
  placeTag($(ids[0]), 0, lookInfo.total, 0, cam, w, h);
  placeTag($(ids[1]), lookInfo.radius + 0.1, state.quiz.clearance / 100, 0, cam, w, h);
});

// =====================================================================
//  Profile (kept on this device)
// =====================================================================
const me = store.get('ugao.me', { name: '', since: Date.now(), remind: false });
function buildProfile() {
  $('meName').value = me.name;
  $('avatar').textContent = (me.name.trim()[0] || '🌱').toUpperCase();
  $('meSince').textContent = `Growing with Ugaoo since ${new Date(me.since).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}`;
  const inCart = cart.reduce((a, l) => a + l.qty, 0);
  $('stats').innerHTML = [['#saved', saved.size, 'Saved'], ['#cart', inCart, 'In cart'], ['#space', 1, 'Spot']]
    .map(([h, n, t]) => `<a class="lg-card" href="${h}"><b>${n}</b><span>${t}</span></a>`).join('');
  const q = state.quiz;
  $('spaceSummary').innerHTML = [['Room', D.ROOMS[q.room]], ['Light', D.LIGHT_NAMES[q.light]], ['Space above', `${q.clearance} cm`],
    ['Care time', D.CARE[q.care].label], ['Pets or kids', q.pets ? 'Yes' : 'No']].map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
  const row = $('savedRow'); row.innerHTML = '';
  const list = D.PLANTS.filter(p => saved.has(p.id));
  if (!list.length) row.innerHTML = '<p class="meta">Tap the heart on a plant to keep it here.</p>';
  for (const p of list) {
    const a = document.createElement('a'); a.className = 'mini'; a.href = '#plant';
    a.innerHTML = `<img alt="" src="${thumbs[p.id] || ''}">${p.name}`;
    a.onclick = e => { e.preventDefault(); openPlant(p); };
    row.append(a);
  }
  const hh = $('setHeight'); hh.innerHTML = '';
  [['Sitting', 1.0], ['Standing', 1.4]].forEach(([t, v]) => hh.append(chip(t, state.phoneHeight === v, () => { state.phoneHeight = v; store.set('ugao.phoneH', v); buildProfile(); })));
  $('setRemind').checked = me.remind;
}
$('meName').addEventListener('input', e => { me.name = e.target.value; store.set('ugao.me', me); $('avatar').textContent = (me.name.trim()[0] || '🌱').toUpperCase(); });
$('setRemind').addEventListener('change', e => { me.remind = e.target.checked; store.set('ugao.me', me); toast(me.remind ? 'We’ll remind you when it’s time to water' : 'Reminders off'); });
store.set('ugao.me', me);

// =====================================================================
//  Store: walk into the shed and look around (phone motion or drag), or browse the shelves as a list
// =====================================================================
const productThumbs = {};
let thumbR = null;
function productThumb(p) {
  if (productThumbs[p.id]) return productThumbs[p.id];
  if (!thumbR) {
    thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbR.setSize(320, 396); thumbR.setPixelRatio(1); thumbR.outputColorSpace = THREE.SRGBColorSpace; thumbR.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const sc = new THREE.Scene(); sc.environment = scene.environment; sc.environmentIntensity = 0.8;
  sc.add(new THREE.HemisphereLight(0xfff4e6, 0x3a2a1a, 1.8));
  const l = new THREE.DirectionalLight(0xffefd6, 2.4); l.position.set(1, 2, 1.6); sc.add(l);
  const obj = S.product(p); sc.add(obj);
  const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
  const cam = new THREE.PerspectiveCamera(28, 320 / 396, 0.01, 20), dir = new THREE.Vector3(0.35, 0.35, 1).normalize();
  cam.position.copy(c).addScaledVector(dir, size / 2 / Math.tan(THREE.MathUtils.degToRad(14)) * 1.05); cam.lookAt(c);
  thumbR.render(sc, cam);
  return (productThumbs[p.id] = thumbR.domElement.toDataURL('image/png'));
}

let storeMode = 'walk', storeCat = 'all';
$('modeWalk').onclick = () => { storeMode = 'walk'; openStore(true); };
$('modeList').onclick = () => { storeMode = 'list'; openStore(true); };
function buildShelves() {
  const cats = $('storeCats'); cats.innerHTML = '';
  for (const [id, label] of D.STORE_CATS) cats.append(chip(label, storeCat === id, () => { storeCat = id; buildShelves(); }));
  const grid = $('storeGrid'); grid.innerHTML = '';
  D.allProducts().filter(p => storeCat === 'all' || p.cat === storeCat).forEach((p, i) => {
    const b = document.createElement('div'); b.className = 'card prod'; b.setAttribute('role', 'listitem'); b.style.setProperty('--i', Math.min(i, 12));
    b.innerHTML = `<div class="img"><img alt="" src="${productThumb(p)}"></div>
      <div class="info"><b>${p.name}</b><span class="p">${D.rupees(p.price)}</span><span class="cat">${p.blurb}</span></div>`;
    const add = document.createElement('button'); add.className = 'icon-btn add'; add.type = 'button'; add.innerHTML = ICON.plus;
    add.setAttribute('aria-label', `Add ${p.name} to cart`); add.onclick = e => { e.stopPropagation(); addItem(p); };
    b.append(add); grid.append(b);
  });
  enterGrid(grid);
}

// --- the walk-in shed ---
let shop = null;   // { r, scene, cam, items, ... } built the first time you walk in
const shopLook = { yaw: 0, pitch: -0.08, offset: null, q: null };
function openStore(on) {
  $('modeWalk').setAttribute('aria-selected', storeMode === 'walk'); $('modeList').setAttribute('aria-selected', storeMode === 'list');
  $('shop').hidden = storeMode !== 'walk'; $('shelves').hidden = storeMode !== 'list';
  const walking = on && storeMode === 'walk';
  if (on && storeMode === 'list') buildShelves();
  if (walking && !shop) buildShopView();
  if (shop) {
    shop.r.setAnimationLoop(walking ? shopFrame : null);
    if (walking) { sizeShop(); startShopMotion(); } else stopShopMotion();
  }
}
function buildShopView() {
  const host = $('shopCanvas');
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.3;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(r.domElement);
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x2a1a0e);
  sc.environment = scene.environment; sc.environmentIntensity = 0.35;
  const { room, items } = S.buildShop(); sc.add(room);
  const cam = new THREE.PerspectiveCamera(coarse ? 64 : 56, 1, 0.02, 30); cam.position.set(0, 1.42, 0);
  shop = { r, scene: sc, cam, items, held: null, anim: null, last: 0 };
  new ResizeObserver(sizeShop).observe(host);
  // drag to look (also adds to the phone's own turning)
  let down = null;
  r.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: shopLook.yaw, pitch: shopLook.pitch, moved: 0 }; r.domElement.setPointerCapture(e.pointerId); });
  r.domElement.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; down.moved = Math.max(down.moved, Math.hypot(dx, dy));
    const k = cam.fov / r.domElement.clientHeight * Math.PI / 180;
    shopLook.yaw = down.yaw + dx * k; if (!shopLook.q) shopLook.pitch = Math.max(-1.1, Math.min(1.1, down.pitch + dy * k));
  });
  r.domElement.addEventListener('pointerup', e => { if (down && down.moved < 8) shopTap(e); down = null; });
  r.domElement.addEventListener('pointercancel', () => { down = null; });
  $('pickBack').onclick = () => putBack();
  $('pickAdd').onclick = () => { if (shop.held) { addItem(shop.held.product); putBack(); } };
  $('shopHint').textContent = coarse ? 'Move your phone to look around · tap anything to pick it up' : 'Drag to look around · click anything to pick it up';
}
function sizeShop() {
  if (!shop) return;
  const host = $('shopCanvas'), w = host.clientWidth, h = host.clientHeight;
  if (!w || !h) return;
  shop.r.setSize(w, h, false); shop.cam.aspect = w / h; shop.cam.updateProjectionMatrix();
}
// phone motion: same maths as the camera view; the first reading faces you towards the pots wall
function onShopOrient(e) {
  if (e.alpha == null) return;
  const d = THREE.MathUtils.degToRad;
  euler.set(d(e.beta), d(e.alpha), -d(e.gamma), 'YXZ');
  shopLook.q = (shopLook.q || new THREE.Quaternion()).setFromEuler(euler).multiply(qWorld)
    .multiply(qScreen.setFromAxisAngle(Z, -d(screen.orientation?.angle ?? window.orientation ?? 0)));
  if (shopLook.offset === null) {
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(shopLook.q);
    shopLook.offset = -Math.atan2(-f.x, -f.z); shopLook.yaw = 0;
  }
}
let shopMotion = false;
async function startShopMotion(fromTap) {
  if (shopMotion || !coarse) return;
  const ask = typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission;
  if (ask && !fromTap) { $('shopLook').hidden = false; return; }      // iPhone: needs a tap first
  if (ask && await DeviceOrientationEvent.requestPermission().catch(() => 'denied') !== 'granted') { $('shopLook').hidden = true; return; }
  $('shopLook').hidden = true; shopMotion = true; shopLook.offset = null;
  addEventListener('deviceorientation', onShopOrient);
}
function stopShopMotion() { if (!shopMotion) return; removeEventListener('deviceorientation', onShopOrient); shopMotion = false; shopLook.q = null; }
$('shopLook').onclick = () => startShopMotion(true);

const tmpQ = new THREE.Quaternion(), yawQ = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0);
function shopFrame(t) {
  const { cam, r, scene: sc } = shop;
  const dt = shop.last ? Math.min(0.05, (t - shop.last) / 1000) : 1 / 60; shop.last = t;
  if (shopLook.q) {   // phone: sensor orientation, turned so you start facing the pots, plus any drag
    yawQ.setFromAxisAngle(UPV, shopLook.offset + shopLook.yaw);
    tmpQ.copy(yawQ).multiply(shopLook.q);
    cam.quaternion.slerp(tmpQ, 0.35);
  } else cam.rotation.set(shopLook.pitch, shopLook.yaw, 0, 'YXZ');
  cam.updateMatrixWorld();
  // the picked-up thing floats in front of you and turns slowly
  const h = shop.held;
  if (h) {
    const k = shop.anim ? Math.min(1, (t - shop.anim.t0) / 380) : 1, e = 1 - Math.pow(1 - k, 3);
    const target = new THREE.Vector3(0, -0.04 - h.half, -0.85).applyMatrix4(cam.matrixWorld);
    if (shop.anim?.back) {
      h.obj.position.lerpVectors(shop.anim.from, shop.anim.to, e); h.obj.scale.lerpVectors(shop.anim.s0, shop.anim.s1, e);
      h.obj.quaternion.slerpQuaternions(shop.anim.q0, shop.anim.q1, e);
      if (k >= 1) { h.home.parent.attach(h.obj); h.obj.position.copy(h.home.pos); h.obj.quaternion.copy(h.home.quat); h.obj.scale.copy(h.home.scale); shop.held = null; shop.anim = null; }
    } else {
      h.obj.position.lerpVectors(shop.anim ? shop.anim.from : h.obj.position, target, shop.anim ? e : 0.3);
      h.obj.scale.lerpVectors(shop.anim ? shop.anim.s0 : h.obj.scale, h.scaleTo, shop.anim ? e : 1);
      h.obj.rotation.y += dt * 0.8;
      if (k >= 1) shop.anim = null;
    }
  }
  r.render(sc, cam);
}
const shopRay = new THREE.Raycaster();
function shopTap(e) {
  if (shop.held) return;
  const rect = shop.r.domElement.getBoundingClientRect();
  shopRay.setFromCamera({ x: (e.clientX - rect.left) / rect.width * 2 - 1, y: 1 - (e.clientY - rect.top) / rect.height * 2 }, shop.cam);
  const hit = shopRay.intersectObjects(shop.items.map(i => i.hit), false)[0];
  if (hit) pickUp(shop.items[hit.object.userData.item]);
}
function pickUp(item) {
  const o = item.obj;
  item.home = { parent: o.parent, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone() };
  shop.scene.attach(o);   // keep where it is in the room, now free to move
  const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
  const k = 0.2 / Math.max(size.x, size.y, size.z);
  item.scaleTo = o.scale.clone().multiplyScalar(k); item.half = size.y * k / 2;   // float it centred in front of you
  // centre it on the point it floats to
  shop.held = item; shop.anim = { t0: performance.now(), from: o.position.clone(), s0: o.scale.clone() };
  const p = item.product;
  $('pickName').textContent = p.name; $('pickBlurb').textContent = p.blurb; $('pickPrice').textContent = D.rupees(p.price);
  $('pickCard').hidden = false; $('shopHint').style.opacity = 0;
}
function putBack() {
  const h = shop.held; if (!h || shop.anim?.back) return;
  const parentM = h.home.parent.matrixWorld;
  const to = h.home.pos.clone().applyMatrix4(parentM);
  const q1 = new THREE.Quaternion().setFromRotationMatrix(parentM).multiply(h.home.quat);
  const s1 = h.home.scale.clone().multiply(new THREE.Vector3().setFromMatrixScale(parentM));
  shop.anim = { back: true, t0: performance.now(), from: h.obj.position.clone(), to, s0: h.obj.scale.clone(), s1, q0: h.obj.quaternion.clone(), q1 };
  $('pickCard').hidden = true; $('shopHint').style.opacity = 1;
}

// Old share links (?plant=…) open that plant
if (navType !== 'reload' && !location.hash && new URLSearchParams(location.search).has('plant')) history.replaceState(null, '', `${location.pathname}${location.search}#plant`);
renderThumbs();
saveCart(); cartReady = true;
route();
resize();
// lift the loading screen once the first page is drawn, after the sprout has had time to grow
setTimeout(() => {
  const sp = $('splash'); sp.classList.add('done'); setTimeout(() => sp.remove(), 600);
  booting = false; if (view === 'home') enterGrid($('grid'));
}, Math.max(150, 1900 - performance.now()));
