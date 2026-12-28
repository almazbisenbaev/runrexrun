import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import PT from './generated/ptero.js';
import { STAND, patch, rng, lerp, ss, clamp, sin, cos, PI, max, min, abs, hypot, decode } from './common.js';
import { hideMaterial } from './dino.js';
import { hazards } from './hazards.js';
import { weights } from './biomes.js';

let CM; export function cactusMaterial() {
  return CM ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, side: THREE.DoubleSide }), { key: 'cactus', vHead: 'varying vec3 vO;', v: { fog_vertex: '@\n vO = position;' }, fHead: 'varying vec3 vO;', f: { color_fragment: '@\n { float n = fbm(vO*3.), m = fbm(vO*19.); diffuseColor.rgb *= .62 + .55*n + .38*m; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30,.23,.15), smoothstep(.60,.72,n)*.35 + (1.-smoothstep(.0,.40,vO.y+(n-.5)*.4))*.45); }', emissivemap_fragment: STAND } });
}
function spines(out, r, p, n, up, len, k) {
  for (let i = 0; i < k; i++) { const d = new THREE.Vector3(n.x + (r() - .5) * 1.7, n.y + (r() - .4) * 1.5, n.z + (r() - .5) * 1.7).normalize(), L = len * (.45 + r() * .8), s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(.0032);
    out.pos.push(p.x + s.x, p.y + s.y, p.z + s.z, p.x - s.x, p.y - s.y, p.z - s.z, p.x + d.x * L, p.y + d.y * L, p.z + d.z * L); for (let q = 0; q < 3; q++) { out.nor.push(n.x, n.y + .3, n.z); const c = q === 2 ? [.55, .43, .27] : [.74, .66, .48]; out.col.push(...c); } }
}
function rib(out, r, path, rad, ribs, simple) {   // fluted column with a domed tip
  const curve = new THREE.CatmullRomCurve3(path), L = curve.getLength(), n = Math.ceil(L / (simple ? .42 : .055)), A = ribs * (simple ? 2 : 8), base = out.pos.length / 3, pos = [], col = [], nor = [], idx = [], o = r() * 9; let N = new THREE.Vector3(1, 0, .01), T, B = new THREE.Vector3();
  const rings = []; for (let i = 0; i <= n; i++) rings.push([i / n, 1]); for (const q of simple ? [.5, .85, 1] : [.3, .55, .76, .91, .985, 1]) rings.push([1, Math.sqrt(1 - q * q) || .001, q]);
  rings.forEach(([t, k, cap], i) => { const c = curve.getPointAt(t); T = curve.getTangentAt(t); N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N); const R = rad * (1 + .07 * sin(t * L * 3 + o) + .05 * sin(t * L * 7.3 + o)) * (.86 + .14 * ss(0, .22, t)); if (cap) c.addScaledVector(T, cap * R * 1.05);
    for (let a = 0; a < A; a++) { const an = a / A * PI * 2, w = abs(cos(an * ribs / 2 + sin(t * L * 1.3) * .08)), crest = w ** 1.5, q = R * k * (.80 + .22 * crest), x = cos(an), y = sin(an), p = new THREE.Vector3(c.x + (N.x * x + B.x * y) * q, c.y + (N.y * x + B.y * y) * q, c.z + (N.z * x + B.z * y) * q);
      pos.push(p.x, p.y, p.z); const g = lerp(.30, 1, crest); col.push(lerp(.045, .20, crest) * g, lerp(.13, .46, crest) * g, lerp(.03, .10, crest) * g);
      if (!simple && crest > .995 && i % 2 === 0) spines(out, r, p, new THREE.Vector3(N.x * x + B.x * y, N.y * x + B.y * y + (cap || 0) * T.y, N.z * x + B.z * y).normalize(), T, .085, cap ? 7 : 5);
      if (i < rings.length - 1) { const b = i * A, z = (a + 1) % A; idx.push(b + a, b + z, b + a + A, b + z, b + z + A, b + a + A); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); out.solid.push(g.toNonIndexed());
}
function finish(out) { if (out.pos.length) { const s = new THREE.BufferGeometry(); for (const [k, v] of [['position', out.pos], ['normal', out.nor], ['color', out.col]]) s.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); out.solid.push(s); } const g = mergeGeometries(out.solid); g.computeBoundingBox(); return g; }
const V = (x, y, z) => new THREE.Vector3(x, y, z), fresh = () => ({ pos: [], nor: [], col: [], solid: [] });
export function saguaro(seed, h, simple) {
  const r = rng(seed), out = fresh(), R = .17 + h * .042, b = () => (r() - .5) * .10; rib(out, r, [V(0, -.3, 0), V(b(), h * .3, b()), V(b(), h * .65, b()), V(b(), h - R, b())], R, simple ? 11 : 15, simple);
  const arms = h < 1.9 ? 0 : h < 2.5 ? 1 + (r() * 1.6 | 0) : 2 + (r() * 1.7 | 0); let a = r() < .5 ? r() * .5 : PI - r() * .5;
  for (let i = 0; i < arms; i++) { const y = h * (.36 + r() * .2), o = R + .19 + r() * .1, up = min(h * .92, y + h * (.24 + r() * .28)), x = cos(a), z = sin(a), q = R * (.60 + r() * .14); rib(out, r, [V(x * R * .4, y - .02, z * R * .4), V(x * (R + o * .45), y + .02, z * (R + o * .45)), V(x * (R + o * .95), y + .24, z * (R + o * .95)), V(x * (R + o), lerp(y, up, .65), z * (R + o)), V(x * (R + o * .97), up - q, z * (R + o * .97))], q, simple ? 9 : 12, simple); a += PI + (r() - .5) * .9; }
  return finish(out);
}
function pear(seed) {                            // prickly pear: stacked flat pads
  const r = rng(seed), out = fresh();
  const pad = (base, dir, face, s, depth) => { const g = new THREE.SphereGeometry(1, 22, 16).toNonIndexed(); g.deleteAttribute('uv'); const Y = dir.clone().normalize(), Z = new THREE.Vector3(cos(face), .1, sin(face)); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); const X = new THREE.Vector3().crossVectors(Y, Z), c = base.clone().addScaledVector(Y, s * .92);
    const m = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(c); const p = g.attributes.position, col = []; const t = .8 + r() * .4;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), w = .72 + .13 * y; p.setXYZ(i, p.getX(i) * s * w, y * s, p.getZ(i) * s * .13); const e = ss(.72, 1, hypot(p.getX(i) / (s * w), y)); const f = e * ss(.25, .7, y); col.push(lerp(.12, .85, f) * t, lerp(.36, .10, f) * t, lerp(.075, .20, f) * t); }
    g.computeVertexNormals(); const sm = new THREE.SphereGeometry(1, 22, 16).toNonIndexed().attributes.position, nn = g.attributes.normal; for (let i = 0; i < p.count; i++) { const n = V(sm.getX(i) / .76, sm.getY(i), sm.getZ(i) / .13).normalize(); nn.setXYZ(i, n.x, n.y, n.z); }
    g.applyMatrix4(m); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.solid.push(g);
    for (let i = 0; i < 58; i++) { const a = r() * 7, q = Math.sqrt(r()) * .97, u = cos(a) * q, v = sin(a) * q, k = (r() < .5 ? 1 : -1), z = Math.sqrt(max(0, 1 - q * q)) * k; spines(out, r, V(u * s * (.72 + .13 * v), v * s, z * s * .13).applyMatrix4(m), V(u * .5, v * .5, k).transformDirection(m), Y, .07, 3); }
    if (depth) { const n = depth > 1 ? 2 : 1 + (r() < .55); for (let i = 0; i < n; i++) { const o = n > 1 ? (i ? 1 : -1) * (.45 + r() * .35) : (r() - .5) * .6; pad(c.clone().addScaledVector(Y, s * .80).addScaledVector(X, o * s * .6), Y.clone().addScaledVector(X, o * 1.1).addScaledVector(Z, (r() - .5) * .7), face + (r() - .5) * 1.3, s * (.72 + r() * .2), depth - 1); } } };
  for (let i = 0; i < 4; i++) pad(V((i - 1.5) * .34, -.08, (r() - .5) * .5), V((i - 1.5) * .28, 1, (r() - .5) * .6), 1.2 + r() * .9, .29 + r() * .06, i === 1 || i === 2 ? 2 : 1); return finish(out);
}

// ---- pterosaur ----
const SEG = [[.22, .50, .12, -.55, 0], [.55, .60, .15, -.62, .02], [.95, .72, .17, -.52, .03], [1.4, .92, .15, -.36, .03], [1.75, 1.0, .11, -.26, .02], [2.2, .72, .10, -.34, .01], [2.75, .30, .07, -.42, 0], [3.3, -.12, .03, -.5, 0], [3.75, -.52, 0, -.58, 0]]; // z, leading x, y, trailing x, bulge
let PG, PM, WM;
export class Ptero {
  constructor(tex) {
    PG ||= decode(PT); PM ||= hideMaterial(tex, { key: 'ptero', mat: {}, color: `vec4 s1 = tri(2.2,g1), s2 = tri(5.,g2); float k1=.12,k2=.22, n=fbm(vR*5.), n3=vn(vR*60.); float up=smoothstep(-.12,.12,vR.y-max(0.,vR.x-.6)*.3+(n-.5)*.12);
      vec3 col = mix(vec3(.42,.36,.29), vec3(.115,.085,.068), up); float crest = smoothstep(.40,.52,vR.y)*smoothstep(1.75,1.5,vR.x); col = mix(col, mix(vec3(.55,.13,.05),vec3(.06,.04,.04),smoothstep(.45,.6,vn(vR*vec3(7.,3.,1.)))), crest*.9); float beak=smoothstep(1.7,1.9,vR.x); col = mix(col, vec3(.40,.30,.18)*(.6+.6*n), beak*.85);
      col *= .7+.5*n3*(1.-beak); float ey=length(vec3(vR.x-1.63,vR.y-.41,abs(vR.z)-.085)); col = mix(col, vec3(.01), smoothstep(.034,.026,ey)); gRough = mix(.85,.45,max(beak,smoothstep(.034,.026,ey)));` });
    WM ||= patch(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: .62, color: 0xffffff, vertexColors: true }), { key: 'wing', vHead: 'attribute vec2 aW; varying vec2 vW2;', v: { fog_vertex: '@\n vW2 = aW;' }, fHead: 'varying vec2 vW2; uniform vec3 uSunDir;'.replace(' uniform vec3 uSunDir;', ''),
      f: { color_fragment: `@\n { float n=fbm(vec3(vW2*vec2(5.,3.),2.)); float fib=.5+.5*sin(vW2.x*190.+vW2.y*14.+n*7.); float vein=smoothstep(.06,.0,abs(fract(vW2.x*6.+vW2.y*1.4+n*.6)-.5)); diffuseColor.rgb *= (.62+.6*n)*mix(.86,1.08,fib); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10,.03,.02), vein*.35*step(.01,vW2.y)); }`,
        emissivemap_fragment: `@\n #if NUM_DIR_LIGHTS > 0\n { float back = max(dot(-normal, directionalLights[0].direction), 0.); totalEmissiveRadiance += diffuseColor.rgb*vec3(1.,.42,.2)*directionalLights[0].color*back*.13; }\n #endif\n ${STAND}` } });
    this.root = new THREE.Group(); this.root.rotation.y = PI; const b = new THREE.Mesh(PG, PM); b.castShadow = b.receiveShadow = true; this.root.add(b);
    const pos = [], w = [], col = [], idx = [], NU = 30, NV = 8, at = (s, k) => { const f = s * (SEG.length - 1), i = min(SEG.length - 2, Math.floor(f)), t = f - i; return lerp(SEG[i][k], SEG[i + 1][k], t); };
    for (const sd of [1, -1]) {
      let b0 = pos.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) { const s = i / NU, v = j / NV, z = at(s, 0), bay = .10 * sin(s * PI * 3) ** 2 * v; pos.push(lerp(at(s, 1), at(s, 3) + bay + (1 - s) ** 3 * -.15, v), at(s, 2) * (1 - v * .7) + at(s, 4) + sin(v * PI) * .055 * (1 - s), z * sd); w.push(s, v + .02); const k = lerp(.62, .40, v) * (1 - s * .25); col.push(k, k * .42, k * .20); }
      for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = b0 + i * (NV + 1) + j, c = a + NV + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      b0 = pos.length / 3; const K = 7; for (let i = 0; i <= NU; i++) for (let j = 0; j < K; j++) { const s = i / NU, a = j / K * PI * 2, r = lerp(.062, .012, s ** .7) * (1 + .35 * exp2(s, .25) + .5 * exp2(s, .5)); pos.push(at(s, 1) + cos(a) * r, at(s, 2) + at(s, 4) + sin(a) * r, at(s, 0) * sd); w.push(s, 0); col.push(.13, .095, .07); }
      for (let i = 0; i < NU; i++) for (let j = 0; j < K; j++) { const a = b0 + i * K + j, c = b0 + i * K + (j + 1) % K; idx.push(a, c, a + K, c, c + K, a + K); }
    }
    const g = this.g = new THREE.BufferGeometry(); this.base = Float32Array.from(pos); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, WM); m.castShadow = true; m.frustumCulled = false; this.root.add(m); this.t = Math.random() * 9;
  }
  /** limp: 0 flying, 1 knocked out; the wings stop beating, flail, then trail. */
  update(dt, limp = 0, rest = 0, calm = 0, lift = 0) {
    this.t += dt; const f = this.t * 8.2, amp = (.55 + .25 * sin(this.t * 1.1)) * (1 - calm * .55), fl = (1 - rest) * sin(this.t * 21) * .16, a1 = lerp(.10 + lift * .24 + sin(f) * .46 * amp, lerp(.75, -.02, rest) + fl, limp), a2 = lerp(-.10 + sin(f - 1.15) * .58 * amp, lerp(.55, -.03, rest) - fl * 1.6, limp), b = this.base, p = this.g.attributes.position, E = 1.5; this.root.children[0].position.y = -sin(f) * .05 * amp;
    for (let i = 0; i < p.count; i++) { const z = b[i * 3 + 2], y = b[i * 3 + 1], a = abs(z), s = Math.sign(z), i1 = min(a, E) - .2, o = max(0, a - E), y1 = y + sin(a1) * max(0, i1) + sin(a1 + a2) * o, z1 = .2 + cos(a1) * i1 + cos(a1 + a2) * o; p.setXYZ(i, b[i * 3] - o * .05 * sin(f - 1.6), y1, z1 * s); } p.needsUpdate = true; this.g.computeVertexNormals();
  }
}
const exp2 = (s, c) => Math.exp(-(((s - c) / .035) ** 2));

// ---- obstacle spawner; every obstacle carries side-view hit boxes [x0,x1,y0,y1] ----
export class Obstacles {
  constructor(scene, hideTex) {
    this.scene = scene; this.list = []; this.pool = {}; const m = cactusMaterial();
    this.kinds = { low: [pear(5), pear(29), pear(61)], mid: [saguaro(8, 1.75), saguaro(21, 2.0), saguaro(47, 1.6), saguaro(57, 2.1)], tall: [saguaro(77, 2.7), saguaro(145, 2.95), saguaro(300, 2.6)], mat: m, how: 'topple', col: [.17, .23, .09], long: 1.3 }; this.lands = hazards(); this.lands[0] = this.kinds; this.tex = hideTex; this.next = 0;
  }
  _mesh(kind, land = 0) { const key = kind + land, p = this.pool[key] ||= []; if (p.length) { const o = p.splice(Math.random() * p.length | 0, 1)[0]; o.visible = true; return o; }
    let o; if (kind === 'ptero') { const q = new Ptero(this.tex); o = q.root; o.userData.p = q; } else { const L = this.lands[land], g = L[kind]; this.n = (this.n || 0) + 1; o = new THREE.Mesh(g[this.n % g.length], L.mat); o.castShadow = o.receiveShadow = true; o.rotation.order = 'ZYX'; /* so it always topples away from the blow, whichever way it faces */ } o.userData.kind = key; this.scene.add(o); return o; }
  spawn(type, xs, land = 0) {
    const o = { type, xs, land, t: 0, k: 0, parts: [], boxes: [], hit: 0, r: Math.random() }, cactus = (kind, dx, dz, s = 1) => { const m = this._mesh(kind, land); m.rotation.set(0, kind === 'low' ? (Math.random() - .5) * .5 : (Math.random() < .5 ? 0 : PI) + (Math.random() - .5) * .5, 0); m.scale.setScalar(s); const h = m.geometry.boundingBox.max.y * s, w = (kind === 'low' ? .72 : kind === 'mid' ? .26 : .40) * s; o.parts.push([m, dx, dz, 0]); o.boxes.push([dx - w, dx + w, 0, h * .88]); };
    const R = Math.random;
    if (type === 'low') cactus('low', 0, 0, 1 + R() * .15);
    else if (type === 'single') cactus('mid', 0, 0, 1 + R() * .12);
    else if (type === 'pair') { cactus('mid', -.55, .25, 1); cactus('mid', .55, -.3, .82 + R() * .2); }
    else if (type === 'tall') cactus('tall', 0, 0, 1);
    else if (type === 'grove') { cactus('mid', -1.15, .3, .9); cactus('tall', 0, -.25, .92); cactus('mid', 1.1, .35, .95); }
    else { const y = { pLow: 1.25, pMid: 4.35, pHigh: 7.2 }[type]; const m = this._mesh('ptero'); o.k = .32; o.y = y; o.parts.push([m, 0, 0, 0]); o.boxes.push([-1.9, 1.1, y - .22, y + .3]); }
    this.list.push(o); return o;
  }
  /** Schedules by arrival distance, so faster flyers never close a survivable gap. */
  schedule(dist, speed, air, world = dist) {
    while (this.next < dist + 250) {
      const d = this.next, R = Math.random(), pool = d < 180 ? ['low', 'single'] : d < 420 ? ['low', 'single', 'pair', 'tall'] : d < 700 ? ['single', 'pair', 'tall', 'low', 'pLow', 'pMid'] : ['single', 'pair', 'tall', 'grove', 'grove', 'low', 'pLow', 'pMid', 'pMid', 'pHigh'];
      let t = pool[R * pool.length | 0]; if (t === this.prev && t === this.prev2) t = pool[(R * pool.length + 1 | 0) % pool.length]; this.prev2 = this.prev; this.prev = t; const w = weights(world + d - dist); let q = Math.random(), land = 0; while (land < 4 && (q -= w[land]) > 0) land++; this.spawn(t, d - dist, land);
      const v = min(34, speed + 1.6); this.next += v * (air + .52 + Math.random() ** 1.5 * 1.25) + 5;
    }
  }
  /** The collision answers back. fx(kind, x, y, z) lets the game throw debris, dust and sound. */
  strike(o, speed, fx) { o.struck = true; o.fx = fx; if (o.k) { o.xs = o.x; o.k = 0; o.vx = speed * .62; o.vy = 6; o.spin = -(5 + Math.random() * 3); o.limp = 0; o.rest = 0; } }
  update(dt, dx) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i]; o.t += dt; o.xs -= dx; const how = this.lands[o.land].how;
      if (o.vx !== undefined) {                    // pterosaur knocked out of the air
        o.limp = min(1, o.limp + dt * 7); o.vy -= 20 * dt; o.y += o.vy * dt; o.xs += o.vx * dt; const [m] = o.parts[0];
        if (o.y < .30) { o.y = .30; if (o.vy < -3) { o.fx?.('fall', o.xs, 0, 0, -o.vy); o.vy *= -.28; o.vx *= .5; o.spin *= .2; o.rest = max(o.rest, .3); } else { o.vy = 0; o.vx *= Math.exp(-dt * 5); o.rest = min(1, o.rest + dt * 2.6); o.spin *= Math.exp(-dt * 9); } }
        m.rotation.z += o.spin * dt; if (o.rest) { const k = 1 - Math.exp(-dt * 8), n = Math.round(m.rotation.z / PI) * PI; m.rotation.z = lerp(m.rotation.z, n + .06, k); m.rotation.x = lerp(m.rotation.x, .16, k); }
      }
      const x = o.x = o.xs * (1 + o.k);
      for (const p of o.parts) { const [m, ox, oz] = p; let px = x + ox, py = o.y ? o.y + (o.vx === undefined ? sin(o.t * 1.7 + o.r * 9) * .06 : 0) : 0;
        if (o.struck && !m.userData.p) { if (!p[3] && px < 2.2) { p[3] = .001; o.fx?.('break', px, m.geometry.boundingBox.max.y, oz, 0, this.lands[o.land]); }
          if (p[3]) { const f = p[3] = min(1, p[3] + dt * (how === 'topple' ? 3.1 : 4.2)), e = f * f; if (how === 'topple' && m.userData.kind[0] === 'l') { px += 2.2 * (1 - (1 - f) ** 2); m.rotation.z = -3.2 * (1 - (1 - f) ** 2) * (o.land === 2 ? 1 : .25); if (o.land === 2) py += .47 * (1 - cos(m.rotation.z)); } else if (how === 'topple') { m.rotation.z = -1.50 * (f * .45 + e * .55); py += .10 * e + .9 * sin(f * PI) * .5; px += 4.2 * (1 - (1 - f) ** 2); }   /* torn out and thrown ahead */ else if (how === 'crumble') m.scale.y = m.scale.x * lerp(1, .30, e); else if (how === 'shatter') m.scale.y = m.scale.x * lerp(1, .16, f); else m.rotation.z = -.10 * sin(min(1, f * 1.6) * PI * .5); } }
        m.position.set(px, py, oz); if (m.userData.p) { const c = ss(34, 14, x); m.userData.p.update(dt, o.limp || 0, o.rest || 0, c, o.type === 'pMid' ? c : 0); } }   // it glides with raised wings as it passes over
      if (x < -40) this._drop(i);
    }
  }
  _drop(i) { const o = this.list[i]; for (const [m] of o.parts) { m.visible = false; m.rotation.set(0, m.userData.p ? PI : 0, 0); (this.pool[m.userData.kind] ||= []).push(m); } this.list.splice(i, 1); }
  clear() { while (this.list.length) this._drop(0); this.prev = this.prev2 = null; }
}
