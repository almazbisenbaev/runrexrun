import { rng, ss, lerp, clamp } from './common.js';

// Landscapes are designed by hand; their order, lengths and layout are drawn live, so each journey differs.
export const NAMES = ['desert', 'steppe', 'forest', 'mountain', 'snow'];
const NEXT = [[1, 1, 3], [2, 2, 3, 4], [3, 4, 4, 1], [4, 4, 2, 0], [2, 3, 1]];
//                  desert steppe forest mountain snow
export const TUNE = {
  amp:     [1, .55, .85, 1.9, 1.25],     // hill height
  haze:    [.55, .60, 1.55, .62, 1.25],
  grass:   [.42, 1, .62, .34, .10],
  sage:    [.75, .35, 1, .45, .22],
  trees:   [0, .05, 1, .16, .5],
  conifer: [0, 0, .62, 1, 1],            // share of trees that are conifers
  rocks:   [.7, .3, .45, 1, .7],
  lakes:   [.55, .9, .95, 1, 1],
  flowers: [.10, 1, .42, .55, 0],
};
const TINT = [[1, 1, 1], [.98, 1.02, .98], [.84, 1.0, .98], [.88, .98, 1.12], [.96, 1.04, 1.16]];
const SOIL = [[.52, .395, .30], [.42, .35, .24], [.27, .22, .16], [.40, .385, .37], [.86, .90, .96]];
const BOUNCE = [[.36, .235, .15], [.27, .235, .11], [.10, .10, .045], [.24, .23, .22], [.62, .66, .72]];
const FADE = 230;                                // one landscape melts into the next over twice this many metres
const TOUR = [1, 2, 3, 4];                       // the first time round they are met one by one, mildest first

let R, segs, SEED = 1;
export function reseed(seed, first = 0) { SEED = seed | 0; R = rng(seed); segs = [{ b: first, end: 1000 + R() * 200 }]; }
reseed((Date.now() ^ (Math.random() * 1e9)) >>> 0);
function extend(x) { while (segs.at(-1).end < x + 400) { const p = segs.at(-1), tour = TOUR[segs.length - 1]; if (tour !== undefined && segs[0].b === 0) { segs.push({ b: tour, end: p.end + 1100 + R() * 300 }); continue; } const o = NEXT[p.b].filter(b => b !== segs.at(-2)?.b), l = o.length ? o : NEXT[p.b]; segs.push({ b: l[R() * l.length | 0], end: p.end + 950 + R() * 450 }); } }

/** Five weights, summing to one, at an absolute position along the road. */
export function weights(x, out = [0, 0, 0, 0, 0]) {
  extend(x); out.fill(0); let i = segs.length - 1; while (i > 0 && segs[i - 1].end > x) i--;
  const s = segs[i], up = segs[i + 1], dn = segs[i - 1]; let w = 1;
  if (up && s.end - x < FADE) { const t = .5 * (1 - ss(0, FADE, s.end - x)); out[up.b] += t; w -= t; }
  if (dn && x - dn.end < FADE) { const t = .5 * (1 - ss(0, FADE, x - dn.end)); out[dn.b] += t; w -= t; }
  out[s.b] += w; return out;
}
export const mixOf = (w, k) => { let s = 0; for (let i = 0; i < 5; i++) s += w[i] * k[i]; return s; };
export function dominant(x) { const w = weights(x); return w.indexOf(Math.max(...w)); }
const v3 = (w, t) => [0, 1, 2].map(c => { let s = 0; for (let i = 0; i < 5; i++) s += w[i] * t[i][c]; return s; });
export const look = w => ({ tint: v3(w, TINT), soil: v3(w, SOIL), bounce: v3(w, BOUNCE), haze: mixOf(w, TUNE.haze), snow: w[4], wood: w[2] });

// ---- weather: every stretch of road has its own sky, and some bring a storm with a rainbow behind it ----
const SPELL = 760, h1 = n => { let v = Math.imul(n | 0, 374761393) ^ SEED; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
export const smooth1 = (x, k = 0) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return lerp(h1(i * 7 + k * 131), h1(i * 7 + 7 + k * 131), t); };
export const DARE = { storm: null, bow: null };     // for testing: force the weather
/** Storm, rainbow and cloud cover at a place on the road. */
export function EVENT(x) {
  const s = Math.floor(x / SPELL), f = x / SPELL - s, w = weights(Math.max(0, s * SPELL + SPELL * .4)), will = s > 1 && h1(s + 900) < w[1] * .5 + w[2] * .6 + w[3] * .5 + w[0] * .22;
  const storm = DARE.storm ?? (will ? ss(.04, .22, f) * (1 - ss(.50, .66, f)) : 0), bow = DARE.bow ?? (will ? ss(.56, .70, f) * (1 - ss(.86, .98, f)) : 0);
  return { storm, bow, cover: (smooth1(x / 900, 3) - .5) * .13 };
}
/** How golden the leaves are here: some woods have turned, others have not. */
export const autumn = x => ss(.46, .66, smooth1(x / 260, 5));
export const plan = () => segs.map(s => [NAMES[s.b], s.end | 0]);
/** Debug: make everything one landscape. */
export function force(b) { segs = [{ b, end: 1e9 }]; }
