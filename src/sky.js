import * as THREE from 'three';
import { PHONE, Q } from './profile.js';
import { noiseTexture } from './textures.js';
import { U, NOISE, lerp, ss, sin, cos, PI, clamp } from './common.js';

// One full day in keyframes. Colours are scene-linear.
const K = [ // t, sun azimuth, elevation, zenith, horizon, glow, light colour, light, ambient, haze, stars, cloud light
  [0.00, 34, 30, [.085, .205, .50], [.50, .53, .56], [.75, .46, .22], [1, .80, .58], 5.6, 0.62, .00100, 0, [1.15, 1.0, .85]],
  [0.22, 42, 48, [.065, .19, .52], [.42, .55, .70], [.30, .26, .20], [1, .93, .82], 5.8, 0.7, .00080, 0, [1.25, 1.22, 1.18]],
  [0.42, 30, 22, [.085, .18, .42], [.60, .45, .33], [1.0, .50, .18], [1, .70, .42], 5.6, 0.58, .00115, 0, [1.25, .92, .68]],
  [0.55, 14, 6, [.075, .11, .27], [.60, .27, .14], [1.7, .55, .13], [1, .43, .17], 3.8, 0.92, .00150, .05, [1.2, .5, .28]],
  [0.61, 18, .5, [.035, .055, .14], [.34, .15, .13], [.9, .25, .08], [1, .3, .12], .0, 1.3, .00150, .35, [.42, .2, .19]],
  [0.6499, 16, -2, [.018, .028, .075], [.10, .085, .13], [.12, .06, .07], [1, .3, .12], .0, 2.1, .00130, .75, [.09, .08, .11]],   // sun gone; the light is off while it swaps for the moon
  [0.65, 70, 30, [.012, .022, .058], [.066, .080, .135], [.05, .07, .11], [.60, .74, 1], .0, 2.1, .00120, .85, [.05, .06, .09]],
  [0.70, 66, 38, [.011, .022, .060], [.050, .072, .125], [.05, .07, .11], [.60, .74, 1], 1.6, 0.85, .00105, 1, [.045, .058, .09]],
  [0.86, 50, 34, [.011, .022, .060], [.050, .072, .125], [.05, .07, .11], [.60, .74, 1], 1.6, 0.85, .00105, 1, [.045, .058, .09]],
  [0.905, 45, 30, [.03, .05, .12], [.20, .13, .14], [.2, .1, .07], [.60, .74, 1], .0, 1.6, .00140, .5, [.2, .15, .17]],
  [0.9051, 34, -2, [.03, .05, .12], [.20, .13, .14], [.2, .1, .07], [1, .45, .22], .0, 1.6, .00140, .5, [.2, .15, .17]],
  [0.925, 34, 1, [.05, .09, .22], [.42, .24, .19], [.9, .35, .13], [1, .45, .22], .5, 1.05, .00150, .2, [.6, .34, .28]],
  [1.00, 34, 30, [.085, .205, .50], [.50, .53, .56], [.75, .46, .22], [1, .80, .58], 5.6, 0.62, .00100, 0, [1.15, 1.0, .85]],
];
const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : lerp(a, b, t);

const RT = new THREE.Vector3(), UP = new THREE.Vector3();
// Shadows fade out near the edge of the shadow map instead of switching on at a line in front of the dino.
{ const C = THREE.ShaderChunk, k = 'shadowmap_pars_fragment', a = 'return mix( 1.0, shadow, shadowIntensity );'; let n = 0; C[k] = C[k].replaceAll(a, m => n++ < 3 ? 'vec2 edge = abs(shadowCoord.xy*2.-1.); return mix( 1.0, shadow, shadowIntensity*(1.-smoothstep(.78,.98,max(edge.x,edge.y))) );' : m); }
/** The ambient light map is refreshed as the day passes. three.js does all of it in one frame, at 256 pixels or more, which
 *  is a visible stutter on a phone. This keeps one small map and redoes it one level per frame. */
function soft(pm) {
  pm._setSize = () => { pm._cubeSize = Q.env; };
  const make = pm._allocateTarget.bind(pm); let keep; pm._allocateTarget = () => keep ||= make();
  const gen = pm._cubeMapGenerator, render = gen.render.bind(gen); let jobs = [], first = true;
  const run = ([t, lod, m, v]) => { for (const k in v) m.uniforms[k].value = v[k]; render(t, lod, m); };
  gen.render = (t, lod, m) => { const v = {}; for (const k in m.uniforms) v[k] = m.uniforms[k].value; jobs.push([t, lod, m, v]); };
  const full = pm.fromScene.bind(pm); pm.fromScene = (...a) => { jobs = []; const r = full(...a); if (first) { jobs.forEach(run); jobs = []; first = false; } return r; };
  pm.next = () => { if (!jobs.length) return false; run(jobs.shift()); return true; }; pm.flush = () => { jobs.forEach(run); jobs = []; };
  return pm;
}

export class Sky {
  constructor(renderer, scene) {
    this.scene = scene; this.pm = soft(new THREE.PMREMGenerator(renderer));
    U.uNoise.value = noiseTexture(); const c = () => ({ value: new THREE.Color() });
    this.u = { zen: c(), hor: c(), glow: c(), cloud: c(), bounce: c(), stars: { value: 0 }, night: { value: 0 }, disc: { value: 1 }, env: { value: 0 }, drift: { value: 0 }, cover: { value: 0 }, bow: { value: 0 }, aurora: { value: 0 }, flash: { value: 0 }, storm: { value: 0 }, uSunDir: U.uSunDir, uTime: U.uTime, uNoise: U.uNoise };
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w*.999999, p.w); }',
      fragmentShader: `varying vec3 vP; uniform vec3 zen, hor, glow, cloud, bounce, uSunDir; uniform float stars, disc, night, env, uTime, drift, cover, bow, aurora, flash, storm; ${NOISE}
      void main(){ vec3 d = normalize(vP); float h = max(d.y, 0.), sd = max(dot(d, uSunDir), 0.);
        vec3 fs = normalize(vec3(uSunDir.x, uSunDir.y*.35, uSunDir.z)); float hd = max(dot(normalize(vec3(d.x, d.y*.6, d.z)), fs), 0.);
        vec3 c = mix(hor, zen, 1. - exp(-h*4.6)); float low = exp(-h*5.);
        c += glow * (pow(hd,5.)*.55*low + pow(hd,40.)*.6*mix(low,1.,.25) + pow(sd,180.)*.5);
        // stars and the galaxy
        if (stars > .01) { vec3 q = d*230.; vec3 i = floor(q), f = fract(q)-.5; float r = h31(i); float s = step(.982,r)*smoothstep(.32,.0,length(f))*(.35+1.6*fract(r*913.)); s *= .75+.25*sin(uTime*3.+r*900.);
          float band = exp(-pow(dot(d, normalize(vec3(.35,.45,-.8)))*3.4, 2.)); float g = fbm(d*7.)*fbm(d*17.+4.); c += stars*smoothstep(.02,.25,h)*(vec3(.8,.9,1.)*s*1.1 + vec3(.16,.15,.2)*band*g*1.1); }
        // sun or moon disc
        if (env < .5) { float dk = disc, sun = smoothstep(.99993-.00012*(1.-night)*.5, .99996, sd*mix(1.,1.,night)); if (night < .5) c += (glow*22. + vec3(1.,.8,.55)*9.)*sun*dk;
          else { float m = smoothstep(.99968,.99974,sd); c = mix(c, vec3(.95,.97,1.)*(1.1+1.1*fbm(d*90.)), m*dk); c += vec3(.1,.13,.2)*pow(sd,350.)*dk; } }
        // clouds: high cirrus sheet plus flat-based cumulus toward the horizon
        if (d.y > .012) { vec2 p = d.xz/(d.y+.10); float t = uTime*.006 + drift;
          vec2 cp = vec2(p.x*.55 + t, p.y*1.7); float ci = tn(cp*1.3 + tm(cp*2.1)*1.4)*.8 + tn(cp*vec2(2.5,7.))*.2; ci = smoothstep(.46,.72,ci)*.50;
          vec2 up = vec2(p.x*.62 + t*1.6, p.y*.62 + uTime*.002); float bil = abs(tn(up*4.3)-.47)*.55 + abs(tm(up*10.7)-.47)*.26, a = tm(up*1.15) + .052 + cover - bil*.75, dn = smoothstep(.505,.585,a);
          float lit = clamp((a - tm(up*1.15 + uSunDir.xz*.13) - .02)*5.5 + .62, 0., 1.);
          float edge = smoothstep(.012,.14,d.y);
          vec3 cc = mix(mix(zen,hor,.65)*.80, cloud, lit) + glow*pow(sd,6.)*.5*(1.-dn*.6);
          c = mix(c, cloud*.92 + glow*pow(sd,8.)*.4, ci*edge*.75); c = mix(c, cc, dn*edge*.88); }
        if (storm > .01) { vec2 q = d.xz/(abs(d.y)+.20); float m = tn(q*.75 + drift + uTime*.004)*.55 + tm(q*1.9 - uTime*.006)*.30 + tn(q*4.6)*.15; c = mix(c, hor*mix(.34, 1.30, smoothstep(.30,.64,m)), storm*.85*smoothstep(.0,.16,d.y)); }
        // a rainbow opposite the sun, with its faint second bow
        if (bow > .01 && env < .5) { float a = degrees(acos(clamp(dot(d, vec3(.196,-.196,-.961)), -1., 1.))), t = (a - 26.)/2.2, u = (37. - a)/2.8; vec3 r1 = clamp(vec3(1.-abs(t-.88)*1.9, 1.-abs(t-.52)*2.1, 1.-abs(t-.12)*2.3), 0., 1.), r2 = clamp(vec3(1.-abs(u-.88)*1.9, 1.-abs(u-.52)*2.1, 1.-abs(u-.12)*2.3), 0., 1.); float bw = bow*smoothstep(.0,.06,d.y); c = c*(1. - bw*(.42*max(r1.r,max(r1.g,r1.b)) + .12*max(r2.r,max(r2.g,r2.b)))) + (r1*.40 + r2*.11 + step(a,26.)*.04)*bw*dot(hor,vec3(.33))*1.6; }
        if (env < .5 && stars > .3) {
          // northern lights: curtains hanging along slow folds
          if (aurora > .01 && d.y > .03) { vec3 s = vec3(0.); vec2 q = d.xz/(d.y+.28); float fade = smoothstep(.03,.16,d.y)*smoothstep(.95,.45,d.y); for (int i=0;i<${PHONE ? 3 : 5};i++) { float k = float(i)/${PHONE ? '3.' : '5.'}; vec2 p = q*(1.+k*.22); float fold = p.y*.9 + (tn(vec2(p.x*.55 + uTime*.018, 1.7))-.47)*2.4, b = exp(-pow(fract(fold*.42 + .2) - .5, 2.)*42.)*(.45 + 1.5*smoothstep(.35,.65,tm(vec2(p.x*2.6 + uTime*.05, .3 + k*.02)))); s += b*mix(vec3(.10,1.,.42), vec3(.55,.18,.85), smoothstep(.1,.9,k + d.y*.5))*${PHONE ? '.333' : '.2'}; } s /= 1. + dot(s, vec3(.7)); c += s*fade*aurora*stars*.58; }
          // a shooting star every few seconds
          float n = floor(uTime/4.7), f = fract(uTime/4.7)*4.7/.75; if (f < 1.) { vec3 a = normalize(vec3((h31(vec3(n,1.,2.))-.45)*1.5, .28 + .35*h31(vec3(n,4.,1.)), -1.)), v = normalize(vec3(h31(vec3(n,7.,3.))-.5, -.42, .05)); vec3 h0 = normalize(a + v*f*.34); vec3 e = d - h0; float al = dot(e, -v), ac = length(e + v*al); c += vec3(.9,.95,1.)*2.2*smoothstep(.0022,.0,ac)*smoothstep(0.,.004,al)*smoothstep(.13,.0,al)*(1.-f)*stars; } }
        c += flash*vec3(.42,.46,.62)*(.35 + dot(c,vec3(.33))*2.);
        if (env > .5) c = mix(bounce, c, smoothstep(-.06,.03,d.y));
        else c += (h31(vec3(gl_FragCoord.xy,1.))-.5)*.006*(c+.01);
        gl_FragColor = vec4(c, 1.); }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); this.dome.frustumCulled = false; this.dome.renderOrder = 2; scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...this.u, env: { value: 1 } }, vertexShader: mat.vertexShader, fragmentShader: mat.fragmentShader })); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    const l = this.light = new THREE.DirectionalLight(0xffffff, 4); l.castShadow = true; l.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(l.shadow.camera, { left: -32, right: 32, top: 26, bottom: -22, near: 1, far: 190 }); l.shadow.normalBias = .035; l.shadow.bias = -.00025; l.shadow.radius = 2.2; scene.add(l, l.target);
    scene.fog = new THREE.FogExp2(0xffffff, .001); this.last = -9; this.dust = new THREE.Color();
  }
  set(t, B) {
    t = ((t % 1) + 1) % 1; let i = 0; while (K[i + 1][0] < t) i++; const a = K[i], b = K[i + 1], f = (t - a[0]) / (b[0] - a[0]), k = a.map((v, j) => mix(v, b[j], f));
    const az = k[1] * PI / 180, el = k[2] * PI / 180; U.uSunDir.value.set(cos(el) * cos(az), sin(el), cos(el) * sin(az));
    // each landscape bends the light: misty forest, thin mountain air, pale winter sky
    const hz = k[4].map((v, i) => lerp(v, (k[4][0] + k[4][1] + k[4][2]) / 3, B.snow * .55) * B.tint[i]); k[4] = hz; k[3] = k[3].map((v, i) => lerp(v, hz[i] * .62, B.snow * .5) * (.5 + .5 * B.tint[i])); k[7] *= 1 - B.snow * .22; k[9] *= B.haze;
    const st = B.storm || 0; if (st > 0) { const gz = (k[4][0] + k[4][1] + k[4][2]) / 3 * lerp(1, 2.6, clamp(k[10])); k[3] = k[3].map((v, i) => lerp(v, gz * [.30, .33, .38][i], st * .92)); k[4] = k[4].map((v, i) => lerp(v, gz * [.52, .56, .60][i], st * .88)); k[5] = k[5].map(v => v * (1 - st * .85)); k[11] = k[11].map((v, i) => lerp(v, gz * [.60, .63, .68][i], st * .9)); const nt = clamp(k[10]); k[7] *= 1 - st * lerp(.72, .05, nt); k[8] *= 1 + st * lerp(.30, 1.7, nt);   /* a night storm must never hide what is on the road */ k[9] *= 1 + st * 1.1; k[10] *= 1 - st; }
    const night = t >= .65 && t <= .905; if (!night && k[2] < 6) { U.uSunDir.value.z *= lerp(-.35, 1, ss(1, 6, k[2])); U.uSunDir.value.normalize(); }
    const u = this.u; u.zen.value.setRGB(...k[3]); u.hor.value.setRGB(...k[4]); u.glow.value.setRGB(...k[5]); U.uFogGlow.value.setRGB(...k[5]); u.cloud.value.setRGB(...k[11]); u.stars.value = k[10]; u.night.value = night ? 1 : 0; u.disc.value = clamp(k[7] / .6);
    const L = this.light; L.color.setRGB(...k[6]); L.intensity = k[7]; L.target.position.set(this.wide ? 25 : 17, 0, -1);
    { // move the shadow map in whole texels as the road scrolls, so the edges of still shadows stay still
      const d = U.uSunDir.value, c = L.shadow.camera, o = this.snap ||= { x: 0, u: 0, v: 0 }, dx = this.scroll - o.x, tu = (c.right - c.left) / Q.shadow, tv = (c.top - c.bottom) / Q.shadow; o.x = this.scroll;
      RT.set(d.z, 0, -d.x).normalize(); UP.crossVectors(d, RT); o.u = (o.u - dx * RT.x) % tu; o.v = (o.v - dx * UP.x) % tv; L.target.position.addScaledVector(RT, o.u).addScaledVector(UP, o.v); }
    L.position.copy(L.target.position).addScaledVector(U.uSunDir.value, 95);
    this.scene.fog.color.setRGB(...k[4]); this.scene.fog.density = k[9]; this.scene.environmentIntensity = k[8] + (B.flash || 0) * 1.1; const uu = this.u; uu.cover.value = (B.cover || 0) + st * .16; uu.bow.value = (B.bow || 0) * clamp(k[7] / 2); uu.aurora.value = (B.snow * 1 + (B.high || 0) * .75) * (1 - st) * clamp((k[10] - .45) / .5) * .85; uu.flash.value = B.flash || 0; uu.storm.value = st; this.night = clamp(k[10]);
    const s = k[7] * Math.max(.12, sin(el)) / PI; u.bounce.value.setRGB(B.bounce[0] * (k[6][0] * s + k[4][0] * .6), B.bounce[1] * (k[6][1] * s + k[4][1] * .6), B.bounce[2] * (k[6][2] * s + k[4][2] * .6));
    this.dust.setRGB(1 * (k[6][0] * k[7] * .16 + k[4][0] * .55), 1 * (k[6][1] * k[7] * .16 + k[4][1] * .55), 1 * (k[6][2] * k[7] * .16 + k[4][2] * .55));
    const bk = B.bounce[0] + B.bounce[2] * 2 + st * .8; if (Math.abs(t - this.last) > .006 || Math.abs(bk - (this.lb ?? 9)) > .12) { this.last = t; this.lb = bk; this.rt = this.pm.fromScene(this.envScene, 0, .1, 10); this.scene.environment = this.rt.texture; this.busy = true; } else this.busy = this.pm.next();
  }
}
