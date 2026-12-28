// Sculpts the T. rex and the pterosaur body as signed distance fields, meshes
// them with surface nets, and bakes normals, ambient occlusion and skin weights.
// Usage: node tools/bake.mjs [rex] [ptero] [herds]   (work is spread over 4 threads)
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
const JAW = 20 * PI / 180, JP = [3.46, 4.44], TOES = [[-.40, .60, .118], [.0, .80, .132], [.44, .57, .112]], TO = [.10, .17], FZ = .58, KZ = .66;
const bones = [
  ['pelvis', null, 0, 3.2, 0], ['spine', 'pelvis', .75, 3.26, 0], ['chest', 'spine', 1.55, 3.36, 0],
  ['neck1', 'chest', 2.32, 3.72, 0], ['neck2', 'neck1', 2.72, 4.08, 0], ['neck3', 'neck2', 3.04, 4.42, 0], ['head', 'neck3', 3.36, 4.62, 0], ['jaw', 'head', JP[0], JP[1], 0],
  ['tail1', 'pelvis', -.95, 3.05, 0], ['tail2', 'tail1', -1.75, 2.97, 0], ['tail3', 'tail2', -2.55, 2.97, 0], ['tail4', 'tail3', -3.4, 3.01, 0], ['tail5', 'tail4', -4.3, 3.05, 0], ['tail6', 'tail5', -5.2, 3.08, 0],
];
for (const [s, k] of [['R', 1], ['L', -1]]) bones.push(
  ['thigh' + s, 'pelvis', .02, 3.18, .50 * k], ['shin' + s, 'thigh' + s, .52, 1.98, KZ * k], ['meta' + s, 'shin' + s, -.27, 1.02, FZ * k], ['foot' + s, 'meta' + s, .04, .22, FZ * k], ['toe' + s, 'foot' + s, .44, .13, FZ * k],
  ['arm' + s, 'chest', 2.12, 3.36, .68 * k], ['fore' + s, 'arm' + s, 1.97, 2.86, .82 * k], ['hand' + s, 'fore' + s, 2.27, 2.40, .74 * k]);
const B = Object.fromEntries(bones.map((b, i) => [b[0], i]));
const chain = ['tail6', 'tail5', 'tail4', 'tail3', 'tail2', 'tail1', 'pelvis', 'spine', 'chest', 'neck1', 'neck2', 'neck3', 'head'].map(n => B[n]);
const cuts = [-5.2, -4.3, -3.4, -2.55, -1.75, -.95, .75, 1.55, 2.32, 2.72, 3.04, 3.36];

const body = loft([
  [-6.75, 3.08, .02, .02, 2], [-6.1, 3.08, .062, .05, 2], [-5.2, 3.08, .13, .105, 2], [-4.2, 3.04, .22, .185, 2.1], [-3.3, 2.99, .335, .28, 2.1], [-2.5, 2.96, .435, .37, 2.1],
  [-1.75, 2.95, .55, .47, 2.15], [-1.05, 3.02, .695, .56, 2.2], [-.35, 3.13, .85, .62, 2.2], [.35, 3.19, .93, .70, 2.15], [.95, 3.24, 1.0, .85, 2.1], [1.5, 3.35, 1.0, .90, 2.1], [1.98, 3.51, .93, .80, 2.1],
  [2.38, 3.76, .76, .60, 2.1], [2.72, 4.06, .61, .47, 2.1], [3.02, 4.36, .55, .43, 2.1], [3.30, 4.56, .50, .43, 2.1], [3.60, 4.64, .40, .38, 2.2]]);
// upper edge of the mouth rises behind the teeth, so the corner sits well back under the jaw muscle
const skull = loft([tb(3.34, 5.0, 4.52, .34, 2.2), tb(3.58, 5.06, 4.44, .47, 2.4), tb(3.84, 5.05, 4.35, .49, 2.7), tb(4.08, 5.0, 4.275, .425, 2.8), tb(4.28, 4.945, 4.24, .345, 2.8), tb(4.52, 4.915, 4.222, .30, 2.7),
  tb(4.76, 4.90, 4.212, .285, 2.6), tb(4.96, 4.87, 4.205, .26, 2.6), tb(5.11, 4.79, 4.215, .205, 2.4), tb(5.19, 4.63, 4.28, .11, 2.1)]);
const jaw = loft([tb(3.36, 4.48, 3.86, .36, 2.2), tb(3.60, 4.41, 3.66, .455, 2.4), tb(3.86, 4.32, 3.60, .435, 2.5), tb(4.10, 4.25, 3.63, .352, 2.5), tb(4.36, 4.215, 3.70, .272, 2.6), tb(4.64, 4.20, 3.74, .230, 2.5), tb(4.88, 4.195, 3.76, .195, 2.4), tb(5.04, 4.18, 3.84, .135, 2.2), tb(5.12, 4.13, 4.0, .08, 2)]);
const palate = loft([tb(3.56, 4.56, 4.25, .26, 2.2), tb(3.86, 4.45, 4.15, .30, 2.2), tb(4.2, 4.37, 4.05, .26, 2.2), tb(4.7, 4.34, 4.05, .205, 2.2), tb(5.02, 4.31, 4.05, .13, 2)]);
const gullet = loft([tb(3.56, 4.60, 4.25, .26, 2.2), tb(3.86, 4.5, 4.12, .28, 2.2), tb(4.2, 4.45, 4.07, .215, 2.2), tb(4.7, 4.45, 4.06, .150, 2.2), tb(4.98, 4.45, 4.08, .085, 2)]);
const LIP = [[3.98, 4.30, .425], [4.25, 4.245, .345], [4.52, 4.222, .292], [4.76, 4.212, .270], [4.94, 4.206, .235], [5.07, 4.21, .165], [5.135, 4.22, .06]];   // where the upper teeth leave the gum
const cj = cos(JAW), sj = sin(JAW);
const toJaw = (x, y) => [JP[0] + (x - JP[0]) * cj - (y - JP[1]) * sj, JP[1] + (x - JP[0]) * sj + (y - JP[1]) * cj];
// the snout is modelled a little long and drawn in by this much in front of the eye
const SNOUT = .87, hx = x => x > 4 ? 4 + (x - 4) / SNOUT : x, xh = x => x > 4 ? 4 + (x - 4) * SNOUT : x;
const EYE = [3.98, 4.775, .425];
// distance to a line drawn on the side of the animal
const line = (x, y, P) => { let d = 9; for (let i = 0; i < P.length - 1; i++) { const [ax, ay] = P[i], ex = P[i + 1][0] - ax, ey = P[i + 1][1] - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)); d = min(d, hypot(x - ax - ex * t, y - ay - ey * t)); } return d; };
const groove = (d, w) => exp(-d * d / (w * w));
const L_JAW = [[3.50, 5.0], [3.34, 4.72], [3.27, 4.35], [3.30, 4.02], [3.44, 3.76]], L_FLANK = [[.40, 4.0], [.62, 3.62], [.76, 3.1], [.80, 2.6], [.70, 2.2]], L_RUMP = [[-.62, 3.86], [-1.02, 3.4], [-1.0, 2.86], [-.62, 2.42], [-.2, 2.2]],
  L_BLADE = [[1.42, 4.05], [1.66, 3.62], [1.92, 3.24]], L_BREAST = [[2.42, 3.34], [2.30, 3.06], [2.06, 2.78]];

const D = { body: 0, head: 0, jaw: 0, thigh: 0, shin: 0, meta: 0, foot: 0, toe: 0, arm: 0, fore: 0, hand: 0 };
function rexParts(x, y, z) {               // z >= 0
  // --- torso, tail, neck ---
  let d = body(x, y, z); const bx = body.x, bv = body.v, bh = body.h, bw = body.w;
  if (d < .35) {
    d = smin(d, ellipsoid(x, y, z, [3.12, 4.70, .10], [.40, .38, .33]), .18);                     // nape: the great neck muscles that swing the skull
    d = smin(d, roundCone(x, y, z, [3.42, 4.62, .27], [2.35, 3.70, .42], .20, .28), .20);         // side of the neck
    d = smin(d, roundCone(x, y, z, [3.30, 4.20, .20], [2.45, 3.50, .30], .17, .22), .16);         // strap muscle from jaw to breast
    d = smin(d, roundCone(x, y, z, [1.50, 4.0, .58], [2.18, 3.30, .62], .15, .27), .20);          // shoulder blade and shoulder
    d = smin(d, roundCone(x, y, z, [2.22, 3.02, .20], [1.45, 2.62, .30], .24, .28), .22);         // breast
    d = smin(d, roundCone(x, y, z, [-.45, 2.86, .42], [-2.5, 2.86, .18], .46, .20), .20);         // the tail muscle that pulls the leg back
    d = smin(d, roundCone(x, y, z, [-.2, 3.62, .30], [-2.9, 3.18, .13], .30, .13), .18);          // the one above it, along the spine
    const side = ss(.25, .7, z / bw), n = noise(x * 2.1, y * 2.1, z * 2.1);
    d += .030 * groove(line(x, y, L_BLADE), .07) * side + .028 * groove(line(x, y, L_BREAST), .06) * side;
    d += .012 * sin(bx * 15 + bv * 3 + n * 2) * ss(2.35, 2.6, bx) * (1 - ss(3.1, 3.3, bx)) * ss(.5, -.5, bv / bh);                    // slack throat
    d += .011 * sin((bx + bv * .25) * 12.5) * ss(1.0, 1.2, bx) * (1 - ss(1.7, 2.0, bx)) * side * ss(.75, .2, abs(bv / bh + .1));        // ribs, only just
    d += .014 * noise(x * 3.2, y * 1.6, z * 3.2) * side;
    if (bv > 0) d -= .020 * exp(-z * z * 220) * (.55 + .45 * sin(bx * 27)) * ss(-5.5, -3.5, bx) * (1 - ss(2.9, 3.2, bx));            // knuckles of the spine
  }
  D.body = d;
  // --- skull ---
  const X0 = x; x = hx(x); let s = skull(x, y, z);
  if (s < .3) {
    s = smin(s, roundCone(x, y, z, [3.72, 4.985, .39], [4.12, 4.965, .385], .075, .090), .07);     // heavy brow over the eye
    s = smin(s, roundCone(x, y, z, [4.12, 4.965, .335], [4.86, 4.855, .175], .055, .030), .07);   // ridge running down the snout
    s = smin(s, roundCone(x, y, z, [4.16, 4.92, .345], [4.20, 4.50, .375], .060, .055), .07);      // bar before the eye
    s = smin(s, roundCone(x, y, z, [3.74, 4.95, .44], [3.76, 4.56, .47], .065, .085), .08);        // bar behind the eye
    s = smin(s, roundCone(x, y, z, [3.74, 4.53, .46], [4.46, 4.385, .315], .080, .045), .07);      // cheekbone
    s = smin(s, ellipsoid(x, y, z, [3.52, 4.66, .38], [.24, .36, .17]), .10);                      // jaw muscle
    s = smax(s, -ellipsoid(x, y, z, [4.46, 4.65, .40], [.21, .125, .085]), .08);                 // hollow in the snout
    s = smax(s, -ellipsoid(x, y, z, [3.58, 4.90, .52], [.10, .10, .06]), .07);                   // temple
    s = smin(s, roundCone(x, y, z, [3.86, 4.885, .47], [4.13, 4.86, .435], .035, .028), .05);        // the brow overhangs the eye
    s = smax(s, -(hypot(x - EYE[0], y - EYE[1], (z - EYE[2] - .045) * .8) - .076), .035);          // eye socket
    s = smin(s, max(abs(hypot(x - EYE[0], (y - EYE[1]) * 1.12) - .078) - .017, abs(z - EYE[2] + .010) - .026), .026);   // eyelids
    s = smax(s, -ellipsoid(x, y, z, [5.085, 4.655, .205], [.045, .032, .05]), .022);              // nostril
    s -= .022 * max(0, noise(x * 12, y * 12, z * 12)) * ss(-.12, .0, y - lerp(4.98, 4.82, clamp((x - 3.8) / 1.1))) * ss(3.65, 3.8, x);   // bosses on brow and snout
    { const u = clamp((x - 3.98) / 1.15), ly = lerp(4.30, 4.21, ss(0, .4, u)); s -= .012 * groove(y - ly - .045, .035) * (.7 + .3 * sin(x * 48)) * ss(.55, .9, z / .28); }   // swollen lip over the tooth roots
  }
  s = smax(s, -palate(x, y, z), .03);
  D.head = s; x = X0;
  let [jx, jy] = toJaw(x, y); jx = hx(jx);
  let j = jaw(jx, jy, z);
  if (j < .4) {
    j = smin(j, ellipsoid(jx, jy, z, [3.62, 4.04, .38], [.29, .33, .14]), .11);                    // jowl: the closing muscle wraps the angle of the jaw
    j -= .010 * groove(jy - lerp(4.24, 4.15, clamp((jx - 4) / .6)), .035) * ss(3.95, 4.15, jx) * ss(.5, .9, z / .26);
    j = smax(j, -ellipsoid(jx, jy, z, [4.30, 3.95, .40], [.34, .09, .06]), .09);                    // long hollow below the lip
  }
  j = smax(j, -gullet(jx, jy, z), .03);
  { const t = clamp((x - 3.5) / .36); j = smin(j, max(abs(z - .395 + .09 * t) - .022, hypot(x - 3.56, y - 4.27) - .30, y - 4.50), .04); }      // cheek stretched between the jaws
  j = smin(j, roundCone(x, y, z, [3.66, 3.86, 0], [2.78, 3.72, 0], .26, .29), .18);                // throat
  D.jaw = j;
  // --- leg ---
  if (x > -1.9 && x < 1.9 && y < 4.4) {
    const c = lerp(.60, KZ, ss(3.2, 2.0, y)), zz = c + (z - c) * 1.52, k = 1 / 1.32;
    let t = roundCone(x, y, zz, [-.14, 3.12, .62], [.40, 2.22, KZ], .80, .42) * k;
    t = smin(t, roundCone(x, y, zz, [.34, 3.20, .62], [.60, 2.12, KZ], .44, .27) * k, .10);       // front of the thigh
    t = smin(t, roundCone(x, y, zz, [-.62, 3.02, .52], [.04, 2.02, .62], .46, .23) * k, .10);      // hamstring
    t = smin(t, ellipsoid(x, y, z, [-.10, 3.02, .82], [.62, .62, .30]), .20);                      // the belly of the haunch, standing proud of the flank
    D.thigh = t;
    let sh = roundCone(x, y, z, [.50, 1.98, KZ], [-.24, 1.06, FZ + .01], .285, .165);
    sh = smin(sh, ellipsoid(x, y, z, [.06, 1.74, .665], [.37, .43, .265]), .13);                   // calf
    sh = smin(sh, roundCone(x, y, z, [.60, 1.96, .62], [.10, 1.22, .55], .15, .09), .09);           // shin bone in front
    sh = smin(sh, roundCone(x, y, z, [-.12, 1.52, .62], [-.41, 1.03, FZ], .11, .085), .08);        // tendon to the heel
    sh = smin(sh, ellipsoid(x, y, z, [.63, 2.0, KZ], [.17, .23, .21]), .09);                       // kneecap
    D.shin = sh;
    let m = roundCone(x, y, z, [-.26, 1.02, FZ], [.02, .30, FZ], .165, .165);
    m = smin(m, roundCone(x, y, z, [-.17, 1.03, FZ + .06], [.13, .34, FZ + .07], .115, .115), .06); m = smin(m, roundCone(x, y, z, [-.17, 1.03, FZ - .07], [.13, .34, FZ - .08], .11, .11), .06);   // the long foot bones
    m = smin(m, roundCone(x, y, z, [-.40, 1.0, FZ], [-.14, .30, FZ], .085, .11), .07);              // tendon down the back
    m = smin(m, ellipsoid(x, y, z, [-.29, 1.05, FZ], [.20, .20, .215]), .07);                       // ankle
    m += .009 * sin((y + (x + .1) * .5) * 40) * ss(.0, .12, x + .29 - (1.02 - y) * .4) * ss(.3, .45, y);   // broad scales down the front
    D.meta = m;
    let f = ellipsoid(x, y, z, [.05, .20, FZ], [.27, .20, .235]), tt = 9; f = smin(f, ellipsoid(x, y, z, [-.12, .13, FZ], [.17, .14, .17]), .07);
    for (const [an, L, r] of TOES) {
      const c = cos(an), sn = sin(an), o = [TO[0], TO[1], FZ + sn * .20], p = q => [o[0] + c * L * q, lerp(.21, .115, q ** .7), o[2] + sn * L * q];
      f = smin(f, roundCone(x, y, z, o, p(.45), r * 1.1, r), .05);
      let tip = roundCone(x, y, z, p(.4), p(1), r * .92, r * .74);
      for (const q of [.42, .70, .96]) { const c = p(q); tip = smin(tip, ellipsoid(x, y, z, [c[0], c[1] - .035, c[2]], [.115, r * .84, r * 1.06]), .025); tip = smin(tip, ellipsoid(x, y, z, [c[0] - .02, c[1] + .035, c[2]], [.085, r * .80, r * .82]), .03); }   // pads below, knuckles above
      tt = min(tt, tip);
    }
    f = smin(f, roundCone(x, y, z, [-.10, .50, FZ - .15], [-.17, .30, FZ - .24], .07, .045), .05);   // hallux
    D.foot = f; D.toe = tt;
  } else D.thigh = D.shin = D.meta = D.foot = D.toe = 9;
  // --- arm ---
  if (x > 1.4 && x < 2.9 && y > 1.7 && y < 4.0) {
    let a = roundCone(x, y, z, [2.12, 3.36, .66], [1.97, 2.86, .82], .215, .115);
    a = smin(a, ellipsoid(x, y, z, [2.13, 3.14, .76], [.135, .24, .12]), .07); a = smin(a, ellipsoid(x, y, z, [1.95, 3.12, .76], [.11, .22, .11]), .07);   // biceps, triceps
    D.arm = smin(a, ellipsoid(x, y, z, [1.94, 2.84, .82], [.105, .105, .10]), .04);                 // elbow
    D.fore = smin(roundCone(x, y, z, [1.97, 2.86, .82], [2.27, 2.40, .74], .105, .066), ellipsoid(x, y, z, [2.05, 2.74, .80], [.12, .16, .105]), .06);
    D.hand = smin(roundCone(x, y, z, [2.27, 2.40, .74], [2.35, 2.24, .76], .082, .060), min(smin(roundCone(x, y, z, [2.35, 2.24, .80], [2.44, 2.08, .83], .046, .040), ellipsoid(x, y, z, [2.44, 2.08, .83], [.05, .055, .05]), .02), smin(roundCone(x, y, z, [2.33, 2.23, .71], [2.36, 2.03, .68], .043, .036), ellipsoid(x, y, z, [2.36, 2.03, .68], [.045, .05, .045]), .02)), .03);
  } else D.arm = D.fore = D.hand = 9;
}
function rex(x, y, z) {
  z = abs(z); rexParts(x, y, z);
  let d = smin(D.body, D.head, .12);
  const near = 1 - ss(3.44, 3.66, x); d = near > 0 ? smin(d, D.jaw, .012 + .13 * near) : min(d, D.jaw);
  if (z > .15 && x > 3.0 && x < 3.8) d += .050 * groove(line(x, y, L_JAW), .055) * ss(.15, .34, z);     // the skull ends and the neck begins
  let leg = smin(D.shin, D.meta, .07); leg = smin(leg, smin(D.foot, D.toe, .035), .07);
  leg = smin(leg, D.thigh, .13);
  d = smin(d, leg, .085);
  if (z > .3 && x > -1.4 && x < 1.2) d += (.040 * groove(line(x, y, L_FLANK), .065) + .028 * groove(line(x, y, L_RUMP), .10)) * ss(.35, .6, z);   // the haunch as a separate mass
  let arm = smin(smin(D.arm, D.fore, .045), D.hand, .03); d = smin(d, arm, .10);
  if (d < .12) d += .007 * noise(x * 5.5, y * 5.5, z * 5.5) * (x > 3.5 ? .5 : 1) + .004 * noise(x * 14, y * 14, z * 14);
  return y < .1 ? smax(d, -y, .03) : d;
}
function rexSkin(x, y, z) {
  const side = z >= 0 ? 'R' : 'L', az = abs(z), W = new Map(); const add = (b, w) => { if (w > 1e-4) W.set(b, (W.get(b) || 0) + w); };
  rexParts(x, y, az);
  const bx = (body(x, y, az), body.x), d = D;
  const parts = [['body', .13], ['head', .05], ['jaw', .04], ['thigh', .13], ['shin', .08], ['meta', .055], ['foot', .04], ['toe', .035], ['arm', .06], ['fore', .04], ['hand', .025]];
  let dm = 9; for (const [n] of parts) dm = min(dm, d[n]);
  for (const [n, k0] of parts) {
    let k = k0; if ((n === 'jaw' || n === 'head') && x < 3.72) k = .10;
    let w = exp(-(d[n] - dm) / k); if (w < .01) continue;
    if (n === 'body') {
      for (let i = 0; i < chain.length; i++) {         // tent blending between neighbouring vertebrae
        const bw = c => c > 2.2 ? .24 : .48, l = i ? ss(-1, 1, (bx - cuts[i - 1]) / bw(cuts[i - 1])) : 1, r = i < cuts.length ? 1 - ss(-1, 1, (bx - cuts[i]) / bw(cuts[i])) : 1;
        add(chain[i], w * l * r);
      }
    } else if (n === 'head' || n === 'jaw') {
      if (n === 'jaw') { const t = ss(2.95, 3.62, x); add(B.jaw, w * t); add(B.neck3, w * (1 - t) * .6); add(B.neck2, w * (1 - t) * .4); } else add(B.head, w);
    } else if (n === 'thigh') {                        // the haunch slides over the pelvis; only its lower part swings fully
      const t = ss(3.65, 2.45, y + max(0, -x - .2) * .6); add(B['thigh' + side], w * lerp(.06, 1, t)); add(B.pelvis, w * lerp(.94, 0, t));
    } else add(B[n + side], w);
  }
  let a = [...W].sort((p, q) => q[1] - p[1]).slice(0, 4); const s = a.reduce((t, e) => t + e[1], 0);
  a = a.map(e => [e[0], e[1] / s]); while (a.length < 4) a.push([0, 0]); return a;
}
// How much the flesh wobbles: slack belly, throat, haunch and calf move; bone does not.
function rexSoft(x, y, z) {
  z = abs(z); const e = (c, r) => clamp(1.15 - hypot((x - c[0]) / r[0], (y - c[1]) / r[1])) ** .8;
  return clamp(max(e([1.0, 2.45], [1.1, .62]), .75 * e([2.75, 3.62], [.55, .34]), .85 * e([-.35, 2.95], [.75, .75]) * ss(.35, .7, z), .7 * e([-.1, 1.75], [.3, .4]), .6 * e([-1.4, 2.7], [.9, .5]), .5 * e([3.62, 3.85], [.3, .3])));
}
function rexMouth(x, y, z) {
  z = abs(z); if (x < 3.5) return 0;
  let [jx, jy] = toJaw(x, y); jx = hx(jx); const x1 = hx(x);
  const up = skull(x1, y, z) < .03 && y < 4.60 && palate(x1, y, z) < .024, lo = jaw(jx, jy, z) < .03 && gullet(jx, jy, z) < .024;
  const cheek = z > .2 && z < .43 ? ss(3.60, 3.76, x) * (1 - ss(3.86, 3.98, x)) * (1 - ss(.05, .16, abs(jy > 4.3 ? 0 : jy - 4.3))) * (1 - ss(4.34, 4.42, y)) : 0;
  return up || lo ? 1 : cheek * .40;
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

// ======================= DISTANT HERDS =======================
const sBody = loft([[-11.4, 2.5, .03, .03, 2], [-9.4, 2.95, .10, .09, 2], [-7.2, 3.55, .24, .20, 2], [-5.2, 4.15, .52, .44, 2], [-3.4, 4.6, 1.0, .85, 2.1], [-1.3, 4.65, 1.45, 1.22, 2.1], [.9, 4.6, 1.6, 1.38, 2.1], [2.5, 4.85, 1.34, 1.08, 2.1], [3.6, 5.65, .86, .70, 2], [4.6, 6.95, .58, .47, 2], [5.6, 8.35, .44, .36, 2], [6.5, 9.45, .35, .29, 2], [7.2, 9.95, .30, .25, 2]]);
function sauropod(x, y, z) {                    // titanosaur: pillar legs, long raised neck
  z = abs(z); let d = sBody(x, y, z);
  d = smin(d, roundCone(x, y, z, [7.15, 9.98, 0], [7.95, 9.78, 0], .30, .19), .18); d = smin(d, ellipsoid(x, y, z, [7.35, 10.16, .08], [.28, .16, .18]), .12);
  let l = smin(roundCone(x, y, z, [2.1, 4.5, .92], [1.98, 2.2, 1.02], .72, .42), roundCone(x, y, z, [1.98, 2.2, 1.02], [2.14, .30, 1.02], .40, .34), .2); l = smin(l, roundCone(x, y, z, [2.2, .16, 1.02], [2.32, .14, 1.02], .40, .36), .12);
  let h = smin(roundCone(x, y, z, [-1.7, 4.6, .82], [-1.35, 2.3, .98], .98, .50), roundCone(x, y, z, [-1.35, 2.3, .98], [-1.75, .32, .98], .46, .36), .25); h = smin(h, roundCone(x, y, z, [-1.6, .16, .98], [-1.4, .14, .98], .42, .38), .12);
  d = smin(d, smin(l, h, .05), .38); return y < .2 ? smax(d, -y, .05) : d;
}
const tBody = loft([[-4.5, .95, .03, .03, 2], [-3.4, 1.36, .15, .13, 2], [-2.4, 1.74, .42, .36, 2.1], [-1.3, 1.98, .80, .72, 2.2], [0, 1.95, .94, .92, 2.2], [1.0, 1.84, .82, .74, 2.1], [1.8, 1.78, .56, .48, 2.1], [2.3, 1.72, .46, .42, 2]]);
function trikeFrill(x, y, z) { const c = cos(.62), n = sin(.62), a = x - 1.92, b = y - 2.42, u = a * c + b * n, v = -a * n + b * c; return ellipsoid(u + v * v * .10, v, z, [0, 0, 0], [.13, .92, .98]); }
function triceratops(x, y, z) {
  z = abs(z); let d = tBody(x, y, z);
  d = smin(d, ellipsoid(x, y, z, [2.55, 1.66, 0], [.74, .42, .36]), .16); d = smin(d, roundCone(x, y, z, [2.95, 1.55, 0], [3.50, 1.16, 0], .27, .09), .10);
  d = smin(d, trikeFrill(x, y, z), .10); d = smin(d, roundCone(x, y, z, [2.62, 1.98, .24], [3.62, 2.62, .44], .13, .035), .05); d = smin(d, roundCone(x, y, z, [3.10, 1.74, 0], [3.34, 2.10, 0], .12, .04), .05);
  const l = smin(roundCone(x, y, z, [1.1, 1.7, .52], [1.02, .95, .66], .40, .24), roundCone(x, y, z, [1.02, .95, .66], [1.2, .15, .62], .23, .19), .1);
  const h = smin(roundCone(x, y, z, [-1.05, 1.95, .46], [-.82, 1.05, .60], .60, .31), roundCone(x, y, z, [-.82, 1.05, .60], [-1.12, .16, .58], .28, .20), .12);
  d = smin(d, smin(l, h, .03), .18); return y < .12 ? smax(d, -y, .04) : d;
}

// ======================= surface nets on a graded grid =======================
function axis(segs) { const a = [segs[0][0]]; for (let i = 0; i < segs.length - 1; i++) { const [x0, h] = segs[i], x1 = segs[i + 1][0], n = Math.max(1, Math.round((x1 - x0) / h)); for (let k = 1; k <= n; k++) a.push(x0 + (x1 - x0) * k / n); } return a; }
const grade = (k, segs) => axis(segs.map(([x, h]) => [x, h * k]));      // k > 1: coarser, for phones
async function mesh(name, X, Y, Zh, skin, e) {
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
  await pool(n, 4000, (a, b) => ({ job: 'verts', name, pos: pos.slice(a * 3, b * 3), skin, e }), (a, b, o) => { nor.set(o.nor, a * 4); dat.set(o.dat, a * 4); si.set(o.si, a * 4); sw.set(o.sw, a * 4); });
  console.log(name, 'verts', n, 'tris', I.length / 3, 'dropped', n0 - n);
  const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  // 16-bit positions
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; pos.forEach((v, i) => { lo[i % 3] = min(lo[i % 3], v); hi[i % 3] = max(hi[i % 3], v); });
  const q16 = new Uint16Array(n * 3); pos.forEach((v, i) => q16[i] = Math.round((v - lo[i % 3]) / (hi[i % 3] - lo[i % 3]) * 65535));
  return { n, lo, hi, pos: b64(q16), nor: b64(nor), dat: b64(dat), idx: b64(I), ...(skin ? { si: b64(si), sw: b64(sw) } : {}) };
}
// ======================= jobs =======================
const FN = { rex: { f: rex, skin: rexSkin, extra: rexMouth, soft: rexSoft }, ptero: { f: ptero, extra: () => 0 }, sauropod: { f: sauropod, extra: () => 0 }, triceratops: { f: triceratops, extra: (x, y, z) => trikeFrill(x, y, abs(z)) < .05 ? 1 : 0 } };
function gridJob({ name, X, Y, Zh }) {
  const f = FN[name].f, v = new Float32Array(X.length * Y.length * Zh.length); let q = 0;
  for (const x of X) for (const y of Y) for (const z of Zh) v[q++] = f(x, y, z);
  return v;
}
function vertJob({ name, pos, skin, e = .009 }) {
  const { f, skin: sk, extra, soft } = FN[name], n = pos.length / 3;
  const nor = new Int8Array(n * 4), dat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e); const l = hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    nor.set([a * 127, b * 127, c * 127, 0], i * 4);
    let o = 0, w = .5, t = 0; for (const s of [.04, .1, .22, .45]) { o += w * clamp(f(x + a * s, y + b * s, z + c * s) / s); t += w; w *= .8; }
    // how hollow (dark) or raised (light) the surface is here, from points beside it
    let cv = 0; { const u = abs(b) < .9 ? [c, 0, -a] : [0, -c, b], l = hypot(...u), h = .045, q = u.map(v => v / l * h), r = [b * q[2] - c * q[1], c * q[0] - a * q[2], a * q[1] - b * q[0]]; for (const g of [1, -1]) for (const v of [q, r]) cv += f(x + v[0] * g, y + v[1] * g, z + v[2] * g); cv /= h * 4; }
    dat.set([255 * clamp(o / t * 1.05), 255 * extra(x, y, z, b), 255 * clamp(.5 + cv * 1.6), soft ? 255 * soft(x, y, z) : 0], i * 4);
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
      grade(k, [[-6.85, .085], [-3, .060], [-1.3, .040], [-.6, .030], [.95, .040], [1.8, .030], [2.5, .034], [3.2, .021], [5.30, .02]]),
      grade(k, [[-.06, .022], [.45, .034], [1.8, .030], [2.45, .034], [3.55, .022], [5.34, .02]]),
      grade(k, [[0, .026], [.48, .026], [1.0, .030], [1.35, .03]]), true, .009 * k); R.bones = bones; R.jawOpen = JAW; R.toes = TOES; R.toeAt = TO; R.eye = EYE; R.lip = LIP.map(([x, y, z]) => [xh(x), y, z]); R.nose = [xh(5.10), 4.655]; R.fz = FZ; R.claws = [[2.44, 2.08, .83], [2.36, 2.03, .68]]; save(file, R); }),
    async () => save('ptero', await mesh('ptero', axis([[-1.75, .028], [2.85, .02]]), axis([[-.35, .02], [1, .02]]), axis([[0, .016], [.42, .012]]), false)),
    async () => save('herds', { sauropod: await mesh('sauropod', axis([[-11.6, .42], [-4, .26], [8.3, .2]]), axis([[-.2, .24], [10.6, .2]]), axis([[0, .2], [2.2, .2]]), false, .04), triceratops: await mesh('triceratops', axis([[-4.7, .16], [1.2, .10], [3.8, .08]]), axis([[-.1, .10], [3.6, .10]]), axis([[0, .09], [1.3, .10]]), false, .025) }),
  ].filter((_, i) => !want.length || want.includes(['rex', 'rex', 'ptero', 'herds'][i])).map(f => f()));
  workers.forEach(w => w.terminate());
  console.timeEnd('bake');
}
