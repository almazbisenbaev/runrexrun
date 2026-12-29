import * as THREE from 'three';
import { Post } from './post.js';
import { U, clamp, lerp, damp, ss, sin, PI, max, min } from './common.js';
import { PHONE, Q, TESTABLE } from './profile.js';
import { host } from './host.js';
import { PASS } from './flora.js';
import { Life } from './life.js';
import { V_BEGIN, V_START, V_MAX, A_BEGIN, A_RUN } from './limits.js';
import { Dino } from './dino.js';
import { World } from './world.js';
import { Sky } from './sky.js';
import { Obstacles } from './obstacles.js';
import { Dust, Prints, Debris } from './fx.js';
import { Sound } from './audio.js';
import { Path, WATER, MUD, ICE } from './path.js';
import { look, weights, reseed, force, plan, EVENT, DARE, autumn, NAMES as LANDS } from './biomes.js';

const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Jump: apex height and timings are fixed; gravity follows from them.
// Tonnes of animal: the legs load for a moment, it rises, then comes down faster than it went up.
const APEX = 3.55, LOAD = .06, RISE = .45, DROP = .36, AIR = LOAD + RISE + DROP, G = 2 * APEX / RISE ** 2, G2 = 2 * APEX / DROP ** 2, V0 = G * RISE, V1 = G2 * DROP, DT = 1 / 120;

let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); } catch { $('load').textContent = 'This game needs WebGL. Turn on hardware acceleration and reload.'; throw new Error('no webgl'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92; $('stage').append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, .8, 12000);
const composer = new Post(renderer, scene, cam);

const sky = new Sky(renderer, scene), world = new World(scene), dino = new Dino(renderer); scene.add(dino.root);
const obs = new Obstacles(scene, dino.mat.userData.tex), dust = new Dust(scene, sky.dust), prints = new Prints(scene), debris = new Debris(scene), path = new Path(), snd = new Sound(), life = new Life(scene, world, sky, snd);

const g = { state: 'menu', dist: 0, world: 0, speed: 0, y: 0, vy: 0, grounded: true, duck: false, held: false, buf: 0, coyote: 0, dying: 0, slow: 1, shake: 0, mark: 500, hi: +store.get('hc.best', 0) || 0, tod: .0, view: +store.get('hc.camera', 0) || 0, t: 0, auto: false, intro: 0, breath: 0, dip: 0, cy: 0 };
const kick = v => { if (!calm) g.shake = min(1.4, g.shake + v); };
// Contact with the ground: what it is decides the spray, the sound and the track left behind.
const wash = { mud: 0, wet: 0 };
function contact(x, z, power) {
  const k = path.at(g.world + x, z * .5), snow = g.look?.snow || 0; dust.impact(k, x, z, power, snow); if (!k || k === MUD) prints.add(x, z, !k && snow > .5); if (k === WATER || k === MUD) path.ripple(g.world + x, z, min(1.6, power)); snd.ground(k || (snow > .5 ? 4 : 0), .6 + power * .4);
  if (k === MUD) { wash.mud = min(1, wash.mud + .3 * power); dino.squashV -= .7; } else if (k === WATER) { wash.wet = 1; wash.mud = max(0, wash.mud - .3 * power); } else if (k === ICE && g.state === 'run') dino.slip = 1;
  return k;
}
const clods = (x, z, n, vx, vy) => { const s = g.look?.soil || [.5, .4, .3]; debris.burst(x, .35, z, n, vx, vy, .085, [s[0] * .5, s[1] * .46, s[2] * .42]); };
dino.onStep = (z, x) => { const v = clamp((g.speed - V_START) / (V_MAX - V_START)); snd.step(v); contact(x + dino.x, z, .95 + v * .6); kick(.13 + v * .10); g.dip -= .55 + v * .5; if (v > .25) clods(x + dino.x - .4, z, 1 + v * 3 | 0, -4 - v * 5, 4 + v * 2); };

// ---------- flow ----------
function begin() {
  try { snd.start(); } catch (e) { console.warn('Sound unavailable', e); snd.ctx = null; } obs.clear(); debris.clear(); wash.mud = wash.wet = 0; dust.p.forEach(p => p.life = 0); Object.assign(g, { state: 'run', dist: 0, speed: V_BEGIN, y: 0, vy: 0, grounded: true, duck: false, buf: 0, dying: 0, slow: 1, mark: 500, intro: 0, safe: false, load: 0, push: 0, surge: 0, freeze: 0 });
  host.begin(); hints(); obs.next = 95; dino.reset(); dino.roar = 1.5; snd.roar(); document.body.className = 'run'; $('hi').textContent = fmt(g.hi);
}
// Crash: trip over a low obstacle, clip one in the air, or meet a pterosaur. The body keeps its momentum.
function die(o, part) {
  g.state = 'dead'; g.dying = .001; g.slow = .55; g.freeze = calm ? 0 : .05; g.over = false; kick(.9); snd.die(); host.haptic('crash');
  const head = o.k && part > 0, speed = g.speed; dino.crash = { t: 0, down: -1, T: g.grounded ? head ? .85 : .62 : .5, recoil: head ? 1 : o.k ? .25 : 0, side: Math.random() < .5 ? -1 : 1 }; if (g.grounded) dino.lead = dino.phase < .5 ? 0 : 1; else g.vy = min(g.vy * .45, 3);
  if (o.k) { const y = o.y; snd.hurt(); snd.smash('stay'); for (let i = 0; i < 16; i++) dust.add(o.x - .8, y, (Math.random() - .5) * 1.2, (Math.random() - .3) * 7, (Math.random() - .3) * 5, (Math.random() - .5) * 5, .12 + Math.random() * .2, .6, 1.1, .5, [.33, .26, .2]); }
  g.speed *= o.k ? .86 : o.land === 3 ? .66 : .78;
  obs.strike(o, speed, (what, x, y, z, v, L) => {
    if (what === 'fall') { snd.flop(); kick(.3); dust.burst(x, z, 14, 1, 2); return; }
    const vx = speed * .55; snd.smash(L.how); debris.burst(x, y, z, L.how === 'stay' ? 9 : L.how === 'topple' ? 16 : 34, vx, 8, L.how === 'shatter' ? .19 : L.how === 'crumble' ? .17 : .10, L.col, L.long); dust.burst(x, z, 10, 1.1, speed * .3, L.how === 'shatter' ? [.95, 1.05, 1.15] : L.how === 'crumble' ? [.42, .22, .12] : undefined, y * .3); kick(.4);
  });
  const d = Math.floor(g.dist), best = d > g.hi; if (best) { g.hi = d; store.set('hc.best', d); }
  $('final').textContent = d.toLocaleString('en-US'); $('best').textContent = best ? 'New best distance' : `Best ${g.hi.toLocaleString('en-US')} m`; host.died(d);
}
function wreck(dt) {
  g.dying += dt; const C = dino.crash; if (g.y > 0) { g.vy -= G * dt; g.y = max(0, g.y + g.vy * dt); }
  if (C.down < 0) { g.speed = max(0, g.speed - dt * g.speed * .55); if (g.y <= 0 && C.t > C.T * .8) { C.down = 0; g.grounded = true; kick(1.25); g.dip = -4; snd.body(); const k = path.at(g.world + 2); for (let i = 0; i < 5; i++) contact(-.4 + i * 1.1, (i % 2 - .5) * 1.1, 1.8); if (!k) for (let i = -1; i < 5; i++) dust.burst(i, i % 2 ? 1 : -1, 9, 1.5, 3); } }
  else { const v = g.speed; g.speed = max(0, v - dt * (v * 2.1 + 3.2)); if (v > 1.2 && (g.plough = (g.plough || 0) - dt) < 0) { g.plough = .035; const x = Math.random() * 4.6 - .2, k = path.at(g.world + x); if (k) dust.impact(k, x, (Math.random() - .5) * 2, .5 + v * .04, 0); else dust.burst(x, (Math.random() - .5) * 2, 2 + v * .12 | 0, .6 + v * .03, v * .35); kick(v * .004); } }
  if (!g.over && C.down > .95) { g.over = true; g.overAt = performance.now(); document.body.className = 'over'; }
}
const fmt = d => String(Math.floor(d)).padStart(5, '0');
function pause(on = g.state === 'run') { if (on && g.state === 'run') { g.state = 'pause'; document.body.className = 'pause'; snd.suspend(); } else if (!on && g.state === 'pause') { g.state = 'run'; document.body.className = 'run'; snd.resume(); last = 0; } }

// ---------- input ----------
/** The game went out of sight, or came back. */
const away = on => { if (on) { pause(true); snd.suspend(); } else if (g.state !== 'pause') snd.resume(); };
const press = () => { if (g.state === 'menu') begin(); else if (g.state === 'dead') { if (g.over && performance.now() - g.overAt > 450) begin(); } else if (g.state === 'pause') pause(false); else { g.buf = .13; g.held = true; } };
const JUMP = ['Space', 'ArrowUp', 'KeyW'], DUCK = ['ArrowDown', 'KeyS'];
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (JUMP.includes(e.code) || DUCK.includes(e.code)) e.preventDefault(); if (e.repeat) return;
  if (JUMP.includes(e.code) || (e.code === 'Enter' && g.state !== 'run' && e.target.tagName !== 'BUTTON')) press(); else if (DUCK.includes(e.code)) g.duck = true; else if (e.code === 'KeyM') mute(); else if (e.code === 'KeyC') view(); else if (e.code === 'KeyP' || e.code === 'Escape') pause(g.state === 'run'); });
addEventListener('keyup', e => { if (JUMP.includes(e.code)) g.held = false; if (DUCK.includes(e.code)) g.duck = false; });
// Touch: hold the left side to duck, tap or hold the right side to jump, swipe down anywhere to drop and duck.
// What the dino does always follows from the fingers that are down right now, so a lost finger can never leave it stuck.
const touches = new Map(), stage = $('stage');
const fingers = () => { g.duck = g.held = false; for (const t of touches.values()) if (t.low) g.duck = true; else if (t.jump) g.held = true; };
stage.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button) return; try { stage.setPointerCapture(e.pointerId); } catch {}
  const low = e.pointerType !== 'mouse' && g.state === 'run' && e.clientX < innerWidth * .4; touches.set(e.pointerId, { y: e.clientY, low, jump: !low }); if (!low) press(); fingers();
});
stage.addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (!t || t.low) return; if (e.clientY < t.y) t.y = e.clientY; else if (e.clientY - t.y > 30 && g.state === 'run') { t.low = true; g.buf = 0; if (g.load) g.load = 0; fingers(); } });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(n, e => { if (!touches.delete(e.pointerId)) return; fingers(); if (n === 'pointerup' && g.state !== 'menu' && g.state !== 'pause') try { snd.start(); } catch {} });   // phones only let sound begin when the finger lifts
stage.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { touches.clear(); g.duck = g.held = false; if (!g.debug) pause(true); }); document.addEventListener('visibilitychange', () => { if (!g.debug) away(document.hidden); });
// Browsers keep a page silent until it is touched, so any key, click or tap also lets the menu music in.
for (const n of ['pointerup', 'click', 'keydown']) addEventListener(n, () => { if (g.state !== 'pause' && snd.ctx && snd.ctx.state !== 'running') snd.resume(); }, true);
// The first runs on a touch screen show which side does what.
function hints() { const n = +store.get('hc.hints', 0); if (!PHONE || n > 1) return; store.set('hc.hints', n + 1); const h = $('hints'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); g.debug = true; snd.suspend(); $('load').textContent = 'The picture was interrupted. Tap to reload.'; document.body.className = 'lost'; $('load').onclick = () => location.reload(); });
const mute = () => { snd.next(); $('mute').setAttribute('aria-pressed', snd.muted); $('mute').textContent = snd.label; };
const NAMES = ['Side view', 'Angled view', 'Chase view'], view = () => { g.view = (g.view + 1) % 3; store.set('hc.camera', g.view); $('view').textContent = NAMES[g.view]; };
$('view').textContent = NAMES[g.view]; $('mute').textContent = snd.label; $('play').onclick = e => { e.currentTarget.blur(); if (g.state === 'menu') press(); }; $('pause').onclick = e => { pause(); e.currentTarget.blur(); }; $('mute').onclick = e => { mute(); e.currentTarget.blur(); }; $('view').onclick = e => { view(); e.currentTarget.blur(); };

// ---------- simulation ----------
function boxes() { const y = g.y, a = g.grounded ? 0 : 1, B = pose(y, a); for (const b of B) { b[0] += dino.x; b[1] += dino.x; } return B; }
function pose(y, a) { return dino.duck > .55 && g.grounded ? [[-.6, .85, y, y + 1.6], [-1.6, 2.6, y + 1.3, y + 3.35], [2.6, 5.2, y + 1.5, y + 3.2]] : [[-.55, .8, y + a * .55, y + 2.4], [-1.6, 2.6, y + 2.4, y + 4.2], [2.6, 5.15, y + 3.1, y + 4.6]]; }
function tick(dt) {
  if (g.state === 'run') {
    g.intro += dt; g.speed = g.speed < V_START ? min(V_START, g.speed + dt * A_BEGIN) : min(V_MAX, g.speed + dt * A_RUN); if (g.auto) autoplay();
    g.buf -= dt; g.push = damp(g.push, 0, 4.2, dt); g.surge = damp(g.surge, g.push, 22, dt); if (g.buf > 0 && g.grounded && !g.load) { g.load = LOAD; g.buf = 0; dino.load(); }
    if (g.load) { g.load -= dt; if (g.load <= 0) { g.load = 0; g.vy = V0; g.grounded = false; dino.jump(); snd.jump(); host.haptic('jump'); const z = dino.lead ? .6 : -.6, k = contact(-1.5, z, 2.1); if (!k) { dust.burst(-1.6, z, 16, 1.35, -6); clods(-1.4, z, 9, -5, 6); } kick(.40); g.push = .10; g.dip = 1.6; } }
    if (!g.grounded) { let a = g.vy > 0 ? G : G2; if (g.duck) a = G2 * 1.9; else if (!g.held && g.vy > V0 * .30) a *= 1.75; g.vy -= a * dt; g.y += g.vy * dt; if (g.y <= 0) { const v = -g.vy; g.y = 0; g.vy = 0; g.grounded = true; dino.land(v); host.haptic('land'); U.uShock.value.set(1.3, 0, 0, .7 + min(1, v / 28)); const h = clamp(v / 28), z = dino.lead ? -.6 : .6, X = 1.3 + dino.x; snd.land(h); kick(.62 + h * .42); const k = contact(X, z, 2.2 + h * .8); if (!k) { dust.ring(X, z, 26, 6 + h * 5); for (const s of [-1, 1]) dust.burst(X, z + s * .5, 10, 1.5, 1.5 * s + 1); clods(X, z, 8 + h * 12 | 0, 7, 6 + h * 3); } g.dip = -(2.4 + h * 4); g.push = -.06 - h * .13; } }
  } else if (g.state === 'dead') wreck(dt); else g.speed = 0;
  const pace = g.speed * (1 + (g.state === 'run' ? g.surge : 0)), dx = pace * dt; g.world += dx; if (g.state === 'run') { g.dist += dx; obs.schedule(g.dist, g.speed, AIR, g.world); if (g.dist >= g.mark) { g.mark += 500; snd.mark(); milestone(); } }
  obs.update(dt, dx); debris.update(dt, dx); dust.update(dt, dx); prints.update(dx); path.update(dt, g.world);
  dino.update(dt, { speed: pace, load: 1 - g.load / LOAD, u: g.vy > 0 ? .5 * (1 - g.vy / V0) : .5 + .5 * clamp(-g.vy / V1), y: g.y, vy: g.vy, grounded: g.grounded, duck: g.duck && g.state === 'run', running: g.state === 'run' && g.speed > 5});
  if (g.state === 'run') {
    const br = Math.floor(dino.phase * 2); if (br !== g.breath) { g.breath = br; snd.breath(br, clamp((g.speed - 12) / 20)); }
    const D = boxes(); for (const o of obs.list) { if (o.k && !o.cried && o.x < 75) { o.cried = 1; snd.screech(); } if (o.x > 12 || o.x < -9 || g.safe) continue; for (const b of o.boxes) for (let i = 0; i < 3; i++) { const d = D[i]; if (o.x + b[0] < d[1] && o.x + b[1] > d[0] && b[2] < d[3] && b[3] > d[2]) { g.killer = o.type; die(o, i); return; } } }
  }
}
function autoplay() {                            // test pilot: proves the course is survivable
  g.held = true; let duck = false; for (const o of obs.list) { if (o.type === 'pHigh') continue; const x0 = min(...o.boxes.map(b => b[0])) + o.x, x1 = max(...o.boxes.map(b => b[1])) + o.x, v = g.speed * (1 + o.k); if (x1 < -2) continue; const t = ((x0 + x1) / 2 - .4) / v;
    if (o.type === 'pMid') { if ((x0 - 5) / v < .22 && x1 > -1.8) duck = true; } else if (g.grounded && t < LOAD + RISE + .02 && t > 0) g.buf = .02; } g.duck = duck && g.grounded;
}

// ---------- camera ----------
const pos = new THREE.Vector3(-3, 1.6, 9), tgt = new THREE.Vector3(2, 3, 0), wp = new THREE.Vector3(), wt = new THREE.Vector3(); let fov = 38;
const YAW = .72, AHEAD = 1.2;                   // seconds of road that must be visible ahead
function camera(dt, snap) {
  const v = clamp((g.speed - V_START) / (V_MAX - V_START)), asp = cam.aspect, tall = clamp((1.5 - asp) / 1), y = g.y; let f = 38 + v * 6, k = 3.2;
  if (g.state === 'menu') { // stand the animal (about 5.8 m high, 7.6 m wide from here) in the free space between the title and the buttons
    if (!(gap.n++ % 30)) { const h = innerHeight, t = $('name'); t.style.fontSize = ''; const w = t.offsetWidth; if (w > innerWidth - 40) t.style.fontSize = parseFloat(getComputedStyle(t).fontSize) * (innerWidth - 40) / w + 'px'; /* wider fallback fonts */ gap.a = t.getBoundingClientRect().bottom / h; gap.b = $('play').getBoundingClientRect().top / h; }
    f = 34; const a = .62 + sin(g.t * .11) * .16, tan = Math.tan(f * Math.PI / 360), r = max(5.8 / (2 * tan * max(.2, gap.b - gap.a) * .94), 7.6 / (2 * tan * asp * .94));
    wp.set(1.5 + Math.cos(a) * r, 1.35 + sin(g.t * .17) * .25, Math.sin(a) * r); wt.set(1.4, 2.7 + (gap.a + gap.b - 1) * tan * r, 0); }
  else if (g.state === 'dead') { const a = min(1, g.dying / 4); wp.set(7.5 - a * 2.5, 3.0 + a * .8, lerp(17.5, 33, tall)); wt.set(1.6, lerp(2.1, -1.2, tall), -.6); f = 36; k = 1.5; }
  else if (g.view === 0) {                       // classic side-on: long lens, dino at the left, road ahead to the right
    // On a tall screen a square-on view would show too little road, so the camera turns toward where the dino is heading.
    // Its place follows from two points that must stay in frame: just behind the hips (L) and far enough ahead to react (R).
    f = lerp(30, 54, tall); const yaw = tall * YAW, L = lerp(-8.4 + v * 1.5, -5.6, tall), R = max(lerp(31.6 + v * 6.5, 25, tall), g.speed * AHEAD), half = Math.atan(Math.tan(f * PI / 360) * asp), t1 = Math.tan(yaw + half), t0 = Math.tan(yaw - half);
    const z = max(lerp(40, 0, tall), (R - L) / (t1 - t0)), x = (L + R) / 2 - z * (t1 + t0) / 2 + g.surge * 5; wp.set(x, lerp(5.2, 9.5, tall) + y * .14, z); wt.set(x + z * Math.tan(yaw), lerp(8.3, 9.2, tall) + y * .14, 0); }
  else if (g.view === 2) { wp.set(-13.5 - tall * 5, 6.3 + y * .3, 4.4); wt.set(14, 2.2 + y * .22, -.4); f = 46 + v * 10; }
  else { wp.set(lerp(-8.6, -17, tall), lerp(4.3, 7.4, tall) + y * .22, lerp(15.6, 9.2, tall)); wt.set(lerp(8.2, 11, tall), lerp(2.7, 1.6, tall) + y * .22, lerp(-2, -1.2, tall)); f = lerp(41, 52, tall) + v * 7; }
  const e = snap ? 1 : 1 - Math.exp(-k * dt); pos.lerp(wp, e); tgt.lerp(wt, e); fov = lerp(fov, f, e); g.shake = damp(g.shake, 0, 6.5, dt);
  const far = clamp(pos.distanceTo(tgt) / 15, 1, 3.4), s = (g.shake * g.shake * .40 + g.shake * .05) * far, t = g.t * 38; if (!calm) { g.dip = (g.dip || 0) + (-g.cy * 150 - (g.dip || 0) * 15) * dt; g.cy += g.dip * dt; } cam.position.set(pos.x + sin(t * 1.1) * s * .4, max(.5, pos.y + g.cy * far * .5 + sin(t * 1.37 + 1) * s), pos.z + sin(t * .9 + 2) * s * .4); cam.lookAt(tgt); cam.rotation.z += sin(t * .8 + 4) * s * .012; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
}
// ---------- frame ----------
let scale = min(devicePixelRatio || 1, 1.15), last = 0, slowT = 0, frames = 0, ft = 16, step = null, tried = false, locked = false, dirty = false;
let shown = ''; const still = matchMedia('(prefers-reduced-motion:reduce)');
function milestone() { const n = $('num'); n.style.color = 'var(--ember)'; setTimeout(() => { n.style.color = ''; }, 700); if (!still.matches) n.animate([{ transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' }); }   // movement only: fading the colour would redraw the text every frame
const gap = { n: 0, a: .2, b: .8 }; let shape = ''; function size() { const w = innerWidth, h = innerHeight, k = `${w} ${h} ${scale}`; if (k === shape) return; shape = k; dirty = true; /* resizing blanks the picture, so it is redrawn at once */ renderer.setPixelRatio(scale); renderer.setSize(w, h); composer.setSize(Math.round(w * scale), Math.round(h * scale)); cam.aspect = w / h; cam.updateProjectionMatrix(); } addEventListener('resize', () => { size(); if (dirty && api.readyAt && !g.debug) draw(0); });
/** Every frame uses up exactly its own time in equal slices, so the road never jerks by a leftover step. */
function advance(dt) { g.slow = g.state === 'dead' ? damp(g.slow, 1, 1.6, dt) : 1; const T = dt * g.slow * (g.freeze > 0 ? .06 : 1), n = Math.max(1, Math.ceil(T / DT - .05)); g.freeze = max(0, (g.freeze || 0) - dt); for (let i = 0; i < n; i++) tick(T / n); g.t += dt; const w = U.uShock.value; w.z = min(9, w.z + T); w.x -= g.speed * T; PASS.value = clamp(g.speed / 14) * (1 - clamp(g.y / 1.6)); }
function draw(dt, snap) {
  g.tod = (.03 + g.world / 7000) % 1; const B = g.look = look(weights(g.world + 12)); Object.assign(B, EVENT(g.world + 40)); B.high = weights(g.world + 12)[3]; B.autumn = autumn(g.world + 60); B.flash = life.flash; sky.scroll = g.world; sky.wide = cam.aspect < 1.2; sky.set(g.forceTod ?? g.tod, B); renderer.toneMappingExposure = .92 + sky.night * .8 + (1 - clamp(sky.light.intensity / 1.5)) * .7; /* the lens opens up after dark */ U.uTime.value = g.t; U.uPop.value = lerp(.30, .22, sky.night) + B.storm * .06; dust.soil = B.soil; world.flakeColor.copy(sky.dust).multiplyScalar(1.25); wash.wet = max(0, wash.wet - dt * .14); wash.mud = max(0, wash.mud - dt * .012); U.uMud.value = wash.mud; U.uWet.value = wash.wet; sky.u.drift.value = g.world * .00006; U.uWind.value = 1 + clamp(g.speed / 25) * .8; world.back = g.state !== 'run'; world.cam = cam; { const tall = cam.aspect < 1.2; if (tall !== world.tall) { world.tall = tall; for (const b of world.bd) b.X = undefined; } } world.update(g.world); camera(dt, snap);
  g.calm = calm; life.cam = cam; life.update(min(dt, .05), g.world, g, B); const G1 = composer.u; G1.uT.value = g.t; G1.uNight.value = sky.night; G1.uHurt.value = damp(G1.uHurt.value, g.state === 'dead' ? .55 : 0, 4, dt); G1.uFast.value = g.state === 'run' && !calm ? clamp((g.speed - 17) / 16) * (g.view === 0 ? .25 : 1) : 0; snd.update(g.speed, sky.night, g.grounded ? 0 : 1, world.w, B.storm); snd.music.scene(g.state === 'run' || (g.state === 'dead' && !g.over));
  if (g.state === 'run' || g.state === 'dead') { const t = fmt(g.dist); if (t !== shown) $('num').textContent = shown = t; } composer.render(dt); dirty = false;
}
// Screens refresh at an even beat, but the times a phone reports wobble around it. Motion follows the beat, and what is left
// over is carried along so the clock never drifts. Fast screens this device cannot fill get every second beat, evenly.
const BEATS = [30, 48, 50, 60, 72, 75, 80, 90, 120, 144, 165, 240].map(h => 1000 / h), ticks = []; let beat = 1000 / 60, carry = 0, tock = 0, odd = false, cost = 0, half = false;
function pulse(raw) { if (raw > 2 && raw < 60) { ticks.push(raw); if (ticks.length > 90) ticks.shift(); } if (ticks.length % 15 || ticks.length < 30) return; const s = [...ticks].sort((a, b) => a - b), m = s.slice(s.length * .2 | 0, s.length * .5 | 0), v = m.reduce((a, b) => a + b, 0) / m.length, near = BEATS.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a); beat = Math.abs(near - v) < near * .12 ? near : v; half = beat < 15 && cost > beat * .75; }
const even = raw => { const n = Math.round((raw + carry) / beat); if (n < 1 || n > 4) { carry = 0; return raw; } const dt = n * beat; carry = max(-beat, min(beat, carry + raw - dt)); return dt; };
let mt = 0, mn = 0, mw = 0, why = 'other'; const late = { light: 0, land: 0, other: 0 };
const meter = raw => { mt += raw; mn++; mw = max(mw, raw); if (raw > beat * (half ? 2 : 1) * 1.6) late[why]++; if (mt > 1000) { $('fps').textContent = `${Math.round(mn / mt * 1000)} fps on ${Math.round(1000 / beat)} Hz, slowest ${Math.round(mw)} ms, late ${late.light}+${late.land}+${late.other}, sharpness ${scale.toFixed(2)}${Q.simple ? ', fewer plants' : ''}`; mt = mn = mw = 0; } };
function frame(now) {
  requestAnimationFrame(frame); if (g.debug) return; if (tock) pulse(now - tock); tock = now; if (half && (odd = !odd)) return;
  const raw = last ? now - last : 16; last = now; if (host.showFps) meter(raw); if (g.state === 'pause') { if (dirty) draw(0); return; } adapt(raw);
  const dt = min(even(raw) / 1000, .05); advance(dt); draw(dt); why = sky.busy ? 'light' : world.busy ? 'land' : 'other';
}
function adapt(raw) {
  // Too slow: first draw fewer pixels, then (on phones) fewer plants. A step that does not help is undone,
  // because then the display itself is capped, for example at 30 fps in a phone's low-power mode.
  if (raw > 100 || locked) return; ft = lerp(ft, raw, .05); if (++frames < 160) return; frames = 0;
  if (step && ft > step.ft * .9) { step.undo(); const next = !Q.simple && PHONE && !step.plants; step = null; if (!next) { locked = true; return; } } else if (ft < 21) { step = null; return; }
  if (scale > Q.low && step?.plants !== true && !tried) { const s = scale; step = { ft, undo() { scale = s; tried = true; size(); } }; scale = max(Q.low, scale * .8); size(); }
  else if (PHONE && !Q.simple) { step = { ft, plants: true, undo() { Q.simple = false; } }; Q.simple = true; } else locked = true;
}
const api = { die, milestone, wash, debris, path, weights, plan, land(b) { b < 0 ? reseed(1) : force(b); path.list = []; path.next = g.world + 5; obs.clear(); world.refill(); life.reset(); }, life, DARE, composer, setScale(s) { scale = s; locked = true; size(); }, g, obs, dino, world, sky, cam, renderer, snd, begin, G: { V0, AIR }, size: () => scale, step(sec, d = true) { g.debug = true; for (let t = 0; t < sec; t += 1 / 60) { advance(1 / 60); camera(1 / 60); } if (d) draw(1 / 60); return { state: g.state, dist: g.dist | 0, speed: +g.speed.toFixed(1), killer: g.killer }; }, draw: () => draw(0, true), live() { g.debug = false; } };
size();
// Warm-up: compile every shader and upload every mesh before the first run, so nothing hitches later.
life.warm = true; for (let b = 4; b >= 0; b--) { force(b); world.refill(); for (const k of ['low', 'low', 'low', 'tall', 'tall', 'mid', 'grove', 'grove', 'pMid']) obs.spawn(k === 'mid' ? 'single' : k, 12, b); obs.update(.01, 0); dust.burst(0, 0, 3, 1, 0); prints.add(0, .6, b === 4); debris.burst(3, 1, 0, 3, 1, 1, .1, [1, 1, 1]); debris.update(.01, 0); path.list = []; for (let k = 1; k < 4; k++) path.add(k * 8, k); path.update(.01, 0); const cull = []; scene.traverse(o => { if (o.isMesh && o.frustumCulled) { cull.push(o); o.frustumCulled = false; } }); /* draw even what the menu camera cannot see */ draw(.016, true); cull.forEach(o => { o.frustumCulled = true; }); obs.clear(); }
// three.js shares one shadow shader between all meshes and picks its variant by drawing order, so draw every order once; a missed one would freeze the first cactus.
{ const geo = new THREE.BoxGeometry(.01, .01, .01), all = new THREE.Group(), add = (inst, side) => { const mat = new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false }), m = inst ? new THREE.InstancedMesh(geo, mat, 1) : new THREE.Mesh(geo, mat); if (inst) m.setColorAt(0, new THREE.Color()); m.castShadow = true; m.frustumCulled = false; all.add(m); };
  for (const side of [THREE.FrontSide, THREE.DoubleSide]) for (const next of [THREE.FrontSide, THREE.DoubleSide]) { add(true, side); add(false, next); } scene.add(all); draw(.016, true); draw(.016, true); scene.remove(all); }
life.warm = false;
// Choose the sharpest picture this machine can draw with time to spare, judged on the heaviest landscape, so nothing has to change mid-run.
{ const gl = renderer.getContext(), px = new Uint8Array(4), time = () => { const a = []; for (let i = 0; i < 9; i++) { const t = performance.now(); g.world += .3; draw(.016, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 2) a.push(performance.now() - t); } return a.sort((x, y) => x - y)[2]; };
  force(2); world.refill(); for (const s of Q.scales) { if (s > max(1, devicePixelRatio || 1) + .01) continue; scale = s; size(); const t = cost = time(); if (t < 12.5) break; if (PHONE && s === Q.scales.at(-1) && t > 15) Q.simple = true; } g.world = 0; }
try { snd.start(); snd.suspend(); } catch {}         // silent while loading, but all the slow work is done
debris.clear(); dust.p.forEach(p => p.life = 0); dust.update(.01, 0); prints.update(999); path.list = []; path.next = 70; reseed((Date.now() ^ (Math.random() * 1e9)) >>> 0); world.refill(); life.reset();
sky.pm.flush(); draw(.016, true); $('mute').setAttribute('aria-pressed', snd.muted); document.body.className = 'menu'; api.readyAt = performance.now(); if (TESTABLE) window.__game = api; if (!document.hidden) snd.resume(); requestAnimationFrame(frame);

export { g, fmt, pause, away, size };
