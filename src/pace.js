// Smoothness is not the number of frames but how evenly they arrive. This decides when to draw and how far time has moved,
// and asks for a lighter picture as soon as frames start to miss their beat. It touches nothing else, so it can be tested alone.
const RATES = [24, 30, 40, 48, 50, 60, 72, 75, 80, 90, 120, 144, 165, 240];
const LEAST = 28;                                // never fewer pictures a second than this
export class Pacer {
  constructor() { this.beat = 1000 / 60; this.every = 1; this.ticks = []; this.last = 0; this.prev = 0; this.carry = 0; this.n = this.late = this.sum = 0; this.bad = 0; this.wait = 40; this.share = 0; this.heard = 0; }
  get target() { return this.beat * this.every; }
  /** The highest number of beats per picture that still gives about 60 a second. */
  get full() { return Math.max(1, Math.floor(1000 / this.beat / 55)); }
  /** The slowest known rate that explains these intervals as whole beats, late ones included. */
  _rate(t) {
    const off = RATES.map(h => { const b = 1000 / h; let e = 0; for (const x of t) e += Math.abs(x - Math.max(1, Math.round(x / b)) * b); return e / t.length; }), best = Math.min(...off);
    return 1000 / RATES[off.findIndex(e => e <= best * 1.2 + .35)];
  }
  _mean(t, b) { let s = 0, n = 0; for (const x of t) { s += x; n += Math.max(1, Math.round(x / b)); } return s / n; }       // the average over many beats is far more exact than any single one
  /** Learns the screen's real rate from refreshes while nothing is being drawn; cost is what one picture takes (ms). */
  calibrate(intervals, cost) { const t = intervals.filter(x => x > 2 && x < 70); if (t.length > 5) this.beat = this._mean(t, this._rate(t)); this.every = cost > this.beat * .55 ? this.full : 1; }
  _listen(raw) {
    if (raw < 2 || raw > 70) return; const t = this.ticks; t.push(raw); if (t.length > 90) t.shift(); if (t.length < 30 || ++this.heard % 15) return;
    const b = this._rate(t), k = b / this.beat, slow = Math.round(k) >= 1 && Math.abs(k - Math.round(k)) < .08;       // a whole number of known beats is this device running late, not a slower screen
    this.beat = this._mean(t, slow ? this.beat : b); if (!slow) { this._fresh(); this.every = Math.min(Math.max(this.every, k < 1 ? this.full : 1), Math.max(1, Math.floor(1000 / this.beat / LEAST))); }
  }
  _fresh(w = 20) { this.n = this.late = this.sum = this.bad = 0; this.wait = w; }
  /** Call on every screen refresh. Returns the seconds to move on by, or 0 when this refresh is to be left out. */
  tick(now) {
    if (this.prev) this._listen(now - this.prev); this.prev = now; if (!this.last) { this.last = now; this.raw = this.beat; return this.beat / 1000; }
    const raw = now - this.last; if (raw < this.target - this.beat * .5) return 0;      // measured in time, not by counting, so a late picture is followed by the next one on the beat
    this.last = now; this.raw = raw; const n = Math.round((raw + this.carry) / this.beat); let dt = raw;
    if (n >= 1 && n <= 6) { dt = n * this.beat; this.carry += raw - dt; } else this.carry = 0;
    this.missed = raw > this.target + this.beat * .5; if (raw < 100) { if (this.wait > 0) this.wait--; else { this.n++; this.sum += raw; if (this.missed) this.late++; } } return dt / 1000;
  }
  /** After about two seconds of pictures: 0 fine, 1 often late, 2 so often that it cannot wait. */
  verdict() {
    if (this.n < 110) return 0; const s = this.share = this.late / this.n; this.mean = this.sum / this.n; this.n = this.late = this.sum = 0; if (s < .05) { this.bad = 0; return 0; }
    this.bad++; return s > .12 ? 2 : this.bad > 1 ? 1 : 0;
  }
  /** Draw less often but evenly. Returns false when that would be too few. */
  slower(floor = LEAST) { const e = this.every + 1; if (1000 / (this.beat * e) < floor) return false; this.every = e; this._fresh(); return true; }
}

/** What to give up, and in what order, when pictures keep arriving late. */
export class Tuner {
  constructor(pacer, look) { Object.assign(this, { pacer, look, step: null, blunt: false, on: true }); }    // look: { scale, low, plants, resize(s), fewer(on), save() }
  frame(resting) {
    const p = this.pacer, L = this.look; if (!this.on) return; const v = p.verdict(); if (v) this.due = v; else if (p.n === 0 && p.wait <= 0 && p.share < .05) { this.due = 0; this.step = null; }
    if (!this.due || (this.due < 2 && !resting)) return; this.due = 0; const share = p.share;
    if (this.step && share > this.step.share * .8 && p.mean > this.step.mean * .96) { this.step.undo(); if (this.step.kind === 'scale') this.blunt = true; }    // fewer pixels did not help, so pixels are not what is slow
    this.step = null;
    if (p.every < p.full) { p.every = p.full; p._fresh(); }
    else if (L.scale > (L.plants ? Math.max(1, L.low) : L.low) + .01 && !this.blunt) { const s = L.scale; this.step = { kind: 'scale', share, mean: p.mean, undo: () => L.resize(s) }; L.resize(Math.max(L.plants && s > 1 ? 1 : L.low, s * .85)); p._fresh(); }
    else if (L.plants) { L.fewer(true); p._fresh(); }
    else if (share > .25 && p.slower()) {} else { this.tries = (this.tries || 0) + 1; if (this.tries > 3) this.on = false; return; }
    L.save();
  }
}
