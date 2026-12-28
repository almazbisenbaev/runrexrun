import * as THREE from 'three';
import { STAND, patch, rng, lerp, ss, sin, cos, PI, max, min, abs } from './common.js';

// Things to jump outside the desert. Each landscape fills the same three slots (low, mid, tall) at the same sizes.
const J = (r, k) => (r() - .5) * k;
/** Closed column: ring radius and colour are functions of height t and angle a. */
function column(out, { h, R, col, n = 22, m = 14, x = 0, z = 0, lx = 0, lz = 0, top, flat, y0 = -.25 }) {
  const pos = [], c = [], idx = []; for (let i = 0; i <= m; i++) for (let k = 0; k < n; k++) { const t = i / m, a = k / n * PI * 2, q = R(t, a), H = top && i === m ? top(a) : 1; pos.push(x + lx * t + cos(a) * q, y0 + (h - y0) * t * H, z + lz * t + sin(a) * q); c.push(...col(t, a)); if (i < m) { const b = i * n, w = (k + 1) % n; idx.push(b + k, b + k + n, b + w, b + w, b + k + n, b + w + n); } }
  const o = pos.length / 3; pos.push(x + lx, top ? h * .80 : h * 1.01, z + lz); c.push(...col(1.01, 0)); for (let k = 0; k < n; k++) idx.push((m * n) + k, o, m * n + (k + 1) % n);
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); if (flat) { g = g.toNonIndexed(); g.computeVertexNormals(); } else { g.computeVertexNormals(); g = g.toNonIndexed(); } out.push(g); return g;
}
function merge(list) { let n = 0; for (const g of list) n += g.attributes.position.count; const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let q = 0; for (const g of list) { a.set(g.attributes[k].array, q); q += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(a, 3)); } o.computeBoundingBox(); return o; }

function mound(seed, h, k = 1) {                 // termite mound: fused, fluted clay spires
  const r = rng(seed), out = [], one = (H, w, x, z) => { const p = r() * 9, q = r() * 9; column(out, { h: H, x, z, lx: J(r, .14), lz: J(r, .14), n: 34, m: 26, R: (t, a) => w * (1 - t * .62) * (t > .9 ? Math.sqrt(max(0, 1 - ((t - .9) / .1) ** 2)) + .02 : 1) * (1 + .34 * (1 - t) ** 5) * (.86 + .14 * abs(sin(a * 3.5 + p + t * 1.5)) + .07 * sin(t * 17 + a * 2 + q) + .04 * sin(a * 9 - t * 31)), col: (t, a) => { const s = .7 + .5 * abs(sin(a * 3.5 + p + t * 1.5)); return [.56 * s, .185 * s, .055 * s]; } }); };
  if (k > 1) for (let i = 0; i < 4; i++) one(h * (.55 + r() * .45), .30 + r() * .06, (i - 1.5) * .34, J(r, .5)); else { one(h, .15 + h * .055, 0, 0); one(h * .55, .19, .17, .17); one(h * .4, .17, -.2, -.1); } return merge(out);
}
/** Birch: pale bark with dark bands, the brightest thing on a forest floor. */
function birch(y, a, p, moss) { const v = sin(y * 9 + p + sin(a * 2 + p) * 1.4) * sin(y * 23 + a * 1.3 + p * 3), k = v > .52 ? .16 : .86 + .14 * sin(a * 3 + y * 5); return [lerp(.70 * k, .16, moss), lerp(.66 * k, .24, moss), lerp(.57 * k, .06, moss)]; }
function trunk(seed, h) {                        // snapped tree with a splintered crown and root flare
  const r = rng(seed), out = [], w = .16 + h * .055, p = r() * 9, sp = Array.from({ length: 26 }, () => .78 + r() * .24);
  column(out, { h, n: 26, m: 20, lx: J(r, .1), lz: J(r, .1), top: a => sp[Math.round(a / (PI * 2) * 26) % 26], R: (t, a) => w * (1 - t * .22 + .55 * (1 - t) ** 9 * (.6 + .4 * sin(a * 5 + p))) * (.92 + .08 * sin(a * 13 + sin(t * 9) * 1.3) + .03 * sin(t * 40 + a * 3)), col: (t, a) => { if (t > .94) return [.72, .40, .16]; return birch(t * h, a, p, ss(.16, .02, t) * .7); } });
  for (let i = 0; i < 2; i++) { const g = column(out, { h: .42 + r() * .2, n: 7, m: 3, y0: 0, R: t => .055 * (1 - t * .5), col: t => t > .9 ? [.38, .26, .14] : [.10, .07, .045] }); g.rotateZ((i ? 1 : -1) * (1 + r() * .3)); g.translate((i ? -1 : 1) * w * .6, h * (.45 + r() * .3), 0); } return merge(out);
}
function log(seed) {                             // fallen trunk lying across the way
  const r = rng(seed), out = [], one = (L, w, x, y, ry) => { const p = r() * 9, g = column(out, { h: L, y0: 0, n: 30, m: 24, R: (t, a) => w * (1 - t * .16) * (.94 + .06 * sin(a * 11 + p + sin(t * 14)) + .03 * sin(t * 50 + a * 4)), top: a => .98 + .03 * sin(a * 9), col: (t, a) => { if (t > .985 || t < .001) return [.72, .42, .18]; return birch(t * L, a, p, ss(.5, 1, sin(a + .3)) * .35); } }); // near end: sawn-looking growth rings
    g.translate(0, -L / 2, 0); g.rotateX(PI / 2); g.rotateY(ry); g.translate(x, y, 0);
    const disc = new THREE.RingGeometry(0, w * .83, 30, 9).toNonIndexed(), q = disc.attributes.position, c = []; for (let i = 0; i < q.count; i++) { const d = Math.hypot(q.getX(i), q.getY(i)) / w, k = .75 + .3 * sin(d * 44); c.push(.78 * k, .46 * k, .19 * k); } disc.deleteAttribute('uv'); disc.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); disc.translate(0, 0, L / 2 + .012); disc.rotateY(ry); disc.translate(x, y, 0); out.push(disc); };
  one(4.6 + r(), .50 + r() * .05, -.12, .47, J(r, .3)); one(3.6 + r(), .27, .55, .24, J(r, .5)); return merge(out);
}
function shards(seed, h, wide, pal) {            // split slabs of rock, or ice
  const r = rng(seed), out = [], one = (H, w, x, z, lx) => { const n = 5 + (r() * 2 | 0), f = Array.from({ length: n }, () => .72 + r() * .5), tw = r(); column(out, { h: H, n, m: 5, x, z, lx, lz: J(r, .2), flat: true, R: (t, a) => w * f[Math.round(a / (PI * 2) * n) % n] * (t > .72 ? lerp(1, .05, (t - .72) / .28) : 1 - t * .26) * (1 + .1 * sin(t * 9 + tw * 9)), col: t => { const k = .75 + r() * .4; return pal(t, k); } }); };
  if (wide) for (let i = 0; i < 5; i++) one(h * (.55 + r() * .5), .20 + r() * .07, (i - 2) * .27, J(r, .55), (i - 2) * .09); else { one(h, .13 + h * .06, 0, 0, J(r, .2)); one(h * .62, .17, .20, .15, .1); one(h * .48, .15, -.22, -.08, -.1); one(h * .3, .14, .05, .34, .05); } return merge(out);
}
const stone = (t, k) => [lerp(.060, .115, t) * k, lerp(.056, .100, t) * k, lerp(.060, .092, t) * k], ice = (t, k) => [lerp(.015, .12, t) * k, lerp(.13, .50, t) * k, lerp(.34, .85, t) * k];

export function hazards() {
  const rough = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 }), { key: 'haz', vHead: 'varying vec3 vO;', v: { fog_vertex: '@\n vO = position;' }, fHead: 'varying vec3 vO;', f: { color_fragment: '@\n { float n = fbm(vO*4.), m = fbm(vO*23.); diffuseColor.rgb *= .5 + .7*n + .55*m; diffuseColor.rgb *= mix(.62, 1., smoothstep(0., .4, vO.y)); }', emissivemap_fragment: STAND } });
  const glass = patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .14, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.25, emissive: 0x0d3a52, emissiveIntensity: .35 }), { key: 'ice', vHead: 'varying vec3 vO;', v: { fog_vertex: '@\n vO = position;' }, fHead: 'varying vec3 vO;', f: { color_fragment: '@\n { float n = fbm(vO*5.), c = smoothstep(.035,.0,abs(vn(vO*6.)-.5)); diffuseColor.rgb = mix(diffuseColor.rgb*(.65+.7*n), vec3(.85,.92,.97), c*.55 + smoothstep(.25,.0,vO.y)*.25); }', emissivemap_fragment: STAND } });
  // split lava rock, still burning inside: grey stone would vanish against a mountain
  const ember = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), { key: 'ember', vHead: 'varying vec3 vO;', v: { fog_vertex: '@\n vO = position;' }, fHead: 'varying vec3 vO; float hot;', f: { color_fragment: '@\n { float n = fbm(vO*5.), c = abs(vn(vO*3.1 + n*.8)-.5); hot = smoothstep(.055,.0,c)*(.55+.9*n) + smoothstep(.32,.0,vO.y)*.35*n; diffuseColor.rgb *= .55 + .6*n; }', emissivemap_fragment: `@\n totalEmissiveRadiance += vec3(2.6,.55,.06)*hot*(.8 + .2*sin(uTime*3. + vO.y*4.));\n ${STAND}` } });
  const set = (mat, low, mid, tall, how, col, long) => ({ mat, low, mid, tall, how, col, long }), M = [1.7, 2.0, 1.85], T = [2.65, 2.9];
  return [null,
    set(rough, [mound(3, 1.15, 2), mound(9, 1.2, 2)], M.map((h, i) => mound(20 + i, h)), T.map((h, i) => mound(40 + i, h)), 'crumble', [.52, .20, .07], 1),
    set(rough, [log(4), log(11)], M.map((h, i) => trunk(20 + i * 3, h)), T.map((h, i) => trunk(50 + i * 3, h)), 'topple', [.62, .50, .36], 3.4),
    set(ember, [shards(5, 1.1, true, stone), shards(6, 1.15, true, stone)], M.map((h, i) => shards(20 + i, h, false, stone)), T.map((h, i) => shards(40 + i, h, false, stone)), 'stay', [.17, .165, .16], 1.2),
    set(glass, [shards(7, 1.1, true, ice), shards(8, 1.15, true, ice)], M.map((h, i) => shards(60 + i, h, false, ice)), T.map((h, i) => shards(80 + i, h, false, ice)), 'shatter', [.55, .78, .92], 1.6)];
}
