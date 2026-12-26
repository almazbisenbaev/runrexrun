import * as THREE from 'three';
import { puffTexture, printTexture } from './textures.js';
import { U, patch, lerp } from './common.js';

export class Dust {                              // camera-facing puffs, lit by a single scene dust colour
  constructor(scene, color, N = 700) {
    this.N = N; this.p = Array.from({ length: N }, () => ({ life: 0, max: 1 })); this.i = 0; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('aP', this.a); g.setAttribute('aQ', this.b); this.c = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); g.setAttribute('aC', this.c); this.soil = [.52, .395, .30];
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: puffTexture() }, c: { value: color } },
      vertexShader: 'attribute vec4 aP; attribute vec3 aQ, aC; varying vec2 vU; varying float vA, vY, vS; varying vec3 vC; void main(){ vU = position.xy*.5+.5; vA = aQ.x; vS = clamp(aP.w*.6, .02, .7); vC = aC; float s = sin(aQ.y), k = cos(aQ.y); vec4 v = viewMatrix*vec4(aP.xyz,1.); vec2 o = mat2(k,s,-s,k)*(position.xy*vec2(aQ.z,1.))*aP.w; v.xy += o; vY = aP.y + o.y; gl_Position = projectionMatrix*v; }',
      fragmentShader: 'uniform sampler2D t; uniform vec3 c; varying vec2 vU; varying float vA, vY, vS; varying vec3 vC; void main(){ float a = texture2D(t,vU).a*vA*(vS < .1 ? 1. : smoothstep(-.02, vS, vY));  /* melts into the ground instead of being cut by it */ if (a<.003) discard; gl_FragColor = vec4(c*vC*mix(.55,.92,vU.y), a); }' });
    this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  add(x, y, z, vx, vy, vz, size, grow, life, alpha, col = this.soil, grav = 0, stretch = 0) { const p = this.p[this.i = (this.i + 1) % this.N]; Object.assign(p, { x, y, z, vx, vy, vz, size, grow, life, max: life, alpha, col, grav, stretch, r: Math.random() * 6, vr: (Math.random() - .5) * .8 }); }
  burst(x, z, n, power, speed, col = this.soil, y = 0) {
    const R = Math.random; for (let i = 0; i < n; i++) { const a = R() * 6.28, s = (.4 + R()) * power; this.add(x + Math.cos(a) * .3, y + .08 + R() * .15, z + Math.sin(a) * .3, Math.cos(a) * s * 1.6 + speed * (.25 + R() * .3), .5 + R() * 1.3 * power, Math.sin(a) * s * 1.6, .22 + R() * .3, 1.2 + power * .9, .7 + R() * 1.1, .30 + R() * .22, col); }
    this.spray(x, z, n * .8 | 0, power, speed, col, y); }
  /** Heavy grains or droplets on ballistic paths; stretch draws them out along their flight. */
  spray(x, z, n, power, speed, col, y = 0, size = 1, stretch = 0) { const R = Math.random; for (let i = 0; i < n; i++) this.add(x + (R() - .5) * .5, y + .1, z + (R() - .5) * .5, speed * (.2 + R() * .5) + (R() - .55) * 4.4 * power, 1.5 + R() * 4 * power, (R() - .5) * 4 * power, (.03 + R() * .05) * size, 0, .9, 1, col, 13, stretch); }
  /** A flat wave of dust rolling outward from a heavy landing. */
  ring(x, z, n, speed, col = this.soil) { const R = Math.random; for (let i = 0; i < n; i++) { const a = (i + R() * .7) / n * 6.283, v = speed * (.75 + R() * .5); this.add(x + Math.cos(a) * .6, .12 + R() * .1, z + Math.sin(a) * .5, Math.cos(a) * v, .25 + R() * .7, Math.sin(a) * v * .7, .28 + R() * .25, 2.3, .6 + R() * .5, .30 + R() * .14, col); } }
  /** One footfall (power ~1) or a landing (power ~2) on a given surface. */
  impact(kind, x, z, power, snow) {
    const n = 8 * power | 0;
    if (kind === 1) { const w = [.95, 1.05, 1.15]; this.spray(x, z, 20 * power, .9 + power * .35, 1.5, w, 0, 1.35, 1.6); for (let i = 0; i < n; i++) { const a = i / n * 6.28; this.add(x + Math.cos(a) * .5, .1, z + Math.sin(a) * .5, Math.cos(a) * 3.2 * power, 2.4 + power * 1.5, Math.sin(a) * 2.6 * power, .12, .5, .45, .26, w, 7); } this.spray(x, z, 14 * power, .5 + power * .2, -2, w, 0, .8, 1.2); }
    else if (kind === 2) { const m = [.062, .046, .036]; this.spray(x, z, 17 * power, .75 + power * .3, 1, m, 0, 2.1, .5); for (let i = 0; i < 4 * power; i++) this.add(x, .1, z + (Math.random() - .5), (Math.random() - .5) * 3, 1.2 + Math.random() * 2, (Math.random() - .5) * 2, .15, .3, .5, .7, m, 8); }
    else if (kind === 3) { this.spray(x, z, 12 * power, .8, 1, [1.1, 1.3, 1.45], 0, .9); this.burst(x, z, 2 * power | 0, .5, -1, [.95, 1.05, 1.15]); }
    else this.burst(x, z, n * (1 + snow * .5) | 0, .55 + power * .32, -1.5);
  }
  update(dt, dx) { this.p.forEach((p, i) => { if (p.life > 0) { p.life -= dt; const k = Math.min(1, 1 - p.life / p.max), d = Math.exp(-dt * (p.grav ? .6 : 2.1)); p.vx *= d; p.vz *= d; if (p.grav) p.vy -= p.grav * dt; else p.vy *= d; p.x += p.vx * dt - dx; p.y = Math.max(.03, p.y + p.vy * dt); p.z += p.vz * dt; p.r += p.vr * dt; if (p.grav && p.y <= .031) { p.vx = p.vz = 0; p.stretch = 0; p.life -= dt * 3; }
      this.a.setXYZW(i, p.x, p.y, p.z, p.size + p.grow * Math.sqrt(k)); const v = p.stretch ? Math.hypot(p.vx, p.vy) : 0; this.b.setXYZ(i, p.grav ? p.alpha * (k < .8 ? 1.4 : 0) : p.alpha * Math.min(1, k * 9) * (1 - k) ** 1.5, v ? Math.atan2(p.vy, p.vx) : p.r, 1 + v * .22 * p.stretch); this.c.setXYZ(i, p.col[0], p.col[1], p.col[2]); } else this.b.setX(i, 0); }); this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
}
export class Debris {                            // solid chunks: cactus flesh, splinters, stone, ice
  constructor(scene, N = 150) {
    this.N = N; this.p = Array.from({ length: N }, () => ({ on: 0 })); this.i = 0; const g = new THREE.IcosahedronGeometry(1, 0), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const h = Math.abs(Math.sin(q.getX(i) * 12.9 + q.getY(i) * 78.2 + q.getZ(i) * 37.7) * 43758.5) % 1; q.setXYZ(i, q.getX(i) * (.6 + h * .6), q.getY(i) * (.6 + h * .6), q.getZ(i) * (.6 + h * .6)); } g.computeVertexNormals();
    const m = this.m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ roughness: .7 }), { key: 'chunk' }), N); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m);
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3(); this.clear();
  }
  clear() { for (const p of this.p) p.on = 0; this.dirty = true; this.update(0, 0); }
  burst(x, y, z, n, vx, vy, size, col, long = 1) { const R = Math.random; for (let i = 0; i < n; i++) { const p = this.p[this.i = (this.i + 1) % this.N], s = size * (.35 + R() ** 2 * 1.3), k = .7 + R() * .6; Object.assign(p, { on: 1, x: x + (R() - .5) * .7, y: y * (.3 + R() * .9), z: z + (R() - .5) * .7, vx: vx * (.3 + R() * .9), vy: vy * (.2 + R()), vz: (R() - .5) * vx * .7, a: R() * 6, b: R() * 6, wa: (R() - .5) * 22, wb: (R() - .5) * 22, s, l: s * long * (.7 + R() * .6) }); this.m.instanceColor.setXYZ(this.i, col[0] * k, col[1] * k, col[2] * k); } this.m.instanceColor.needsUpdate = true; this.dirty = true; }
  update(dt, dx) { if (!this.dirty) return; let any = 0; this.p.forEach((p, i) => { if (p.on) { any = 1; p.vy -= 22 * dt; p.x += p.vx * dt - dx; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.wa * dt; p.b += p.wb * dt; const f = p.s * .55; if (p.y < f) { p.y = f; p.vy = p.vy < -2 ? -p.vy * .36 : 0; const q = p.vy ? .62 : Math.exp(-dt * 7); p.vx *= q; p.vz *= q; p.wa *= q; p.wb *= q; } if (p.x < -45) p.on = 0; this.M.compose(this.P.set(p.x, p.y, p.z), this.Q.setFromEuler(this.E.set(p.a, p.b, 0)), this.S.set(p.l, p.s, p.s)); } else this.M.makeScale(0, 0, 0); this.m.setMatrixAt(i, this.M); }); this.m.instanceMatrix.needsUpdate = true; this.m.visible = !!any; this.dirty = !!any; }
}
export class Prints {
  constructor(scene, N = 36) { const tex = printTexture(), mk = (color, opacity) => patch(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, color })); const g = new THREE.PlaneGeometry(1.95, 1.7).rotateX(-Math.PI / 2); this.m = Array.from({ length: N }, () => { const m = new THREE.Mesh(g, this.mat ||= mk(0x1a0d06, .42)); this.white ||= mk(0x5d7391, .62); m.position.set(-999, .035, 0); scene.add(m); return m; }); this.i = 0; }
  add(x, z, snow) { const m = this.m[this.i = (this.i + 1) % this.m.length]; m.material = snow ? this.white : this.mat; m.position.set(x + .42, .035, z); m.rotation.y = -Math.sign(z) * .06; }
  update(dx) { for (const m of this.m) m.position.x -= dx; }
}
