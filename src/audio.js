// Steps, weather, splashes and pterosaurs are synthesised here at start-up; the T-Rex's voice and the music are recordings.
import { SR, TAU, rnd, clamp, env, bp, lp, norm, render } from './dsp.js';
import { Music } from './music.js';
import LOUD from './assets/loud-roar.mp3?url';
import QUIET from './assets/quiet-roar.mp3?url';
import LOSING from './assets/losing.mp3?url';

// The T-Rex's own voice is recorded: a loud roar, a low growl and its cry when it falls.
const VOICE = { roar: LOUD, growl: QUIET, cry: LOSING };
const step = (k, heavy) => { const a = lp(150), b = bp(900 + k * 260, .8), c = lp(420); let ph = 0; const grit = Array.from({ length: 16 }, () => [Math.random() ** 1.6 * .22, .3 + Math.random()]);
  return render(heavy ? 1.1 : .6, t => { const f = (heavy ? 30 : 36) + (heavy ? 62 : 58) * Math.exp(-t * 26); ph += TAU * f / SR; let g = 0; for (const [o, m] of grit) if (t > o) g += m * Math.exp(-(t - o) * 170); return Math.tanh(Math.sin(ph) * env(t, .004, heavy ? .24 : .12) * 1.9) * .9 + a(rnd()) * env(t, .003, .07) * 2.2 + c(rnd()) * env(t, .012, heavy ? .22 : .09) * .8 + b(rnd()) * (g * .17 + env(t, .02, heavy ? .3 : .08) * .12); }); };
const loop = (sec, f) => { const x = SR * .5 | 0, n = sec * SR | 0, r = render(sec + .5, f), a = r.slice(0, n); for (let i = 0; i < x; i++) { const k = i / x; a[i] = r[i] * Math.sqrt(k) + r[n + i] * Math.sqrt(1 - k) * (1 - (i > x - 1500 ? 0 : 0)); } return a; };

export class Sound {
  constructor() { this.muted = this.quiet = false; try { const m = localStorage.getItem('hc.mute'); this.muted = m === '1'; this.quiet = m === '2'; } catch {} this._synth(); }
  _synth() {                                     // done while loading, so the first key press never stalls
    const mk = a => a;
    this.music = new Music(); this.files = Object.entries(VOICE).map(([k, url]) => [k, fetch(url).then(r => r.arrayBuffer())]); for (const [, f] of this.files) f.catch(() => {});
    this.raw = { steps: [0, 1, 2, 3].map(k => mk(step(k, false))), land: mk(step(1, true)),
      breath: [0, 1].map(k => { const a = bp(k ? 420 : 620, 1.1), b = bp(1500, 1), g = lp(300); return mk(render(.34, t => (a(rnd()) + b(rnd()) * .35 + g(rnd()) * .3 * (1 + Math.sin(TAU * 31 * t))) * Math.sin(Math.min(1, t / .34) * Math.PI) ** 1.4)); }),
      screech: [0, 1].map(k => { let p = 0; const a = bp(2300, 2.2), b = bp(3900, 3); return mk(render(.85, t => { const f = (900 + k * 190) * (1 + .75 * Math.sin(Math.min(1, t * 3.1) * Math.PI) * Math.exp(-t * 1.2)) * (1 + .045 * Math.sin(TAU * 38 * t)); p += TAU * f / SR; const s = Math.tanh(2.6 * Math.sin(p + 1.9 * Math.sin(p * .5) + .9 * Math.sin(p * 2.01))) + rnd() * .55; return (a(s) + b(s) * .8 + s * .08) * env(t, .03, .26) * (.7 + .3 * Math.sin(TAU * 38 * t)); })); }),
      crunch: mk((() => { const g = Array.from({ length: 34 }, () => [Math.random() ** 2 * .5, Math.random(), bp(500 + Math.random() * 2600, 3)]), l = lp(210); return render(1, t => { let s = l(rnd()) * env(t, .003, .16) * 3.4; for (const [o, m, f] of g) if (t > o && t < o + .06) s += f(rnd()) * m * 2.4 * Math.exp(-(t - o) * 85); return Math.tanh(s * 1.4); }); })()),
      splash: [0, 1].map(k => { const a = bp(1300 + k * 300, .7), b = bp(3600, .8), l = lp(240), P = Array.from({ length: 13 }, () => [.05 + Math.random() * .4, 500 + Math.random() * 1100, Math.random()]); return mk(render(.75, t => { let s = a(rnd()) * env(t, .008, .10) * 2 + b(rnd()) * env(t, .03, .16) + l(rnd()) * env(t, .003, .05) * 3; for (const [o, f, m] of P) if (t > o) { const q = t - o; s += Math.sin(TAU * f * q * (1 + q * 6)) * Math.exp(-q * 55) * m * .35; } return Math.tanh(s); })); }),
      squelch: [0, 1].map(k => { const a = bp(520, 3), b = bp(1150, 4), l = lp(160); return mk(render(.5, t => { if ((t * SR | 0) % 32 === 0) { a.set(300 + 900 * Math.min(1, t * (4 + k))); b.set(900 + 700 * Math.sin(t * 14)); } const g = .5 + .5 * Math.sin(TAU * (26 + k * 9) * t); return Math.tanh((a(rnd()) * 3 * env(t, .05, .13) + b(rnd()) * 1.6 * env(t, .09, .08)) * g + l(rnd()) * env(t, .003, .07) * 4); })); }),
      snow: [0, 1].map(() => { const a = bp(2500, .7), b = bp(700, 1), G = Array.from({ length: 26 }, () => [Math.random() * .22, Math.random()]); return mk(render(.36, t => { let g = 0; for (const [o, m] of G) if (t > o) g += m * Math.exp(-(t - o) * 210); return (a(rnd()) + b(rnd())) * (g + .25 * env(t, .03, .08)); })); }),
      crack: mk((() => { const F = [bp(2900, 9), bp(4700, 11), bp(1700, 7)], l = lp(200), G = Array.from({ length: 24 }, () => [Math.random() ** 2 * .7, Math.random()]); return render(1, t => { let g = 2 * Math.exp(-t * 240); for (const [o, m] of G) if (t > o) g += m * Math.exp(-(t - o) * 190); const n = rnd() * g; return F.reduce((s, f) => s + f(n) * 1.6, 0) + l(rnd()) * env(t, .002, .06) * 2; }); })()),
      slide: mk((() => { const a = bp(420, .8), b = bp(1700, .7), l = lp(110); return render(1.5, t => (a(rnd()) + b(rnd()) * .5 + l(rnd()) * 3 * (.6 + .4 * Math.sin(t * 61))) * Math.min(1, t / .03) * Math.exp(-t * 2.3)); })()),
      birds: mk((() => { const C = Array.from({ length: 17 }, () => ({ o: Math.random() * 8, f: 2300 + Math.random() * 2300, n: 2 + (Math.random() * 5 | 0), s: Math.random() * 1.2 - .5, r: .09 + Math.random() * .08, g: .3 + Math.random() * .7 })); let ph = 0; return loop(9, t => { let s = 0; for (const c of C) { const q = t % 9 - c.o; if (q < 0 || q > c.n * c.r) continue; const u = (q % c.r) / c.r; s += Math.sin(TAU * c.f * q + 9 * c.s * Math.sin(u * Math.PI) + 2 * Math.sin(TAU * 32 * q)) * Math.sin(u * Math.PI) ** 2 * c.g; } return s; }); })()),
      thunder: mk((() => { const a = lp(150), b = lp(70), c = bp(900, .6), L = Array.from({ length: 9 }, (_, i) => [i * .22 + Math.random() * .3, .4 + Math.random()]); return render(4.6, t => { let e = 0; for (const [o, m] of L) if (t > o) e += m * Math.exp(-(t - o) * 2.6) * Math.min(1, (t - o) * 30); return Math.tanh((a(rnd()) * 3 + b(rnd()) * 5) * e * Math.exp(-t * .45) + c(rnd()) * Math.exp(-t * 9) * .8); }); })()),
      flutter: mk((() => { const a = bp(700, 1), b = bp(2600, 1.2); return render(1.5, t => (a(rnd()) + b(rnd()) * .3) * Math.max(0, Math.sin(TAU * (15 - t * 2) * t)) ** 2 * Math.exp(-t * 2.2) * Math.min(1, t * 20)); })()),
      rain: mk((() => { const a = bp(5200, .5), b = bp(1500, .5); return loop(4, () => a(rnd()) * (Math.random() < .3 ? 1.7 : .8) + b(rnd()) * .5); })()),
      drum: mk((() => { let p = 0; const l = lp(320); return render(1.5, t => { p += TAU * (46 + 30 * Math.exp(-t * 18)) / SR; return Math.sin(p) * env(t, .003, .38) + l(rnd()) * env(t, .002, .05); }); })()),
      wind: mk((() => { const a = lp(260), b = lp(90), d = bp(520, 1.4); return loop(8, t => (a(rnd()) * 1.6 + b(rnd()) * 3) * (.75 + .25 * Math.sin(TAU * t / 8)) + d(rnd()) * .35 * (.5 + .5 * Math.sin(TAU * t / 4 + 1))); })()),
      hiss: mk((() => { const a = bp(3800, .7); return loop(4, () => a(rnd())); })()),
      night: mk(loop(6, t => { let s = 0; for (const [f, r, o] of [[4150, 15, 0], [4480, 13, 1.3], [3720, 17, 2.1]]) { const g = Math.max(0, Math.sin(TAU * r * t)) ** 2 * (Math.sin(TAU * t / 1.5 + o) > .1 ? 1 : 0); s += Math.sin(TAU * f * t) * g; } return s; })) };
  }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.ctx = new AC(), mk = a => { const b = c.createBuffer(1, a.length, SR); b.copyToChannel(a, 0); return b; };
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .9; const press = (t, r, a) => { const n = c.createDynamicsCompressor(); n.threshold.value = t; n.ratio.value = r; n.attack.value = a; return n; };
    // The music has a lane of its own. Sharing one with the effects, every footstep pushed it down and a run all but buried it.
    const out = this.out = press(-3, 20, .002), trim = c.createGain(); trim.gain.value = .8; trim.connect(out); out.connect(c.destination); this.master.connect(press(-14, 5, .004)).connect(trim); this.song = c.createGain(); this.song.gain.value = this.muted ? 0 : .9; this.song.connect(press(-14, 5, .004)).connect(out);
    // canyon reverb
    const ir = c.createBuffer(2, c.sampleRate * 2.6 | 0, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k), l = lp(2600); for (let i = 0; i < d.length; i++) { const t = i / SR; l.set(3200 * Math.exp(-t * 1.5) + 200); d[i] = l(rnd()) * Math.exp(-t * 2.5) * (t < .03 ? .2 : 1) + (Math.abs(t - .31 - k * .05) < .004 || Math.abs(t - .62 + k * .04) < .005 ? rnd() * .35 : 0); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .8; this.rev.connect(rg).connect(this.master);
    this.b = Object.fromEntries(Object.entries(this.raw).map(([k, v]) => [k, Array.isArray(v) ? v.map(mk) : mk(v)]));
    for (const [k, f] of this.files) f.then(d => c.decodeAudioData(d)).then(b => { this.b[k] = b; }).catch(e => console.warn('Sound unavailable', k, e)); this.files = [];
    this.music.level = this.quiet ? 0 : 1; this.music.connect(c, this.song);
    const bed = (buf, g) => { const s = c.createBufferSource(), n = c.createGain(); s.buffer = buf; s.loop = true; n.gain.value = g; s.connect(n).connect(this.master); s.start(); return n; };
    this.wind = bed(this.b.wind, .22); this.hiss = bed(this.b.hiss, 0); this.nightG = bed(this.b.night, 0); this.birdG = bed(this.b.birds, 0); this.rainG = bed(this.b.rain, 0); this.beat = 0;
  }
  play(b, { g = 1, rate = 1, pan = 0, rev = .15, delay = 0, from = 0, len = 0 } = {}) { const c = this.ctx; if (!c || !b) return; if (Array.isArray(b)) b = b[Math.random() * b.length | 0]; const s = c.createBufferSource(), n = c.createGain(), p = c.createStereoPanner(), r = c.createGain(); s.buffer = b; s.playbackRate.value = rate; n.gain.value = g; p.pan.value = pan; r.gain.value = rev; s.connect(n).connect(p); p.connect(this.master); p.connect(r).connect(this.rev); const t = c.currentTime + delay; if (len) { n.gain.setValueAtTime(0, t); n.gain.linearRampToValueAtTime(g, t + .03); n.gain.setValueAtTime(g, t + len * .45); n.gain.linearRampToValueAtTime(0, t + len); s.start(t, from, len * rate + .05); } else s.start(t, from); return s; }
  /** surface: 0 ground, 1 water, 2 mud, 3 ice, 4 snow */
  ground(k, g = 1) { if (!this.ctx || !k) return; const b = [0, this.b.splash, this.b.squelch, this.b.crack, this.b.snow][k]; this.play(b, { g: g * [0, .5, .6, .16, .34][k], rate: .85 + Math.random() * .3, pan: -.1, rev: .14 }); }
  step(v) { if (this.ctx) this.play(this.b.steps, { g: .50 + v * .22, rate: .88 + Math.random() * .2 + v * .06, pan: -.1, rev: .10 }); }
  breath(k, v) { if (this.ctx) this.play(this.b.breath[k], { g: .10 + v * .08, rate: .8 + v * .35, rev: .05 }); }
  /** The effort of a leap: a short piece of the growl, never quite the same one. */
  jump() { if (this.ctx) this.play(this.b.growl, { g: .8, from: .55 + Math.random() * .9, len: .42, rate: 1.05 + Math.random() * .2, rev: .2 }); }
  land(v) { if (this.ctx) this.play(this.b.land, { g: .65 + v * .35, rate: .95 + Math.random() * .1, rev: .3 }); }
  roar() { if (this.ctx) this.play(this.b.roar, { g: .7, rate: .97 + Math.random() * .06, rev: .4 }); }
  growl() { if (this.ctx) this.play(this.b.growl, { g: 1.1, rate: .96 + Math.random() * .08, rev: .3 }); }
  die() { this.play(this.b.cry, { g: 1.2, rate: .97 + Math.random() * .06, rev: .4, delay: .03 }); }
  smash(how) { this.play(how === 'shatter' ? this.b.crack : this.b.crunch, { g: how === 'stay' ? .7 : 1, rate: how === 'crumble' ? .7 : .95, rev: .3 }); }
  body() { this.play(this.b.land, { g: 1, rate: .72, rev: .5 }); this.play(this.b.slide, { g: .6, rev: .2 }); }
  flop() { this.play(this.b.land, { g: .45, rate: 1.35, rev: .3 }); }
  hurt() { this.play(this.b.screech, { g: .7, rate: .72, pan: .1, rev: .6 }); }
  screech(d) { if (this.ctx) this.play(this.b.screech, { g: .42, rate: .85 + Math.random() * .3, pan: .45, rev: .6 }); }
  thunder(far) { if (this.ctx) this.play(this.b.thunder, { g: .75 - far * .25, rate: 1.1 - far * .3, pan: .2, rev: .5, delay: far * 1.6 }); }
  flutter() { if (this.ctx) this.play(this.b.flutter, { g: .16, rate: .9 + Math.random() * .2, pan: .3, rev: .15 }); }
  call() { if (this.ctx) this.play(this.b.growl, { g: .3, rate: .62 + Math.random() * .1, pan: .5, rev: .9 }); }
  mark() { if (this.ctx) for (const [d, r, g] of [[0, 1, .7], [.16, 1.12, .5], [.32, .8, .85]]) this.play(this.b.drum, { g, rate: r, rev: .6, delay: d }); }
  update(speed, night, air, w = [1, 0, 0, 0, 0], storm = 0) { const c = this.ctx; if (!c) return; const t = c.currentTime; this.rainG.gain.setTargetAtTime(storm * (1 - w[4]) * .16, t, .4); const s = clamp((speed - 5) / 28); this.wind.gain.setTargetAtTime((.16 + s * .30 + air * .10) * (1 + w[3] * .35 + w[4] * .5 - w[2] * .35), t, .25); this.birdG.gain.setTargetAtTime((w[2] * .05 + w[1] * .02) * (1 - night), t, .8); this.hiss.gain.setTargetAtTime(s * s * .045, t, .3); this.nightG.gain.setTargetAtTime(night * .022 * (1 - w[4]) * (1 - s * .5), t, 1); }
  /** One button, three settings: everything, no music, silence. */
  next() { if (this.muted) { this.muted = this.quiet = false; } else if (this.quiet) { this.quiet = false; this.muted = true; } else this.quiet = true; try { localStorage.setItem('hc.mute', this.muted ? '1' : this.quiet ? '2' : '0'); } catch {} if (this.ctx) { for (const n of [this.master, this.song]) n.gain.setTargetAtTime(this.muted ? 0 : .9, this.ctx.currentTime, .04); this.music.volume(this.quiet ? 0 : 1); } }
  get label() { return this.muted ? 'Sound off' : this.quiet ? 'Music off' : 'Sound on'; }
  suspend() { this.ctx?.suspend(); } resume() { this.ctx?.resume().catch(() => {}); }
}
