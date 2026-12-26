// Sculpts the T. rex and the pterosaur body as signed distance fields, meshes
// them with surface nets, and bakes normals, ambient occlusion and skin weights.
// Usage: node tools/bake.mjs [rex] [ptero]   (work is spread over 4 threads)
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const { min, max, abs, sqrt, exp, sin, cos, floor, hypot, pow, PI } = Math;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);

// ---------- noise ----------
const h3 = (x, y, z) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z); let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(i, j, k), h3(i + 1, j, k), u), L(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    L(L(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), L(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}

// ---------- primitives ----------
function roundCone(px, py, pz, a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], x = px - a[0], y = py - a[1], z = pz - a[2];
  const t = clamp((x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz));
  return hypot(x - bx * t, y - by * t, z - bz * t) - lerp(r1, r2, t);
}
function ellipsoid(px, py, pz, c, r) {
  const x = px - c[0], y = py - c[1], z = pz - c[2];
  const k0 = hypot(x / r[0], y / r[1], z / r[2]), k1 = hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
  return k1 < 1e-6 ? -min(...r) : k0 * (k0 - 1) / k1;
}
// Loft: [x, y, halfHeight, halfWidth, squareness] stations, swept in the z=0 plane.
function loft(st, sub = 6) {
  const P = [], cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < st.length - 1; i++) for (let s = 0; s < sub; s++) {
    const a = st[max(0, i - 1)], b = st[i], c = st[i + 1], d = st[min(st.length - 1, i + 2)];
    P.push(b.map((_, k) => cr(a[k], b[k], c[k], d[k], s / sub)));
  }
  P.push(st.at(-1).slice());
  const f = (px, py, pz) => {
    let best = 1e9, bi = 0, bt = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], ex = b[0] - a[0], ey = b[1] - a[1];
      const t = clamp(((px - a[0]) * ex + (py - a[1]) * ey) / (ex * ex + ey * ey));
      const dx = px - a[0] - ex * t, dy = py - a[1] - ey * t, d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; bt = t; }
    }
    const a = P[bi], b = P[bi + 1]; let ex = b[0] - a[0], ey = b[1] - a[1]; const l = hypot(ex, ey); ex /= l; ey /= l;
    const cx = lerp(a[0], b[0], bt), cy = lerp(a[1], b[1], bt), h = max(.012, lerp(a[2], b[2], bt)), w = max(.012, lerp(a[3], b[3], bt)), n = lerp(a[4], b[4], bt);
    const qx = px - cx, qy = py - cy, al = abs(qx * ex + qy * ey), v = abs(-qx * ey + qy * ex), z = abs(pz);
    f.x = cx; f.v = -qx * ey + qy * ex; f.h = h; f.w = w;
    const A = v / h, B = z / w, k0 = pow(pow(A, n) + pow(B, n), 1 / n);
    let d;
    if (k0 < 1e-3) d = -min(h, w); else {
      const g = pow(k0, 1 - n) * hypot(pow(A, n - 1) / h, pow(B, n - 1) / w); d = max((k0 - 1) / g, -min(h, w));
    }
    if ((bi === 0 && bt === 0) || (bi === P.length - 2 && bt === 1)) d = d > 0 ? hypot(d, al) : max(d, al - .001);
    return d;
  };
  return f;
}
const tb = (x, top, bot, w, n) => [x, (top + bot) / 2, (top - bot) / 2, w, n];

// ======================= T. REX =======================
// +x forward, +y up, metres.  Proportions measured from the side-view reference, scaled to hip height.
// Bind pose: standing, skull level, mouth open 20 degrees.
const JAW = 20 * PI / 180, JP = [3.60, 4.30], TOES = [[-.36, .60, .125], [.0, .80, .14], [.40, .58, .12]], TO = [.10, .17];
const bones = [
  ['pelvis', null, 0, 3.2, 0], ['spine', 'pelvis', .75, 3.26, 0], ['chest', 'spine', 1.55, 3.36, 0],
  ['neck1', 'chest', 2.32, 3.72, 0], ['neck2', 'neck1', 2.72, 4.08, 0], ['neck3', 'neck2', 3.08, 4.40, 0], ['head', 'neck3', 3.46, 4.56, 0], ['jaw', 'head', JP[0], JP[1], 0],
  ['tail1', 'pelvis', -.95, 3.08, 0], ['tail2', 'tail1', -1.75, 3.0, 0], ['tail3', 'tail2', -2.55, 3.0, 0], ['tail4', 'tail3', -3.4, 3.03, 0], ['tail5', 'tail4', -4.3, 3.06, 0], ['tail6', 'tail5', -5.2, 3.09, 0],
];
for (const [s, k] of [['R', 1], ['L', -1]]) bones.push(
  ['thigh' + s, 'pelvis', .02, 3.18, .50 * k], ['shin' + s, 'thigh' + s, .52, 1.98, .62 * k], ['meta' + s, 'shin' + s, -.30, 1.02, .62 * k], ['foot' + s, 'meta' + s, .04, .22, .62 * k], ['toe' + s, 'foot' + s, .44, .13, .62 * k],
  ['arm' + s, 'chest', 2.12, 3.26, .66 * k], ['fore' + s, 'arm' + s, 1.96, 2.86, .76 * k], ['hand' + s, 'fore' + s, 2.18, 2.52, .70 * k]);
const B = Object.fromEntries(bones.map((b, i) => [b[0], i]));
const chain = ['tail6', 'tail5', 'tail4', 'tail3', 'tail2', 'tail1', 'pelvis', 'spine', 'chest', 'neck1', 'neck2', 'neck3', 'head'].map(n => B[n]);
const cuts = [-5.2, -4.3, -3.4, -2.55, -1.75, -.95, .75, 1.55, 2.32, 2.72, 3.08, 3.46];

const body = loft([
  [-6.75, 3.08, .02, .02, 2], [-6.1, 3.085, .062, .05, 2], [-5.2, 3.09, .13, .105, 2], [-4.2, 3.06, .22, .185, 2.1], [-3.3, 3.02, .335, .28, 2.1], [-2.5, 3.0, .43, .37, 2.1],
  [-1.75, 3.0, .53, .47, 2.15], [-1.05, 3.075, .67, .56, 2.2], [-.35, 3.17, .85, .64, 2.2], [.35, 3.22, .945, .72, 2.15], [.95, 3.27, 1.01, .84, 2.1], [1.5, 3.38, 1.02, .88, 2.1], [1.98, 3.53, .97, .80, 2.1],
  [2.38, 3.74, .83, .63, 2.1], [2.72, 4.02, .69, .50, 2.1], [3.04, 4.28, .62, .455, 2.1], [3.36, 4.47, .56, .445, 2.1], [3.68, 4.56, .46, .40, 2.2]]);
const skull = loft([tb(3.40, 4.98, 4.33, .34, 2.2), tb(3.62, 5.05, 4.27, .455, 2.5), tb(3.86, 5.05, 4.255, .47, 2.7), tb(4.08, 5.01, 4.25, .415, 2.8), tb(4.28, 4.945, 4.24, .335, 2.8), tb(4.52, 4.90, 4.225, .29, 2.8),
  tb(4.76, 4.865, 4.215, .27, 2.8), tb(4.97, 4.825, 4.21, .24, 2.7), tb(5.10, 4.745, 4.22, .185, 2.5), tb(5.17, 4.60, 4.28, .10, 2.1)]);
const jaw = loft([tb(3.42, 4.34, 3.80, .36, 2.2), tb(3.70, 4.30, 3.68, .445, 2.4), tb(4.0, 4.24, 3.67, .40, 2.5), tb(4.32, 4.215, 3.72, .31, 2.6), tb(4.62, 4.205, 3.77, .26, 2.6), tb(4.88, 4.20, 3.80, .22, 2.4), tb(5.03, 4.185, 3.88, .155, 2.2), tb(5.10, 4.14, 4.04, .07, 2)]);
const palate = loft([tb(3.78, 4.38, 4.05, .29, 2.2), tb(4.2, 4.36, 4.05, .25, 2.2), tb(4.7, 4.33, 4.05, .195, 2.2), tb(5.0, 4.30, 4.05, .12, 2)]);
const gullet = loft([tb(3.72, 4.45, 4.10, .28, 2.2), tb(4.2, 4.45, 4.08, .23, 2.2), tb(4.7, 4.45, 4.07, .18, 2.2), tb(4.96, 4.45, 4.09, .11, 2)]);
const cj = cos(JAW), sj = sin(JAW);
const toJaw = (x, y) => [JP[0] + (x - JP[0]) * cj - (y - JP[1]) * sj, JP[1] + (x - JP[0]) * sj + (y - JP[1]) * cj];
const EYE = [4.02, 4.80, .405];

const D = { body: 0, head: 0, jaw: 0, thigh: 0, shin: 0, meta: 0, foot: 0, toe: 0, arm: 0, fore: 0, hand: 0 };
function rexParts(x, y, z) {               // z >= 0
  // --- torso, tail, neck ---
  let d = body(x, y, z); const bx = body.x, bv = body.v, bh = body.h, bw = body.w;
  if (d < .35) {
    d = smin(d, ellipsoid(x, y, z, [3.20, 4.66, .10], [.40, .37, .32]), .20);                     // nape: the great neck muscles that swing the skull
    d = smin(d, roundCone(x, y, z, [3.55, 4.5, .26], [2.4, 3.62, .42], .22, .30), .24);           // side of the neck
    d = smin(d, roundCone(x, y, z, [1.55, 3.95, .60], [2.22, 3.22, .60], .16, .25), .26);         // shoulder blade and shoulder
    d = smin(d, roundCone(x, y, z, [2.2, 2.95, .22], [1.5, 2.62, .30], .24, .26), .25);           // breast
    d = smin(d, roundCone(x, y, z, [-.35, 2.92, .44], [-2.3, 2.92, .20], .42, .20), .24);         // the tail muscle that pulls the leg back
    const side = ss(.25, .7, z / bw), n = noise(x * 2.1, y * 2.1, z * 2.1);
    d += .008 * sin(bx * 27 + n * 2.5 + bv * 2) * ss(2.2, 2.6, bx) * (1 - ss(3.3, 3.5, bx)) * (.35 + .65 * ss(.4, -.4, bv / bh));  // loose skin round the throat
    d += .010 * sin((bx - bv * .5) * 21 + n * 5) * ss(.55, .75, bx) * (1 - ss(1.2, 1.5, bx)) * side * ss(.5, -.2, bv / bh);         // creases where the thigh meets the flank
    d += .007 * sin(bx * 19 + n * 5) * ss(-4.6, -2, bx) * (1 - ss(-.9, -.4, bx)) * side;                                        // rings along the tail
    d += .012 * noise(x * 3.2, y * 1.6, z * 3.2) * side;
    // a low keel of small bumps over the spine, barely breaking the outline
    if (bv > 0) d -= .012 * exp(-z * z * 260) * (.6 + .4 * sin(bx * 34)) * ss(-5.5, -3.5, bx) * (1 - ss(2.9, 3.2, bx));
  }
  D.body = d;
  // --- skull ---
  let s = skull(x, y, z);
  if (s < .3) {
    s = smin(s, roundCone(x, y, z, [3.80, 5.03, .37], [4.12, 4.985, .36], .075, .085), .07);      // heavy brow over the eye
    s = smin(s, roundCone(x, y, z, [4.14, 4.97, .325], [4.70, 4.86, .18], .05, .022), .09);     // ridge running down the snout
    s = smin(s, roundCone(x, y, z, [4.17, 4.93, .325], [4.20, 4.52, .35], .055, .05), .08);        // bar before the eye
    s = smin(s, roundCone(x, y, z, [3.80, 4.93, .42], [3.84, 4.50, .45], .06, .08), .09);          // bar behind the eye
    s = smin(s, roundCone(x, y, z, [3.80, 4.47, .44], [4.50, 4.37, .285], .07, .04), .09);         // cheekbone
    s = smin(s, ellipsoid(x, y, z, [3.60, 4.60, .36], [.24, .42, .17]), .12);                      // jaw muscle
    s = smax(s, -ellipsoid(x, y, z, [4.44, 4.62, .375], [.19, .12, .07]), .11);                  // hollow in the snout
    s = smax(s, -(hypot(x - EYE[0], y - EYE[1], (z - EYE[2] - .045) * .8) - .082), .04);           // eye socket
    s = smin(s, max(abs(hypot(x - EYE[0], (y - EYE[1]) * 1.1) - .076) - .016, abs(z - EYE[2] + .012) - .024), .03);   // eyelids
    s = smax(s, -ellipsoid(x, y, z, [5.055, 4.60, .19], [.045, .03, .05]), .025);                  // nostril
    s -= .016 * max(0, noise(x * 13, y * 13, z * 13)) * ss(-.10, .0, y - lerp(4.98, 4.80, clamp((x - 3.8) / 1.1))) * ss(3.7, 3.85, x);   // bosses on brow and snout
    s += .006 * sin(x * 52 + noise(x * 7, y * 7, 0) * 2.5) * (1 - ss(4.25, 4.36, y)) * ss(.6, .9, z / .28) * ss(3.9, 4.1, x);          // lip creases
  }
  s = smax(s, -palate(x, y, z), .03);
  D.head = s;
  const [jx, jy] = toJaw(x, y);
  let j = jaw(jx, jy, z);
  if (j < .4) {
    j = smin(j, ellipsoid(jx, jy, z, [3.72, 4.06, .37], [.27, .24, .12]), .12);                    // angle of the jaw
    j += .006 * sin(jx * 40 + noise(x * 6, y * 6, z * 6) * 3) * ss(4.08, 4.2, jy) * ss(3.9, 4.1, jx);
  }
  j = smax(j, -gullet(jx, jy, z), .03);
  { const cx = .5 * (3.93 + 3.93), top = 4.27, ang = clamp((x - 3.78) / .30); j = smin(j, max(abs(z - .375 + .10 * ang) - .022, hypot(x - 3.80, y - 4.10) - .27, y - 4.36), .04); }
  j = smin(j, roundCone(x, y, z, [3.80, 3.86, 0], [2.80, 3.60, 0], .28, .34), .22);                // throat
  D.jaw = j;
  // --- leg ---
  if (x > -1.9 && x < 1.9 && y < 4.4) {
    const zz = .56 + (z - .56) * 1.65, k = 1 / 1.4;
    let t = roundCone(x, y, zz, [-.16, 3.06, .60], [.44, 2.16, .62], .80, .45) * k;
    t = smin(t, roundCone(x, y, zz, [.32, 3.18, .56], [.60, 2.12, .62], .50, .31) * k, .14);       // front of the thigh
    t = smin(t, roundCone(x, y, zz, [-.62, 2.98, .5], [.10, 1.98, .60], .46, .25) * k, .16);       // hamstring
    const n = noise(x * 2.4, y * 2.4, z * 2.4), q = hypot(x + .55, y - 3.7);
    t += .010 * sin(q * 25 + n * 4) * ss(.75, 1.2, q) * (1 - ss(1.9, 2.3, q)) * ss(.75, .95, z);    // curved folds over the haunch
    D.thigh = t;
    const z2 = .62 + (z - .62) * 1.15, k2 = 1 / 1.08;
    let sh = roundCone(x, y, z2, [.50, 1.98, .62], [-.26, 1.06, .62], .34, .195) * k2;
    sh = smin(sh, ellipsoid(x, y, z2, [.12, 1.70, .62], [.40, .42, .34]) * k2, .20);               // calf
    sh = smin(sh, roundCone(x, y, z, [-.10, 1.52, .62], [-.42, 1.02, .62], .13, .10), .12);        // tendon to the heel
    sh = smin(sh, ellipsoid(x, y, z, [.62, 1.98, .62], [.19, .24, .23]), .12);                     // kneecap
    D.shin = sh;
    let m = roundCone(x, y, z, [-.29, 1.02, .62], [.02, .28, .62], .205, .19);
    m = smin(m, roundCone(x, y, z, [-.20, 1.02, .62], [.16, .30, .62], .17, .16), .1);
    m = smin(m, ellipsoid(x, y, z, [-.34, 1.04, .62], [.21, .22, .205]), .08);
    m += .007 * sin(y * 46 + n * 3) * ss(-.02, .12, x + .29 - (1.02 - y) * .4);                    // broad scales down the front
    D.meta = m;
    let f = ellipsoid(x, y, z, [.06, .18, .62], [.33, .215, .28]), tt = 9;
    for (const [an, L, r] of TOES) {
      const c = cos(an), sn = sin(an), o = [TO[0], TO[1], .62 + sn * .16], p = q => [o[0] + c * L * q, lerp(.18, .115, q), o[2] + sn * L * q];
      f = smin(f, roundCone(x, y, z, o, p(.55), r * 1.15, r), .09);
      let tip = roundCone(x, y, z, p(.5), p(1), r, r * .80);
      for (const q of [.52, .76, .98]) tip = smin(tip, ellipsoid(x, y, z, p(q), [.115, r * 1.08, r * 1.10]), .04);
      tt = min(tt, tip);
    }
    f = smin(f, roundCone(x, y, z, [-.08, .46, .46], [-.16, .27, .38], .075, .05), .06);           // hallux
    D.foot = f; D.toe = tt;
  } else D.thigh = D.shin = D.meta = D.foot = D.toe = 9;
  // --- arm ---
  if (x > 1.4 && x < 2.9 && y > 1.9 && y < 3.9) {
    D.arm = smin(roundCone(x, y, z, [2.12, 3.26, .64], [1.96, 2.86, .76], .21, .115), ellipsoid(x, y, z, [2.10, 3.10, .72], [.15, .22, .13]), .1);
    D.fore = roundCone(x, y, z, [1.96, 2.86, .76], [2.18, 2.52, .70], .115, .07);
    D.hand = smin(roundCone(x, y, z, [2.18, 2.52, .70], [2.33, 2.35, .74], .072, .042), roundCone(x, y, z, [2.18, 2.52, .70], [2.27, 2.32, .63], .068, .04), .04);
  } else D.arm = D.fore = D.hand = 9;
}
function rex(x, y, z) {
  z = abs(z); rexParts(x, y, z);
  let d = smin(D.body, D.head, .16);
  const near = 1 - ss(3.80, 4.02, x); d = near > 0 ? smin(d, D.jaw, .012 + .15 * near) : min(d, D.jaw);
  let leg = smin(D.shin, D.meta, .11); leg = smin(leg, smin(D.foot, D.toe, .06), .10);
  leg = smin(leg, D.thigh, .20);
  d = smin(d, leg, .11);
  let arm = smin(smin(D.arm, D.fore, .06), D.hand, .04); d = smin(d, arm, .13);
  if (d < .12) d += .008 * noise(x * 5.5, y * 5.5, z * 5.5) * (x > 3.5 ? .5 : 1) + .004 * noise(x * 14, y * 14, z * 14);
  return y < .1 ? smax(d, -y, .03) : d;
}
function rexSkin(x, y, z) {
  const side = z >= 0 ? 'R' : 'L', az = abs(z), W = new Map(); const add = (b, w) => { if (w > 1e-4) W.set(b, (W.get(b) || 0) + w); };
  rexParts(x, y, az);
  const bx = (body(x, y, az), body.x), d = D;
  const parts = [['body', .13], ['head', .05], ['jaw', .04], ['thigh', .13], ['shin', .08], ['meta', .055], ['foot', .04], ['toe', .035], ['arm', .07], ['fore', .04], ['hand', .025]];
  let dm = 9; for (const [n] of parts) dm = min(dm, d[n]);
  for (const [n, k0] of parts) {
    let k = k0; if ((n === 'jaw' || n === 'head') && x < 3.95) k = .09;
    let w = exp(-(d[n] - dm) / k); if (w < .01) continue;
    if (n === 'body') {
      for (let i = 0; i < chain.length; i++) {         // tent blending between neighbouring vertebrae
        const bw = c => c > 2.2 ? .26 : .48, l = i ? ss(-1, 1, (bx - cuts[i - 1]) / bw(cuts[i - 1])) : 1, r = i < cuts.length ? 1 - ss(-1, 1, (bx - cuts[i]) / bw(cuts[i])) : 1;
        add(chain[i], w * l * r);
      }
    } else if (n === 'head' || n === 'jaw') {
      if (n === 'jaw') { const t = ss(3.15, 3.75, x); add(B.jaw, w * t); add(B.neck3, w * (1 - t) * .6); add(B.neck2, w * (1 - t) * .4); } else add(B.head, w);
    } else if (n === 'thigh') {                        // the haunch slides over the pelvis; only its lower part swings fully
      const t = ss(3.65, 2.45, y + max(0, -x - .2) * .6); add(B['thigh' + side], w * lerp(.06, 1, t)); add(B.pelvis, w * lerp(.94, 0, t));
    } else add(B[n + side], w);
  }
  let a = [...W].sort((p, q) => q[1] - p[1]).slice(0, 4); const s = a.reduce((t, e) => t + e[1], 0);
  a = a.map(e => [e[0], e[1] / s]); while (a.length < 4) a.push([0, 0]); return a;
}
function rexMouth(x, y, z) {
  z = abs(z); if (x < 3.72) return 0;
  const [jx, jy] = toJaw(x, y);
  const up = skull(x, y, z) < .03 && y < 4.40 && palate(x, y, z) < .024, lo = jaw(jx, jy, z) < .03 && gullet(jx, jy, z) < .024;
  const cheek = x > 3.96 && x < 4.16 && y > 3.88 && y < 4.27 && z > .2 && z < .405;
  return up || lo ? 1 : cheek ? .47 : 0;
}

// ======================= PTEROSAUR =======================
const pBody = loft([[-.95, .02, .015, .02, 2], [-.75, .0, .07, .08, 2], [-.35, -.02, .15, .15, 2], [.1, 0, .2, .19, 2.1], [.45, .03, .185, .18, 2.1], [.75, .1, .12, .115, 2], [1.0, .2, .085, .08, 2], [1.3, .3, .075, .07, 2], [1.5, .34, .09, .075, 2]]);
const pHead = loft([[1.38, .37, .07, .05, 2], [1.55, .37, .125, .085, 2.1], [1.75, .345, .11, .075, 2.1], [2.0, .30, .08, .05, 2], [2.35, .235, .05, .032, 2], [2.75, .165, .018, .014, 2]]);
const pJaw = loft([[1.52, .27, .035, .06, 2], [1.75, .2, .04, .05, 2], [2.1, .115, .032, .034, 2], [2.6, .0, .012, .012, 2]]);
const pCrest = loft([[1.62, .43, .05, .03, 2], [1.4, .55, .075, .028, 2], [1.1, .7, .062, .02, 2], [.75, .86, .02, .012, 2]]);
function ptero(x, y, z) {
  z = abs(z);
  let d = smin(pBody(x, y, z), pHead(x, y, z), .06);
  d = smin(d, pCrest(x, y, z), .04); d = smin(d, pJaw(x, y, z), .02);
  d = smin(d, roundCone(x, y, z, [.42, .06, .1], [.45, .1, .3], .12, .06), .08);
  d = smin(d, roundCone(x, y, z, [-.6, -.03, .06], [-1.15, -.08, .16], .055, .03), .05);
  d = smin(d, roundCone(x, y, z, [-1.15, -.08, .16], [-1.65, -.03, .2], .03, .018), .02);
  d = smax(d, -(hypot(x - 1.63, y - .41, z - .1) - .024), .015);
  return d + .004 * noise(x * 20, y * 20, z * 20);
}

// ======================= surface nets on a graded grid =======================
function axis(segs) { const a = [segs[0][0]]; for (let i = 0; i < segs.length - 1; i++) { const [x0, h] = segs[i], x1 = segs[i + 1][0], n = Math.max(1, Math.round((x1 - x0) / h)); for (let k = 1; k <= n; k++) a.push(x0 + (x1 - x0) * k / n); } return a; }
const grade = (k, segs) => axis(segs.map(([x, h]) => [x, h * k]));      // k > 1: coarser, for phones
async function mesh(name, X, Y, Zh, skin) {
  const Z = [...Zh.slice(1).map(v => -v).reverse(), ...Zh], nx = X.length, ny = Y.length, nz = Z.length, h = Zh.length - 1;
  const V = new Float32Array(nx * ny * nz), id = (i, j, k) => (i * ny + j) * nz + k;
  await pool(nx, 6, (a, b) => ({ job: 'grid', name, X: X.slice(a, b), Y, Zh }), (a, b, v) => {
    let q = 0; for (let i = a; i < b; i++) for (let j = 0; j < ny; j++) for (let k = 0; k <= h; k++) { const w = v[q++]; V[id(i, j, h + k)] = w; V[id(i, j, h - k)] = w; }
  });
  const idx = new Int32Array(nx * ny * nz).fill(-1), P = [], F = [];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let m = 0, sx = 0, sy = 0, sz = 0, n = 0; const c = [];
    for (let q = 0; q < 8; q++) { c[q] = V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b) && (c[a] < 0) !== (c[a | b] < 0)) {
      const t = c[a] / (c[a] - c[a | b]); sx += (a & 1) + (b === 1 ? t : 0); sy += (a >> 1 & 1) + (b === 2 ? t : 0); sz += (a >> 2) + (b === 4 ? t : 0); n++;
    }
    idx[id(i, j, k)] = P.length / 3; P.push(lerp(X[i], X[i + 1], sx / n), lerp(Y[j], Y[j + 1], sy / n), lerp(Z[k], Z[k + 1], sz / n));
  }
  const quad = (a, b, c, d, fl) => { if (min(a, b, c, d) < 0) return; fl ? F.push(a, c, b, a, d, c) : F.push(a, b, c, a, c, d); };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const v = V[id(i, j, k)] < 0;
    if (v !== V[id(i + 1, j, k)] < 0) quad(idx[id(i, j - 1, k - 1)], idx[id(i, j, k - 1)], idx[id(i, j, k)], idx[id(i, j - 1, k)], !v);
    if (v !== V[id(i, j + 1, k)] < 0) quad(idx[id(i - 1, j, k - 1)], idx[id(i - 1, j, k)], idx[id(i, j, k)], idx[id(i, j, k - 1)], !v);
    if (v !== V[id(i, j, k + 1)] < 0) quad(idx[id(i - 1, j - 1, k)], idx[id(i, j - 1, k)], idx[id(i, j, k)], idx[id(i - 1, j, k)], !v);
  }
  // keep the largest connected piece
  const n0 = P.length / 3, par = Int32Array.from({ length: n0 }, (_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < F.length; i += 3) { par[find(F[i])] = find(F[i + 1]); par[find(F[i + 1])] = find(F[i + 2]); }
  const cnt = new Map(); for (let i = 0; i < n0; i++) { const r = find(i); cnt.set(r, (cnt.get(r) || 0) + 1); }
  const big = [...cnt].sort((a, b) => b[1] - a[1])[0][0], map = new Int32Array(n0).fill(-1); let n = 0; const Q = [];
  for (let i = 0; i < n0; i++) if (find(i) === big) { map[i] = n++; Q.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
  const I = Uint32Array.from(F.filter((_, i) => map[F[i - i % 3]] >= 0).map(a => map[a]));
  const pos = new Float32Array(Q), nor = new Int8Array(n * 4), dat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  await pool(n, 4000, (a, b) => ({ job: 'verts', name, pos: pos.slice(a * 3, b * 3), skin }), (a, b, o) => { nor.set(o.nor, a * 4); dat.set(o.dat, a * 4); si.set(o.si, a * 4); sw.set(o.sw, a * 4); });
  console.log(name, 'verts', n, 'tris', I.length / 3, 'dropped', n0 - n);
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  // 16-bit positions
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; pos.forEach((v, i) => { lo[i % 3] = min(lo[i % 3], v); hi[i % 3] = max(hi[i % 3], v); });
  const q16 = new Uint16Array(n * 3); pos.forEach((v, i) => q16[i] = Math.round((v - lo[i % 3]) / (hi[i % 3] - lo[i % 3]) * 65535));
  return { n, lo, hi, pos: b64(q16), nor: b64(nor), dat: b64(dat), idx: b64(I), ...(skin ? { si: b64(si), sw: b64(sw) } : {}) };
}
// ======================= jobs =======================
const FN = { rex: { f: rex, skin: rexSkin, extra: rexMouth }, ptero: { f: ptero, extra: () => 0 } };
function gridJob({ name, X, Y, Zh }) {
  const f = FN[name].f, v = new Float32Array(X.length * Y.length * Zh.length); let q = 0;
  for (const x of X) for (const y of Y) for (const z of Zh) v[q++] = f(x, y, z);
  return v;
}
function vertJob({ name, pos, skin }) {
  const { f, skin: sk, extra } = FN[name], n = pos.length / 3, e = .009;
  const nor = new Int8Array(n * 4), dat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e); const l = hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    nor.set([a * 127, b * 127, c * 127, 0], i * 4);
    let o = 0, w = .5, t = 0; for (const s of [.04, .1, .22, .45]) { o += w * clamp(f(x + a * s, y + b * s, z + c * s) / s); t += w; w *= .8; }
    dat.set([255 * clamp(o / t * 1.05), 255 * extra(x, y, z, b), 0, 0], i * 4);
    if (skin) { const s = sk(x, y, z); s.forEach((p, q) => { si[i * 4 + q] = p[0]; sw[i * 4 + q] = Math.round(p[1] * 255); }); sw[i * 4] += 255 - (sw[i * 4] + sw[i * 4 + 1] + sw[i * 4 + 2] + sw[i * 4 + 3]); }
  }
  return { nor, dat, si, sw };
}
const workers = [], idle = [], waiting = [];
const grab = () => idle.length ? Promise.resolve(idle.pop()) : new Promise(r => waiting.push(r));
const free = w => waiting.length ? waiting.shift()(w) : idle.push(w);
function pool(n, step, make, take) {
  const all = [];
  for (let a = 0; a < n; a += step) { const b = min(n, a + step); all.push(grab().then(w => new Promise((ok, no) => {
    w.once('error', no); w.once('message', v => { w.removeAllListeners('error'); free(w); take(a, b, v); ok(); }); w.postMessage(make(a, b));
  }))); }
  return Promise.all(all);
}
if (!isMainThread) parentPort.on('message', m => parentPort.postMessage(m.job === 'grid' ? gridJob(m) : vertJob(m)));
else {
  console.time('bake');
  for (let i = 0; i < 4; i++) { const w = new Worker(new URL(import.meta.url)); workers.push(w); idle.push(w); }
  const want = process.argv.slice(2), save = (n, o) => writeFileSync(new URL(`../src/generated/${n}.js`, import.meta.url), '// Generated by tools/bake.mjs\nexport default ' + JSON.stringify(o) + ';\n');
  await Promise.all([
    ...[['rex', 1], ['rex-lite', 1.9]].map(([file, k]) => async () => { const R = await mesh('rex',
      grade(k, [[-6.85, .085], [-3, .065], [-1.3, .05], [-.6, .036], [1.0, .05], [1.8, .036], [2.5, .046], [3.35, .021], [5.28, .02]]),
      grade(k, [[-.06, .024], [.4, .04], [1.9, .042], [2.25, .034], [2.6, .044], [3.7, .021], [5.32, .02]]),
      grade(k, [[0, .026], [.48, .028], [.9, .034], [1.25, .03]]), true); R.bones = bones; R.jawOpen = JAW; R.toes = TOES; R.toeAt = TO; R.eye = EYE; save(file, R); }),
    async () => save('ptero', await mesh('ptero', axis([[-1.75, .028], [2.85, .02]]), axis([[-.35, .02], [1, .02]]), axis([[0, .016], [.42, .012]]), false)),
  ].filter((_, i) => !want.length || want.includes(['rex', 'rex', 'ptero'][i])).map(f => f()));
  workers.forEach(w => w.terminate());
  console.timeEnd('bake');
}
