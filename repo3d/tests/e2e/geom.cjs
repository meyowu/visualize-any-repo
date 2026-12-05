// Geometry for the browser suite's checks, written apart from the engine's so that a test never trusts the
// code it checks. Shapes are those the QA hooks report (docs: PROMPT.md section 9): a box {x0, x1, z0, z1},
// a disc {x, z, r} ('cyl' when it has a height y0..y1) or a ring sector {x, z, r0, r1, a0, a1}.
'use strict';

const TAU = Math.PI * 2;
const kindOf = (s) => (s.kind === 'cyl' ? 'disc' : s.kind || 'box');
const turnFrom = (a, a0) => ((a - a0) % TAU + TAU) % TAU;
/* the signed turn from a to b, in (-pi, pi] */
const turn = (a, b) => { const d = turnFrom(b, a); return d > Math.PI ? d - TAU : d; };
const box = (b) => ({ kind: 'box', x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 });

/* is the ground point (x, z) on the footprint s, to within e? */
function onFoot(s, x, z, e = 1e-3) {
  const k = kindOf(s);
  if (k === 'box') return x >= s.x0 - e && x <= s.x1 + e && z >= s.z0 - e && z <= s.z1 + e;
  const d = Math.hypot(x - s.x, z - s.z);
  if (k === 'disc') return d <= s.r + e;
  return d >= s.r0 - e && d <= s.r1 + e && turnFrom(Math.atan2(z - s.z, x - s.x), s.a0) * Math.max(d, 1e-9) <= (s.a1 - s.a0) * Math.max(d, 1e-9) + e;
}

/* is footprint i inside footprint o, to within e? Sampled along i's outline, which is exact enough for discs and sectors */
function outlineOf(s, n = 96) {
  const k = kindOf(s), pts = [];
  if (k === 'box') {
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([s.x0 + (s.x1 - s.x0) * t, s.z0], [s.x0 + (s.x1 - s.x0) * t, s.z1], [s.x0, s.z0 + (s.z1 - s.z0) * t], [s.x1, s.z0 + (s.z1 - s.z0) * t]); }
  } else if (k === 'disc') {
    for (let i = 0; i < n; i++) { const a = i / n * TAU; pts.push([s.x + s.r * Math.cos(a), s.z + s.r * Math.sin(a)]); }
  } else {
    for (let i = 0; i <= n; i++) {
      const a = s.a0 + (s.a1 - s.a0) * i / n, r = s.r0 + (s.r1 - s.r0) * i / n;
      pts.push([s.x + s.r0 * Math.cos(a), s.z + s.r0 * Math.sin(a)], [s.x + s.r1 * Math.cos(a), s.z + s.r1 * Math.sin(a)],
        [s.x + r * Math.cos(s.a0), s.z + r * Math.sin(s.a0)], [s.x + r * Math.cos(s.a1), s.z + r * Math.sin(s.a1)]);
    }
  }
  return pts;
}
const within = (o, i, e = 1e-3) => outlineOf(i).every(([x, z]) => onFoot(o, x, z, e));
/* do two footprints stand apart (no point of one strictly inside the other)? */
const apart = (a, b, e = 1e-3) => outlineOf(a).every(([x, z]) => !onFoot(b, x, z, -e)) && outlineOf(b).every(([x, z]) => !onFoot(a, x, z, -e)) &&
  !onFoot(a, ...centreOf(b), -e) && !onFoot(b, ...centreOf(a), -e);
function centreOf(s) {
  const k = kindOf(s);
  if (k === 'box') return [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];
  if (k === 'disc') return [s.x, s.z];
  const a = (s.a0 + s.a1) / 2, r = (s.r0 + s.r1) / 2; return [s.x + r * Math.cos(a), s.z + r * Math.sin(a)];
}

/* does the segment a-c pass through the inside of box b (shrunk by e)? */
function segHitsBox(a, c, b, e = 1e-3) {
  const lo = [b.x0 + e, b.y0 + e, b.z0 + e], hi = [b.x1 - e, b.y1 - e, b.z1 - e];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = c[k] - a[k];
    if (Math.abs(d) < 1e-12) { if (a[k] <= lo[k] || a[k] >= hi[k]) return false; continue; }
    let ta = (lo[k] - a[k]) / d, tb = (hi[k] - a[k]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 >= t1) return false;
  }
  return t1 - t0 > 1e-6;
}
/* does the segment a-c pass through the inside of a solid (a footprint with y0..y1), shrunk by e? Boxes and
   cylinders exactly; a sector, which only ever stands a hair high, finely sampled */
function segHitsSolid(a, c, sol, e = 1e-3) {
  const k = kindOf(sol);
  if (k === 'box') return segHitsBox(a, c, sol, e);
  let t0 = 0, t1 = 1;
  const dy = c[1] - a[1];
  if (Math.abs(dy) < 1e-12) { if (a[1] <= sol.y0 + e || a[1] >= sol.y1 - e) return false; }
  else {
    const ya = (sol.y0 + e - a[1]) / dy, yb = (sol.y1 - e - a[1]) / dy;
    t0 = Math.max(t0, Math.min(ya, yb)); t1 = Math.min(t1, Math.max(ya, yb));
    if (t1 - t0 <= 1e-6) return false;
  }
  if (k === 'disc') {
    const dx = c[0] - a[0], dz = c[2] - a[2], fx = a[0] - sol.x, fz = a[2] - sol.z, r = sol.r - e;
    const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - r * r;
    if (A < 1e-18) return C < 0;
    const disc = B * B - 4 * A * C;
    if (disc <= 0) return false;
    const q = Math.sqrt(disc), u0 = (-B - q) / (2 * A), u1 = (-B + q) / (2 * A);
    return Math.min(t1, u1) - Math.max(t0, u0) > 1e-6;
  }
  const len = Math.hypot(c[0] - a[0], c[2] - a[2]) * (t1 - t0), n = Math.max(16, Math.ceil(len / 0.002));
  for (let i = 0; i <= n; i++) {
    const t = t0 + (t1 - t0) * i / n;
    if (onFoot(sol, a[0] + (c[0] - a[0]) * t, a[2] + (c[2] - a[2]) * t, -e)) return true;
  }
  return false;
}

/* which of the scene's three axes a step from a to c moves along: x, y, z; or, in a frame built around a
   vertical axis, the turn around it (0), the height (1) and the distance out from it (2) */
function axesMoved(frame, a, c, tol) {
  if (!frame || frame.kind !== 'cylindrical') return [0, 1, 2].filter((k) => Math.abs(a[k] - c[k]) > tol);
  const ra = Math.hypot(a[0] - frame.x, a[2] - frame.z), rc = Math.hypot(c[0] - frame.x, c[2] - frame.z);
  const da = Math.abs(turn(Math.atan2(a[2] - frame.z, a[0] - frame.x), Math.atan2(c[2] - frame.z, c[0] - frame.x)));
  const out = [];
  if (da * Math.max(ra, rc) > tol && Math.min(ra, rc) > tol) out.push(0);
  if (Math.abs(a[1] - c[1]) > tol) out.push(1);
  if (Math.abs(ra - rc) > tol) out.push(2);
  return out;
}
/* hooks round lengths to 1e-4, so in a turning frame a step along an arc shows a hair of radial change */
const axisTol = (frame) => (frame && frame.kind === 'cylindrical' ? 5e-4 : 1e-6);

module.exports = { TAU, turn, turnFrom, box, onFoot, within, apart, segHitsBox, segHitsSolid, axesMoved, axisTol };
