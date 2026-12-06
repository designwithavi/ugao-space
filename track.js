// UGAO SPACE — walk-around tracking for the in-page camera view (no other app, no AR platform).
// The phone's motion sensors say which way it points; this follows little patches of floor texture from one
// camera frame to the next (optical flow, jsfeat). Every floor patch is a point on the floor plane, and because the
// phone's height above the floor is known, each one says where the phone must now be. The median of those answers
// is how far you walked, in metres.
import * as THREE from 'three';

const PROC_W = 320;          // frames are tracked at this width
const MAX_PTS = 140, MIN_PTS = 70;
const CELL = 18;             // keep new points at least this far apart (pixels, processing size)

export class FloorTracker {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.pos = new THREE.Vector3();   // phone position on the floor plane (x, z); y = height
    this.quality = 0;                 // share of floor points that agree (0..1)
    this.points = 0;
    this.ok = false;
  }

  // Set up for a video of vw × vh. Returns false if the vision library is missing.
  start(vw, vh, height) {
    const J = window.jsfeat;
    if (!J || !vw || !vh) return (this.ok = false);
    this.J = J;
    const w = this.w = PROC_W, h = this.h = Math.round(PROC_W * vh / vw);
    this.canvas.width = w; this.canvas.height = h;
    this.img = new J.matrix_t(w, h, J.U8_t | J.C1_t);
    this.pyrA = new J.pyramid_t(3); this.pyrA.allocate(w, h, J.U8_t | J.C1_t);
    this.pyrB = new J.pyramid_t(3); this.pyrB.allocate(w, h, J.U8_t | J.C1_t);
    this.pyrPrev = this.pyrA; this.pyrCur = this.pyrB;
    this.prevXY = new Float32Array(MAX_PTS * 2); this.curXY = new Float32Array(MAX_PTS * 2);
    this.status = new Uint8Array(MAX_PTS);
    this.corners = []; for (let i = 0; i < w * h; i++) this.corners.push(new J.keypoint_t(0, 0, 0, 0));
    J.fast_corners.set_threshold(16);
    // camera focal length in processing pixels: phone main camera ≈ 67° across the long side
    this.f = (Math.max(w, h) / 2) / Math.tan(THREE.MathUtils.degToRad(67 / 2));
    this.prevQ = new THREE.Quaternion();
    this.n = 0; this.first = true;
    this.pos.set(0, height, 0); this.quality = 0;
    return (this.ok = true);
  }

  // Ray from the camera through processing pixel (x, y), in world space for camera orientation q
  ray(x, y, q, out) {
    return out.set((x - this.w / 2) / this.f, -(y - this.h / 2) / this.f, -1).normalize().applyQuaternion(q);
  }

  // One new camera frame, seen with orientation q (the same one used to draw the plant), phone held at `height`.
  // `turning`: rad/s the phone is rotating; very fast turns blur the frame, so position is held then.
  update(video, q, height, turning = 0) {
    if (!this.ok) return;
    const { J, w, h } = this;
    this.ctx.drawImage(video, 0, 0, w, h);
    J.imgproc.grayscale(this.ctx.getImageData(0, 0, w, h).data, w, h, this.img);
    const cur = this.pyrCur, prev = this.pyrPrev;
    cur.build(this.img, false);                  // false: copy the frame into the pyramid's first level too
    this.pos.y = height;

    if (!this.first && this.n > 0) {
      J.optical_flow_lk.track(prev, cur, this.prevXY, this.curXY, this.n, 17, 24, this.status, 0.01, 0.0008);
      // A: each floor point in the room, seen from where the phone was. B: the same point relative to where the
      // phone is now (it is somewhere we don't know yet). A = turn(B) + position, solved over all points; the small
      // turn soaks up the motion sensors being a few milliseconds off the camera frame.
      const rp = _a, rc = _b, ax = [], az = [], bx = [], bz = [], keep = [];
      for (let i = 0; i < this.n; i++) {
        if (!this.status[i]) continue;
        const cx = this.curXY[i * 2], cy = this.curXY[i * 2 + 1];
        if (cx < 2 || cy < 2 || cx > w - 3 || cy > h - 3) continue;
        this.ray(this.prevXY[i * 2], this.prevXY[i * 2 + 1], this.prevQ, rp);
        this.ray(cx, cy, q, rc);
        if (rp.y > -0.2 || rc.y > -0.2) continue;                 // only points well below the horizon (the floor)
        const tp = height / -rp.y, tc = height / -rc.y;
        if (tp > 5 || tc > 5) continue;                           // far away: too imprecise
        ax.push(this.pos.x + rp.x * tp); az.push(this.pos.z + rp.z * tp);
        bx.push(rc.x * tc); bz.push(rc.z * tc); keep.push(i);
      }
      let ok = [];
      if (ax.length >= 10) {
        let fit = solve2D(ax, az, bx, bz, null);
        // keep the points that agree (others sit on furniture, on moving shadows, or were lost), then solve again
        const res = ax.map((_, k) => resid(fit, ax[k], az[k], bx[k], bz[k]));
        const lim = Math.max(0.02, median(res) * 2.5);
        ok = res.map((r, k) => r < lim ? k : -1).filter(k => k >= 0);
        if (ok.length >= 10) fit = solve2D(ax, az, bx, bz, ok);
        this.quality = ok.length / ax.length;
        if (ok.length >= 10 && this.quality > 0.45 && turning < 2.2 && Math.abs(fit.a) < 0.06) {
          const dx = fit.x - this.pos.x, dz = fit.z - this.pos.z, d = Math.hypot(dx, dz);
          const s = d > 0.12 ? 0.12 / d : 1;                       // no teleporting: at most 12 cm per frame
          this.pos.x += dx * s; this.pos.z += dz * s;
        }
      }
      if (ax.length >= 10) {
        // keep only points that agree (others are on furniture, shadows that move, or lost)
        const okSet = new Set(ok.map(k => keep[k]));
        let m = 0;
        for (let i = 0; i < this.n; i++) if (okSet.has(i)) { this.prevXY[m * 2] = this.curXY[i * 2]; this.prevXY[m * 2 + 1] = this.curXY[i * 2 + 1]; m++; }
        this.n = m;
      } else {
        this.quality = 0;
        let m = 0;
        for (const i of keep) { this.prevXY[m * 2] = this.curXY[i * 2]; this.prevXY[m * 2 + 1] = this.curXY[i * 2 + 1]; m++; }
        this.n = m;
      }
    }

    if (this.n < MIN_PTS) this.addPoints(q, height);
    this.points = this.n;
    this.prevQ.copy(q);
    this.pyrPrev = cur; this.pyrCur = prev;
    this.first = false;
  }

  // Find fresh corners on the floor, spread out, away from points already followed
  addPoints(q, height) {
    const { J, w, h } = this;
    const count = J.fast_corners.detect(this.img, this.corners, 8);
    const taken = new Set();
    for (let i = 0; i < this.n; i++) taken.add(((this.prevXY[i * 2 + 1] / CELL) | 0) * 1000 + ((this.prevXY[i * 2] / CELL) | 0));
    const list = this.corners.slice(0, count).sort((a, b) => b.score - a.score);
    for (const c of list) {
      if (this.n >= MAX_PTS) break;
      const key = ((c.y / CELL) | 0) * 1000 + ((c.x / CELL) | 0);
      if (taken.has(key)) continue;
      const r = this.ray(c.x, c.y, q, _a);
      if (r.y > -0.2 || height / -r.y > 5) continue;
      taken.add(key);
      this.prevXY[this.n * 2] = c.x; this.prevXY[this.n * 2 + 1] = c.y; this.n++;
    }
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
// Best turn (about the phone) and position so that A ≈ turn(B) + position, over points `idx` (or all)
function solve2D(ax, az, bx, bz, idx) {
  const ks = idx || ax.map((_, k) => k), n = ks.length;
  let max = 0, maz = 0, mbx = 0, mbz = 0;
  for (const k of ks) { max += ax[k]; maz += az[k]; mbx += bx[k]; mbz += bz[k]; }
  max /= n; maz /= n; mbx /= n; mbz /= n;
  let sc = 0, ss = 0;
  for (const k of ks) {
    const px = bx[k] - mbx, pz = bz[k] - mbz, qx = ax[k] - max, qz = az[k] - maz;
    sc += px * qx + pz * qz; ss += px * qz - pz * qx;
  }
  const a = Math.atan2(ss, sc), c = Math.cos(a), s = Math.sin(a);
  return { a, c, s, x: max - (c * mbx - s * mbz), z: maz - (s * mbx + c * mbz) };
}
function resid(f, ax, az, bx, bz) { return Math.hypot(f.c * bx - f.s * bz + f.x - ax, f.s * bx + f.c * bz + f.z - az); }
function median(a) { const s = Float64Array.from(a).sort(); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
