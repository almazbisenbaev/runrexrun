// Small building blocks for making sound from numbers.
export const SR = 44100, TAU = Math.PI * 2, rnd = () => Math.random() * 2 - 1, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) / d);
export const bp = (f, q) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, a1, a2; const set = f => { const w = TAU * f / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al; b0 = al / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0; }; set(f); const g = x => { const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; g.set = set; return g; };
export const lp = f => { let y = 0; const g = x => y += (x - y) * g.k; g.k = 1 - Math.exp(-TAU * f / SR); g.set = f => g.k = 1 - Math.exp(-TAU * f / SR); return g; };
export function norm(a, p = .9) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); for (let i = 0; i < a.length; i++) a[i] *= p / m; return a; }
export const render = (sec, f) => { const n = sec * SR | 0, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = f(i / SR, i); const e = Math.min(1500, n >> 2); for (let i = 0; i < e; i++) a[n - 1 - i] *= i / e; return norm(a); };
