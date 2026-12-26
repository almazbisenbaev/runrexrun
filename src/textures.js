import * as THREE from 'three';
import { PHONE } from './profile.js';
import { rng, clamp, ss, hypot, floor, min, max, abs, sin, cos, PI } from './common.js';

// Tileable CPU-made textures. RG = surface gradient, B = height, A = random/mask.
function pack(H, A, N, strength) {
  const d = new Uint8Array(N * N * 4), at = (x, y) => H[((y + N) % N) * N + (x + N) % N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, gx = (at(x + 1, y) - at(x - 1, y)) * strength, gy = (at(x, y + 1) - at(x, y - 1)) * strength;
    d[i * 4] = clamp(gx * .5 + .5) * 255; d[i * 4 + 1] = clamp(gy * .5 + .5) * 255; d[i * 4 + 2] = clamp(H[i]) * 255; d[i * 4 + 3] = clamp(A[i]) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t;
}
function lattice(seed, n) { const r = rng(seed), g = Float32Array.from({ length: n * n }, r); return (x, y) => { x *= n; y *= n; let i = floor(x), j = floor(y), u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = (p, q) => g[((q % n + n) % n) * n + (p % n + n) % n]; return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v; }; }
function fbm(seed, n, oct) { const L = Array.from({ length: oct }, (_, i) => lattice(seed + i, n << i)); return (x, y) => { let s = 0, w = .5, t = 0; for (const f of L) { s += f(x, y) * w; t += w; w *= .5; } return s / t; }; }
function voronoi(seed, n, jit) {
  const r = rng(seed), P = Array.from({ length: n * n }, () => [.5 + (r() - .5) * jit, .5 + (r() - .5) * jit, r()]), o = [0, 0, 0, 0, 0];
  return (x, y) => { x *= n; y *= n; const i = floor(x), j = floor(y); let a = 9, b = 9, id = 0, cx = 0, cy = 0;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = P[((j + q + n) % n) * n + (i + p + n) % n], dx = i + p + c[0] - x, dy = j + q + c[1] - y, d = hypot(dx, dy); if (d < a) { b = a; a = d; id = c[2]; cx = dx; cy = dy; } else if (d < b) b = d; }
    o[0] = a; o[1] = b; o[2] = id; o[3] = cx; o[4] = cy; return o; };
}
export function scaleTexture(N = 512) {          // pebbly reptile hide
  const H = new Float32Array(N * N), A = new Float32Array(N * N), v = voronoi(3, 26, .85), v2 = voronoi(8, 78, .9), f = fbm(5, 6, 4), wr = fbm(21, 5, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, w = y / N, [a, b, id] = v(u, w), e = b - a, dome = ss(.02, .34, e) * (1 - a * .35), [a2, b2] = v2(u, w);
    const crease = ss(0, .05, abs(wr(u, w) - .5));
    H[y * N + x] = (dome * (.62 + id * .22) + ss(.02, .4, b2 - a2) * .13 + f(u, w) * .12) * (.45 + .55 * crease); A[y * N + x] = id;
  }
  return pack(H, A, N, 2.4);
}
export function groundTexture(N = PHONE ? 512 : 1024) {        // sand, grit and embedded pebbles
  const H = new Float32Array(N * N), A = new Float32Array(N * N), f = fbm(31, 8, 6), g = fbm(77, 64, 3), v = voronoi(12, 42, 1), v2 = voronoi(14, 110, 1), m = fbm(51, 5, 3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, w = y / N; let h = f(u, w) * .42 + g(u, w) * .10, p = 0; const mask = ss(.42, .62, m(u, w));
    let [a, , id] = v(u, w); if (id > .60) { const r = .16 + (id - .6) * .7, q = clamp(1 - (a / r) ** 2) ** .5 * mask; h += q * .30 * r * 2; p = max(p, q > 0.05 ? .45 + id * .5 : 0); }
    [a, , id] = v2(u, w); if (id > .5) { const r = .15 + (id - .5) * .5, q = clamp(1 - (a / r) ** 2) ** .5; h += q * .07; p = max(p, q > .1 ? .25 + id * .35 : 0); }
    H[y * N + x] = h; A[y * N + x] = p;
  }
  return pack(H, A, N, 5 * N / 1024);
}
export function noiseTexture(N = 512) {
  const f = fbm(141, 8, 5), g = fbm(177, 8, 5), d = new Uint16Array(N * N * 4), H = THREE.DataUtils.toHalfFloat, one = H(1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; d[i] = H(f(x / N, y / N) * .9375); d[i + 1] = H(g(x / N, y / N) * .9375); d[i + 2] = 0; d[i + 3] = one; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function rockTexture(N = PHONE ? 256 : 512) {
  const H = new Float32Array(N * N), A = new Float32Array(N * N), f = fbm(91, 5, 7), v = voronoi(19, 7, 1), w1 = fbm(95, 4, 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, w = y / N, d = w1(u, w) * .12, [a, b, id] = v((u + d) % 1, (w + d) % 1); H[y * N + x] = f(u, w) * .7 + ss(0, .06, b - a) * .22; A[y * N + x] = f((u + .37) % 1, w) * .7 + id * .3; }
  return pack(H, A, N, 4 * N / 512);
}
export function puffTexture(N = 128) {
  const d = new Uint8Array(N * N * 4), f = fbm(61, 4, 5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N - .5, w = y / N - .5, r = hypot(u, w) * 2, a = clamp((1 - r) * 1.25) ** 1.4 * clamp((f(x / N, y / N) - .28) * 2.4); d.set([255, 255, 255, a * 255], (y * N + x) * 4); }
  const t = new THREE.DataTexture(d, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export function printTexture(N = 128) {          // three-toed track, toes toward +u
  const d = new Uint8Array(N * N * 4), cap = (x, y, ax, ay, bx, by, r0, r1) => { const ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)); return hypot(x - ax - ex * t, y - ay - ey * t) - (r0 + (r1 - r0) * t); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, w = y / N - .5; let q = hypot(u - .3, w) - .13; for (const a of [-.42, 0, .42]) q = min(q, cap(u, w, .32, sin(a) * .06, .32 + cos(a) * (a ? .46 : .58), sin(a) * .5, .085, .02));
    d.set([0, 0, 0, (1 - ss(-.05, .03, q)) * 255], (y * N + x) * 4);
  }
  const t = new THREE.DataTexture(d, N, N); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
