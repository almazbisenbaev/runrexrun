import * as THREE from 'three';
import { PHONE } from './profile.js';
import { rng, lerp, ss, sin, cos, PI, abs, max, min, hypot, floor, patch } from './common.js';

const buf = () => ({ pos: [], nor: [], col: [] });
const tri = (o, a, b, c, n, k, k2 = k) => { o.pos.push(...a, ...b, ...c); o.nor.push(...n, ...n, ...n); o.col.push(...k, ...k, ...k2); };
const done = o => { const g = new THREE.BufferGeometry(); for (const [n, v] of [['position', o.pos], ['normal', o.nor], ['color', o.col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, 3)); return g; };
function limb(o, a, b, r0, r1, col, N = 6) { // tapered branch
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d) || 1, u = d.map(v => v / l), s = abs(u[1]) < .9 ? [u[2], 0, -u[0]] : [1, 0, 0], sl = hypot(...s), x = s.map(v => v / sl), y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]];
  const at = (p, r, i) => { const t = i / N * PI * 2, n = [0, 1, 2].map(k => x[k] * cos(t) + y[k] * sin(t)); return [p.map((v, k) => v + n[k] * r), n]; };
  for (let i = 0; i < N; i++) { const [p0, n0] = at(a, r0, i), [p1, n1] = at(a, r0, i + 1), [q0] = at(b, r1, i), [q1] = at(b, r1, i + 1), n = n0.map((v, k) => (v + n1[k]) / 2), c = col.map(v => v * (.8 + .4 * ((i * 7) % 5) / 5)); tri(o, p0, p1, q0, n, c); tri(o, p1, q1, q0, n, c); }
}
export function conifer(seed, far = 0) {                  // spruce: whorls of drooping, needle-fringed boughs
  const r = rng(seed), o = buf(), H = 11 + r() * 5, bark = [.085, .06, .042], rows = [25, 18, 13][far]; limb(o, [0, -.5, 0], [0, H * .96, 0], .24, .03, bark, 7);
  for (let w = 0; w < rows; w++) { const t = w / (rows - 1), y = H * lerp(.12, .97, t ** .92), L = (H * .235) * (1 - t) ** .82 * (.85 + r() * .3) + .22, n = t > .8 ? 4 : 6, o0 = r() * 6;
    for (let b = 0; b < n; b++) { const a = o0 + b / n * PI * 2 + (r() - .5) * .4, l = L * (.62 + r() * .5), y1 = y + (r() - .5) * H * .035, dx = cos(a), dz = sin(a), dr = lerp(.42, -.35, t), pt = q => [dx * l * q, y1 - l * dr * q * q + l * .08 * q, dz * l * q], sh = .75 + r() * .5;
      for (let k = 0; k < [4, 3, 2][far]; k++) { const q = .10 + k * [.24, .32, .46][far], p = pt(q), e = pt(min(1.06, q + [.33, .43, .55][far])), wd = l * [.42, .5, .62][far] * (1 - q * .72) + .06; for (const s of [-1, 1]) { const tip = [e[0] - dz * wd * s, e[1] - wd * .75, e[2] + dx * wd * s], g = lerp(.55, 1.15, q) * sh; tri(o, p, e, tip, [dx * .45 - dz * s * .25, .82, dz * .45 + dx * s * .25], [.042 * g, .066 * g, .034 * g], [.066 * g, .098 * g, .046 * g]); } } } }
  return done(o);
}
export function broadleaf(seed, far = 0) {                // open-crowned tree: real branching, leaf clumps at the tips
  const r = rng(seed), o = buf(), bark = [.13, .105, .08], tips = [];
  const grow = (p, d, l, rad, dep) => { const e = p.map((v, k) => v + d[k] * l); limb(o, p, e, rad, rad * .66, bark, dep > 2 ? 7 : 4); if (!dep) { tips.push(e); return; } if (dep < 3) tips.push(e);
    const n = dep > 2 ? 4 : 3; for (let i = 0; i < n; i++) { const a = i / n * PI * 2 + r() * 1.4, s = .55 + r() * .5, q = [d[0] + cos(a) * s, d[1] * .72 + r() * .28, d[2] + sin(a) * s], m = hypot(...q); grow(e, q.map(v => v / m), l * (.62 + r() * .18), rad * .6, dep - 1); } };
  grow([0, -.4, 0], [(r() - .5) * .16, 1, (r() - .5) * .16], 3.1 + r() * .9, .26, 3); const c = tips.reduce((a, t) => a.map((v, k) => v + t[k] / tips.length), [0, 0, 0]);
  for (const t of tips) for (let i = 0; i < [24, 15, 9][far]; i++) { const u = [r() - .5, r() - .5, r() - .5], m = hypot(...u) || 1, R = .35 + r() * .75, p = t.map((v, k) => v + u[k] / m * R * (k === 1 ? .7 : 1)), z = (.13 + r() * .13) * [1, 1.25, 1.6][far], A = [r() - .5, (r() - .5) * .7, r() - .5], B = [r() - .5, (r() - .5) * .7, r() - .5], n = p.map((v, k) => v - c[k]), nl = hypot(...n) || 1, g = (.5 + .6 * ss(-1.6, 2.2, p[1] - c[1])) * (.7 + r() * .6);
    tri(o, p.map((v, k) => v - A[k] * z * 2), p.map((v, k) => v + A[k] * z * 2), p.map((v, k) => v + B[k] * z * 3), [n[0] / nl, n[1] / nl * .7 + .5, n[2] / nl], [.092 * g, .125 * g, .034 * g]); }
  return done(o);
}
export function fern(seed) {
  const r = rng(seed), o = buf(); for (let f = 0; f < 11; f++) { const a = f / 11 * PI * 2 + r() * .5, L = .55 + r() * .45, dx = cos(a), dz = sin(a), pt = q => [dx * L * q, L * 1.9 * q * (1.15 - q * .95), dz * L * q]; for (let k = 0; k < 9; k++) { const q = .12 + k * .095, p = pt(q), e = pt(q + .1), w = L * .27 * sin(min(1, q * 1.15 + .12) * PI) + .02, g = (.6 + .5 * q) * (.8 + r() * .3); for (const s of [-1, 1]) tri(o, p, e, [p[0] - dz * w * s + dx * .06, p[1] - w * .22, p[2] + dx * w * s + dz * .06], [dx * .3, .9, dz * .3], [.085 * g, .135 * g, .04 * g]); } } return done(o);
}
export function flower(seed, c) {                 // a small clump in bloom
  const r = rng(seed), o = buf(); for (let f = 0; f < 11; f++) { const a = r() * PI * 2, d = r() ** .6 * .42, x = cos(a) * d, z = sin(a) * d, h = .22 + r() * .34, lx = (r() - .5) * .16, lz = (r() - .5) * .16, w = .008, T = [x + lx, h, z + lz], k = .75 + r() * .45, R = .055 + r() * .035, pt = r() * 6;
    tri(o, [x - w, 0, z], [x + w, 0, z], T, [0, 1, 0], [.06, .10, .03], [.12, .18, .05]); tri(o, [x, 0, z], [x + cos(pt) * .10, h * .5, z + sin(pt) * .10], [x + cos(pt) * .05, .02, z + sin(pt + .5) * .05], [0, 1, 0], [.07, .12, .035]);
    for (let p = 0; p < 5; p++) { const q = pt + p / 5 * PI * 2, e = .46; tri(o, T, [T[0] + cos(q - e) * R, h + .022, T[2] + sin(q - e) * R], [T[0] + cos(q + e) * R, h + .022, T[2] + sin(q + e) * R], [cos(q) * .25, .95, sin(q) * .25], c.map(v => v * k), c.map(v => v * k * .8)); } } return done(o);
}
const hash = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const n2 = (x, y) => { const i = floor(x), j = floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
export function peak(seed) {                     // ridged, eroded summit on a unit disc
  const N = PHONE ? 56 : 88, g = new THREE.BufferGeometry(), pos = [], idx = [], o = seed * 17.3;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = i / N * 2 - 1, z = j / N * 2 - 1, d = min(1, hypot(x, z)); let h = 0, a = .52, f = 2.1, p = 1; for (let k = 0; k < 5; k++) { const v = (1 - abs(n2(x * f + o + 50, z * f + o * .7 + 50) * 2 - 1)) ** 1.7; h += v * a * p; p = .35 + v * .8; a *= .5; f *= 2.05; }
    const cone = (1 - d) ** 1.15; pos.push(x, max(0, cone * .74 + (h - .32) * .62 * min(1, cone * 2.4)) - .02, z); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if (max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) > -.019) idx.push(a, c, b, b, c, d); }  // the flat rim is underground
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export const REACH = { value: 1 }, PASS = { value: 0 };
// Plants carry [distance at which they vanish + half the snow cover, green tint, brightness] in their instance colour.
export const plantMaterial = (key, sway, soft = '0.') => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), {
  key, uniforms: { uReach: REACH, uPass: PASS }, vHead: 'uniform vec4 uShock; varying vec3 vTn; varying float vUp, vHt;',
  v: { begin_vertex: `#include <begin_vertex>
    #ifdef USE_INSTANCING_COLOR
      { float gone = floor(instanceColor.r)*uReach; transformed *= 1. - smoothstep(gone*.86, gone, modelMatrix[3].x + instanceMatrix[3].x); }   // each plant grows in at its own distance
    #endif
    #ifdef USE_INSTANCING
    transformed *= smoothstep(9., 13., distance(cameraPosition.xz, vec2(modelMatrix[3].x + instanceMatrix[3].x, instanceMatrix[3].z)));   // never right in front of the lens
    { vec3 ip = vec3(instanceMatrix[3].x + uScroll, 0., instanceMatrix[3].z); float a = sin(uTime*2.3 + ip.x*.35 + ip.z*.2) + .5*sin(uTime*5.1 + ip.x*1.3), q = ${sway}; transformed.x -= a*uWind*q; transformed.z += a*uWind*.5*q;
      // brushed aside by the animal, then blown flat by the air of a landing
      vec2 at = vec2(modelMatrix[3].x + instanceMatrix[3].x, instanceMatrix[3].z), d = at - vec2(clamp(at.x, -5., 3.5), 0.); float near = 1. - smoothstep(.6, 3.4, length(d)), lift = min(position.y, 1.2)*${soft}; vec2 away = vec2(-.55, sign(at.y + .001)); transformed.xz += away*near*lift*uPass*.75; transformed.y -= near*lift*uPass*.35;
      vec2 e = at - uShock.xy; float r = length(e), ring = exp(-pow((r - uShock.z*15.)*.55, 2.))*exp(-uShock.z*2.6)*uShock.w; transformed.xz += e/max(r,.3)*ring*lift*.9; transformed.y -= ring*lift*.3; }
    #endif`,
    color_vertex: `@
    vTn = vec3(0.,0.,1.); vUp = normal.y; vHt = position.y;
    #ifdef USE_INSTANCING_COLOR
      vTn = vec3(fract(instanceColor.r)*2., instanceColor.gb); vColor.rgb = color;
    #endif` },
  fHead: 'varying vec3 vTn; varying float vUp, vHt;',
  f: { color_fragment: `@
    { float l = dot(diffuseColor.rgb, vec3(.3,.55,.15)); diffuseColor.rgb = mix(diffuseColor.rgb, l*vec3(.62,1.04,.30), max(vTn.g, 0.))*vTn.b; diffuseColor.rgb = mix(diffuseColor.rgb, l*mix(vec3(3.6,.95,.10), vec3(3.3,1.75,.16), smoothstep(.55,.95,-vTn.g))*vTn.b, max(-vTn.g, 0.)*step(vColor.r, vColor.g)); float s = vTn.r*smoothstep(.55,1.05, vUp + (h31(floor(vec3(gl_FragCoord.xy*.5,1.)))-.5)*.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.69,.78), s*.80); }`,
    normal_fragment_begin: '@\n normal = normalize(vNormal);' } });
export const peakMaterial = () => patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
  key: 'peak', vHead: 'varying vec3 vO, vTn; varying vec3 vWN;', v: { fog_vertex: '@\n vO = vec3(position.x, position.y, position.z); vTn = instanceColor; vWN = normalize(mat3(instanceMatrix)*(normal/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz))));' },
  fHead: 'varying vec3 vO, vTn; varying vec3 vWN;',
  f: { color_fragment: `{ vec3 n = normalize(vWN); float a = tn(vO.xz*13.), b = tm(vO.xz*41.), st = tn(vec2(vO.y*34.+a*2., vO.x*3.));
    vec3 rock = mix(vec3(.105,.10,.10), vec3(.27,.25,.235), st*.75+b*.4)*(.6+.8*b);
    vec3 wood = mix(vec3(.028,.042,.020), vec3(.075,.098,.036), tm(vO.xz*90.))*(.65+.8*a), mead = mix(vec3(.21,.20,.085), vec3(.33,.285,.14), a)*(.7+.5*b);
    float low = 1.-smoothstep(.10,.42, vO.y + (a-.47)*.35), flatn = smoothstep(.42,.72,n.y);
    vec3 col = mix(rock, wood, vTn.g*smoothstep(.36,.6,n.y+(b-.5)*.3)*mix(low,1.,step(.95,vTn.g)*.8)); col = mix(col, mead, vTn.b*smoothstep(.5,.8,n.y));
    float sn = smoothstep(.0,.16, vO.y - mix(.62,-.15,vTn.r) + (a-.47)*.35)*smoothstep(.42,.70,n.y+(b-.47)*.35)*step(.02,vTn.r); col = mix(col, vec3(.70,.75,.83), sn); diffuseColor.rgb = col; }` } });
