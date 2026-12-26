import * as THREE from 'three';
import { U, rng, hypot } from './common.js';
import { weights } from './biomes.js';

// Puddles, mud and ice lying on the track. They are drawn inside the ground shader, so they share its light and relief.
export const WATER = 1, MUD = 2, ICE = 3;
const CHANCE = [[.30, 0, 0], [.42, .34, 0], [.40, .55, 0], [.55, .22, .05], [.05, .06, .85]]; // per landscape
U.uPat = { value: Array.from({ length: 7 }, () => new THREE.Vector4(1e5, 1, 1, 0)) };
U.uRip = { value: Array.from({ length: 10 }, () => new THREE.Vector4(1e5, 0, 9, 0)) };
export class Path {
  constructor() { this.list = []; this.next = 70; this.rip = Array.from({ length: 10 }, () => ({ x: 0, z: 0, a: 9, p: 0 })); this.i = 0; }
  add(x, type, hx = 3.4, hz = 1.9) { this.list.push({ x, type, hx, hz }); }
  schedule(w) {
    while (this.next < w + 260) { const x = this.next, r = Math.random, b = weights(x), c = [0, 1, 2].map(k => b.reduce((s, v, i) => s + v * CHANCE[i][k], 0)); let q = r(), t = 0; for (let k = 0; k < 3; k++) if (!t) { if (q < c[k]) t = k + 1; else q -= c[k]; }
      if (t) this.add(x, t, 2.6 + r() * (t === MUD ? 4.5 : 2.6), 1.5 + r() * 1.1); this.next += 16 + r() * 34; }
  }
  /** What is underfoot, given absolute x. */
  at(x, z = 0) { for (const p of this.list) if (hypot((x - p.x) / p.hx, z / p.hz) < .88) return p.type; return 0; }
  ripple(x, z, power) { Object.assign(this.rip[this.i = (this.i + 1) % 10], { x, z, a: 0, p: power }); }
  update(dt, w) {
    this.schedule(w); this.list = this.list.filter(p => p.x > w - 45); const near = this.list.slice(0, 7);
    U.uPat.value.forEach((v, i) => { const p = near[i]; p ? v.set(p.x - w, p.hx, p.hz, p.type) : v.set(1e5, 1, 1, 0); });
    this.rip.forEach((r, i) => { r.a += dt; U.uRip.value[i].set(r.x - w, r.z, r.a, r.a < 3 ? r.p : 0); });
  }
}
export const PATH_GLSL = `uniform vec4 uPat[7]; uniform vec4 uRip[10];`;
