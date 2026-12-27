import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// The scene is multisampled exactly once; glow, tone mapping and grading then happen in small or single passes.
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const TAPS = `vec4 soft(sampler2D t, vec2 u, vec2 p){ return texture2D(t,u)*.25 + (texture2D(t,u+p*vec2(1.,1.))+texture2D(t,u+p*vec2(-1.,1.))+texture2D(t,u+p*vec2(1.,-1.))+texture2D(t,u-p))*.125 + (texture2D(t,u+p*vec2(2.,0.))+texture2D(t,u-p*vec2(2.,0.))+texture2D(t,u+p*vec2(0.,2.))+texture2D(t,u-p*vec2(0.,2.)))*.0625; }`;
export class Post {
  constructor(renderer, scene, cam) {
    Object.assign(this, { renderer, scene, cam }); const half = { type: THREE.HalfFloatType, depthBuffer: false };
    // the leanest high-range buffer this GPU can really draw into; some phones refuse the first ones
    const works = rt => { const gl = renderer.getContext(); renderer.setRenderTarget(rt); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; renderer.setRenderTarget(null); while (gl.getError()); if (!ok) rt.dispose(); return ok; };
    for (const [type, format] of [[THREE.UnsignedInt101111Type, THREE.RGBFormat], [THREE.HalfFloatType, THREE.RGBAFormat], [THREE.UnsignedByteType, THREE.RGBAFormat]]) { this.rt = new THREE.WebGLRenderTarget(4, 4, { type, format, samples: 4 }); if (works(this.rt)) break; }
    { const t = new THREE.WebGLRenderTarget(4, 4, half); if (!works(t)) half.type = THREE.UnsignedByteType; else t.dispose(); }
    this.mips = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, half)); this.q = new FullScreenQuad();
    this.down = mat({ t: { value: null }, p: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 p; uniform float first; ${TAPS} void main(){ vec3 c = min(soft(t,vUv,p).rgb, 30.); if (first > .5) { float l = dot(c, vec3(.2126,.7152,.0722)); c *= smoothstep(.95,1.65,l); } gl_FragColor = vec4(c,1.); }`);
    this.up = mat({ t: { value: null }, p: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 p; ${TAPS} void main(){ gl_FragColor = vec4(soft(t,vUv,p).rgb,1.); }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.u = { tDiffuse: { value: this.rt.texture }, tGlow: { value: this.mips[0].texture }, toneMappingExposure: { value: 1 }, uT: { value: 0 }, uHurt: { value: 0 }, uFast: { value: 0 }, uNight: { value: 0 } };
    this.final = mat(this.u, `uniform sampler2D tDiffuse, tGlow; uniform float uT, uHurt, uFast, uNight;
      #include <tonemapping_pars_fragment>
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){ vec2 d = vUv-.5; float r2 = dot(d,d); vec2 ca = d*r2*(.004+uFast*.008+uHurt*.02);
        vec3 c = vec3(texture2D(tDiffuse,vUv+ca).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv-ca).b);
        if (uFast > .02) { vec3 s = c; for (int i=1;i<5;i++) s += texture2D(tDiffuse, vUv - d*float(i)*.0065*uFast*smoothstep(.06,.36,r2)).rgb; c = s/5.; }
        c = ACESFilmicToneMapping(c + texture2D(tGlow,vUv).rgb*.055); c = mix(pow(c, vec3(.41666))*1.055-.055, c*12.92, vec3(lessThanEqual(c, vec3(.0031308))));
        float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, 1.14-uHurt*.75); c = mix(c, c*c*(3.-2.*c), .38);
        c += mix(vec3(-.004,.002,.012), vec3(.012,.004,-.008), l); c *= 1.-r2*(.50+uHurt*.7);
        c += (h(gl_FragCoord.xy+fract(uT)*517.)-.5)*mix(.018,.040,uNight)*(1.-l*.6); gl_FragColor = vec4(c,1.); }`);
  }
  setSize(w, h) { this.rt.setSize(w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> i + 2), Math.max(2, h >> i + 2))); }
  _pass(m, src, dst, k = 1) { m.uniforms.t.value = src.texture; m.uniforms.p.value.set(k / src.width, k / src.height); this.renderer.setRenderTarget(dst); this.q.material = m; this.q.render(this.renderer); }
  render() {
    const r = this.renderer, M = this.mips, tm = r.toneMapping, auto = r.autoClear; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam); r.autoClear = false;
    this.down.uniforms.first.value = 1; this._pass(this.down, this.rt, M[0], 1.5); this.down.uniforms.first.value = 0; for (let i = 1; i < M.length; i++) this._pass(this.down, M[i - 1], M[i]);
    for (let i = M.length - 1; i > 0; i--) this._pass(this.up, M[i], M[i - 1]);
    this.u.toneMappingExposure.value = r.toneMappingExposure; r.setRenderTarget(null); this.q.material = this.final; this.q.render(r); r.toneMapping = tm; r.autoClear = auto;
  }
}
