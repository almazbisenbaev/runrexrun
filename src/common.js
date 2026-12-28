import * as THREE from 'three';

export const { PI, sin, cos, abs, min, max, hypot, exp, floor, atan2, sqrt } = Math;
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - exp(-k * dt));
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Uniforms shared (by reference) with every material in the scene.
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uFogGlow: { value: new THREE.Color() },
  uTime: { value: 0 },
  uScroll: { value: 0 },
  uWind: { value: 1 },
  uShock: { value: new THREE.Vector4(0, 0, 9, 0) },           // where the last heavy landing was, its age and force
  uMud: { value: 0 }, uWet: { value: 0 },   // what the dinosaur has run through
  uPop: { value: .3 },       // how much obstacles are lifted out of the scenery
  uNoise: { value: null },   // precomputed fractal noise, same statistics as fbm()
};

// Aerial perspective: haze thins with height and glows toward the sun.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vFogP;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vFogP = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity; uniform vec3 uSunDir; uniform vec3 uFogGlow; varying vec3 vFogP;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{ float fd = length(vFogP); vec3 fv = vFogP / max(fd, .001);
  float hy = max(cameraPosition.y + vFogP.y, 0.0);
  float ff = 1.0 - exp(-fd * fogDensity * mix(1.0, .45, smoothstep(0.0, 260.0, hy)));
  float sd = max(dot(fv, normalize(vec3(uSunDir.x, uSunDir.y * .35, uSunDir.z))), 0.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uFogGlow * (pow(sd, 5.0) * .55 + pow(sd, 40.0) * .6), clamp(ff, 0.0, 1.0)); }
#endif`;

export const NOISE = `
uniform sampler2D uNoise;
float tn(vec2 p){ return texture2D(uNoise, p*.125).r; } float tm(vec2 p){ return texture2D(uNoise, p*.125).g; }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.5 + vn(p*2.03+7.1)*.25 + vn(p*4.1+3.7)*.125 + vn(p*8.3+1.3)*.0625; }
`;

/** Adds shared uniforms plus optional shader snippets to a built-in material. */
/** Obstacles only: a little light of their own and a bright edge, so they read at a glance in any weather. */
export const STAND = '{ float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.2); totalEmissiveRadiance += (diffuseColor.rgb*.8 + vec3(1.,.88,.66)*rim*.55)*uPop; }';
export function patch(mat, o = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    const un = Object.keys(o.uniforms || {}).map(k => { const v = o.uniforms[k].value; return `uniform ${v?.isTexture ? 'sampler2D' : v?.isColor || v?.isVector3 ? 'vec3' : 'float'} ${k};`; }).join('\n');
    s.vertexShader = `uniform float uTime, uScroll, uWind;\n${un}\n${o.vHead || ''}\n` + s.vertexShader;
    s.fragmentShader = `uniform float uTime, uScroll, uPop;\n${un}\n${NOISE}\n${o.fHead || ''}\n` + s.fragmentShader;
    const rep = (which, m) => { for (const k in m || {}) { const c = `#include <${k}>`; if (!s[which].includes(c)) throw new Error('missing chunk ' + k); s[which] = s[which].replace(c, m[k].replace('@', c)); } };
    rep('vertexShader', o.v); rep('fragmentShader', o.f);
  };
  mat.customProgramCacheKey = () => o.key || 'plain';
  return mat;
}

const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export function decode(m) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(m.pos).buffer), p = new Float32Array(q.length);
  for (let i = 0; i < p.length; i++) p[i] = m.lo[i % 3] + q[i] / 65535 * (m.hi[i % 3] - m.lo[i % 3]);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const n4 = new Int8Array(bytes(m.nor).buffer), n = new Float32Array(p.length);
  for (let i = 0; i < m.n; i++) for (let k = 0; k < 3; k++) n[i * 3 + k] = n4[i * 4 + k] / 127;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(bytes(m.dat), 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(m.idx).buffer), 1));
  if (m.si) { g.setAttribute('skinIndex', new THREE.BufferAttribute(bytes(m.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(bytes(m.sw), 4, true)); }
  return g;
}
