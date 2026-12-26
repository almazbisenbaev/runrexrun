import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REX } from './rex.js';
import { decode, patch, clamp, lerp, ss, damp, sin, cos, PI, abs, max, min, hypot, atan2, sqrt } from './common.js';
import { scaleTexture } from './textures.js';

const TAU = PI * 2;

// Hide shading: everything is looked up in bind-pose space so it sticks to the skin.
export function hideMaterial(scaleTex, o) {
  return patch(new THREE.MeshPhysicalMaterial({ roughness: .8, metalness: 0, ...o.mat }), {
    key: o.key, uniforms: { tScale: { value: scaleTex } },
    vHead: 'attribute vec4 aData; varying vec4 vD; varying vec3 vR, vRN; varying mat3 vRot;',
    v: { fog_vertex: `@
      vD = aData; vR = position; vRN = normal;
      #ifdef USE_SKINNING
        vRot = normalMatrix * mat3(skinMatrix);
      #else
        vRot = normalMatrix;
      #endif` },
    fHead: `uniform float uMud, uWet; varying vec4 vD; varying vec3 vR, vRN; varying mat3 vRot; float gRough; vec3 gN;
      vec4 triP(vec3 P, out vec3 grad){ vec3 w = pow(abs(normalize(vRN)), vec3(4.0)); w /= w.x+w.y+w.z; vec4 a = texture2D(tScale, P.zy), b = texture2D(tScale, P.xz+.31), c = texture2D(tScale, P.xy+.67); vec2 ga=a.xy*2.-1., gb=b.xy*2.-1., gc=c.xy*2.-1.; grad = vec3(0,ga.y,ga.x)*w.x + vec3(gb.x,0,gb.y)*w.y + vec3(gc.x,gc.y,0)*w.z; return a*w.x+b*w.y+c*w.z; }
      vec4 tri(float s, out vec3 grad){ vec3 w = pow(abs(normalize(vRN)), vec3(4.0)); w /= w.x+w.y+w.z;
        vec4 a = texture2D(tScale, vR.zy*s), b = texture2D(tScale, vR.xz*s+.31), c = texture2D(tScale, vR.xy*s+.67);
        vec2 ga=a.xy*2.-1., gb=b.xy*2.-1., gc=c.xy*2.-1.;
        grad = vec3(0,ga.y,ga.x)*w.x + vec3(gb.x,0,gb.y)*w.y + vec3(gc.x,gc.y,0)*w.z; return a*w.x+b*w.y+c*w.z; }`,
    f: {
      map_fragment: `vec3 g1, g2; ${o.color}
        gN = normalize(vRN - (g1*k1 + g2*k2)); diffuseColor.rgb = col;`,
      roughnessmap_fragment: 'float roughnessFactor = gRough;',
      normal_fragment_maps: 'normal = normalize(vRot * gN) * (gl_FrontFacing ? 1.0 : -1.0);',
      aomap_fragment: `float ao = vD.x; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao*ao; reflectedLight.directDiffuse *= mix(.55, 1.0, smoothstep(.0,.55,ao));`,
    },
  });
}
const REX_COLOR = `
  float X = vR.x, Y = vR.y, headM = smoothstep(3.3, 3.75, X), legM = (1.0-smoothstep(1.9, 2.7, Y)) * step(-1.4,X) * step(X,1.6);
  // fine pebbled scales, plus the same relief stretched into long vertical wrinkles
  vec4 s1 = triP(vR*2.9, g1), s2 = triP(vR*1.15, g2); float k1 = .36, k2 = mix(.16,.34,max(headM,legM*.8));
  // loose hide: long creases that hang down the flanks and wrap the limbs
  vec2 wq = legM > .5 ? vec2(Y*1.15 + X*.35, X*.30 + vR.z*.3) : vec2(X - Y*.22, Y*.24 + vR.z*.3); float wj = tn(wq*vec2(1.6,2.4)+2.)*1.5; vec2 wp = wq*vec2(5.2,1.5) + vec2(wj,0.); float w0 = tm(wp), wx = tm(wp+vec2(.10,0.)) - w0, fold = abs(w0-.47), fx = abs(w0+wx-.47) - fold;
  float wk = (1.-headM*.75)*smoothstep(.15,.45,abs(vRN.z)+abs(vRN.y)*.3); g1 -= (legM > .5 ? vec3(0.,1.,0.) : vec3(1.,0.,0.))*fx*12.*wk; float crease = 1.-smoothstep(.0,.05,fold);
  vec2 q = vec2(X + vR.z*.62, Y - vR.z*.35); float n1 = tn(q*1.3), n2 = tm(q*3.7+4.), n3 = tn(q*11.);
  // height within the body, 0 belly .. 1 spine
  float mid = 3.0 + .16*smoothstep(-1.8,-.3,X) + .22*smoothstep(.6,2.,X) + 1.05*smoothstep(2.1,3.5,X), hh = mix(.36,.98,smoothstep(-3.6,-.2,X)) - .42*smoothstep(2.1,3.6,X);
  float up = clamp((Y-mid)/hh*.5 + .5 + (n1-.47)*.42 + (n2-.47)*.16, 0., 1.);
  up = max(up, smoothstep(.70,.92,abs(vR.z))*(1.-smoothstep(.7,1.3,X))*(.52+(n1-.47)*.8)); up = mix(up, .60 + (n1-.47)*.8 - .30*smoothstep(-.05,-.5,(X-(.1+(Y-1.)*.25))), legM*.9);
  vec3 back = vec3(.074,.063,.070), flank = vec3(.150,.122,.108), belly = vec3(.330,.262,.180);
  vec3 col = mix(belly, flank, smoothstep(.10,.50,up)); col = mix(col, back, smoothstep(.52,.90,up));
  // ragged darker streaks running down from the spine, and a faint violet bloom between them
  float bar = tn(vec2(X*2.3 + (n1-.5)*1.1, Y*.42 + 3.)); col = mix(col, vec3(.040,.034,.039), smoothstep(.50,.66,bar)*smoothstep(.30,.72,up)*.70*(1.-headM*.6));
  col = mix(col, vec3(.155,.105,.112), smoothstep(.53,.68,n1)*smoothstep(.3,.6,up)*.40);
  col = mix(col, vec3(.165,.138,.112)*(.8+.4*n1), headM*.62); col = mix(col, vec3(.085,.070,.066), headM*smoothstep(4.76,5.02,Y+(n2-.5)*.2 + max(0.,X-4.)*.12)*.75); col = mix(col, belly*.82, headM*smoothstep(4.12,3.80,Y)*.55);
  col = mix(col, vec3(.080,.066,.062), legM*smoothstep(1.1,.2,Y)*.6);
  col *= .66 + .70*n2; col *= mix(.74, 1.16, s1.z) * mix(.88,1.10,s1.w) * mix(.82,1.10,s2.z) * (1.-crease*.13*wk);
  col = mix(col, vec3(.30,.25,.19), smoothstep(.58,.74,n3)*.13);
  float dust = smoothstep(1.3,.0,Y)*.42; col = mix(col, vec3(.30,.215,.145), dust*(.35+.8*n2));
  gRough = mix(.84,.58,s1.z) - headM*.05;
  // mud climbs the legs and spatters the belly; water darkens and shines
  if (uMud + uWet > .004) { float low = Y + (n1-.47)*1.5 + (n2-.47)*.7, md = uMud*(1.-smoothstep(.55+uMud*.5, 1.0+uMud*.9, low)); md = max(md, uMud*smoothstep(.60,.68,n2+.12*n3)*(1.-smoothstep(1.6,3.0,Y))); float wt = uWet*(1.-smoothstep(1.2,2.4,low));
    col *= 1.-wt*.42; gRough = mix(gRough, .30, wt); col = mix(col, vec3(.052,.033,.020)*(.6+.8*n3), md); gRough = mix(gRough, .38, md); k1 *= 1.-md*.6; k2 *= 1.-md*.5; }
  float mouth = smoothstep(.35,.65,vD.y);
  vec3 flesh = mix(vec3(.215,.078,.070), vec3(.31,.150,.130), n2) * (.7+.5*n3); flesh = mix(flesh, vec3(.05,.014,.014), smoothstep(3.98,3.72,X));
  col = mix(col, flesh, mouth); gRough = mix(gRough, .55, mouth); k1 *= 1.-mouth*.85; k2 *= 1.-mouth*.8;
  float eyeR = length(vR.xy - vec2(4.02,4.80)); col = mix(col, vec3(.030,.024,.022), (1.-smoothstep(.07,.12,eyeR))*headM*.6*step(.25,abs(vR.z)));
  col *= mix(.42,1.,smoothstep(0.,.65,vD.x));`;

function fang(len, r, curve, seg = 7) {          // curved cone along -y, bending toward -x
  const g = new THREE.ConeGeometry(r, len, seg, 5); g.rotateX(PI); g.translate(0, -len / 2, 0); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = -p.getY(i) / len; p.setX(i, p.getX(i) * 1.25 - curve * t * t); } g.computeVertexNormals(); return g;
}

const flip = g => { const i = g.index.array; for (let q = 0; q < i.length; q += 3) { const t = i[q]; i[q] = i[q + 1]; i[q + 1] = t; } return g; };

export class Dino {
  constructor() {
    this.root = new THREE.Group(); this.tumble = new THREE.Group(); this.root.add(this.tumble);
    const tex = scaleTexture(), geo = decode(REX);
    this.bones = {}; const list = REX.bones.map(([n, p, x, y, z]) => { const b = new THREE.Bone(); b.name = n; b.bind = new THREE.Vector3(x, y, z); if (p) { const q = this.bones[p]; b.position.copy(b.bind).sub(q.bind); q.add(b); } else b.position.copy(b.bind); this.bones[n] = b; return b; });
    this.mat = hideMaterial(tex, { key: 'rex', color: REX_COLOR, mat: { sheen: .25, sheenRoughness: .6, sheenColor: new THREE.Color(.5, .38, .25) } }); this.mat.userData.tex = tex;
    const m = this.mesh = new THREE.SkinnedMesh(geo, this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    m.add(this.bones.pelvis); this.tumble.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(list));
    this._details();
    this.phase = 0; this.air = 0; this.duck = 0; this.run = 0; this.roar = 0; this.t = 0; this.squash = 0; this.squashV = 0; this.lag = 0; this.blink = 2; this.open = .1;
    this.legs = ['R', 'L'].map((s, i) => { const B = this.bones, h = B['thigh' + s].bind, k = B['shin' + s].bind, a = B['meta' + s].bind, f = B['foot' + s].bind;
      return { s, off: i * .5, z: f.z, hip: h, L1: hypot(k.x - h.x, k.y - h.y), L2: hypot(a.x - k.x, a.y - k.y), L3: hypot(f.x - a.x, f.y - a.y),
        a1: atan2(k.y - h.y, k.x - h.x), a2: atan2(a.y - k.y, a.x - k.x), a3: atan2(a.y - f.y, a.x - f.x), down: false }; });
    this.slip = 0; this.lead = 0; this.x = 0; this.xv = 0; this.crash = null; this.whip = this.whipV = 0; this.drive = 0;
    this.onStep = null; this._v = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }
  _details() {
    const B = this.bones, at = (g, b, x, y, z) => g.translate(x - B[b].bind.x, y - B[b].bind.y, z - B[b].bind.z);
    const std = o => patch(new THREE.MeshPhysicalMaterial(o));
    const ivory = std({ color: 0xc9b68c, roughness: .34, clearcoat: .5, clearcoatRoughness: .25 }), horn = std({ color: 0x1b1512, roughness: .42, clearcoat: .3 });
    const put = (list, b, mat) => { const me = new THREE.Mesh(mergeGeometries(list), mat); me.castShadow = true; me.receiveShadow = true; B[b].add(me); };
    // teeth follow the lip line; sizes vary like a real, constantly replaced tooth row
    const up = [], lo = [], N = 11, lip = [[4.16, .335], [4.45, .272], [4.72, .240], [4.93, .205], [5.06, .135], [5.115, .045]], jx = B.jaw.bind.x, jy = B.jaw.bind.y, jc = cos(REX.jawOpen), js = sin(REX.jawOpen);
    const along = (t, k) => { t *= lip.length - 1; const i = min(lip.length - 2, Math.floor(t)), f = t - i; return [lerp(lip[i][0], lip[i + 1][0], f), lerp(lip[i][1], lip[i + 1][1], f) * k]; };
    const open = (x, y) => [jx + (x - jx) * jc + (y - jy) * js, jy - (x - jx) * js + (y - jy) * jc];
    for (const sd of [1, -1]) for (let i = 0; i < N; i++) {
      const t = (i + .5) / N, j = sin(i * 12.9 + sd) * .5 + .5; let [x, z] = along(t, .95), L = (.045 + .085 * sin(min(1, .12 + t * 1.1) * PI)) * (.62 + .62 * j);
      let g = fang(L + .06, .021 + L * .10, .02 + L * .16); g.rotateX(-sd * .12); at(g, 'head', x, 4.285, z * sd); up.push(g);
      [x, z] = along(t * .97 + .01, .83); L = L * .5 + .010; g = fang(L + .05, .018 + L * .09, .01 + L * .1); g.rotateX(PI); g.rotateX(sd * .06); g.rotateZ(-REX.jawOpen); const [ox, oy] = open(x - .05, 4.165); at(g, 'jaw', ox, oy, z * sd); lo.push(g);
    }
    put(up, 'head', ivory); put(lo, 'jaw', ivory);
    const tg = new THREE.SphereGeometry(1, 20, 12), p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * .46, y * .06 + x * x * .02 - .03 * (1 - abs(z)) * (y > 0 ? 1 : 0), z * .165 * (1 - .35 * max(0, x))); }
    tg.computeVertexNormals(); tg.rotateZ(-REX.jawOpen); at(tg, 'jaw', ...open(4.36, 4.115), 0); put([tg], 'jaw', std({ color: 0x96504a, roughness: .55, envMapIntensity: .35 }));
    // eyes
    const eye = std({ color: 0xffffff, roughness: .12, clearcoat: 1, clearcoatRoughness: .03, map: eyeTexture() }), [ex, ey, ez] = REX.eye; this.lids = [];
    for (const sd of [1, -1]) { const g = new THREE.SphereGeometry(.070, 28, 20); g.rotateY(-PI / 2); if (sd < 0) g.rotateY(PI); g.rotateY(sd * .30); at(g, 'head', ex, ey, (ez - .028) * sd); put([g], 'head', eye);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(.077, 20, 10, 0, PI * 2, 0, PI * .5), std({ color: 0x4d423c, roughness: .75 })); lid.position.set(ex, ey, (ez - .031) * sd).sub(B.head.bind); lid.sd = sd; B.head.add(lid); this.lids.push(lid); }
    // claws
    for (const [s, k] of [['R', 1], ['L', -1]]) {
      const c = [], fz = B['foot' + s].bind.z * k;
      for (const [an, L, r] of REX.toes) { const g = fang(.30, r * .62, -.05); g.rotateZ(PI / 2 - .38); g.scale(1, 1.25, .9); g.rotateY(-an); g.scale(1, 1, k); at(g, 'toe' + s, REX.toeAt[0] + cos(an) * (L + .03), .15, (fz + sin(an) * (.19 + L)) * k); c.push(k < 0 ? flip(g) : g); }
      put(c, 'toe' + s, horn);
      const h = []; for (const [x, y, z] of [[2.33, 2.35, .74], [2.27, 2.32, .63]]) { const g = fang(.13, .026, .04); g.rotateZ(.35); at(g, 'hand' + s, x, y + .01, z * k); h.push(g); } put(h, 'hand' + s, horn);
    }
  }
  reset() { this.air = 0; this.duck = 0; this.squash = this.squashV = 0; this.whip = this.whipV = 0; this.drive = 0; this.roar = 0; this.slip = 0; this.x = this.xv = 0; this.crash = null; this.lag = 0; }
  /** The hips drop and load the pushing leg; the launch follows a moment later. */
  load() { this.drive = 1; this.lead = this.phase < .5 ? 1 : 0; this.squashV = -8.5; }
  jump() { this.drive = 0; this.squashV = 7; this.whipV += 2.6; this.xv = 5.5; }
  /** Tonnes arriving: feet stop at once, the hips keep sinking, head and tail follow late. */
  land(v) { this.squashV = -min(15, v * .80); this.whipV += min(5.5, v * .27); this.phase = this.lead ? .5 : 0; this.xv -= 2.5; }

  /** s: {speed, y, vy, u, grounded, duck, running} */
  update(dt, s) {
    const B = this.bones, t = this.t += dt;
    this.air = damp(this.air, s.grounded ? 0 : 1, s.grounded ? 26 : 20, dt); this.duck = damp(this.duck, s.duck ? 1 : 0, 15, dt); this.run = damp(this.run, s.running ? 1 : 0, 5, dt);
    this.roar = max(0, this.roar - dt); if (this.crash) { this.crash.t += dt; if (this.crash.down >= 0) this.crash.down += dt; } this.lag = damp(this.lag, clamp(s.vy * .03, -.5, .5), 7, dt);
    this.squashV += (-this.squash * 125 - this.squashV * 11.5) * dt; this.squash = clamp(this.squash + this.squashV * dt, -.62, .14);   // legs as a slow, heavy spring
    this.whipV += (-this.whip * 74 - this.whipV * 8) * dt; this.whip += this.whipV * dt;
    // long, slow strides: at speed it covers more ground per step rather than scurrying
    const v = max(s.speed, 6), cad = 1.30 + (v - 15) * .046, duty = clamp(2.75 * cad / v, .18, .36), stride = v * duty / cad; this.cadence = cad;
    if (s.running) this.phase = (this.phase + dt * cad * (1 - this.air * .85)) % 1;
    const ph = this.phase, run = this.run, air = this.air, dk = this.duck, still = 1 - run, sq = this.squash, wh = this.whip;
    // the body is lowest over the planted foot and highest between steps; everything else follows that beat a little late
    const beat = d => cos((ph - duty * .5 - d) * TAU * 2), breath = sin(t * 1.5), roar = ss(0, .35, this.roar) * (this.roar > 0 ? 1 : 0);
    // --- leap: u runs 0 at take-off to 1 at touchdown ---
    const u = this.u = s.u ?? 0, C = this.crash, fall = C ? sin(clamp(C.t / C.T) * PI / 2) ** 1.25 : 0, dn = C && C.down >= 0 ? C.down : -1, set1 = dn < 0 ? 0 : ss(0, .34, dn), hit = dn < 0 ? 0 : Math.exp(-dn * 6);
    this.xv += ((air > .3 && !C ? 1.2 : 0) - this.x) * 26 * dt - this.xv * 6.5 * dt; this.x += this.xv * dt; this.slip = damp(this.slip, 0, 2.6, dt); const slip = this.slip * sin(t * 13) * (1 - air);
    // --- pelvis ---
    const gr = run * (1 - air), pel = B.pelvis, hip0 = 3.2 - run * .10 - dk * .70 + sq * (1 - dk * .5) - gr * .095 * beat(0) + still * breath * .015 + air * .04;
    const hipY = this.hipY = C ? lerp(lerp(hip0, 1.95, fall ** 1.7), .98, set1) + (dn >= 0 ? .13 * sin(clamp((dn - .1) / .32) * PI) + .022 * sin(t * 2.1) * ss(.8, 1.4, dn) : 0) : hip0;
    const sway = run * (1 - air * .7), step = sin((ph - duty * .5 + .25) * TAU);    // +1 while the right foot carries the weight
    pel.position.set(0, hipY, sway * .10 * step * (1 - fall));
    const recoil = C ? C.recoil * sin(clamp(C.t / .5) * PI) : 0, lp = C ? lerp(-.46 * fall + recoil * .30, -.10, ss(.03, .42, dn)) : air * lerp(.25, -.17, ss(.08, .95, u)) + slip * .05 + sq * .16;
    const pitch = lp - run * .035 * (1 - fall) - dk * .10 - gr * .020 * beat(.10) + still * (.035 + .006 * breath);
    const roll = (-sway * .050 * step + slip * .11) * (1 - fall) + (C ? ss(.12, .75, dn) * .34 + fall * .06 : 0), yaw = sway * .085 * sin((ph - duty * .5) * TAU);
    pel.rotation.set(roll, yaw, pitch);
    // --- spine, neck, head: the skull floats level while the body works under it ---
    const look = still * (C ? 0 : 1) * (sin(t * .43) * .16 + sin(t * .97 + 1) * .07), set = (b, x, y, z) => B[b].rotation.set(x, y, z);
    set('spine', -roll * .4, -yaw * .7, -.01 * run + still * breath * .008 - wh * .05); set('chest', -roll * .5, -yaw * .75, still * breath * .012 + roar * .05 - wh * .06 - dk * .09);
    const rest = ss(.0, .30, dn), fk = fall * (1 - rest), nod = gr * .030, neck = (r, d, ro, lpk, f, rc, end) => lerp((-r * run * (1 - dk) - d * dk) * (1 - fk) + roar * ro - lp * lpk * (1 - fall) - wh * .16 + fk * f + recoil * rc, end, rest);
    const n1 = neck(.13, .30, .12, .45, .10, .30, -.33) + nod * beat(.14), n2 = neck(.08, .24, .10, .30, .14, .30, -.28) + nod * beat(.18), n3 = neck(.0, .10, .05, .15, 0, .2, -.06) + nod * beat(.22);
    set('neck1', 0, look * .8 - yaw * .1, n1); set('neck2', 0, look, n2); set('neck3', 0, look * .9, n3);
    const total = pitch - dk * .09 - .01 * run + n1 + n2 + n3 - wh * .11, want = (C ? lerp(-.12 * fall + recoil * .9, -.02 + hit * .30, rest) : -.20 * still - .10 * run + air * lerp(.10, -.06, u)) + .02 * dk + roar * .24 - gr * .022 * beat(.30) - wh * .22 + still * sin(t * .6) * .03;
    set('head', sin(t * .31) * .05 * still + roar * .04 * sin(t * 31), look * .8 + roar * .03 * sin(t * 23), want - total);
    if (C) { B.head.rotation.x = ss(.15, .7, dn) * .22; B.neck2.rotation.y += C.side * fall * .16; B.neck3.rotation.y += C.side * ss(0, .6, dn) * .14; }
    const pant = run * (.12 + .05 * sin(ph * TAU + .4)) + still * (.03 + .02 * breath), open = max(pant * (1 - air * .4) + max(0, wh) * .5, roar * .60, C ? (dn < 0 ? .10 + fall * .42 : lerp(.42, .10, ss(.05, .8, dn)) + .02 * sin(t * 2.1)) : 0, air * .14); this.open = damp(this.open, open, 16, dt);
    set('jaw', 0, 0, REX.jawOpen - .02 - this.open);
    // --- tail: a stiff counterweight; each joint answers a little later than the one before ---
    for (let i = 1; i <= 6; i++) { const w = sway * (.022 + i * .010), l = still * .04 * sin(t * .8 - i * .55) * i * .5, late = i * .055;
      set('tail' + i, -roll * .3, (i === 1 ? -yaw : 0) + w * sin((ph - duty * .5 - late) * TAU) + l, (i === 1 ? -pitch * .75 : 0) + gr * (.006 + .004 * i) * beat(late + .1) + this.lag * .075 + wh * (.05 + i * .018) - air * lp * (i === 1 ? .2 : .05) + dk * (i < 3 ? .05 : -.01) + (C ? lerp(-.015 * fall, [0, .17, .05, 0, -.03, -.05, -.06][i], ss(.10, .60, dn)) - (dn >= 0 ? sin(clamp(dn / .5) * PI) * .055 : 0) + .08 * fall * sin(C.t * 15 - i) * (dn < 0 ? 1 : hit) : 0)); }
    // --- arms: tucked, jolted by each step ---
    for (const [sd, k] of [['R', 1], ['L', -1]]) { const w = gr * .06 * beat(.12) + run * .05 * k * step + (C ? .5 * fall * sin(C.t * 24 + k) * (dn < 0 ? 1 : hit) : 0) - wh * .4; set('arm' + sd, 0, 0, w - .10 * run + air * .25 - roar * .2 + (C ? .35 * set1 : 0)); set('fore' + sd, 0, 0, .25 * run + w * .8 + air * .25); set('hand' + sd, 0, 0, -.15 + .08 * sin(t * 2 + k)); }
    // --- legs ---
    pel.updateMatrix(); this._m.copy(pel.matrix).invert();
    for (const L of this.legs) this._leg(L, (ph + L.off) % 1, duty, stride, s, { run, air: air * (1 - fall), dk, still, pitch, hipY, u, C, fall, set1 });
    // --- eyelids ---
    this.blink -= dt; if (this.blink < -.14) this.blink = 1.8 + Math.random() * 3.5; const shut = max(this.blink < 0 ? sin(-this.blink / .14 * PI) : 0, C ? max(hit, ss(1.3, 1.9, dn) * .8) : 0, roar * .3);
    for (const l of this.lids) l.rotation.set(l.sd * lerp(-.22, 1.5, shut), 0, 0);
    this.root.position.set(this.x, s.y, 0);
  }
  // x, y: ball of the foot; m: lean of the metatarsus from its standing angle; f: pitch of the foot
  _leg(L, p, duty, stride, s, q) {
    let x, y, m, f; const down = p < duty, cx = .06, x0 = cx - stride * .5, x1 = cx + stride * .5;
    if (down) {                                      // planted: the foot moves back at exactly ground speed, heel peeling off at the end
      const u = p / duty, off = ss(.58, 1, u); x = lerp(x1, x0, u); y = .22 + off * .17; m = lerp(.24, -.52, ss(-.15, 1.1, u)) - off * .42; f = -off * .72 + (1 - ss(0, .16, u)) * .15;
    } else {                                         // swing: trail, fold low under the hip, reach, then draw back into the ground
      const u = (p - duty) / (1 - duty), a = u * u * (3 - 2 * u), h0 = u * (1 - u) ** 2, h1 = -u * u * (1 - u);
      x = lerp(x0, x1, a) - 2.6 * h0 - 2.3 * h1; const fold = sin(min(1, u * 1.18) * PI);
      y = .22 + .17 * (1 - ss(0, .28, u)) + sin(u ** .62 * PI) * lerp(.7, 1.08, q.run) * (1 - q.dk * .5) * (1 + this.squash * .95); m = lerp(-.94, .24, ss(.22, .90, u)) - .42 * fold * (1 - u * .5); f = lerp(-.72, .15, ss(.40, .95, u)) - .16 * fold;
    }
    if (down && !L.down && s.running && s.grounded && this.run > .5) this.onStep?.(L.z, x); L.down = down;
    const lead = L.off === 0; x = lerp(lead ? .34 : -.20, x, q.run); y = lerp(.22, y, q.run); m = lerp(lead ? .08 : -.08, m, q.run); f = lerp(0, f, q.run);
    const front = this.lead === (L.off ? 1 : 0), w3 = (a, b, c) => q.u < .5 ? lerp(a, b, ss(0, .5, q.u)) : lerp(b, c, ss(.5, 1, q.u)), H = q.hipY; // leading leg drives through; the other pushes off and streams behind
    if (this.drive && s.running && !q.C) { const k = ss(0, 1, s.load ?? 1); x = lerp(x, front ? .75 : -1.0 - k * .5, k); y = lerp(y, front ? .75 : .34, k); m = lerp(m, front ? -.75 : -.75, k); f = lerp(f, front ? -.7 : -.55, k); }
    const tuck = q.air, reach = ss(.66, .96, q.u), push = 1 - ss(.02, .17, q.u);
    if (tuck > .001) {
      const X = front ? lerp(w3(.95, 1.45, 1.55), 1.30, reach) : lerp(lerp(w3(-1.75, -1.80, -.75), -1.75, push), -.30, reach), Yf = front ? lerp(H - w3(1.75, 2.05, 2.45), max(.22 - s.y, H - 2.95), reach) : lerp(lerp(H - w3(2.35, 2.05, 2.15), .30 - s.y, push), max(.45 - s.y, H - 2.60), reach);
      x = lerp(x, X, tuck); y = lerp(y, Yf, tuck); m = lerp(m, front ? lerp(w3(-.70, -.35, .10), .26, reach) : lerp(w3(-.95, -1.25, -.70), -.20, reach), tuck); f = lerp(f, front ? lerp(w3(-.85, -.45, .05), .16, reach) : lerp(w3(-1.0, -1.35, -.8), -.25, reach), tuck); }
    if (q.C) {                                       // snagged foot drags behind, the other lunges to save it; then both fold as the belly hits
      const k = ss(0, .55, q.fall), e = q.set1, fl = sin(q.C.t * 19 + L.off * 9) * .14 * (1 - e);
      x = lerp(x, lerp(front ? -1.65 : 1.45, front ? -2.35 : .55, e), k) + fl; y = lerp(y, lerp(front ? .62 : .24, front ? .20 : .19, e), k) + abs(fl) * .6; m = lerp(m, lerp(front ? -1.15 : .30, front ? -1.62 : .80, e), k); f = lerp(f, lerp(front ? -1.0 : .1, front ? -1.75 : .0, e), k); }
    // target ankle, moved into pelvis space; a low body lets the thigh fold further so the feet stay on the ground
    const give = max(q.dk, clamp(-this.squash / .55));
    const am = L.a3 + m, vv = this._v.set(x + cos(am) * L.L3, y + sin(am) * L.L3, L.z * lerp(1, .70, q.run) + Math.sign(L.z) * (.42 * max(q.air * .45, q.dk * (down ? .5 : 1)) + .40 * q.set1)).applyMatrix4(this._m), hp = this._hp ||= new THREE.Vector3(); hp.copy(L.hip).sub(this.bones.pelvis.bind);
    const dx = vv.x - hp.x, dy = vv.y - hp.y, dz = vv.z - hp.z - (L.z - L.hip.z), dyy = -hypot(dy, dz), lat = atan2(dz, -dy) * -1;
    const R = clamp(hypot(dx, dyy), lerp(1.25 - .35 * give, .8, q.set1), L.L1 + L.L2 - .02), base = atan2(dyy, dx), A = Math.acos(clamp((L.L1 * L.L1 + R * R - L.L2 * L.L2) / (2 * L.L1 * R), -1, 1)), t1 = min(base + A, lerp(down ? .06 + give * .34 : -.42 + give * .46, .6, q.set1) - q.pitch);   // a thigh this heavy never lifts past the flank
    const kx = cos(t1) * L.L1, ky = sin(t1) * L.L1, ax = cos(base) * R, ay = sin(base) * R, t2 = atan2(ay - ky, ax - kx);
    const wrap = a => atan2(sin(a), cos(a)), r1 = wrap(t1 - L.a1), r2 = wrap(t2 - L.a2), B = this.bones;
    B['thigh' + L.s].rotation.set(lat, 0, r1); B['shin' + L.s].rotation.set(0, 0, r2 - r1); B['meta' + L.s].rotation.set(0, 0, m - q.pitch - r2); B['foot' + L.s].rotation.set(0, 0, f * .75 - m); B['toe' + L.s].rotation.set(0, 0, down && q.air < .3 && !this.drive ? -f * .75 * q.run : f * .40);
    L.femur = t1 + q.pitch;
  }
}
function eyeTexture() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#1a0d06'; g.fillRect(0, 0, W, H);
  // equirect map, iris centred on the outward pole of the sphere
  const im = g.getImageData(0, 0, W, H), d = im.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lo = (x / W - .5) * TAU, la = (.5 - y / H) * PI, cx = cos(la) * cos(lo), a = Math.acos(clamp(cx, -1, 1)), an = atan2(Math.sin(la), cos(la) * Math.sin(lo)); const i = (y * W + x) * 4;
    const st = .72 + .28 * sin(an * 37 + sin(an * 11) * 3) * sin(an * 23 + 1), r = a / .86; let col = [24, 12, 7];
    if (r < 1) { const e = ss(1, .8, r), k = st * (.55 + .7 * ss(.95, .35, r)); col = [205 * k, 158 * k, 58 * k].map((v, j) => lerp([20, 10, 5][j], v, e)); }
    if (a < .27) col = [3, 2, 2]; else if (a < .32) col = col.map(v => v * (a - .27) / .05);
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2];
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
