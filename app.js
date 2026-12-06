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
  history.replaceState(null, '', `${location.pathname}?${u}${location.hash}`);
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
    const h0 = D.heightAt(state.plant, state.size, 0) / 100 + (state.stand ? D.STAND.heightCm / 100 : 0);
    const frameH = lerp(h0, maxH, 0.35);
    const dist = Math.max(0.9, frameH * 2.5);
    controls.target.set(0, frameH * 0.36, 0);
    const az = THREE.MathUtils.degToRad(25), po = THREE.MathUtils.degToRad(78);
    camera.position.set(dist * Math.sin(po) * Math.sin(az), frameH * 0.36 + dist * Math.cos(po), dist * Math.sin(po) * Math.cos(az));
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

// ---------- Thumbnails (rendered once from the same models, transparent) ----------
const thumbs = {};
function renderThumbs() {
  const size = 360;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size * 1.1); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
  const sc = new THREE.Scene();
  sc.environment = scene.environment; sc.environmentIntensity = 0.5;
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.4); l.position.set(1, 2.2, 1.8); sc.add(l);
  const cam = new THREE.PerspectiveCamera(28, 1 / 1.1, 0.01, 20);
  const pot = D.PLANTERS.find(p => p.id === 'white-matte');
  for (const plant of D.PLANTS) {
    const { root, total } = buildLook({ plant, size: 1, planter: pot, stand: false, years: 0 });
    sc.add(root);
    const dist = total * 2.45;
    cam.position.set(dist * 0.36, total * 0.58, dist * 0.93); cam.lookAt(0, total * 0.5, 0);
    r.render(sc, cam);
    thumbs[plant.id] = r.domElement.toDataURL('image/png');
    sc.remove(root);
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
const filters = { lowLight: false, petSafe: false, easy: false, picks: false };
let showSaved = false, query = '';
const FILTERS = [
  ['lowLight', 'Low light', p => p.fit.low === D.FIT.Good],
  ['petSafe', 'Pet-safe', p => p.petSafe],
  ['easy', 'Easy care', p => p.care === 0],
  ['picks', 'Jackie’s picks', p => p.jackie],
];

function buildFilters() {
  const host = $('filters'); host.innerHTML = '';
  const space = document.createElement('a');
  space.href = '#space'; space.className = 'chip space-chip';
  space.innerHTML = `${ICON.filter} Your space <i></i>`;
  space.title = `${D.LIGHT_NAMES[state.quiz.light]} · ${state.quiz.clearance} cm above`;
  host.append(space);
  for (const [key, label] of FILTERS) {
    const b = chip(label + (filters[key] ? ` ${ICON.x}` : ''), filters[key], () => { filters[key] = !filters[key]; buildHome(); });
    host.append(b);
  }
}

function plantCard(p) {
  const v = verdictFor(p);
  const b = document.createElement('div');
  b.className = `card l${v.level}`; b.setAttribute('role', 'listitem'); b.tabIndex = 0;
  b.innerHTML = `<div class="img"><img alt="" src="${thumbs[p.id] || ''}"></div>
    ${p.jackie ? '<span class="pick">Jackie’s pick</span>' : ''}
    <b>${p.name}</b>
    <div class="row"><span class="fit"><i></i>${shortVerdict(v)}</span><span class="p">${D.rupees(p.prices[1])}</span></div>`;
  const fav = document.createElement('button');
  fav.className = 'icon-btn fav'; fav.type = 'button'; fav.innerHTML = ICON.heart;
  fav.setAttribute('aria-label', `Save ${p.name}`); fav.setAttribute('aria-pressed', saved.has(p.id));
  fav.onclick = e => { e.stopPropagation(); toggleSaved(p.id); buildHome(); };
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
  $('feature').hidden = showSaved || !!query;
  if (!showSaved && !query) buildFeature();
  $('homeTitle').innerHTML = showSaved ? 'Saved plants' : 'Plants that fit<br>your space';
  $('gridTitle').textContent = showSaved ? 'Your saved plants' : query ? `Results for “${query}”` : 'All plants';
  $('gridCount').textContent = `${list.length}`;
  const grid = $('grid'); grid.innerHTML = '';
  list.forEach(p => grid.append(plantCard(p)));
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
  if (p !== state.plant) { state.plant = p; state.years = 0; }
  location.hash = 'plant';
}

function ringBadge(cls, icon, label, sub, pct) {
  const p = Math.max(4, Math.min(100, pct));
  return `<div class="badge ${cls}">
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
    ringBadge('b-water', ICON.drop, 'Water', ['Every 2–3 wks', 'Weekly', 'Every 2–3 days'][p.care], [33, 66, 100][p.care]) +
    ringBadge('b-grow', ICON.sprout, 'Growth', `${now} → ${max} cm`, 100 * state.years / 2 + 8);
}

function buildDetail() {
  const p = state.plant;
  $('careTag').innerHTML = `${ICON.hand}${CARE_TAG[p.care]}`;
  $('dName').textContent = p.name;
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
  for (const id of ['arVerdict']) { const c = $(id); c.className = `verdict-chip l${v.level}`; c.querySelector('span').textContent = v.headline; }
  return v;
}

$('detailHeart').onclick = () => { toggleSaved(state.plant.id); $('detailHeart').setAttribute('aria-pressed', saved.has(state.plant.id)); };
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
  return cart.map(l => ({ ...l, plant: D.PLANTS.find(p => p.id === l.plant), planter: D.PLANTERS.find(p => p.id === l.planter) }))
    .filter(l => l.plant && l.planter);
}
function saveCart() {
  cart = cart.filter(l => l.qty > 0);
  store.set('ugao.cart', cart);
  const n = cart.reduce((a, l) => a + l.qty, 0);
  $('cartBadge').hidden = !n; $('cartBadge').textContent = n;
  if (view === 'cart') buildCart();
}
function buildCart() {
  const looks = cartLooks(), n = looks.reduce((a, l) => a + l.qty, 0);
  $('cartCount').textContent = `${n} item${n === 1 ? '' : 's'}`;
  const host = $('cartList'); host.innerHTML = '';
  looks.forEach((l, i) => {
    const row = document.createElement('div'); row.className = 'line';
    row.innerHTML = `<img alt="" src="${thumbs[l.plant.id] || ''}"><div>
      <b>${l.plant.name}</b>
      <span class="size">${D.SIZE_NAMES[l.size]} · ${l.planter.name}${l.stand ? ' · stand' : ''}</span>
      <div class="bottom"><span class="p">${D.rupees(lookPrice(l))}</span>
        <div class="qty"><button class="icon-btn" type="button" data-d="-1" aria-label="One less">${ICON.minus}</button><span>${l.qty}</span>
        <button class="icon-btn" type="button" data-d="1" aria-label="One more">${ICON.plus}</button></div></div></div>`;
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cart[i].qty += +b.dataset.d; saveCart(); });
    host.append(row);
  });
  $('cartEmpty').hidden = looks.length > 0;
  $('cartSummary').hidden = $('checkoutBtn').hidden = !looks.length;
  const sub = looks.reduce((a, l) => a + lookPrice(l) * l.qty, 0);
  const mix = looks.length ? D.POTTING_MIX : 0;
  const allGreen = looks.every(l => D.jagahCheck(l.plant, l.size, l.planter, l.stand, state.quiz, false).level === 0);
  $('cartSummary').innerHTML = `<div><span>Subtotal</span><span>${D.rupees(sub)}</span></div>
    <div><span>Potting mix 2 kg</span><span>${D.rupees(mix)}</span></div>
    <div><span>Delivery</span><span class="free">Free</span></div>
    <div><span>Spot guarantee · 30 days</span><span>${allGreen ? '<span class="free">Included</span>' : 'Green spots only'}</span></div>
    <div class="total"><span>Total</span><span>${D.rupees(sub + mix)}</span></div>`;
}
$('checkoutBtn').onclick = () => toast('Prototype: checkout is not connected to a store yet.');

// =====================================================================
//  Views (hash routes: #, #saved, #plant, #space, #cart)
// =====================================================================
let view = 'home';
function route() {
  const h = location.hash.replace('#', '');
  view = ['plant', 'space', 'cart'].includes(h) ? h : 'home';
  showSaved = h === 'saved';
  $('viewHome').hidden = view !== 'home';
  $('viewDetail').hidden = view !== 'plant';
  $('viewSpace').hidden = view !== 'space';
  $('viewCart').hidden = view !== 'cart';
  document.body.classList.toggle('in-detail', view === 'plant');
  const tab = view === 'home' ? (showSaved ? 'saved' : 'home') : view;
  document.querySelectorAll('.tab').forEach(t => { t.classList.toggle('on', t.dataset.tab === tab); t.toggleAttribute('aria-current', t.dataset.tab === tab); });
  if (view === 'home') buildHome();
  if (view === 'cart') buildCart();
  if (view === 'space') buildQuiz();
  if (view === 'plant') { frameKey = ''; update(); requestAnimationFrame(resize); }
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
// "Back" in a view opened straight from a link has nowhere to go back to: go home instead
let navCount = 0; addEventListener('hashchange', () => navCount++);
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { if (navCount > 0) history.back(); else location.hash = ''; });

function buildArHud() {
  const host = $('arPlants'); host.innerHTML = '';
  for (const p of D.PLANTS) {
    const b = document.createElement('button');
    b.className = 'ar-plant'; b.type = 'button'; b.setAttribute('role', 'listitem');
    b.setAttribute('aria-pressed', p === state.plant);
    b.innerHTML = `<img alt="" src="${thumbs[p.id] || ''}">${p.name.split(' ')[0]}`;
    b.onclick = () => { state.plant = p; setYears(0); update(); };
    host.append(b);
  }
  sizeChips($('arSizes'), false);
  planterSwatches($('arPlanters'));
  $('arStand').checked = state.stand;
  const hh = $('arHeights'); hh.innerHTML = '';
  [['Sitting', 1.0], ['Standing', 1.4]].forEach(([t, v]) => hh.append(chip(t, state.phoneHeight === v, () => { state.phoneHeight = v; buildArHud(); })));
}

function update() {
  if (view === 'plant' || arMode) {
    buildDetail(); buildArHud();
    writeUrl();
    refreshModel();
  }
  if (view === 'home') buildHome();
  if (view === 'space') buildQuiz();
  if (view === 'cart') buildCart();
}

// Grow sliders (page and camera view): rebuild at most once per frame while dragging
let growPending = false;
function setYears(y) {
  state.years = y; buildGrow(); buildBadges();
  if (!growPending) { growPending = true; requestAnimationFrame(() => { growPending = false; refreshModel(); }); }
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
  if (!arMode && view !== 'plant') return;
  let cam = camera, w, h;
  if (arMode === 'xr') { xrFrame(frame); cam = renderer.xr.getCamera(); w = innerWidth; h = innerHeight; }
  else if (arMode === 'camera') { cameraFrame(); cam = arCam; w = innerWidth; h = innerHeight; }
  else { controls.update(); const r = viewer.getBoundingClientRect(); w = r.width; h = r.height; }
  renderer.render(scene, cam);
  const ids = arMode ? ['arHeightTag', 'arLimitTag'] : ['heightTag', 'limitTag'];
  placeTag($(ids[0]), 0, lookInfo.total, 0, cam, w, h);
  placeTag($(ids[1]), lookInfo.radius + 0.1, state.quiz.clearance / 100, 0, cam, w, h);
});

// Old share links (?plant=…) open that plant
if (!location.hash && new URLSearchParams(location.search).has('plant')) history.replaceState(null, '', `${location.pathname}${location.search}#plant`);
renderThumbs();
saveCart();
route();
resize();
