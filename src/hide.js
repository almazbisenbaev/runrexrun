import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { PHONE } from './profile.js';
import { NOISE, U } from './common.js';

// The folds in the hide. Loose skin creases across the direction it is squeezed, so a map of fold directions is laid over the
// side of the animal and noise is smeared along it. Drawn once on the graphics chip while loading. RG = slope, B = height, A = pigment.
export const FOLD_BOX = [-7, -.1, 12.4, 5.5];                    // x, y, width, height in bind-pose metres
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const HEIGHT = `varying vec2 vUv; uniform vec4 box; ${NOISE}
  vec2 acc; float amp, fine;
  float disc(vec2 p, vec2 c, vec2 r, float s){ return 1. - smoothstep(1.-s, 1.+s, length((p-c)/r)); }
  void put(float w, vec2 d, float a, float f){ d = normalize(d + 1e-5); acc += w*vec2(d.x*d.x - d.y*d.y, 2.*d.x*d.y); amp = mix(amp, a, w); fine = mix(fine, f, w); }
  void flow(vec2 p){ acc = vec2(-.02, .0); amp = .30; fine = 1.;
    float leg = (1.-smoothstep(1.9,2.3,p.y))*step(-1.2,p.x)*step(p.x,1.6);
    put(1.-smoothstep(-1.3,-.6,p.x), vec2(-.10,1.), .30, 1.1);                                                       // tail: rings
    put(smoothstep(-.4,.9,p.x)*(1.-smoothstep(2.1,2.5,p.x)), vec2(-.22,1.), .30, 1.05);                              // ribcage: faint, hanging
    put(smoothstep(2.2,2.6,p.x)*(1.-smoothstep(3.2,3.45,p.x)), vec2(-.42 - .5*(p.y-4.1),1.), 1.15, .72);               // neck: deep, from the nape round to the throat
    put(disc(p, vec2(-.12,3.15), vec2(.95,1.0), .22), vec2(.55,-.55-(p.x+.2)*.7), .34, 1.2);             // haunch: arcs over the muscle
    put(disc(p, vec2(.86,2.72), vec2(.36,.72), .35), p - vec2(.42,1.75), 1.30, .72);                                   // flank: fans up from the front of the knee
    put(disc(p, vec2(-.80,2.62), vec2(.62,.50), .35), p - vec2(-.02,2.02), 1.20, .74);                                 // behind the thigh: fans toward the tail
    put(disc(p, vec2(2.02,3.45), vec2(.34,.36), .4), vec2(-.55,1.), .60, .9);                              // shoulder
    put(leg*(1.-smoothstep(1.5,1.9,abs(p.y-1.0)+.9)), vec2(1.,.30), .55, 1.2);
    put(leg*disc(p, vec2(.35,2.0), vec2(.60,.36), .4), vec2(1.,-.35+(p.x-.3)*.8), .95, .85);                            // knee
    put(leg*disc(p, vec2(-.25,1.08), vec2(.34,.28), .5), vec2(1.,.55), .85, .95);                                      // ankle
    put(leg*(1.-smoothstep(.35,.95,p.y)), vec2(1.,.2), .30, 1.3);
    float hd = smoothstep(3.36,3.56,p.x); put(hd, vec2(1.,-.2), .12, 1.3);
    put(hd*disc(p, vec2(3.62,4.05), vec2(.42,.46), .3), vec2(-.35,1.), .55, .95);                                     // jowl
    put(hd*disc(p, vec2(3.98,4.775), vec2(.24,.20), .3)*step(.10,length(p-vec2(3.98,4.775))), vec2(p.y-4.775, 3.98-p.x), .34, 1.3);   // round the eye
  }
  void main(){ vec2 p = box.xy + vUv*box.zw; flow(p); float A = amp, F = fine; vec2 h = normalize(acc); float an = atan(h.y,h.x)*.5; vec2 d0 = vec2(cos(an), sin(an));
    p += (vec2(tn(p*2.3), tm(p*2.3+3.)) - .47)*.10;                                                                    // nothing on an animal is ruled with a straightedge
    float a = 0., b = 0., w = 0.;
    for (int side=-1; side<2; side+=2) { vec2 q = p, dir = d0*float(side); for (int i=0;i<14;i++) { flow(q); vec2 e = normalize(acc); float t = atan(e.y,e.x)*.5; vec2 d = vec2(cos(t), sin(t)); if (dot(d,dir) < 0.) d = -d; dir = d; q += d*.011; float k = 1. - float(i)/14.;
      a += vn(vec3(q*F*17., 3.))*k; b += vn(vec3(q*F*44., 9.))*k; w += k; } }
    a /= w; b /= w; float big = 1.-smoothstep(.0,.115,abs(a-.5)), small = 1.-smoothstep(.0,.10,abs(b-.5));            // creases run where the smeared noise crosses its middle
    float patchy = smoothstep(.36,.58,tn(p*1.7+7.))*.7+.3;
    float hh = 1. - A*patchy*(big*.42 + small*.20) + (a-.5)*A*.9;
    float pg = tn(p*2.1+vec2(1.7,0.))*.5 + tm(p*6.3)*.3 + tn(p*17.)*.2;
    gl_FragColor = vec4(clamp(hh*.6,0.,1.), 0., 0., pg); }`;
const SLOPE = `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec4 c = texture2D(t,vUv); float x = texture2D(t,vUv+vec2(px.x,0.)).r - texture2D(t,vUv-vec2(px.x,0.)).r, y = texture2D(t,vUv+vec2(0.,px.y)).r - texture2D(t,vUv-vec2(0.,px.y)).r; gl_FragColor = vec4(clamp(vec2(x,y)*2.6+.5,0.,1.), c.r, c.a); }`;
export function foldTexture(renderer) {
  const W = PHONE ? 1024 : 2048, H = W / 2, rt = o => new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, ...o }), a = rt({ type: THREE.HalfFloatType }), b = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), q = new FullScreenQuad(), old = renderer.getRenderTarget(), tm = renderer.toneMapping;
  const pass = (fragmentShader, uniforms, to) => { const m = q.material = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false }); renderer.setRenderTarget(to); q.render(renderer); m.dispose(); };
  renderer.toneMapping = THREE.NoToneMapping; pass(HEIGHT, { box: { value: new THREE.Vector4(...FOLD_BOX) }, uNoise: U.uNoise }, a); pass(SLOPE, { t: { value: a.texture }, px: { value: new THREE.Vector2(1 / W, 1 / H) } }, b);
  renderer.setRenderTarget(old); renderer.toneMapping = tm; a.dispose(); q.dispose(); return b.texture;
}
