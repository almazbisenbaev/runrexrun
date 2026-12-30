import { PHONE } from './profile.js';
import TRACK from './assets/tribal-song.mp3?url';

// "Tribal Song" by Silent Partner. It plays on through menu and runs, and only its volume changes.
// 48 bars at 100 beats a minute: the track jumps back on the beat, just before its closing hit would ring out.
const FROM = .05, TO = FROM + 192 * .60005, MENU = .75, RUN = .68;
export class Music {
  constructor() { this.level = 1; this.want = MENU; this.file = fetch(TRACK, { priority: 'low' }).then(r => r.arrayBuffer()); this.file.catch(() => {}); }
  /** Unpacks the track away from the main thread, then starts it. Phones keep it at a lower rate to save memory. */
  async connect(ctx, out) {
    this.c = ctx; this.bus = ctx.createGain(); this.bus.gain.value = 0; this.bus.connect(out);
    try { const data = await this.file, O = window.OfflineAudioContext; this.file = null; const b = await (PHONE && O ? new O(2, 1, 32000) : ctx).decodeAudioData(data), s = this.src = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = FROM; s.loopEnd = TO; s.connect(this.bus); s.start(0, FROM); this._set(.4); }
    catch (e) { console.warn('Music unavailable', e); }
  }
  _set(k) { if (this.src) this.bus.gain.setTargetAtTime(this.want * this.level, this.c.currentTime, k); }
  volume(v) { this.level = v; this._set(.08); }
  /** Softer while running, so steps and cries stay clear. */
  scene(running) { const w = running ? RUN : MENU; if (w !== this.want) { this.want = w; this._set(running ? .35 : .7); } }
}
