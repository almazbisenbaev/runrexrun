import { SR, TAU, rnd, clamp, env, bp, lp, norm, render } from './dsp.js';

// The band by the fire: skin drums, bones, seed rattles, a bone flute and a group that chants. All of it is synthesised,
// and the tune is written out below, sixteen steps to the bar. D minor pentatonic, 3-3-4-2-4 feel.
const skin = (f0, f1, drop, dec, slap, sec) => { const n = lp(900), c = bp(1500, .8); let p = 0, q = 0, s = 0; return render(sec, t => { const f = f1 + (f0 - f1) * Math.exp(-t * drop); p += TAU * f / SR; q += TAU * f * 1.593 / SR; s += TAU * f * 2.14 / SR; return Math.tanh((Math.sin(p) * env(t, .002, dec) + .45 * Math.sin(q) * env(t, .002, dec * .38) + .28 * Math.sin(s) * env(t, .002, dec * .22)) * 1.7) + (n(rnd()) * 1.6 + c(rnd()) * .7) * slap * env(t, .001, .022); }); };
const bone = f => { const a = bp(f, 14), b = bp(f * 1.62, 16), c = bp(f * 2.7, 12); return render(.22, t => { const x = t < .0015 ? rnd() * 14 : 0; return (a(x) + .7 * b(x) + .4 * c(x)) * Math.exp(-t * 16); }); };
const rattle = d => { const a = bp(5200, .9), b = bp(7800, 1); return render(.16, t => (a(rnd()) + b(rnd()) * .7) * Math.min(1, t / .012) * Math.exp(-Math.max(0, t - .012) / d) * (.6 + .4 * Math.sin(TAU * 90 * t))); };
const wood = f => { let p = 0, q = 0, s = 0; const n = lp(1400); return render(.75, t => { p += TAU * f / SR; q += TAU * f * 3.93 / SR; s += TAU * f * 9.2 / SR; return Math.sin(p) * env(t, .002, .24) + .34 * Math.sin(q) * env(t, .001, .07) + .12 * Math.sin(s) * env(t, .001, .025) + n(rnd()) * .5 * env(t, .001, .006); }); };
function flute(f, sec) { const b = bp(f, 7), h = bp(f * 2.02, 5), w = lp(3500); let p = 0; return render(sec, t => { const vib = Math.sin(TAU * 5.1 * t) * .009 * clamp((t - .22) * 4), scoop = -.055 * Math.exp(-t * 26), a = Math.min(1, t / .035) * (.92 + .08 * Math.sin(TAU * 5.1 * t + 1)); p += TAU * f * (1 + vib + scoop) / SR; const n = rnd(), chiff = 1 + 3.2 * Math.exp(-t * 32); return a * (Math.sin(p) + .24 * Math.sin(2 * p + .4) + .13 * Math.sin(3 * p) + .04 * Math.sin(4 * p) + (b(n) * .55 + h(n) * .25 + w(n) * .035) * chiff); }); }
/** Several rough throats at once, gliding from one vowel to another. */
function voices(f, sec, from, to, att) { const V = Array.from({ length: 6 }, (_, i) => ({ d: 1 + (i - 2.5) * .006 + rnd() * .004, o: Math.random() * .028, p: Math.random(), v: 4 + Math.random() * 1.6, g: i > 3 ? .5 : 1, m: i > 3 ? 2 : 1 })), F = from.map((x, k) => bp(x, [5, 7, 9][k])), n = bp(1600, .8);
  return render(sec, (t, i) => { let s = 0; for (const v of V) { const u = t - v.o; if (u < 0) continue; const q = f * v.m * v.d * (1 + .010 * Math.sin(TAU * v.v * u) - .07 * Math.exp(-u * 20) - .022 * clamp((u - sec * .62) * 3)); v.p = (v.p + q / SR) % 1; s += (Math.exp(-v.p * 7) * 2 - .28) * v.g; } if (i % 64 === 0) { const k = clamp(t / sec * 1.7); F.forEach((b, j) => b.set(from[j] + (to[j] - from[j]) * k)); }
    const x = s * .25 + rnd() * .05, e = Math.min(1, t / att) * (t > sec * .55 ? Math.exp(-(t - sec * .55) * 7 / sec) : 1); return Math.tanh((F[0](x) * 2.3 + F[1](x) * 1.5 + F[2](x) * .5 + n(rnd()) * .05 * Math.exp(-t * 14)) * 1.6) * e; }); }
const O = [430, 820, 2500], A = [740, 1220, 2550], EY = [430, 1950, 2600];

const N = { D: 0, F: 3, G: 5, A: 7, C: 10 }, st = s => N[s[0]] + 12 * +s[1];         // semitones above D0
// [step, note, length], over four bars
const TUNE_A = [[0, 'A4', 3], [3, 'C5', 3], [6, 'D5', 4], [10, 'C5', 2], [12, 'A4', 4], [16, 'G4', 3], [19, 'A4', 3], [22, 'F4', 4], [26, 'D4', 6], [32, 'A4', 3], [35, 'C5', 3], [38, 'D5', 4], [42, 'F5', 2], [44, 'D5', 4], [48, 'C5', 3], [51, 'A4', 3], [54, 'G4', 2], [56, 'A4', 8]];
const TUNE_B = [[0, 'D5', 3], [3, 'D5', 3], [6, 'F5', 4], [10, 'D5', 2], [12, 'C5', 4], [16, 'D5', 3], [19, 'C5', 3], [22, 'A4', 10], [32, 'G4', 3], [35, 'A4', 3], [38, 'C5', 4], [42, 'A4', 2], [44, 'G4', 4], [48, 'F4', 3], [51, 'G4', 3], [54, 'D4', 10]];
const CHANT = [[0, 'D3', 'ho'], [3, 'D3', 'ho'], [6, 'F3', 'hey'], [12, 'D3', 'ho'], [16, 'D3', 'ho'], [19, 'D3', 'ho'], [22, 'G3', 'hey'], [32, 'D3', 'ho'], [35, 'D3', 'ho'], [38, 'F3', 'hey'], [44, 'G3', 'ho'], [48, 'A3', 'hey'], [54, 'D3', 'ho']];
const LOGS = [[0, 'D3'], [3, 'D3'], [6, 'F3'], [10, 'G3'], [12, 'D3'], [16, 'D3'], [19, 'D3'], [22, 'C3'], [26, 'A2'], [28, 'C3'], [32, 'D3'], [35, 'D3'], [38, 'F3'], [42, 'A3'], [44, 'G3'], [48, 'F3'], [51, 'G3'], [54, 'D3'], [58, 'A2'], [60, 'C3']];
const at = (o, s) => o[s] || 0, BIG = { 0: 1, 3: .5, 6: .85, 10: .9, 14: .45 }, HI = { 2: .35, 4: .8, 5: .3, 11: .55, 12: .85, 13: .35 }, LO = { 7: .5, 9: .35, 15: .6 }, CLACK = { 0: .8, 3: .6, 6: .8, 10: .6, 12: .8 };
const FILL = { 0: 1, 2: .6, 3: .7, 4: .9, 6: .6, 7: .7, 8: 1, 10: .7, 11: .8, 12: 1, 13: .8, 14: .9, 15: 1 };
// the song: how many bars, and who plays
const SONG = [{ bars: 2, clack: 1, seeds: 1 }, { bars: 8, clack: 1, seeds: 1, toms: 1, flute: 1 }, { bars: 8, seeds: 1, toms: 1, logs: 1, chant: 1 }, { bars: 8, clack: 1, seeds: 1, toms: 1, logs: 1, flute: 1, huh: 1 }, { bars: 4, toms: 1, solo: 1, huh: 1 }, { bars: 8, clack: 1, seeds: 1, toms: 1, logs: 1, chant: 1, flute: 1 }];
const BAR = SONG.flatMap(s => Array.from({ length: s.bars }, (_, i) => ({ ...s, i, last: i === s.bars - 1 })));

export function bandRaw() {
  return { big: skin(118, 61, 34, .34, .5, 1), hi: skin(262, 205, 40, .15, .55, .5), lo: skin(190, 142, 40, .19, .5, .55), clackA: bone(1750), clackB: bone(2300), seeds: rattle(.03), swish: rattle(.075), wood: wood(146.83), flute: [flute(440, 1.5), flute(587.33, 1.5)], ho: voices(146.83, .62, O, O, .022), hey: voices(146.83, .95, EY, A, .022), huh: voices(110, .30, A, O, .008) };
}
export class Music {
  constructor(ctx, out, raw, reverb) { const mk = a => { const b = ctx.createBuffer(1, a.length, SR); b.copyToChannel(a, 0); return b; }; this.c = ctx; this.b = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v.map(mk) : mk(v)]));
    this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(out); this.send = ctx.createGain(); this.send.gain.value = .22; this.send.connect(this.bus); if (reverb) { this.wet = ctx.createConvolver(); this.wet.buffer = reverb; const g = ctx.createGain(); g.gain.value = .5; this.send.disconnect(); this.send.connect(this.wet).connect(g).connect(this.bus); } this.n = 0; this.at = 0; this.on = false; this.level = 1; this.entry = 0; }
  /** Every run opens with the drums, then joins the song at a different place, so short runs do not always hear the same bars. */
  start() { const c = this.c, t = c.currentTime; this.on = true; this.at = t + .12; this.n = 0; this.jump = [0, 16, 8, 24][this.entry++ % 4]; this._level(t, .05); }
  stop(hit) { if (!this.on) return; const c = this.c, t = c.currentTime; this.on = false; if (hit) { this._hit(this.b.big, t + .02, 1, .8); this._hit(this.b.huh, t + .02, .6, .8); } this.bus.gain.cancelScheduledValues(t); this.bus.gain.setTargetAtTime(0, t + .15, .32); }
  volume(v) { this.level = v; if (this.on) this._level(this.c.currentTime, .08); }
  _level(t, k) { this.bus.gain.cancelScheduledValues(t); this.bus.gain.setTargetAtTime(.56 * this.level, t, k); }
  _hit(buf, t, g, rate = 1, pan = 0, len = 0, wet = 0) { const c = this.c, s = c.createBufferSource(), a = c.createGain(), p = c.createStereoPanner(); s.buffer = buf; s.playbackRate.value = rate; a.gain.value = g; p.pan.value = pan; if (len) { a.gain.setValueAtTime(g, t + len * .82); a.gain.setTargetAtTime(0, t + len * .82, .035); } s.connect(a).connect(p).connect(this.bus); if (wet) a.connect(this.send); s.start(t); if (len) s.stop(t + len + .25); s.onended = () => { a.disconnect(); p.disconnect(); }; }
  _step(n, t, d, drive) {
    const bar = n >> 4, s = n & 15, i = bar < 2 ? bar : 2 + (bar - 2 + this.jump) % (BAR.length - 2), B = BAR[i], q = s + (B.i % 4) * 16, h = v => v * (.9 + Math.random() * .2), j = () => t + Math.random() * .006, b = this.b; let v;
    if (B.solo) { if (v = at(FILL, (s + B.i * 3) % 16)) this._hit(s % 3 ? b.hi : b.lo, j(), h(v * .5), 1 + ((s * 7) % 5) * .03, s % 2 ? .3 : -.3, 0, 1); if (s % 4 === 0) this._hit(b.big, j(), h(.95)); }
    else { if (v = at(BIG, s)) this._hit(b.big, j(), h(v)); if (B.toms) { if (v = at(HI, s)) this._hit(b.hi, j(), h(v * .55), 1, .28, 0, v > .7); if (v = at(LO, s)) this._hit(b.lo, j(), h(v * .6), 1, -.28); } if (B.last && s > 9) this._hit(s % 2 ? b.lo : b.hi, j(), h(.25 + (s - 9) * .06), .95 + s * .012, -.2); }
    if (B.clack && (v = at(CLACK, s))) this._hit(s % 4 ? b.clackB : b.clackA, j(), h(v * .30), 1, .45, 0, 1);
    if (B.seeds) { if (s % 2 === 0) this._hit(s % 4 === 2 ? b.swish : b.seeds, j(), h(s % 4 === 2 ? .20 : .11), 1, -.5); else if (drive > .45) this._hit(b.seeds, j(), h(.06 + drive * .04), 1.1, -.5); }
    const near = (list, f) => { for (const e of list) if (e[0] === q) f(e); }, up = (x, base) => 2 ** ((st(x) - base) / 12);
    if (B.logs) near(LOGS, e => this._hit(b.wood, j(), h(.42), up(e[1], 36), -.12));
    if (B.chant) near(CHANT, e => this._hit(b[e[2]], j(), h(e[2] === 'hey' ? .52 : .46), up(e[1], 36), 0, 0, 1));
    if (B.huh && (s === 4 || s === 12) && B.i % 2) this._hit(b.huh, j(), h(.36), s === 4 ? 1 : 1.12, .1, 0, 1);
    if (B.flute) near(B.i > 3 ? TUNE_B : TUNE_A, e => { const k = st(e[1]), hi = k >= 58; this._hit(b.flute[+hi], t + .004, h(B.chant ? .24 : .30), 2 ** ((k - (hi ? 60 : 55)) / 12), .12, e[2] * d, 1); });
  }
  /** Called every frame; writes the next third of a second into the sound card's diary. drive: 0 calm to 1 flat out. */
  tick(drive) { if (!this.on) return; const now = this.c.currentTime; if (this.at < now - .02) this.at = now + .05; while (this.at < now + .34) { const d = 60 / (106 + 22 * drive) / 4; this._step(this.n, this.at + (this.n & 1 ? d * .10 : 0), d, drive); this.at += d; this.n++; } }
}
