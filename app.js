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

const $ = id => document.getElementById(id);

// ---------- State (kept in the URL so a look can be shared) ----------
const state = {
  plant: D.PLANTS[0], size: 1, planter: D.PLANTERS[1], stand: false, years: 0,
  quiz: { room: 0, light: 'bright', care: 1, pets: false, clearance: 160 },
  phoneHeight: 1.4,
};
(function readUrl() {
  const u = new URLSearchParams(location.search);
  const p = D.PLANTS.find(x => x.id === u.get('plant')); if (p) state.plant = p;
  const pl = D.PLANTERS.find(x => x.id === u.get('planter')); if (pl) state.planter = pl;
  const s = +u.get('size'); if (u.has('size') && s >= 0 && s <= 3) state.size = s;
  if (u.get('stand') === '1') state.stand = true;
})();
function writeUrl() {
  const u = new URLSearchParams({ plant: state.plant.id, size: state.size, planter: state.planter.id, stand: state.stand ? 1 : 0 });
  history.replaceState(null, '', `${location.pathname}?${u}`);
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
viewer.append(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
scene.add(new THREE.HemisphereLight(0xffffff, 0x7a6a55, 1.3));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2); sun.position.set(1.5, 3, 2); scene.add(sun);

// anchor = where the look stands (origin on the stage, a floor point in AR)
const anchor = new THREE.Group(); scene.add(anchor);
const shadow = M.contactShadow(); anchor.add(shadow);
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
  const total = D.heightAt(plant, s.size, s.years) / 100 + standH;
  const h = Math.max(0.05, total - base), w = h * lerp(1, 0.85, s.years / 2);
  const f = M.foliage(plant.id); f.position.y = base; f.scale.set(w, h, w); root.add(f);
  return { root, total, radius: Math.max(d * 0.6, w * plant.spread * 0.5) };
}

let frameKey = '';
function refreshModel() {
  if (look) anchor.remove(look);
  const { root, total, radius } = buildLook(state);
  look = root; lookInfo = { total, radius }; anchor.add(look);
  shadow.scale.setScalar(Math.max(0.25, radius * 2.6));
  const showLimit = state.quiz.clearance < 250 && state.years > 0;
  limitBar.visible = showLimit;
  limitBar.position.set(0, state.quiz.clearance / 100, 0); limitBar.scale.x = radius * 2 + 0.2;
  for (const id of ['limitTag', 'arLimitTag']) { $(id).hidden = !showLimit; $(id).textContent = `Your space · ${state.quiz.clearance} cm`; }
  for (const id of ['heightTag', 'arHeightTag']) $(id).textContent = `${Math.round(total * 100)} cm`;

  // Keep the camera fixed while the plant grows, so Grow-Ahead reads as growth
  const key = `${state.plant.id}${state.size}${state.stand}`;
  if (key !== frameKey && !arMode) {
    frameKey = key;
    const maxH = D.heightAt(state.plant, state.size, 2) / 100 + (state.stand ? D.STAND.heightCm / 100 : 0);
    const frameH = Math.max(maxH, state.quiz.clearance / 100 * 0.6);
    const dist = Math.max(1.2, frameH * 2.4);
    controls.target.set(0, frameH * 0.4, 0);
    const az = THREE.MathUtils.degToRad(25), po = THREE.MathUtils.degToRad(78);
    camera.position.set(dist * Math.sin(po) * Math.sin(az), frameH * 0.4 + dist * Math.cos(po), dist * Math.sin(po) * Math.cos(az));
    controls.minDistance = dist * 0.5; controls.maxDistance = dist * 1.8;
    controls.update();
  }
}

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
    renderer.setSize(innerWidth, innerHeight, false);
    arCam.aspect = innerWidth / innerHeight; arCam.fov = cameraFov(); arCam.updateProjectionMatrix();
  } else {
    const r = viewer.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  }
}
new ResizeObserver(resize).observe(viewer);
addEventListener('resize', resize);

// ---------- Thumbnails (rendered once from the same models) ----------
const thumbs = {};
const thumbBg = id => thumbs[id] ? `url(${thumbs[id]}) center/contain no-repeat, #D5E4EA` : '#D5E4EA';
function renderThumbs() {
  const size = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.2));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(1, 2, 1.5); sc.add(l);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  for (const plant of D.PLANTS) {
    const { root, total } = buildLook({ plant, size: 1, planter: D.PLANTERS[1], stand: false, years: 0 });
    sc.add(root);
    const dist = total * 2.3;
    cam.position.set(dist * 0.42, total * 0.62, dist * 0.9); cam.lookAt(0, total * 0.47, 0);
    r.render(sc, cam);
    thumbs[plant.id] = r.domElement.toDataURL();
    sc.remove(root);
  }
  r.dispose(); r.forceContextLoss();
  document.querySelectorAll('[data-plant]').forEach(b => b.querySelector('.sw').style.background = thumbBg(b.dataset.plant));
}

// ---------- UI ----------
const chip = (label, on, onClick, extra = '') => {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.setAttribute('aria-pressed', on);
  b.innerHTML = label + (extra ? `<small>${extra}</small>` : ''); b.onclick = onClick; return b;
};
function pickPlant(p) { state.plant = p; setYears(0); update(true); }

function plantButtons(host, compact) {
  host.innerHTML = '';
  for (const p of D.PLANTS) {
    const b = document.createElement('button');
    b.className = 'plant'; b.type = 'button'; b.dataset.plant = p.id; b.setAttribute('role', 'listitem');
    b.setAttribute('aria-pressed', p === state.plant);
    b.innerHTML = `<div class="sw" style="background:${thumbBg(p.id)}"></div>` + (compact ? `<b>${p.name.split(' ')[0]}</b>` :
      `${p.jackie ? '<i class="tag">Jackie’s pick</i>' : ''}<b>${p.name}</b><em>${p.latin}</em><span>from ${D.rupees(p.prices[0])}</span>`);
    b.onclick = () => pickPlant(p);
    host.append(b);
  }
}
function sizeChips(host, withHeights) {
  host.innerHTML = '';
  D.SIZE_NAMES.forEach((n, i) => host.append(chip(n, i === state.size, () => { state.size = i; update(true); }, withHeights ? `${state.plant.heights[i]} cm` : '')));
}
function planterSwatches(host) {
  host.innerHTML = '';
  for (const pl of D.PLANTERS) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.type = 'button'; b.style.background = pl.color;
    b.title = `${pl.name} · ${pl.style}`; b.setAttribute('aria-label', `${pl.name}, ${pl.style}, ${D.rupees(pl.price)}`);
    b.setAttribute('aria-pressed', pl === state.planter);
    b.onclick = () => { state.planter = pl; update(true); };
    host.append(b);
  }
}

function buildSizes() {
  sizeChips($('sizes'), true);
  $('sizeMeta').innerHTML = `<b>${Math.round(D.heightAt(state.plant, state.size, 0))} cm</b> tall with planter · ${D.rupees(state.plant.prices[state.size])} · ${state.plant.water}`;
}
function buildPlanters() {
  planterSwatches($('planters'));
  $('planterMeta').innerHTML = `<b>${state.planter.name}</b> · ${state.planter.style} · ${D.rupees(state.planter.price)}${state.planter.drainage ? '' : ' · no drainage hole'}`;
  $('stand').checked = state.stand;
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

function buildQuiz() {
  const q = state.quiz, host = $('quiz'); host.innerHTML = '';
  const group = (label, items) => {
    const g = document.createElement('div'); g.className = 'q';
    g.innerHTML = `<label>${label}</label>`;
    const c = document.createElement('div'); c.className = 'chips';
    items.forEach(([text, on, fn]) => c.append(chip(text, on, () => { fn(); update(false); })));
    g.append(c); host.append(g);
  };
  group('Which room?', D.ROOMS.map((r, i) => [r, q.room === i, () => q.room = i]));
  group('Light near the spot?', [['Direct sun', 'sun'], ['Bright, indirect', 'bright'], ['Low light', 'low']].map(([t, v]) => [t, q.light === v, () => q.light = v]));
  group('Time for care?', D.CARE.map(c => [c.label, q.care === c.id, () => q.care = c.id]));
  group('Pets or kids?', [['Yes', true], ['No', false]].map(([t, v]) => [t, q.pets === v, () => q.pets = v]));
  group('Space above the spot?', [['Under a sill · 100 cm', 100], ['Shelf · 160 cm', 160], ['Open to ceiling', 270]].map(([t, v]) => [t, q.clearance === v, () => q.clearance = v]));
}

function buildVerdict() {
  const v = D.jagahCheck(state.plant, state.size, state.planter, state.stand, state.quiz);
  const host = $('verdict');
  host.className = `verdict l${v.level}`;
  host.innerHTML = `<h3><i></i>${v.headline}</h3><p class="detail">${v.detail}</p><p><b>${v.tip}</b></p>` +
    (v.notes.length ? `<ul>${v.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '') +
    (v.level === 0 ? `<div class="guarantee">✓ 30-day spot guarantee for your ${D.spotName(state.quiz).toLowerCase()}</div>` : '');
  if (v.swapTo) {
    const b = document.createElement('button');
    b.className = 'btn terracotta'; b.type = 'button';
    b.textContent = `Swap to ${v.swapTo.name} — ${v.swapReason}`;
    b.onclick = () => { pickPlant(v.swapTo); toast(`Swapped to ${v.swapTo.name}`); };
    host.append(b);
  }
  for (const id of ['verdictChip', 'arVerdict']) { const c = $(id); c.className = `verdict-chip l${v.level}`; c.querySelector('span').textContent = v.headline; }
  return v;
}

function buildBuy(v) {
  const p = state.plant, pl = state.planter;
  const items = [[`${p.name} · ${D.SIZE_NAMES[state.size]}`, p.prices[state.size]], [`${pl.name} planter`, pl.price]];
  if (state.stand) items.push(['Teak stand', D.STAND.price]);
  items.push(['Potting mix 2 kg', D.POTTING_MIX]);
  const total = items.reduce((a, [, x]) => a + x, 0);
  $('lines').innerHTML = items.map(([n, x]) => `<div><span>${n}</span><span>${D.rupees(x)}</span></div>`).join('') +
    `<div><span>Spot guarantee · 30 days</span><span>${v.level === 0 ? 'FREE' : '—'}</span></div>` +
    `<div class="total"><span>Total</span><span>${D.rupees(total)}</span></div>`;
}

function buildArHud() {
  plantButtons($('arPlants'), true);
  sizeChips($('arSizes'), false);
  planterSwatches($('arPlanters'));
  $('arStand').checked = state.stand;
  const host = $('arHeights'); host.innerHTML = '';
  [['Sitting', 1.0], ['Standing', 1.4]].forEach(([t, v]) => host.append(chip(t, state.phoneHeight === v, () => { state.phoneHeight = v; buildArHud(); })));
}

function update(model) {
  plantButtons($('plants'), false); buildSizes(); buildPlanters(); buildGrow(); buildQuiz();
  const v = buildVerdict(); buildBuy(v); buildArHud();
  writeUrl();
  refreshModel();
}

// Grow sliders (page and camera view): rebuild at most once per frame while dragging
let growPending = false;
function setYears(y) {
  state.years = y; buildGrow();
  if (!growPending) { growPending = true; requestAnimationFrame(() => { growPending = false; refreshModel(); }); }
}
for (const id of ['years', 'arYears']) $(id).addEventListener('input', e => setYears(+e.target.value));
for (const id of ['stand', 'arStand']) $(id).addEventListener('change', e => { state.stand = e.target.checked; update(true); });

let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }

async function saveImage(canvas, name) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.92));
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled */ return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Look saved');
}

$('cartBtn').onclick = () => toast('Prototype: the cart is not connected to a store yet.');
$('saveBtn').onclick = () => {
  const src = renderer.domElement, c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#F3EEE3'; ctx.fillRect(0, 0, c.width, c.height);
  renderer.render(scene, camera); ctx.drawImage(src, 0, 0);
  saveImage(c, `ugao-space-${state.plant.id}.jpg`);
};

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

$('arBtn').onclick = () => {
  if (xrSupported) startXR();
  else if (canCamera) startCamera();
  else toast('Open this page on a phone or tablet to see the plant in your room.');
};
$('arClose').onclick = () => exitAR();
$('arGrip').onclick = () => {
  const min = $('arSheet').classList.toggle('min');
  $('arGrip').setAttribute('aria-expanded', !min); $('arGrip').setAttribute('aria-label', min ? 'Show controls' : 'Hide controls');
};
$('arMove').onclick = () => { placed = false; };

function enterAR(mode) {
  arMode = mode; placed = false;
  arEl.hidden = false; arEl.classList.toggle('xr', mode === 'xr');
  $('arShot').hidden = mode === 'xr';          // WebXR does not let a page read the camera image
  $('arHeightRow').hidden = mode === 'xr';      // WebXR measures the floor itself
  $('arQuickLook').hidden = !(mode === 'camera' && isIOS);
  anchor.visible = false; controls.enabled = false;
  document.body.style.overflow = 'hidden';
  buildArHud();
}

function exitAR() {
  if (xrSession) { const s = xrSession; xrSession = null; s.end().catch(() => {}); }
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; }
  removeEventListener('deviceorientation', onOrient); orient = null;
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
  hitSource = await session.requestHitTestSource(offsetRay ? { space: viewerSpace, offsetRay } : { space: viewerSpace });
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
  enterAR('camera');
  $('arCanvasHost').append(renderer.domElement);
  arCam.position.set(0, state.phoneHeight, 0);
  resize();
  video.addEventListener('loadedmetadata', resize, { once: true });
}

function onOrient(e) { if (e.alpha != null) orient = e; }

// Field of view of the phone's main camera (~67° across the long side), as shown with object-fit: cover
function cameraFov() {
  const vw = video.videoWidth || 1920, vh = video.videoHeight || 1080;
  const f = (Math.max(vw, vh) / 2) / Math.tan(THREE.MathUtils.degToRad(67 / 2));
  const s = Math.max(innerWidth / vw, innerHeight / vh);
  return THREE.MathUtils.radToDeg(2 * Math.atan((innerHeight / 2) / (f * s)));
}

const euler = new THREE.Euler(), qScreen = new THREE.Quaternion(), qTarget = new THREE.Quaternion();
const qWorld = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // camera looks out the back of the device
const Z = new THREE.Vector3(0, 0, 1), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ray = new THREE.Raycaster();
function cameraFrame() {
  arCam.position.y = state.phoneHeight;
  if (orient) {
    const d = THREE.MathUtils.degToRad;
    euler.set(d(orient.beta), d(orient.alpha), -d(orient.gamma), 'YXZ');
    qTarget.setFromEuler(euler).multiply(qWorld)
      .multiply(qScreen.setFromAxisAngle(Z, -d(screen.orientation?.angle ?? window.orientation ?? 0)));
    arCam.quaternion.slerp(qTarget, 0.35);
  } else {
    arCam.rotation.set(-0.6, 0, 0); // no motion sensor: assume the phone is tilted towards the floor
  }
  arCam.updateMatrixWorld();
  ray.setFromCamera(aimNdc(), arCam);
  floorHit = !!ray.ray.intersectPlane(floor, hitPos) && hitPos.distanceTo(arCam.position) < 7;
  if (floorHit) reticle.matrix.makeTranslation(hitPos.x, 0.001, hitPos.z);
  followReticle(arCam);
}

// The point to aim at, in normalised screen coords: a little below the middle of the area left uncovered by the controls.
function aimNdc() {
  const r = $('arSheet').getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const side = r.width < W * 0.9;                       // side panel (landscape) or bottom sheet (portrait)
  const freeW = side ? r.left : W, freeH = side ? H : r.top;
  return { x: (freeW / 2) / W * 2 - 1, y: 1 - (freeH * 0.6) / H * 2 };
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
    : !placed ? 'Tap the screen to place the plant'
    : performance.now() - placedAt < 4000 ? 'Drag sideways to turn it' : '';
  if (hint.textContent !== text) hint.textContent = text;
}
function placeNow() {
  if (!floorHit) return;
  placed = true; placedAt = performance.now();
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
$('arTouch').addEventListener('pointerup', () => {
  if (down && !down.moved && performance.now() - down.t < 400 && !placed) placeNow();
  down = null;
});

// Photo of the camera view with the plant in it
$('arShot').onclick = () => {
  const W = innerWidth * renderer.getPixelRatio(), H = innerHeight * renderer.getPixelRatio();
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh);
  ctx.drawImage(video, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
  renderer.render(scene, arCam); ctx.drawImage(renderer.domElement, 0, 0, W, H);
  saveImage(c, `ugao-space-${state.plant.id}-in-my-room.jpg`);
};

// Optional on iPhone: hand the same look to Apple's AR viewer (it tracks walking around)
$('arQuickLook').onclick = async e => {
  e.preventDefault();
  const { root } = buildLook(state);
  const usdz = await new USDZExporter().parseAsync(root);
  const a = document.createElement('a');
  a.rel = 'ar'; a.href = URL.createObjectURL(new Blob([usdz], { type: 'model/vnd.usdz+zip' }));
  a.append(document.createElement('img'));
  a.click();
};

// =====================================================================
//  Render loop
// =====================================================================
renderer.setAnimationLoop((t, frame) => {
  let cam = camera, w, h;
  if (arMode === 'xr') { xrFrame(frame); cam = renderer.xr.getCamera(); w = innerWidth; h = innerHeight; }
  else if (arMode === 'camera') { cameraFrame(); cam = arCam; w = innerWidth; h = innerHeight; }
  else { controls.update(); const r = viewer.getBoundingClientRect(); w = r.width; h = r.height; }
  renderer.render(scene, cam);
  const ids = arMode ? ['arHeightTag', 'arLimitTag'] : ['heightTag', 'limitTag'];
  placeTag($(ids[0]), 0, lookInfo.total, 0, cam, w, h);
  placeTag($(ids[1]), lookInfo.radius + 0.1, state.quiz.clearance / 100, 0, cam, w, h);
});

update(true);
resize();
(window.requestIdleCallback || (f => setTimeout(f, 200)))(renderThumbs);
