import * as THREE from 'three';
import { PHONE, Q as DEV } from './profile.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, patch, rng, clamp, lerp, ss, sin, cos, PI, abs, max, min, hypot, floor, exp } from './common.js';
import { weights, mixOf, TUNE, autumn } from './biomes.js';
import { conifer, broadleaf, fern, flower, peak, plantMaterial, peakMaterial, REACH } from './flora.js';
import { PATH_GLSL } from './path.js';
import { groundTexture, rockTexture } from './textures.js';

// ---- terrain height, in absolute world coordinates so recycled tiles are seamless ----
const hs = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const n2 = (x, y) => { const i = floor(x), j = floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return lerp(lerp(hs(i, j), hs(i + 1, j), u), lerp(hs(i, j + 1), hs(i + 1, j + 1), u), v); };
const HW = [0, 0, 0, 0, 0]; let HX = NaN, AMP = 1, CRAG = 0, LAKE = 0;
export const WATER_Y = -1.35;
export function height(x, z) {
  if (x !== HX) { HX = x; weights(x, HW); AMP = mixOf(HW, TUNE.amp); CRAG = HW[3] + HW[4] * .45; LAKE = ss(.50, .66, n2(x * .0052 + 31, 4.2)) * mixOf(HW, TUNE.lakes); }
  const a = abs(z), back = z < 0 ? 1 : .22, s = ss(6, 34, a), f = ss(30, 170, a);
  let h = (n2(x * .05, z * .05) - .35) * 2.4 * s * (z < 0 ? 1 : .5) + (n2(x * .21, z * .21) - .5) * .5 * ss(4, 12, a);
  h += back * f * (n2(x * .011 + 9, z * .011) * 26 + n2(x * .03, z * .03 + 5) * 9 - 6);
  h *= AMP; if (CRAG > .01 && z < 0) { const q = 1 - abs(n2(x * .022 + 40, z * .022 + 7) * 2 - 1); h += CRAG * ss(38, 150, a) * (q * q * 15 + n2(x * .09, z * .09) * 4 - 4); }
  if (LAKE > .01 && z < -9) { const q = a + (n2(x * .035 + 3, z * .035) - .5) * 22 + (n2(x * .14, z * .14) - .5) * 5; h = lerp(h, -3.4, LAKE * ss(17, 36, q) * (1 - ss(96, 165, q))); }       // a lake bed
  return h + (n2(x * .5, z * .5) - .5) * .05 * ss(1.5, 5, a);
}
const LEN = 120, COUNT = 11, BACK = 300, x0 = (i, d) => i * LEN - d;
// How plants thin out with distance: [share of them, metres ahead at which that share ends]. phone: share of all plants a phone draws.
const FAR = { grass: { phone: .55, at: [[0, 340], [.2, 240], [.5, 140], [1, 90]] }, sage: { phone: .55, at: [[0, 460], [.25, 330], [.5, 200], [1, 120]] }, fern: { phone: 1, at: [[0, 125], [1, 80]] }, fore: { phone: 1, at: [[0, 75], [1, 48]] }, flower: { phone: .6, at: [[0, 210], [.4, 130], [1, 75]] }, tree: { phone: .7, at: [[0, 800], [.35, 500], [.6, 310], [1, 160]] } };
const gone = ({ at }, f) => { let i = 0; while (i < at.length - 2 && f > at[i + 1][0]) i++; const [a, x] = at[i], [b, y] = at[i + 1]; return x + (y - x) * clamp((f - a) / (b - a)); };
const kept = ({ at }, x) => { if (x >= at[0][1]) return 0; for (let i = 0; i < at.length - 1; i++) { const [a, p] = at[i], [b, q] = at[i + 1]; if (x > q) return a + (b - a) * (p - x) / (p - q); } return 1; };
const LOOP = 6500, VIEW = new THREE.Frustum(), VP = new THREE.Matrix4(), BOX = new THREE.Box3();
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

function boulder(seed, det) {
  const r = rng(seed), g = mergeVertices(new THREE.IcosahedronGeometry(1, det).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: 17 }, () => [new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize(), .58 + r() * .38]);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let R = 1.15; for (const [n, d] of cuts) { const c = v.dot(n); if (c > .05) R = -Math.log(exp(-R * 22) + exp(-d / c * 22)) / 22; }
    R += (n2(v.x * 5 + seed, v.y * 5 + v.z * 7) - .5) * .09 + (n2(v.x * 14 + v.z * 9, v.y * 14 + seed) - .5) * .035; p.setXYZ(i, v.x * R, v.y * R * .74, v.z * R); }
  g.computeVertexNormals(); return g;
}
function butte(seed) {
  const r = rng(seed), A = PHONE ? 110 : 200, prof = [[0, 1.75], [.10, 1.5], [.22, 1.28], [.33, 1.13], [.40, 1.06], [.41, 1.0], [.5, .985], [.6, .97], [.69, .965], [.70, .90], [.78, .89], [.87, .88], [.88, .85], [.95, .84], [.985, .82], [1, .74], [1.004, .4], [1.006, 0]];
  const pos = [], idx = [], ex = .6 + r() * .9, o = r() * 99;
  prof.forEach(([y, R], j) => { for (let i = 0; i < A; i++) { const a = i / A * PI * 2, cx = cos(a), sz = sin(a); const big = .72 + .5 * n2(cx * 1.5 + o + 5, sz * 1.5 + 5) + .16 * n2(cx * 5 + o + 9, sz * 5 + 9), cliff = y > .38 ? 1 : .35;
    const fl = (abs(n2(cx * 17 + o + 20, sz * 17 + 20) - .5) * .19 + abs(n2(cx * 41 + o + 60, sz * 41 + 60) - .5) * .07) * cliff + (y < .4 ? (n2(cx * 24 + o + 40, sz * 24 + y * 4 + 40) - .5) * .10 : 0); const q = R * big - fl * (R > .5 ? 1 : 0);
    pos.push(cx * q * ex, y * (1 + (R < .86 ? (n2(cx * 3 + o + 4, sz * 3 + 4) - .5) * .05 : 0)), sz * q); if (j < prof.length - 1) { const k = (i + 1) % A, b = j * A; idx.push(b + i, b + i + A, b + k, b + k, b + i + A, b + k + A); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function grass(seed) {
  const r = rng(seed), pos = [], col = [], nor = [];
  for (let b = 0; b < 34; b++) { const a = r() * PI * 2, rad = r() ** .7 * .16, h = .28 + r() * .42, lean = .10 + r() * .34, w = .007 + r() * .007, x = cos(a) * rad, z = sin(a) * rad, px = -sin(a), pz = cos(a), t = .7 + r() * .5;
    const pt = q => [x + cos(a) * lean * q * q, h * q * (1 - .25 * q * lean), z + sin(a) * lean * q * q]; const sh = [[.085, .062, .030], [.30, .225, .115], [.50, .395, .215]];
    for (let s = 0; s < 2; s++) { const p0 = pt(s / 2), p1 = pt((s + 1) / 2), w0 = w * (1 - s * .35), w1 = s ? 0 : w * .65; const q = [[p0, -w0, s], [p0, w0, s], [p1, w1, s + 1], [p0, -w0, s], [p1, w1, s + 1], [p1, -w1, s + 1]];
      for (const [p, k, c] of s ? q.slice(0, 3) : q) { pos.push(p[0] + px * k, p[1], p[2] + pz * k); col.push(...sh[c].map(v => v * t)); nor.push(cos(a) * .45, .85, sin(a) * .45); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
function sage(seed) {                            // woody scrub with small grey-green leaves
  const r = rng(seed), pos = [], col = [], nor = [], tri = (a, b, c, n, k) => { for (const p of [a, b, c]) { pos.push(...p); nor.push(...n); col.push(...k); } };
  for (let s = 0; s < 26; s++) { const a = r() * PI * 2, e = .25 + r() * 1.15, L = .45 + r() * .5, d = [cos(a) * cos(e), sin(e), sin(a) * cos(e)], w = .012, px = -sin(a) * w, pz = cos(a) * w, tip = d.map(v => v * L);
    tri([px, 0, pz], [-px, 0, -pz], tip, [d[0], .6, d[2]], [.12, .085, .06]); tri([0, w, 0], [0, -w, 0], tip, [d[0], .6, d[2]], [.10, .07, .05]);
    for (let l = 0; l < 22; l++) { const q = .38 + r() * .66, c = tip.map(v => v * q + (r() - .5) * .16), u = [r() - .5, r() - .2, r() - .5], v = [r() - .5, r() - .5, r() - .5], z = .042 + r() * .04, nl = hypot(...c), t = (.5 + .6 * q) * (.75 + r() * .5);
      const n = [c[0] / nl, c[1] / nl * .8 + .5, c[2] / nl], k = [.215 * t, .225 * t, .135 * t]; tri(c.map((o, i) => o - u[i] * z), c.map((o, i) => o + u[i] * z), c.map((o, i) => o + v[i] * z * 2), n, k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
export class World {
  constructor(scene) {
    this.scene = scene; const gt = groundTexture(), rt = rockTexture();
    this.ground = patch(new THREE.MeshStandardMaterial({ roughness: .95 }), {
      key: 'ground', uniforms: { tG: { value: gt }, tR: { value: rt } }, vHead: 'attribute vec4 aB; varying vec4 vB; varying vec3 vW; varying vec3 vGN;', v: { fog_vertex: '@\n vB = aB; vW = (modelMatrix*vec4(position,1.)).xyz; vW.x += uScroll; vGN = normal;' },
      fHead: PATH_GLSL + 'varying vec4 vB; varying vec3 vW; varying vec3 vGN; vec3 gN; float gR, gW = 0.;',
      f: { opaque_fragment: `
        // water seen from low down mirrors the far bank first and only then the sky; ripples tear the line between them
        if (gW > .01) { float gz = normalize(-vFogP).y, bank = smoothstep(.20,.10, gz + (tn(vW.xz*vec2(.5,2.3)+uTime*.12)-.47)*.30 + smoothstep(1.6,-1.2,vW.z)*-.05 + .02); outgoingLight = mix(outgoingLight, outgoingLight*vec3(.42,.38,.33), bank*gW*.8) * mix(1., .68, gW); }
        @`, map_fragment: `
        float dist = length(vFogP); vec2 p = vW.xz; float big = tn(p*.021), md = tm(p*.13), lane = 1.-smoothstep(3.2,7.5,abs(p.y)+(md-.45)*5.);
        vec4 a = texture2D(tG, p/3.1), b = texture2D(tG, p.yx/11.7+.3), c = texture2D(tG, p.yx/41.+.17), e = texture2D(tR, p/4.3);
        float peb = smoothstep(.2,.5,a.a)*smoothstep(90.,25.,dist)*mix(1.,.55,lane);
        vec3 red = vec3(.335,.170,.088), tan_ = vec3(.44,.285,.17), pale = vec3(.53,.40,.27);
        vec3 col = mix(red, tan_, smoothstep(.28,.62,big)); col = mix(col, pale, lane*.42 + smoothstep(.52,.75,md)*.25);
        col *= .34 + .74*mix(a.b, b.b, .45) + .44*c.b; float slope = 1.-smoothstep(.80,.96,normalize(vGN).y);
        vec3 rk = mix(vec3(.26,.135,.08), vec3(.40,.24,.145), e.a)*(.55+.8*e.b); col = mix(col, rk, slope*.85);
        col = mix(col, mix(vec3(.17,.115,.085), vec3(.46,.37,.29), fract(a.a*7.3))*(.6+.7*a.b), peb*.7);
        col = mix(col, col*vec3(.80,.86,.70), smoothstep(.5,.7,tn(p*.05+3.3))*.35*smoothstep(12.,60.,abs(p.y)));
        { float sh = smoothstep(-.55,-1.30,vW.y)*step(p.y,-9.)*step(-250.,p.y); col *= mix(1.,.50,sh); }
        float soft = 1., snw = 0., f1 = tn(p*.8), f2 = tm(p*2.6);
        // other landscapes, blended with ragged edges: x steppe, y forest, z mountain, w snow
        if (dot(vB, vec4(1.)) > .004) { vec4 B = clamp((vB + (vec4(md, big, tn(p*.31), tm(p*.09)) - .47)*1.5*vB*(1.-vB)*2. - .5)*1.7 + .5, 0., 1.); B *= step(.004, vB); float dz = clamp(1.-dot(B,vec4(1.)), 0., 1.); { float t = dz+dot(B,vec4(1.)); B /= t; dz /= t; }
        float gr = .32 + .80*mix(a.b,b.b,.5) + .40*c.b;
        float rkb = tm(vec2(p.x*.16+p.y*.05, vW.y*.55+p.x*.03)); vec3 grey = mix(vec3(.085,.083,.082), vec3(.235,.225,.21), mix(tn(p*.23), rkb, .6)*1.5-.25)*(.62+.35*e.b+.5*tn(p*.9));
        vec3 st = mix(vec3(.20,.175,.072), vec3(.335,.29,.135), f1*.8+big*.5-.1); st = mix(st, vec3(.13,.145,.05), smoothstep(.5,.68,md)*.55); st = mix(st, vec3(.29,.205,.125), lane*.85)*gr;
        vec3 fo = mix(vec3(.075,.058,.032), vec3(.145,.105,.055), f2); fo = mix(fo, vec3(.062,.088,.026), smoothstep(.40,.60,f1*.6+md*.5)*.85); fo = mix(fo, vec3(.155,.110,.072), lane*.9)*gr;
        vec3 mo = mix(vec3(.20,.19,.18), vec3(.31,.295,.275), b.b); mo = mix(mo, vec3(.145,.16,.07), smoothstep(.46,.62,md)*.6*(1.-lane)); mo = mix(mo*gr, grey, slope*.9);
        vec3 sn = mix(vec3(.45,.515,.61), vec3(.60,.635,.69), f1); sn = mix(sn, vec3(.40,.42,.455), lane*.42*f2*2.) *(.88+.16*a.b); sn = mix(sn, grey, smoothstep(.35,.9,slope)*.8);
        st = mix(st, grey, slope*.6); fo = mix(fo, grey*.8, slope*.5);
        float shr = smoothstep(-.55,-1.30,vW.y)*step(p.y,-9.)*step(-250.,p.y); st *= mix(1.,.45,shr); fo *= mix(1.,.45,shr); mo *= mix(1.,.45,shr); col = col*dz + st*B.x + fo*B.y + mo*B.z + sn*B.w; soft = 1.-B.w*.72; snw = B.w; }
        vec2 g = (a.xy*2.-1.)*.62*smoothstep(140.,20.,dist) + (b.yx*2.-1.)*mix(.75,.45,lane) + (c.yx*2.-1.)*mix(.95,.25,lane) + (e.xy*2.-1.)*slope*.6;
        gR = mix(.97,.88,peb); g *= soft; gN = normalize(normalize(vGN) - vec3(g.x,0.,g.y)); gR = mix(gR, .82, snw);
        // puddles, mud and ice on the track
        if (abs(p.y) < 6.) { float rx = vW.x-uScroll, ed = (tm(p*.55)-.47)*1.15 + (tn(p*1.9)-.47)*.35, wa=0., mu=0., ic=0., rim=0.;
          for (int i=0;i<7;i++) { vec4 q = uPat[i]; if (q.w < .5) continue; float k = length(vec2((rx-q.x)/q.y, p.y/q.z)) + ed, m = 1.-smoothstep(.90,.955,k); rim = max(rim, 1.-smoothstep(.92,1.42,k)); if (q.w < 1.5) wa = max(wa,m); else if (q.w < 2.5) mu = max(mu, 1.-smoothstep(.80,1.05,k)); else ic = max(ic,m); }
          col *= mix(1., .50, rim*(1.-ic)*(1.-snw*.6)); gR = mix(gR, .55, rim*(1.-ic));
          vec2 rp = vec2(0.); for (int i=0;i<10;i++) { vec4 q = uRip[i]; if (q.w <= 0.) continue; vec2 d = vec2(rx,p.y)-q.xy; float l = length(d)+.001, u = l-q.z*3.4; rp += d/l*sin(u*13.)*exp(-abs(u)*2.2)*exp(-q.z*1.7)*q.w; }
          vec3 mc = mix(vec3(.050,.032,.019), vec3(.115,.074,.045), tn(p*2.3))*(.55+.75*b.b); col = mix(col, mc, mu); gR = mix(gR, .34+.42*tm(p*1.4), mu); vec2 ml = (e.xy*2.-1.)*.55+(a.xy*2.-1.)*.5; gN = normalize(mix(gN, vec3(-ml.x-rp.x*.5,1.,-ml.y-rp.y*.5), mu));
          vec2 br = vec2(tn(p*2.2+uTime*.35)-.47, tm(p*2.2-uTime*.3)-.47)*.035; col = mix(col, col*vec3(.30,.31,.30)+vec3(.006,.009,.010), wa); gR = mix(gR, .035, wa); gW = wa; gN = normalize(mix(gN, vec3(br.x-rp.x*.42,1.,br.y-rp.y*.42), wa));
          float ck = smoothstep(.055,.0,abs(tn(p*.9)-.47))*.8 + smoothstep(.03,.0,abs(tm(p*1.7)-.47))*.5; vec3 icol = mix(vec3(.20,.33,.42), vec3(.42,.56,.64), tm(p*.7)); icol = mix(icol, vec3(.80,.87,.92), clamp(ck,0.,1.)); col = mix(col, icol, ic*.92); gR = mix(gR, .07+ck*.3, ic); gN = normalize(mix(gN, vec3((f2-.47)*.05,1.,(f1-.47)*.05), ic)); }
        diffuseColor.rgb = col;`,
        roughnessmap_fragment: 'float roughnessFactor = gR;', normal_fragment_maps: 'normal = normalize(mat3(viewMatrix)*gN);' } });
    this.rock = patch(new THREE.MeshStandardMaterial({ roughness: .9 }), {
      key: 'rock', uniforms: { tR: { value: rt } }, vHead: 'varying vec3 vO, vON, vTint, vBi; varying mat3 vRot;',
      v: { fog_vertex: `@\n vO = position; vON = normal; vTint = vec3(1.); vBi = vec3(0.); 
#ifdef USE_INSTANCING_COLOR
 vBi = instanceColor;
#endif
 mat3 rkm = mat3(1.); float sc = 1.;
        #ifdef USE_INSTANCING
          rkm = mat3(instanceMatrix); sc = length(rkm[0]); rkm[0]/=length(rkm[0]); rkm[1]/=length(rkm[1]); rkm[2]/=length(rkm[2]); vTint = vec3(fract(instanceMatrix[3].z*7.13), fract(instanceMatrix[3].z*3.7), sc);
        #endif
        vO *= sc; vRot = normalMatrix*rkm;` },
      fHead: `varying vec3 vO, vON, vTint, vBi; varying mat3 vRot; vec3 gN;`,
      f: { map_fragment: `vec3 w = pow(abs(normalize(vON)), vec3(4.)); w /= w.x+w.y+w.z; float s = .95; vec4 a=texture2D(tR,vO.zy*s), b=texture2D(tR,vO.xz*s+.3), c=texture2D(tR,vO.xy*s+.6), a2=texture2D(tR,vO.zy*2.3), b2=texture2D(tR,vO.xz*2.3), c2=texture2D(tR,vO.xy*2.3);
        vec4 t = a*w.x+b*w.y+c*w.z, t2 = a2*w.x+b2*w.y+c2*w.z; vec3 g = vec3(0,a.y,a.x)*w.x+vec3(b.x,0,b.y)*w.y+vec3(c.xy,0)*w.z; vec3 g2 = vec3(0,a2.y,a2.x)*w.x+vec3(b2.x,0,b2.y)*w.y+vec3(c2.xy,0)*w.z;
        g = g*2.-vec3(w.y+w.z,w.x+w.z,w.x+w.y); g2 = g2*2.-vec3(w.y+w.z,w.x+w.z,w.x+w.y); gN = normalize(normalize(vON)-g*.95-g2*.7);
        vec3 col = mix(vec3(.24,.125,.075), vec3(.42,.27,.17), t.a*.7+vTint.x*.4); col = mix(col, vec3(.16,.105,.08), smoothstep(.5,.75,tn((vO.xz+vO.y)*1.7+vTint.y*20.))*.6); col *= .5+.75*t.b+.3*t2.b;
        col = mix(col, vec3(.42,.29,.19), smoothstep(.35,.9,normalize(vON).y)*.4); { float l = dot(col, vec3(.4,.4,.2)); vec3 gy = l*vec3(1.02,1.,.96); gy = mix(gy, vec3(.055,.08,.022), vBi.g*smoothstep(.15,.8,normalize(vON).y+(t.a-.5))*.85); col = mix(col, gy, vBi.b); col = mix(col, vec3(.68,.74,.82), vBi.r*smoothstep(.25,.7,normalize(vON).y+(t.a-.5)*.5)); } diffuseColor.rgb = col;`,
        color_fragment: '', normal_fragment_maps: 'normal = normalize(vRot*gN);' } });
    this.butteM = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
      key: 'butte', vHead: 'varying vec3 vO; varying float vSeed;', v: { fog_vertex: '@\n vO = position; vSeed = instanceMatrix[3].z;' }, fHead: 'varying vec3 vO; varying float vSeed;',
      f: { map_fragment: `float n = tn(vec2(vO.x+vO.z, vO.y*.6+vO.x*.3)*7.+vSeed), y = vO.y + (n-.45)*.05; float band = tm(vec2(y*26., vSeed*.37)), b2 = vn(vec3(y*46., vSeed, 5.));
        vec3 col = mix(vec3(.30,.125,.065), vec3(.47,.26,.155), band*1.5-.2); col = mix(col, vec3(.56,.41,.28), smoothstep(.62,.72,band)*.6); col *= .72+.4*b2;
        float cl = smoothstep(.38,.42,vO.y); float an = atan(vO.z,vO.x); col *= mix(1., .62+.55*vn(vec3(an*42., vO.y*3., vSeed)), cl); vec3 tal = vec3(.37,.205,.12)*(.6+.75*tn(vec2(vO.x+vO.z,vO.y)*28.)); col = mix(tal, col, cl); diffuseColor.rgb = col;` } });
    const grassM = plantMaterial('plantA', '.055*position.y*(1.+position.y)', '1.'), treeM = plantMaterial('plantB', '.0016*position.y*position.y');
    // far plain, under everything, out to the horizon
    const far = this.far = new THREE.Mesh(new THREE.CircleGeometry(9000, 64).rotateX(-PI / 2), this.ground); far.position.y = -3.2; far.renderOrder = 1.5; /* ground is drawn after what stands on it, sky last: hidden pixels cost nothing */ far.geometry.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(far.geometry.attributes.position.count * 4), 4)); scene.add(far);
    // tiles
    const zs = []; for (let i = -46; i <= 40; i++) { const t = i / 46; zs.push(Math.sign(t) * (abs(t) * 26 + abs(t) ** 3.2 * 440)); } this.zs = zs; this.nx = 60;
    this.geos = { r: [0, 1, 2, 3, 4].map(i => boulder(11 + i * 7, 6)), p: [0, 1, 2].map(i => boulder(80 + i * 7, 2)), g: [grass(3), grass(8), grass(21)], s: [sage(4), sage(17)], f: [fern(5), fern(12)], w: [flower(4, [.85, .52, .03]), flower(9, [.34, .12, .62]), flower(15, [.80, .10, .06]), flower(22, [.82, .78, .70])], c: [3, 14, 27].map(s => conifer(s, PHONE ? 1 : 0)), b: [6, 31].map(s => broadleaf(s, PHONE ? 1 : 0)) };
    const lodC = [3, 14, 27].map(s => conifer(s, 2)), lodB = [6, 31].map(s => broadleaf(s, 2)); this.lod = new Map([...this.geos.r.map((g, i) => [g, boulder(11 + i * 7, 2)]), ...this.geos.c.map((g, i) => [g, lodC[i]]), ...this.geos.b.map((g, i) => [g, lodB[i]])]);
    this.tiles = Array.from({ length: COUNT }, (_, i) => {
      const nx = this.nx + 1, nz = zs.length, g = new THREE.BufferGeometry(), idx = []; g.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(nx * nz * 4), 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nx * nz * 3), 3));
      for (let a = 0; a < nx - 1; a++) for (let b = 0; b < nz - 1; b++) { const k = a * nz + b; idx.push(k, k + 1, k + nz, k + 1, k + nz + 1, k + nz); } g.setIndex(idx);
      const grp = new THREE.Group(), m = new THREE.Mesh(g, this.ground); m.receiveShadow = true; m.renderOrder = 1; m.frustumCulled = false; grp.add(m); scene.add(grp);
      const inst = (geo, mat, n, cast) => geo.map(q => { const im = new THREE.InstancedMesh(q, mat, n); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; grp.add(im); return im; });
      const kth = this.kth = (this.kth ?? -1) + 1;      // phones draw fewer shapes per tile, but more of each
      return { grp, g, rocks: inst(PHONE ? this.geos.r.filter((_, q) => (q + kth) % 5 < 2) : this.geos.r, this.rock, PHONE ? 20 : 8, true), pebbles: inst(this.geos.p, this.rock, PHONE ? 36 : 64, true), grass: inst(this.geos.g, grassM, PHONE ? 460 : 620, true), fore: inst(this.geos.g, grassM, PHONE ? 270 : 150, false), sage: inst(this.geos.s, grassM, 46, true), fern: inst(this.geos.f, grassM, 90, true), flower: inst(PHONE ? this.geos.w.filter((_, q) => q % 2 === kth % 2) : this.geos.w, grassM, PHONE ? 150 : 90, false), con: inst(this.geos.c, treeM, 34, true), bro: inst(this.geos.b, treeM, 20, true), i: null };
    });
    // buttes, very far, with correct parallax
    const r = rng(5); this.buttes = [1, 2, 3, 4].map(k => { const m = new THREE.InstancedMesh(butte(k * 13), this.butteM, 10); m.frustumCulled = false; scene.add(m); return m; });
    this.bd = Array.from({ length: 40 }, (_, i) => { const front = i % 8 === 7, z = front ? 500 + r() * 900 : -(330 + r() ** 1.4 * 1900), h = (55 + r() * 85) * (.75 + abs(z) / 1300); const w = h * (.55 + r() * 1.5), clear = w * 3.3 + 170; return { x: (i + r() * .8) / 40 * LOOP, z: Math.sign(z) * max(abs(z), clear), h, w, a: r() * 6 }; });
    // peaks and wooded or grassy hills take over the skyline outside the desert
    const pm = peakMaterial(); this.peaks = [1, 2, 3, 4].map(k => { const m = new THREE.InstancedMesh(peak(k), pm, 10); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(30), 3); m.frustumCulled = false; scene.add(m); return m; });
    this._snow();
    this.back = true; this.update(0, true);
  }
  _snow() {                                      // falling snow, wrapped in a box around the action
    const N = 2600, p = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) p[i] = Math.random(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 0 }, o: { value: 0 }, uTime: U.uTime, L: { value: this.flakeColor = new THREE.Color(1, 1, 1) } }, vertexShader: `uniform float k, o, uTime; varying float vA; void main(){ vec3 q = position*vec3(80.,30.,76.); float s = fract(position.x*91.7); q.x = mod(q.x - o - uTime*(2.2+s*2.) + sin(uTime*1.3+s*40.)*.6, 80.) - 26.; q.y = mod(q.y - uTime*(1.6+s*1.5), 30.) - .5; q.z -= 28.; vec4 v = viewMatrix*vec4(q,1.); gl_Position = projectionMatrix*v; gl_PointSize = clamp((26.+s*26.)*projectionMatrix[1][1]/-v.z*1.35, 1.5, 11.); vA = step(fract(s*7.3), k)*smoothstep(1.5,6.,-v.z); }`,
      fragmentShader: `uniform vec3 L; varying float vA; void main(){ float d = length(gl_PointCoord-.5); gl_FragColor = vec4(L, vA*.85*smoothstep(.5,.12,d)); if (gl_FragColor.a < .01) discard; }` });
    this.flakes = new THREE.Points(g, m); this.flakes.frustumCulled = false; this.flakes.renderOrder = 6; this.scene.add(this.flakes);
  }
  refill() { for (const t of this.tiles) t.i = null; for (const b of this.bd) b.X = undefined; HX = NaN; }
  _fill(t, i) { t.i = i; for (const _ of this._steps(t, i)); t.job = null; }
  /** Builds one stretch of land in small steps, so it can be spread over many frames. */
  *_steps(t, i) {
    const x0 = i * LEN, zs = this.zs, nx = this.nx + 1, nz = zs.length, p = t.g.attributes.position, n = t.g.attributes.normal, r = rng(i * 7919 + 13), dx = LEN / this.nx;
    const H = new Float32Array((nx + 2) * nz); for (let a = -1; a <= nx; a++) { for (let b = 0; b < nz; b++) H[(a + 1) * nz + b] = height(x0 + a * dx, zs[b]); if (a % 6 === 5) yield; }
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const k = a * nz + b, u = min(nz - 1, b + 1), d = max(0, b - 1), gx = (H[(a + 2) * nz + b] - H[a * nz + b]) / (2 * dx), gz = (H[(a + 1) * nz + u] - H[(a + 1) * nz + d]) / (zs[u] - zs[d]), l = 1 / hypot(gx, 1, gz); p.setXYZ(k, a * dx, H[(a + 1) * nz + b], zs[b]); n.setXYZ(k, -gx * l, l, -gz * l); }
    p.needsUpdate = n.needsUpdate = true; yield;
    const W = [0, 0, 0, 0, 0], ab = t.g.attributes.aB; for (let a = 0; a < nx; a++) { weights(x0 + a * dx, W); for (let b = 0; b < nz; b++) ab.setXYZW(a * nz + b, W[1], W[2], W[3], W[4]); } ab.needsUpdate = true;
    // each candidate is kept or dropped by the landscape it lands in, so borders thin out naturally
    const put = (list, dens, f, far) => list.forEach(im => { let n = 0; for (let k = 0; k < im.instanceMatrix.count; k++) { const o = f(k); weights(x0 + o.x, W); if (dens && r() > dens(W, o)) continue; const gy = height(x0 + o.x, o.z); if (gy < WATER_Y + .25 && o.z < -9) continue; P.set(o.x, gy + (o.y || 0), o.z); Q.setFromEuler(E.set(o.rx || 0, o.r, o.rz || 0)); S.set(o.s * (o.sx || 1), o.s * (o.sy || 1), o.s); im.setMatrixAt(n, M.compose(P, Q, S)); const c = o.c ? o.c(W) : [ss(.35, .75, W[4] + (r() - .5) * .3), 0, 1]; im.instanceColor.setXYZ(n, c[0], c[1], c[2]); n++; } if (far) for (let k = 0; k < n; k++) { const a = im.instanceColor.array; a[k * 3] = Math.round(gone(far, k / (n * (PHONE ? far.phone : 1)))) + clamp(a[k * 3]) * .49; } im.userData.n = n; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; });
    const side = (a, b, pw, q = .7) => (r() < q ? -1 : 1) * (a + r() ** pw * (b - a));
    const stone = o => k => { k += o; const big = k < 2, md = k < 8; let z = big ? side(16, 90, 1.3) : md ? side(10, 50, 1.6) : side(2.6, 30, 1.8); const fore = z > 0 && md && !big; if (z > 0 && big) z = -z; if (fore) z = 6.5 + r() * 9; const s = big ? .8 + r() ** 2 * 3 : md ? (.22 + r() * .45) * (fore ? .55 : 1) : .05 + r() * .13; return { x: r() * LEN, z, s, y: -s * .18, r: r() * 7, rx: r() * .7, rz: r() * .7, sy: .7 + r() * .6, c: W => [ss(.3, .8, W[4]), W[2], 1 - W[0]] }; };
    put(t.rocks, W => mixOf(W, TUNE.rocks), stone(0)); yield; put(t.pebbles, null, stone(8)); yield;
    const green = [0, .35, .95, .55, .1];
    put(t.grass, W => mixOf(W, TUNE.grass), k => { const cl = floor(k / 6); const q = rng(i * 31 + cl * 77); const cx = q() * LEN, cz = (q() < .62 ? -1 : 1) * (3.4 + q() ** 1.9 * 62); let z = cz + (r() - .5) * 2.6; if (z > 0) z = 5.2 + (z * 1.7 % 15); if (abs(z) < 2.7) z = 2.7 * Math.sign(z || 1); return { x: cx + (r() - .5) * 3, z, s: .55 + r() ** 1.5 * 1.15, r: r() * 7, sy: (r() < .5 ? .8 : 1.2) * (1 + HW[1] * .35), c: W => [ss(.4, .8, W[4]), mixOf(W, green) * (.6 + r() * .5), .8 + r() * .35 - W[2] * .25] }; }, FAR.grass); yield;
    // a richer strip between the track and the camera, only ever drawn close by
    put(t.fore, W => .22 + mixOf(W, TUNE.grass) * .95, k => { const q = rng(i * 57 + floor(k / 5) * 41 + 9), cx = q() * LEN, cz = 6.4 + q() ** .85 * (PHONE ? 22 : 10.5); return { x: cx + (r() - .5) * 2.6, z: max(5.8, cz + (r() - .5) * 2.2), s: .42 + r() ** 1.5 * (.4 + min(cz, 18) * .04), r: r() * 7, sy: .8 + r() * .5, c: W => [ss(.4, .8, W[4]) * .6, mixOf(W, green) * (.5 + r() * .5), .75 + r() * .45 - W[2] * .2] }; }, FAR.fore); yield;
    put(t.sage, W => mixOf(W, TUNE.sage), k => { const z = -(10 + r() ** 1.5 * 72); return { x: r() * LEN, z, s: .75 + r() * 1.15, sy: .75 + r() * .4, r: r() * 7, y: -.05, c: W => [ss(.4, .8, W[4]), W[1] * .5 + W[2] * .9 + W[3] * .5, 1 - W[2] * .3] }; }, FAR.sage); yield;
    put(t.fern, W => W[2] * .95, k => ({ x: r() * LEN, z: r() < .8 ? -(6.5 + r() ** 1.5 * 42) : 7 + r() * 8, s: .7 + r() * .8, r: r() * 7 }), FAR.fern); yield;
    { let kind = 0; put(t.flower, W => mixOf(W, TUNE.flowers), k => { if (!k) kind++; const c = floor(k / 9), q = rng(i * 53 + c * 91 + kind * 7), bed = n2((x0 + q() * LEN) * .02 + kind * 9, kind * 3.3) > .42, X = q() * LEN, Z = (q() < .6 ? -1 : 1) * (4.4 + q() ** 1.6 * (q() < .5 ? 16 : 34)); let z = Z + (r() - .5) * 4.2; if (z > 0) z = 5 + (z * (PHONE ? 1.6 : 1) % (PHONE ? 23 : 13)); if (abs(z) < 3.8) z = -4.2; return { x: X + (r() - .5) * 6, z, s: bed ? .75 + r() * .6 : .001, r: r() * 7, y: -.02, c: () => [0, 0, .85 + r() * .4] }; }, FAR.flower); } yield;
    const tree = W => mixOf(W, TUNE.trees), con = W => mixOf(W, TUNE.conifer), spot = () => ({ x: r() * LEN, z: r() < .84 ? -(15 + r() ** 1.35 * 95) : 84 + r() * 60, r: r() * 7, y: -.1 });
    put(t.con, W => tree(W) * con(W), () => ({ ...spot(), s: .62 + r() * .6, c: W => [ss(.3, .75, W[4]), 0, .75 + r() * .45] }), FAR.tree); yield;
    put(t.bro, W => tree(W) * (1 - con(W)) * 1.7, () => ({ ...spot(), s: .8 + r() * .55, c: W => { const A = autumn(x0) * (1 - W[4]) * (r() < .85 ? .55 + r() * .45 : 0); return [ss(.3, .75, W[4]), A > .05 ? -A : W[2] * .3, .8 + r() * .5]; } }), FAR.tree);
    // no cacti here on purpose: in this game every cactus is an obstacle
  }
  update(d, force) {
    const simple = DEV.simple, few = simple ? .5 : 1; REACH.value = simple ? .65 : 1; this.busy = false; U.uScroll.value = d; const first = floor((d - BACK) / LEN);
    if (this.cam) { this.cam.updateMatrixWorld(); VIEW.setFromProjectionMatrix(VP.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)); }
    for (let k = 0; k < COUNT; k++) { const i = first + k, t = this.tiles[((i % COUNT) + COUNT) % COUNT]; if (t.i !== i) { if (force || t.i === null || x0(i, d) < 420) this._fill(t, i); else { t.i = i; t.job = this._steps(t, i); } } if (t.job && !this.busy) { this.busy = true; if (t.job.next().done) t.job = null; } const x = t.grp.position.x = i * LEN - d;
      // level of detail by tile distance; only tiles under the shadow camera cast
      // hidden only when no part of it, hills and tree tops included, is on screen
      BOX.min.set(x - 25, -12, -480); BOX.max.set(x + LEN + 25, 70, this.zs.at(-1)); t.grp.visible = !t.job && (this.back || VIEW.intersectsBox(BOX)); const near = x < 85 && x + LEN > -45, show = (im, far) => { im.count = Math.ceil(im.userData.n * (PHONE ? far.phone : 1) * kept(far, x / REACH.value) * few); im.visible = im.count > 0; };
      t.grass.forEach((im, q) => { show(im, FAR.grass); im.castShadow = near && q === 0 && !PHONE; }); for (const im of t.pebbles) { im.count = im.userData.n; im.visible = x < (simple ? 40 : 100); im.castShadow = false; }
      for (const im of t.fore) show(im, FAR.fore);
      for (const im of t.sage) { show(im, FAR.sage); im.castShadow = near && !PHONE; } for (const im of t.rocks) { im.userData.g ||= im.geometry; im.geometry = x < 90 && !PHONE ? im.userData.g : this.lod.get(im.userData.g); im.count = im.userData.n; im.castShadow = near && !simple; }
      for (const im of t.fern) { show(im, FAR.fern); im.castShadow = near && !PHONE; } for (const im of t.flower) show(im, FAR.flower); for (const im of [...t.con, ...t.bro]) { im.userData.g ||= im.geometry; im.geometry = PHONE ? (simple ? this.lod.get(im.userData.g) : im.userData.g) : x < DEV.near ? im.userData.g : this.lod.get(im.userData.g); show(im, FAR.tree); im.castShadow = near && !simple; } }
const W = this.w = weights(d + 12, this.w), fa = this.far.geometry.attributes.aB; if (abs(W[0] - (this.fw ?? 9)) + abs(W[4] - (this.fs ?? 9)) + abs(W[2] - (this.ff ?? 9)) > .01) { this.fw = W[0]; this.fs = W[4]; this.ff = W[2]; for (let i = 0; i < fa.count; i++) fa.setXYZW(i, W[1], W[2], W[3], W[4]); fa.needsUpdate = true; }
    // every landmark belongs to the landscape at its own place on the road
    const V = this.v ||= [0, 0, 0, 0, 0];
    for (const b of [...this.buttes, ...this.peaks]) b.count = 0;      // only landmarks that exist here are drawn
    this.bd.forEach((b, i) => { const deep = abs(b.z), back = deep * .85 + 900, x = (((b.x - d + back) % LOOP) + LOOP) % LOOP - back, X = Math.max(0, d + x - (this.tall ? deep * .8 : 0)), rise = 1 - ss(LOOP - back - 700, LOOP - back, x);   // left only once fully out of sight; a landmark shows the land you are in when you pass it, not one still to come
      if (b.X === undefined || abs(b.X - X) > 1) { b.X = X; b.k = weights(X, V).slice(); } const w = b.k, des = w[0] > .5;
      Q.setFromEuler(E.set(0, b.a, 0)); P.set(x, -6, b.z); S.set(b.w, b.h * rise + .01, b.w); if (des) { const m = this.buttes[i % 4]; m.setMatrixAt(m.count++, M.compose(P, Q, S)); return; }
      const h = b.h * (w[1] * .55 + w[2] * .85 + w[3] * 1.75 + w[4] * 1.35), rad = min(h * (2.2 - w[3] * .7 - w[4] * .5) + 60, (abs(b.z) - 130)); P.y = -9; S.set(rad, h * rise + .01, rad); const pk = this.peaks[i % 4], n = pk.count++; pk.setMatrixAt(n, M.compose(P, Q, S)); pk.instanceColor.setXYZ(n, w[4] + w[3] * .45, w[2] + w[3] * .7 + w[4] * .55, w[1]); });
    for (const b of [...this.buttes, ...this.peaks]) b.instanceMatrix.needsUpdate = true; this.peaks.forEach(b => b.instanceColor.needsUpdate = true);
    const f = this.flakes; f.visible = W[4] > .03; f.material.uniforms.k.value = W[4]; f.material.uniforms.o.value = d % 80;
  }
}
