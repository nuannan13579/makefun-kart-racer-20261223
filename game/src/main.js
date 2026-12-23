// Lantern Loop Grand Prix — an original kart racer.
// Top-down festival circuit: spline track, drift physics, 7 AI rivals,
// item lanterns, 3 laps, synthesized sound. No network, no assets.
const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');           // start | play | items | end (screenshot staging)
let seed = parseInt(params.get('seed') || '7', 10) || 7;
function rng() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const fmt = t => { if (!isFinite(t)) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(2).padStart(5, '0'); };

// ---------- track spline ----------
const CTRL = [
  [0, -760], [620, -830], [1080, -560], [920, -140], [1180, 260], [830, 640],
  [260, 540], [-140, 800], [-760, 670], [-1080, 260], [-820, -110],
  [-1120, -500], [-600, -730]
];
const SAMPLES = 900, HALF_W = 98;
const pts = [];
for (let i = 0; i < SAMPLES; i++) {
  const t = i / SAMPLES * CTRL.length, k = Math.floor(t), f = t - k;
  const p0 = CTRL[(k + CTRL.length - 1) % CTRL.length], p1 = CTRL[k % CTRL.length],
        p2 = CTRL[(k + 1) % CTRL.length], p3 = CTRL[(k + 2) % CTRL.length];
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  pts.push({ x: cr(p0[0], p1[0], p2[0], p3[0]), y: cr(p0[1], p1[1], p2[1], p3[1]) });
}
let TRACK_LEN = 0;
for (let i = 0; i < SAMPLES; i++) {
  const a = pts[i], b = pts[(i + 1) % SAMPLES];
  a.seg = Math.hypot(b.x - a.x, b.y - a.y); a.s = TRACK_LEN; TRACK_LEN += a.seg;
  const c = pts[(i + SAMPLES - 1) % SAMPLES];
  const tx = b.x - c.x, ty = b.y - c.y, tl = Math.hypot(tx, ty) || 1;
  a.tx = tx / tl; a.ty = ty / tl; a.nx = -a.ty; a.ny = a.tx; a.ang = Math.atan2(a.ty, a.tx);
}
function pointAt(s, lat = 0) {
  s = ((s % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  let lo = 0, hi = SAMPLES - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].s <= s) lo = mid; else hi = mid - 1; }
  const a = pts[lo], b = pts[(lo + 1) % SAMPLES], f = a.seg ? clamp((s - a.s) / a.seg, 0, 1) : 0;
  return { x: lerp(a.x, b.x, f) + a.nx * lat, y: lerp(a.y, b.y, f) + a.ny * lat, ang: a.ang, idx: lo, nx: a.nx, ny: a.ny };
}
// nearest centreline sample near a hint index (karts move continuously)
function nearest(x, y, hint) {
  let best = hint, bd = 1e18;
  for (let d = -70; d <= 70; d++) {
    const i = ((hint + d) % SAMPLES + SAMPLES) % SAMPLES, p = pts[i];
    const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  const p = pts[best];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  const along = (x - p.x) * p.tx + (y - p.y) * p.ty;
  return { idx: best, s: p.s + along, lat, dist: Math.sqrt(bd) };
}

// ---------- pre-rendered scenery ----------
const BOUNDS = { x: -1950, y: -1520, w: 3900, h: 3040 };
const scenery = document.createElement('canvas');
scenery.width = BOUNDS.w; scenery.height = BOUNDS.h;
(function paintScenery() {
  const g = scenery.getContext('2d');
  g.translate(-BOUNDS.x, -BOUNDS.y);
  const grad = g.createRadialGradient(0, 0, 200, 0, 0, 1700);
  grad.addColorStop(0, '#3f9e57'); grad.addColorStop(.6, '#2e8547'); grad.addColorStop(1, '#1f6b38');
  g.fillStyle = grad; g.fillRect(BOUNDS.x, BOUNDS.y, BOUNDS.w, BOUNDS.h);
  // mown stripes + meadow patches
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${40 + rng() * 60 | 0},${140 + rng() * 60 | 0},70,${0.10 + rng() * 0.14})`;
    g.beginPath(); g.ellipse(BOUNDS.x + rng() * BOUNDS.w, BOUNDS.y + rng() * BOUNDS.h, 90 + rng() * 260, 50 + rng() * 130, rng() * 3, 0, 7); g.fill();
  }
  // pond inside the loop
  g.fillStyle = '#2b7fb8'; g.beginPath(); g.ellipse(-60, 40, 330, 210, -.25, 0, 7); g.fill();
  g.fillStyle = '#46a5d8'; g.beginPath(); g.ellipse(-90, 10, 280, 165, -.25, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 4;
  for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(-220 + rng() * 320, -80 + rng() * 220, 26 + rng() * 40, 8 + rng() * 8, 0, 0, 7); g.stroke(); }
  // sandy beach ring
  g.strokeStyle = '#e8d29a'; g.lineWidth = 22; g.beginPath(); g.ellipse(-60, 40, 345, 225, -.25, 0, 7); g.stroke();

  const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); };
  // apron, curbs (teal / cream), asphalt
  g.lineJoin = g.lineCap = 'round';
  path(); g.strokeStyle = '#c9b083'; g.lineWidth = HALF_W * 2 + 56; g.stroke();
  for (let i = 0; i < SAMPLES; i += 6) {
    const a = pts[i], b = pts[(i + 6) % SAMPLES];
    g.strokeStyle = (i / 6) % 2 ? '#f4ead2' : '#0e7d86'; g.lineWidth = HALF_W * 2 + 26;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }
  path(); g.strokeStyle = '#3a4152'; g.lineWidth = HALF_W * 2; g.stroke();
  path(); g.strokeStyle = '#454e63'; g.lineWidth = HALF_W * 2 - 26; g.stroke();
  // asphalt speckle
  for (let i = 0; i < 2600; i++) {
    const p = pts[rng() * SAMPLES | 0], lat = (rng() * 2 - 1) * (HALF_W - 8);
    g.fillStyle = rng() < .5 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.12)';
    g.fillRect(p.x + p.nx * lat, p.y + p.ny * lat, 3.5, 3.5);
  }
  // centre dashes
  g.fillStyle = 'rgba(255,244,200,.85)';
  for (let s = 30; s < TRACK_LEN; s += 92) {
    const p = pointAt(s); g.save(); g.translate(p.x, p.y); g.rotate(p.ang);
    g.fillRect(-19, -4, 38, 8); g.restore();
  }
  // start / finish checker
  const st = pointAt(0);
  g.save(); g.translate(st.x, st.y); g.rotate(st.ang);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) {
    g.fillStyle = (r + c) % 2 ? '#16181f' : '#f7f3e6';
    g.fillRect(-21 + r * 14, -HALF_W + c * (HALF_W * 2 / 14), 14, HALF_W * 2 / 14);
  }
  g.restore();
  // grid slots
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const p = pointAt(-64 - Math.floor(i / 2) * 74, i % 2 ? 46 : -46);
    g.save(); g.translate(p.x, p.y); g.rotate(p.ang); g.strokeRect(-30, -24, 60, 48); g.restore();
  }
  // decorations away from the road: pines, round trees, lantern poles, tents, flowers
  const clear = (x, y, m) => { for (let i = 0; i < SAMPLES; i += 4) { const p = pts[i]; if ((p.x - x) ** 2 + (p.y - y) ** 2 < (HALF_W + m) ** 2) return false; } return true; };
  const tree = (x, y, r, pine) => {
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x + r * .35, y + r * .4, r, r * .8, 0, 0, 7); g.fill();
    if (pine) {
      for (let k = 3; k >= 1; k--) { g.fillStyle = ['#14532d', '#1b6b3a', '#23804a'][3 - k]; g.beginPath(); g.arc(x, y - (3 - k) * r * .34, r * k / 3, 0, 7); g.fill(); }
      g.fillStyle = '#7a4a21'; g.beginPath(); g.arc(x, y - r * .68, r * .14, 0, 7); g.fill();
    } else {
      g.fillStyle = '#1e7a40'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = '#2c9a52'; g.beginPath(); g.arc(x - r * .3, y - r * .3, r * .68, 0, 7); g.fill();
      g.fillStyle = '#ffb7c9';
      for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(x + (rng() * 2 - 1) * r * .75, y + (rng() * 2 - 1) * r * .75, r * .11, 0, 7); g.fill(); }
    }
  };
  for (let i = 0, placed = 0; i < 900 && placed < 210; i++) {
    const x = BOUNDS.x + rng() * BOUNDS.w, y = BOUNDS.y + rng() * BOUNDS.h;
    if (!clear(x, y, 46) || Math.hypot((x + 60) / 380, (y - 40) / 270) < 1) continue;
    tree(x, y, 26 + rng() * 34, rng() < .55); placed++;
  }
  // lantern poles hugging the circuit
  for (let s = 90; s < TRACK_LEN; s += 235) {
    for (const side of [-1, 1]) {
      const p = pointAt(s + (side > 0 ? 118 : 0), side * (HALF_W + 34));
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.x + 7, p.y + 9, 15, 11, 0, 0, 7); g.fill();
      g.strokeStyle = '#5b3a1a'; g.lineWidth = 5; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x, p.y - 6); g.stroke();
      const lg = g.createRadialGradient(p.x, p.y - 12, 2, p.x, p.y - 12, 26);
      lg.addColorStop(0, 'rgba(255,214,110,.95)'); lg.addColorStop(1, 'rgba(255,150,50,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(p.x, p.y - 12, 26, 0, 7); g.fill();
      g.fillStyle = '#ff9d3c'; g.beginPath(); g.ellipse(p.x, p.y - 12, 11, 14, 0, 0, 7); g.fill();
      g.fillStyle = '#c2410c'; g.fillRect(p.x - 8, p.y - 27, 16, 4); g.fillRect(p.x - 8, p.y - 1, 16, 4);
    }
  }
  // festival tents + grandstand near the start
  const tent = (x, y, c1) => {
    g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(x + 10, y + 14, 62, 44, 0, 0, 7); g.fill();
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff6e0' : c1; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 58, i * Math.PI / 4, (i + 1) * Math.PI / 4); g.fill(); }
    g.fillStyle = '#ffd76a'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
  };
  [[-330, -1010, '#d94f30'], [90, -1050, '#0e7d86'], [520, -1010, '#e8a13a'], [-900, 900, '#7c4dbd'], [980, 880, '#d94f30']]
    .forEach(([x, y, c]) => { if (clear(x, y, 30)) tent(x, y, c); });
  const gs = pointAt(-40, -(HALF_W + 130));
  g.save(); g.translate(gs.x, gs.y); g.rotate(gs.ang);
  g.fillStyle = '#8a5a2b'; g.fillRect(-170, -52, 340, 104);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 34; i++) {
    g.fillStyle = ['#e4572e', '#f2c14e', '#2a9d8f', '#e9f5ec', '#4361ee'][rng() * 5 | 0];
    g.beginPath(); g.arc(-160 + i * 9.6, -38 + r * 24, 4.4, 0, 7); g.fill();
  }
  g.fillStyle = '#b3541e'; g.fillRect(-180, -66, 360, 16);
  g.restore();
  for (let i = 0; i < 700; i++) {
    const x = BOUNDS.x + rng() * BOUNDS.w, y = BOUNDS.y + rng() * BOUNDS.h;
    if (!clear(x, y, 16)) continue;
    g.fillStyle = ['#ffd76a', '#ff9db0', '#ffffff'][rng() * 3 | 0];
    g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
  }
})();

// ---------- audio (all synthesized) ----------
const AudioSys = {
  ctx: null, muted: false, engine: null, engineGain: null, musicTimer: 0, note: 0,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    this.engine = this.ctx.createOscillator(); this.engine.type = 'sawtooth';
    const filt = this.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
    this.engine.connect(filt).connect(this.engineGain).connect(this.ctx.destination);
    this.engine.start();
  },
  tone(f, dur, type = 'sine', vol = .18, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + .02);
  },
  noise(dur, vol = .2, freq = 900) {
    if (!this.ctx || this.muted) return;
    const n = this.ctx.sampleRate * dur, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(this.ctx.destination); src.start();
  },
  update(speed01, racing, dt) {
    if (!this.ctx) return;
    const on = racing && !this.muted;
    this.engineGain.gain.value = on ? .028 + speed01 * .05 : 0;
    this.engine.frequency.value = 55 + speed01 * 165;
    if (on) { // plucky festival loop, pentatonic
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        this.musicTimer = .21;
        const scale = [523, 587, 659, 784, 880, 1047, 880, 784];
        if (this.note % 2 === 0) this.tone(scale[this.note / 2 % scale.length | 0], .18, 'triangle', .045);
        if (this.note % 8 === 0) this.tone(262, .5, 'sine', .05);
        this.note++;
      }
    }
  }
};

// ---------- racers & items ----------
const LAPS = 3;
const RACERS = [
  { name: 'You', color: '#e4572e', helmet: '#ffd76a', num: 7 },
  { name: 'Momo', color: '#2a9d8f', helmet: '#ffffff', num: 3 },
  { name: 'Pip', color: '#4361ee', helmet: '#ffd76a', num: 5 },
  { name: 'Suki', color: '#ef476f', helmet: '#ffffff', num: 9 },
  { name: 'Bram', color: '#7c4dbd', helmet: '#ffd76a', num: 2 },
  { name: 'Noor', color: '#f2a007', helmet: '#173b2a', num: 4 },
  { name: 'Tiko', color: '#06a77d', helmet: '#ffffff', num: 8 },
  { name: 'Vera', color: '#5a189a', helmet: '#ffb7c9', num: 6 },
];
const ITEMS = {
  boost: { icon: '🔥', name: 'LANTERN BOOST' },
  shield: { icon: '🫧', name: 'BUBBLE SHIELD' },
  slick: { icon: '🖋', name: 'INK SLICK' },
  cracker: { icon: '🧨', name: 'FIRECRACKER' },
};
let difficulty = 1;
const DIFF = [{ ai: .90, label: 'Sunday' }, { ai: .965, label: 'Festival' }, { ai: 1.015, label: 'Firecracker' }];

let state = 'menu';            // menu | countdown | race | paused | finished
let karts = [], itemBoxes = [], lanterns = [], slicks = [], crackers = [], particles = [], skids = [];
let raceTime = 0, countdownT = 0, lastCount = 4, shake = 0, bannerT = 0, toastT = 0;
let cam = { x: 0, y: -760, zoom: 1 };
const keys = {}; let mouse = { down: false, x: 0, y: 0 };
const player = () => karts[0];

function makeKart(def, i) {
  const s = -64 - Math.floor(i / 2) * 74, lat = i % 2 ? 46 : -46;
  const p = pointAt(s, lat);
  return {
    ...def, i, isPlayer: i === 0, x: p.x, y: p.y, ang: p.ang, vx: 0, vy: 0,
    idx: p.idx, s, lat, progress: s, lap: 1, lapStart: 0, bestLap: Infinity, lastLap: 0,
    item: null, boostT: 0, shieldT: 0, stunT: 0, spin: 0, drift: 0, driftDir: 0, driftCharge: 0,
    skill: i === 0 ? 1 : .94 + rng() * .09, lane: (rng() * 2 - 1) * 46, laneT: rng() * 4,
    finished: false, finishTime: 0, place: i + 1, coins: 0, wheel: 0, steerVis: 0, aiItemT: 2 + rng() * 5,
    offroad: false, speed: 0, slip: 0, wrongWay: false,
  };
}
function setupRace() {
  seed = (Date.now() % 100000) + 11; if (SHOT) seed = parseInt(params.get('seed') || '7', 10) || 7;
  karts = RACERS.map(makeKart);
  itemBoxes = []; lanterns = []; slicks = []; crackers = []; particles = []; skids = [];
  for (const frac of [.07, .24, .41, .58, .75, .92])
    for (const lat of [-52, 0, 52]) {
      const p = pointAt(frac * TRACK_LEN, lat);
      itemBoxes.push({ x: p.x, y: p.y, s: frac * TRACK_LEN, lat, active: true, respawn: 0, bob: rng() * 6 });
    }
  for (let i = 0; i < 42; i++) {
    const s = (i + .5) / 42 * TRACK_LEN, lat = Math.sin(i * 1.7) * 52, p = pointAt(s, lat);
    lanterns.push({ x: p.x, y: p.y, active: true, respawn: 0, bob: i * .7 });
  }
  raceTime = 0; shake = 0;
  const p = player(); cam.x = p.x; cam.y = p.y;
  updateStandings(); refreshHUD(true);
}
function standings() {
  return [...karts].sort((a, b) =>
    (a.finished && b.finished) ? a.finishTime - b.finishTime :
    a.finished ? -1 : b.finished ? 1 : b.progress - a.progress);
}
function updateStandings() { standings().forEach((k, i) => k.place = i + 1); }

function giveItem(k) {
  if (k.item) return;
  const behind = k.place >= 5;
  const roll = rng();
  k.item = roll < (behind ? .42 : .30) ? 'boost'
    : roll < .58 ? 'shield' : roll < .80 ? 'slick' : 'cracker';
  if (k.isPlayer) { AudioSys.tone(880, .12, 'triangle', .2); AudioSys.tone(1320, .16, 'triangle', .2, 0, .09); toast(ITEMS[k.item].icon + ' ' + ITEMS[k.item].name + ' — Space!'); refreshHUD(true); }
}
function useItem(k) {
  if (!k.item || k.stunT > 0 || state !== 'race') return;
  const it = k.item; k.item = null;
  if (it === 'boost') { k.boostT = Math.max(k.boostT, 1.7); if (k.isPlayer) { AudioSys.noise(.5, .25, 500); AudioSys.tone(300, .5, 'sawtooth', .1, 700); } }
  if (it === 'shield') { k.shieldT = 8; if (k.isPlayer) AudioSys.tone(660, .3, 'sine', .18, 440); }
  if (it === 'slick') {
    slicks.push({ x: k.x - Math.cos(k.ang) * 46, y: k.y - Math.sin(k.ang) * 46, t: 26, owner: k });
    if (k.isPlayer) AudioSys.tone(220, .25, 'sine', .16, -120);
  }
  if (it === 'cracker') {
    const ahead = standings().filter(o => o !== k && !o.finished && o.progress > k.progress)
      .sort((a, b) => a.progress - b.progress)[0];
    crackers.push({ x: k.x + Math.cos(k.ang) * 40, y: k.y + Math.sin(k.ang) * 40, ang: k.ang, target: ahead || null, owner: k, t: 4 });
    if (k.isPlayer) AudioSys.noise(.3, .2, 1600);
  }
  if (k.isPlayer) refreshHUD(true);
}
function hitKart(k, byItem) {
  if (k.shieldT > 0) { k.shieldT = 0; burst(k.x, k.y, '#9be7ff', 16, 190); if (k.isPlayer) { toast('🫧 Shield saved you!'); AudioSys.tone(990, .25, 'sine', .2, -300); } return; }
  if (k.stunT > 0) return;
  k.stunT = 1.25; k.spin = (rng() < .5 ? -1 : 1) * 9; k.boostT = 0; k.drift = 0; k.driftCharge = 0;
  burst(k.x, k.y, '#ffd76a', 18, 220);
  if (k.isPlayer) { shake = .45; toast(byItem ? '💥 ' + byItem + ' got you!' : '💥 Wiped out!'); AudioSys.noise(.35, .3, 300); AudioSys.tone(160, .4, 'square', .14, -90); }
}
function burst(x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = spd * (.3 + rng() * .7);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: .5 + rng() * .6, max: 1.1, color, r: 3 + rng() * 5 });
  }
}

// ---------- driving ----------
function driveKart(k, dt, input) {
  const fx = Math.cos(k.ang), fy = Math.sin(k.ang);
  let fSpeed = k.vx * fx + k.vy * fy;
  let lSpeed = k.vx * -fy + k.vy * fx;
  const maxSpeed = (k.offroad ? 235 : 430) * (k.isPlayer ? 1 : k.skill * DIFF[difficulty].ai)
    + (k.boostT > 0 ? 190 : 0) + Math.min(36, k.coins * 1.6);
  if (k.stunT > 0) { k.ang += k.spin * dt; k.spin *= Math.pow(.12, dt); input = { throttle: 0, steer: 0, drift: false }; }
  if (input.throttle > 0) fSpeed += (k.boostT > 0 ? 620 : 400) * input.throttle * dt;
  else if (input.throttle < 0) fSpeed += (fSpeed > 12 ? -560 : -210) * dt;
  // drag toward top speed / rolling resistance
  fSpeed -= fSpeed * (k.offroad ? .85 : .32) * dt;
  if (fSpeed > maxSpeed) fSpeed = Math.max(maxSpeed, fSpeed - 520 * dt);
  fSpeed = clamp(fSpeed, -150, 700);
  // steering, stronger with speed, drift sharpens it
  const steerPower = clamp(Math.abs(fSpeed) / 190, 0, 1) * (input.drift && Math.abs(fSpeed) > 170 ? 2.75 : 2.05);
  k.ang += input.steer * steerPower * dt * (fSpeed < 0 ? -1 : 1);
  k.steerVis = lerp(k.steerVis, input.steer, 1 - Math.pow(.0001, dt));
  // grip: kill lateral velocity (less while drifting -> slide + charge)
  const drifting = input.drift && Math.abs(fSpeed) > 170 && input.steer !== 0;
  if (drifting) {
    if (!k.drift) { k.drift = 1; k.driftDir = input.steer; }
    k.driftCharge = Math.min(1.6, k.driftCharge + dt);
    if (rng() < .8) particles.push({ x: k.x - fx * 26, y: k.y - fy * 26, vx: -k.vx * .12 + (rng() * 2 - 1) * 30, vy: -k.vy * .12 + (rng() * 2 - 1) * 30, t: .55, max: .55, color: k.driftCharge > 1 ? '#37c8ff' : 'rgba(240,240,240,.8)', r: 6 + rng() * 7 });
    skids.push({ x: k.x - fx * 20 - fy * 15, y: k.y - fy * 20 + fx * 15, x2: k.x - fx * 20 + fy * 15, y2: k.y - fy * 20 - fx * 15, t: 5 });
  } else if (k.drift) {
    if (k.driftCharge > .55) { k.boostT = Math.max(k.boostT, .55 + k.driftCharge * .55); if (k.isPlayer) { AudioSys.noise(.35, .2, 700); toast('💨 Drift boost!'); } }
    k.drift = 0; k.driftCharge = 0;
  }
  lSpeed *= Math.pow(drifting ? .55 : .0015, dt);
  const nfx = Math.cos(k.ang), nfy = Math.sin(k.ang);
  k.vx = nfx * fSpeed + -nfy * lSpeed;
  k.vy = nfy * fSpeed + nfx * lSpeed;
  k.x += k.vx * dt; k.y += k.vy * dt;
  k.speed = fSpeed; k.wheel += fSpeed * dt / 11;
  if (k.boostT > 0) {
    k.boostT -= dt;
    particles.push({ x: k.x - nfx * 34, y: k.y - nfy * 34, vx: -k.vx * .25 + (rng() * 2 - 1) * 40, vy: -k.vy * .25 + (rng() * 2 - 1) * 40, t: .3, max: .3, color: rng() < .5 ? '#ff9d3c' : '#ffd76a', r: 7 + rng() * 8 });
  }
  if (k.offroad && Math.abs(fSpeed) > 90 && rng() < .6)
    particles.push({ x: k.x, y: k.y, vx: (rng() * 2 - 1) * 90, vy: (rng() * 2 - 1) * 90, t: .5, max: .5, color: '#7fae56', r: 4 + rng() * 5 });
  // progress / laps
  const near = nearest(k.x, k.y, k.idx);
  k.idx = near.idx; k.lat = near.lat; k.offroad = Math.abs(near.lat) > HALF_W - 6;
  let s = near.s;
  // unwrap against previous progress so laps accumulate
  const base = Math.round((k.progress - s) / TRACK_LEN);
  const unwrapped = s + base * TRACK_LEN;
  const prevLap = Math.floor(Math.max(0, k.progress) / TRACK_LEN) + 1;
  k.progress = unwrapped; k.s = s;
  const lap = Math.floor(Math.max(0, k.progress) / TRACK_LEN) + 1;
  if (lap > prevLap && !k.finished) {
    k.lastLap = raceTime - k.lapStart; k.bestLap = Math.min(k.bestLap, k.lastLap); k.lapStart = raceTime;
    if (k.isPlayer) {
      if (lap === LAPS) { banner('FINAL LAP!'); AudioSys.tone(784, .2, 'triangle', .22); AudioSys.tone(1047, .35, 'triangle', .22, 0, .16); }
      else if (lap <= LAPS) toast('Lap ' + lap + ' — ' + fmt(k.lastLap));
      refreshHUD(true);
    }
  }
  k.lap = Math.min(lap, LAPS);
  if (!k.finished && k.progress >= LAPS * TRACK_LEN) {
    k.finished = true; k.finishTime = raceTime;
    if (k.isPlayer) finishRace();
    else if (standings().every(o => o.finished || o.isPlayer) && !player().finished) { /* player still racing */ }
  }
  k.shieldT = Math.max(0, k.shieldT - dt);
  k.stunT = Math.max(0, k.stunT - dt);
}
function aiInput(k, dt) {
  k.laneT -= dt;
  if (k.laneT <= 0) { k.laneT = 2.5 + rng() * 4; k.lane = (rng() * 2 - 1) * 52; }
  // rubber-band, gently: leaders ease off a touch, trailers push
  const gap = player().progress - k.progress;
  const push = clamp(gap / 2600, -.035, .045);
  const look = 150 + Math.abs(k.speed) * .55;
  let target = pointAt(k.s + look, k.lane);
  // swerve around ink slicks just ahead
  for (const sl of slicks) {
    const dx = sl.x - k.x, dy = sl.y - k.y;
    if (dx * dx + dy * dy < 150 * 150 && rng() < .7) target = pointAt(k.s + look, k.lane > 0 ? -58 : 58);
  }
  const want = Math.atan2(target.y - k.y, target.x - k.x);
  const diff = angDiff(want, k.ang);
  const steer = clamp(diff * 2.4, -1, 1);
  // brake for sharp bends ahead
  const aheadAng = pointAt(k.s + 260).ang, bend = Math.abs(angDiff(aheadAng, pointAt(k.s).ang));
  const throttle = bend > .95 && k.speed > 300 ? .25 : 1;
  k.aiItemT -= dt;
  if (k.item && k.aiItemT <= 0) { useItem(k); k.aiItemT = 3 + rng() * 6; }
  const wasSkill = k.skill; k.skill = wasSkill + push;
  const input = { throttle, steer, drift: Math.abs(diff) > .62 && k.speed > 300 && rng() < .5 };
  driveKart(k, dt, input);
  k.skill = wasSkill;
}
function playerInput() {
  let throttle = 0, steer = 0;
  if (keys.ArrowUp || keys.KeyW) throttle = 1;
  if (keys.ArrowDown || keys.KeyS) throttle = -1;
  if (keys.ArrowLeft || keys.KeyA) steer -= 1;
  if (keys.ArrowRight || keys.KeyD) steer += 1;
  const k = player();
  if (mouse.down && state === 'race') {
    const wx = cam.x + (mouse.x - canvas.width / (2 * dpr())) / cam.zoom;
    const wy = cam.y + (mouse.y - canvas.height / (2 * dpr())) / cam.zoom;
    const want = Math.atan2(wy - k.y, wx - k.x);
    steer = clamp(angDiff(want, k.ang) * 2.2, -1, 1);
    throttle = 1;
  }
  return { throttle, steer, drift: !!(keys.ShiftLeft || keys.ShiftRight) };
}

// ---------- world update ----------
function update(dt) {
  if (state === 'countdown') {
    countdownT -= dt;
    const n = Math.ceil(countdownT);
    if (n !== lastCount && n >= 1) { lastCount = n; banner(String(n)); AudioSys.tone(440, .18, 'square', .16); }
    if (countdownT <= 0) {
      state = 'race'; raceTime = 0;
      karts.forEach(k => k.lapStart = 0);
      const early = keys.ArrowUp || keys.KeyW;
      banner('GO!'); AudioSys.tone(880, .45, 'square', .2);
      if (early) { player().boostT = .8; toast('⚡ Rocket start!'); }
      setTimeout(() => { if (state === 'race') $('banner').classList.add('hidden'); }, 750);
    }
    return;
  }
  if (state !== 'race') return;
  raceTime += dt;
  driveKart(player(), dt, playerInput());
  for (const k of karts) if (!k.isPlayer) aiInput(k, dt);
  // kart-vs-kart bumps
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 < 46 * 46 && d2 > .01) {
      const d = Math.sqrt(d2), push = (46 - d) / 2, nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy, rel = rvx * nx + rvy * ny;
      if (rel < 0) { a.vx += nx * rel * .55; a.vy += ny * rel * .55; b.vx -= nx * rel * .55; b.vy -= ny * rel * .55;
        if ((a.isPlayer || b.isPlayer) && Math.abs(rel) > 120) { shake = Math.max(shake, .18); AudioSys.noise(.12, .18, 240); } }
    }
  }
  // slipstream: tuck in behind a rival to charge a free boost
  for (const k of karts) {
    let drafting = false;
    for (const o of karts) {
      if (o === k) continue;
      const dx = o.x - k.x, dy = o.y - k.y, d = Math.hypot(dx, dy);
      const fx = Math.cos(k.ang), fy = Math.sin(k.ang);
      if (d > 55 && d < 190 && (dx * fx + dy * fy) / d > .93 && k.speed > 240) drafting = true;
    }
    if (drafting) {
      k.slip += dt;
      if (rng() < .7) particles.push({ x: k.x + Math.cos(k.ang) * 30, y: k.y + Math.sin(k.ang) * 30, vx: -k.vx * .1, vy: -k.vy * .1, t: .3, max: .3, color: 'rgba(180,240,255,.9)', r: 4 });
      if (k.slip > 1.1) { k.slip = 0; k.boostT = Math.max(k.boostT, .9); if (k.isPlayer) { toast('🌬 Slipstream boost!'); AudioSys.noise(.4, .22, 900); } }
    } else k.slip = Math.max(0, k.slip - dt * 2);
    // wrong-way detection against the circuit direction
    const tang = pointAt(k.s).ang;
    k.wrongWay = Math.abs(angDiff(k.ang, tang)) > 2.35 && Math.abs(k.speed) > 60;
  }
  if (player().wrongWay && toastT <= 0) toast('⚠ WRONG WAY!');
  // pickups
  for (const box of itemBoxes) {
    if (!box.active) { box.respawn -= dt; if (box.respawn <= 0) box.active = true; continue; }
    for (const k of karts) if (!k.item && Math.hypot(k.x - box.x, k.y - box.y) < 42) {
      box.active = false; box.respawn = 6; giveItem(k); burst(box.x, box.y, '#ffd76a', 10, 150); break;
    }
  }
  for (const l of lanterns) {
    if (!l.active) { l.respawn -= dt; if (l.respawn <= 0) l.active = true; continue; }
    for (const k of karts) if (Math.hypot(k.x - l.x, k.y - l.y) < 38) {
      l.active = false; l.respawn = 14; k.coins++;
      if (k.isPlayer) { AudioSys.tone(1568, .1, 'sine', .14); refreshHUD(true); }
      burst(l.x, l.y, '#ffe29a', 7, 120); break;
    }
  }
  // hazards & projectiles
  for (const sl of slicks) {
    sl.t -= dt;
    for (const k of karts) if (k !== sl.owner && k.stunT <= 0 && Math.hypot(k.x - sl.x, k.y - sl.y) < 34) hitKart(k, 'Ink slick');
  }
  slicks = slicks.filter(s => s.t > 0);
  for (const c of crackers) {
    c.t -= dt;
    if (c.target && !c.target.finished) {
      const want = Math.atan2(c.target.y - c.y, c.target.x - c.x);
      c.ang += clamp(angDiff(want, c.ang), -2.6 * dt, 2.6 * dt);
    }
    c.x += Math.cos(c.ang) * 560 * dt; c.y += Math.sin(c.ang) * 560 * dt;
    if (rng() < .9) particles.push({ x: c.x, y: c.y, vx: (rng() * 2 - 1) * 40, vy: (rng() * 2 - 1) * 40, t: .35, max: .35, color: '#ffb35c', r: 4 });
    for (const k of karts) if (k !== c.owner && Math.hypot(k.x - c.x, k.y - c.y) < 40) {
      hitKart(k, 'Firecracker'); c.t = 0; burst(c.x, c.y, '#ff7a3c', 24, 300);
      if (c.owner.isPlayer) toast('🧨 Direct hit on ' + k.name + '!');
      break;
    }
  }
  crackers = crackers.filter(c => c.t > 0);
  for (const p of particles) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .92; p.vy *= .92; }
  particles = particles.filter(p => p.t > 0);
  for (const s of skids) s.t -= dt;
  skids = skids.filter(s => s.t > 0);
  updateStandings();
  // camera follows with lookahead
  const p = player();
  cam.x = lerp(cam.x, p.x + p.vx * .42, 1 - Math.pow(.001, dt));
  cam.y = lerp(cam.y, p.y + p.vy * .42, 1 - Math.pow(.001, dt));
  shake = Math.max(0, shake - dt * 1.6);
  AudioSys.update(clamp(Math.abs(p.speed) / 520, 0, 1), true, dt);
  refreshHUD();
}

// ---------- drawing ----------
function dpr() { return Math.min(2, window.devicePixelRatio || 1); }
function resize() { canvas.width = innerWidth * dpr(); canvas.height = innerHeight * dpr(); }
addEventListener('resize', resize); resize();

function drawKart(g, k, t) {
  g.save(); g.translate(k.x, k.y);
  g.fillStyle = 'rgba(0,0,0,.30)'; g.beginPath(); g.ellipse(5, 8, 34, 22, 0, 0, 7); g.fill();
  g.rotate(k.ang);
  // wheels
  g.fillStyle = '#191c24';
  const wheel = (x, y, steer) => { g.save(); g.translate(x, y); g.rotate(steer); g.beginPath(); g.roundRect(-11, -6.5, 22, 13, 5); g.fill();
    g.fillStyle = '#cfd6e4'; g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill(); g.fillStyle = '#191c24'; g.restore(); };
  wheel(20, -21, k.steerVis * .5); wheel(20, 21, k.steerVis * .5); wheel(-20, -22, 0); wheel(-20, 22, 0);
  // body
  const bg = g.createLinearGradient(0, -22, 0, 22);
  bg.addColorStop(0, k.color); bg.addColorStop(.5, '#ffffff33'); bg.addColorStop(.52, k.color); bg.addColorStop(1, k.color);
  g.fillStyle = k.color; g.beginPath(); g.roundRect(-30, -21, 62, 42, 15); g.fill();
  g.fillStyle = bg; g.beginPath(); g.roundRect(-30, -21, 62, 42, 15); g.fill();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.roundRect(8, -9, 26, 18, 8); g.fill();   // nose stripe
  g.fillStyle = k.color; g.beginPath(); g.roundRect(-34, -24, 12, 48, 5); g.fill();              // rear wing
  g.fillStyle = '#22262f'; g.beginPath(); g.roundRect(-16, -14, 26, 28, 9); g.fill();             // seat
  // driver: suit, arms, helmet, fluttering scarf
  g.strokeStyle = k.color; g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-2, -11); g.lineTo(13, -8); g.moveTo(-2, 11); g.lineTo(13, 8); g.stroke();
  g.strokeStyle = '#22262f'; g.lineWidth = 4; g.beginPath(); g.arc(15, 0, 9, 0, 7); g.stroke();   // wheel
  const flutter = Math.sin(t * 14 + k.i * 2) * 4 * clamp(Math.abs(k.speed) / 300, 0, 1);
  g.strokeStyle = '#ffd76a'; g.lineWidth = 9;
  g.beginPath(); g.moveTo(-8, 0); g.quadraticCurveTo(-20, flutter, -30 - Math.abs(k.speed) * .018, flutter * 1.6); g.stroke();
  g.fillStyle = k.helmet; g.beginPath(); g.arc(-3, 0, 13.5, 0, 7); g.fill();
  g.fillStyle = k.color; g.beginPath(); g.arc(-3, 0, 13.5, -.62, .62); g.fill();                 // helmet stripe
  g.fillStyle = 'rgba(20,30,45,.85)'; g.beginPath(); g.roundRect(3, -8, 8, 16, 4); g.fill();      // visor
  g.fillStyle = '#fff'; g.font = '900 13px Trebuchet MS'; g.textAlign = 'center';
  g.fillText(String(k.num), 21, 4.5);
  g.restore();
  if (k.shieldT > 0) {
    g.strokeStyle = 'rgba(155,231,255,.9)'; g.fillStyle = 'rgba(155,231,255,.16)'; g.lineWidth = 3;
    g.beginPath(); g.arc(k.x, k.y, 46 + Math.sin(t * 5) * 3, 0, 7); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(k.x - 17, k.y - 19, 7, 0, 7); g.fill();
  }
  if (k.stunT > 0) {
    g.font = '19px serif'; g.textAlign = 'center';
    for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1; g.fillText('⭐', k.x + Math.cos(a) * 26, k.y - 26 + Math.sin(a) * 8); }
  }
  // name tag
  g.font = '800 14px Trebuchet MS'; g.textAlign = 'center';
  g.fillStyle = 'rgba(0,0,0,.45)'; const w = g.measureText(k.name).width + 14;
  g.beginPath(); g.roundRect(k.x - w / 2, k.y - 62, w, 20, 9); g.fill();
  g.fillStyle = k.isPlayer ? '#ffd76a' : '#ffffff'; g.fillText(k.name, k.x, k.y - 48);
  if (k.isPlayer) { g.fillStyle = '#ffd76a'; g.beginPath(); const bob = Math.sin(t * 5) * 4;
    g.moveTo(k.x - 9, k.y - 76 + bob); g.lineTo(k.x + 9, k.y - 76 + bob); g.lineTo(k.x, k.y - 64 + bob); g.fill(); }
}
function draw(t) {
  const W = canvas.width / dpr(), H = canvas.height / dpr();
  ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
  ctx.fillStyle = '#1f6b38'; ctx.fillRect(0, 0, W, H);
  const viewW = state === 'menu' ? 1750 : 1420 + (player() && player().boostT > 0 ? 130 : 0);
  cam.zoom = W / viewW;
  const sx = shake ? (rng() * 2 - 1) * shake * 22 : 0, sy = shake ? (rng() * 2 - 1) * shake * 22 : 0;
  ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(scenery, BOUNDS.x, BOUNDS.y);
  // skid marks
  ctx.strokeStyle = 'rgba(20,20,26,.4)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for (const s of skids) { ctx.globalAlpha = clamp(s.t / 5, 0, 1) * .7; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x2, s.y2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  // ink slicks
  for (const sl of slicks) {
    ctx.fillStyle = 'rgba(24,16,48,.88)'; ctx.beginPath(); ctx.ellipse(sl.x, sl.y, 34, 25, sl.x % 3, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,110,255,.5)'; ctx.beginPath(); ctx.ellipse(sl.x - 9, sl.y - 6, 13, 8, -.4, 0, 7); ctx.fill();
  }
  // golden lanterns
  for (const l of lanterns) if (l.active) {
    const bob = Math.sin(t * 3 + l.bob) * 3;
    const lg = ctx.createRadialGradient(l.x, l.y + bob, 2, l.x, l.y + bob, 30);
    lg.addColorStop(0, 'rgba(255,220,120,.9)'); lg.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(l.x, l.y + bob, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.ellipse(l.x, l.y + bob, 10, 13, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#c2410c'; ctx.fillRect(l.x - 7, l.y + bob - 15, 14, 4); ctx.fillRect(l.x - 7, l.y + bob + 11, 14, 4);
  }
  // item boxes: glowing paper lanterns with ?
  for (const b of itemBoxes) if (b.active) {
    const bob = Math.sin(t * 2.6 + b.bob) * 4;
    ctx.save(); ctx.translate(b.x, b.y + bob); ctx.rotate(Math.sin(t * 1.8 + b.bob) * .14);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(4, 26 - bob, 22, 9, 0, 0, 7); ctx.fill();
    const g2 = ctx.createLinearGradient(0, -24, 0, 24);
    g2.addColorStop(0, '#ffe9b0'); g2.addColorStop(.5, '#ffb35c'); g2.addColorStop(1, '#ff7a3c');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(0, 0, 21, 25, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(160,60,10,.55)'; ctx.lineWidth = 2;
    for (const dx of [-12, 0, 12]) { ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(dx) || 1, 25, 0, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#8a3f14'; ctx.fillRect(-10, -29, 20, 6); ctx.fillRect(-10, 23, 20, 6);
    ctx.fillStyle = '#fff8e7'; ctx.font = '900 26px Trebuchet MS'; ctx.textAlign = 'center'; ctx.fillText('?', 0, 9);
    ctx.restore();
  }
  for (const c of crackers) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.ang);
    ctx.fillStyle = '#d90429'; ctx.beginPath(); ctx.roundRect(-16, -7, 32, 14, 6); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.fillRect(-16, -7, 7, 14); ctx.fillRect(9, -7, 7, 14);
    ctx.font = '16px serif'; ctx.fillText('✨', -24, 5); ctx.restore();
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.t / p.max, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  [...karts].sort((a, b) => a.y - b.y).forEach(k => drawKart(ctx, k, t));
  // vignette
  ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * .45, W / 2, H / 2, H * .95);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(4,20,12,.38)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  drawMinimap();
}
function drawMinimap() {
  const mm = $('minimap'); if (!mm || state === 'menu') return;
  const g = mm.getContext('2d'), W = mm.width, H = mm.height;
  g.clearRect(0, 0, W, H);
  const sx = x => (x - BOUNDS.x) / BOUNDS.w * W, sy = y => (y - BOUNDS.y) / BOUNDS.h * H;
  g.strokeStyle = 'rgba(255,248,231,.9)'; g.lineWidth = 7; g.lineJoin = 'round';
  g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y))); g.closePath(); g.stroke();
  g.strokeStyle = '#3a4152'; g.lineWidth = 4; g.stroke();
  for (const k of karts) {
    g.fillStyle = k.color; g.strokeStyle = k.isPlayer ? '#ffd76a' : '#fff'; g.lineWidth = k.isPlayer ? 2.5 : 1.2;
    g.beginPath(); g.arc(sx(k.x), sy(k.y), k.isPlayer ? 6 : 4.5, 0, 7); g.fill(); g.stroke();
  }
}

// ---------- HUD & flow ----------
let hudTick = 0;
function refreshHUD(force) {
  const p = player(); if (!p) return;
  if (!force && ++hudTick % 4) { $('speedNum').textContent = Math.round(Math.abs(p.speed) * .36); return; }
  $('posNum').innerHTML = p.place + '<span>/8</span>';
  $('lapLine').textContent = 'LAP ' + p.lap + '/' + LAPS;
  $('raceTime').textContent = fmt(raceTime);
  $('bestLap').textContent = 'BEST ' + fmt(p.bestLap);
  $('coinLine').textContent = '🏮 ' + p.coins;
  $('speedNum').textContent = Math.round(Math.abs(p.speed) * .36);
  $('boostFill').style.width = (p.drift ? p.driftCharge / 1.6 * 100 : p.boostT > 0 ? 100 : 0) + '%';
  const box = $('itemBox');
  if (p.item) { box.classList.remove('empty'); box.classList.add('ready'); $('itemIcon').textContent = ITEMS[p.item].icon; $('itemName').textContent = ITEMS[p.item].name; }
  else { box.classList.add('empty'); box.classList.remove('ready'); $('itemIcon').textContent = '?'; $('itemName').textContent = 'NO ITEM'; }
  $('standings').innerHTML = standings().map((k, i) =>
    `<div class="${k.isPlayer ? 'me' : ''}">${i + 1}.<span class="dot" style="background:${k.color}"></span>${k.name}${k.finished ? ' 🏁' : ''}</div>`).join('');
}
function banner(text) { const b = $('banner'); b.textContent = text; b.classList.remove('hidden'); bannerT = 1.15; }
function toast(text) { const b = $('toast'); b.textContent = text; b.classList.remove('hidden'); toastT = 2.2; $('status').textContent = text; }
function startRace() {
  AudioSys.init();
  setupRace();
  $('overlay').classList.add('hidden'); $('resultBox').classList.add('hidden'); $('pauseBox').classList.add('hidden');
  $('hud').classList.remove('hidden');
  state = 'countdown'; countdownT = 3.4; lastCount = 4; banner('READY…');
}
function finishRace() {
  state = 'finished'; updateStandings();
  const p = player(), order = standings();
  const titles = ['🏆 CHAMPION OF THE LANTERN LOOP!', '🥈 So close — second place!', '🥉 Podium finish!'];
  $('resultTitle').textContent = titles[p.place - 1] || ('Finished ' + p.place + ordinal(p.place) + ' of 8');
  const medals = ['🥇', '🥈', '🥉'], heights = [86, 62, 46], cols = ['#ffd76a', '#dfe6ee', '#e8a87c'];
  const podOrder = [order[1], order[0], order[2]], podIdx = [1, 0, 2];
  $('podium').innerHTML = podOrder.map((k, i) => k ?
    `<div class="pod" style="height:${heights[podIdx[i]] + 54}px;background:${cols[podIdx[i]]}">
       <div class="medal">${medals[podIdx[i]]}</div><div class="who" style="color:${k.color}">${k.name}</div>
       <div>${podIdx[i] + 1}${ordinal(podIdx[i] + 1)}</div></div>` : '').join('');
  $('resultTable').innerHTML = order.map((k, i) =>
    `<div class="${k.isPlayer ? 'me' : ''}">${i + 1}. ${k.name} — ${k.finished ? fmt(k.finishTime) : 'lap ' + k.lap + '/' + LAPS}${k.isPlayer ? ' · best lap ' + fmt(k.bestLap) + ' · 🏮 ' + k.coins : ''}</div>`).join('');
  $('resultBox').classList.remove('hidden');
  for (let i = 0; i < 5; i++) setTimeout(() => burst(p.x + (rng() * 2 - 1) * 260, p.y - 120 + rng() * 160,
    ['#ffd76a', '#ef476f', '#2a9d8f', '#4361ee'][i % 4], 42, 340), i * 220);
  [523, 659, 784, 1047].forEach((f, i) => AudioSys.tone(f, .4, 'triangle', .22, 0, i * .16));
  $('status').textContent = 'Race finished. You placed ' + p.place + ' of 8 in ' + fmt(p.finishTime);
}
const ordinal = n => n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
function togglePause(help) {
  if (state === 'race' || state === 'countdown') {
    state = 'paused'; $('pauseTitle').textContent = help ? 'How to play' : 'Paused';
    $('pauseBox').classList.remove('hidden'); AudioSys.update(0, false, 0);
  } else if (state === 'paused') { state = 'race'; $('pauseBox').classList.add('hidden'); }
}

addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Space') useItem(player());
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause(false);
  if (e.code === 'KeyH') togglePause(true);
  if (e.code === 'KeyM') { AudioSys.muted = !AudioSys.muted; toast(AudioSys.muted ? '🔇 Muted' : '🔊 Sound on'); }
  if (e.code === 'KeyR' && state !== 'menu') startRace();
  if (e.code === 'Enter' && state === 'menu') startRace();
});
addEventListener('keyup', e => keys[e.code] = false);
canvas.addEventListener('pointerdown', e => { mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY; AudioSys.init(); });
addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('pointerup', () => mouse.down = false);
$('itemBox').addEventListener('click', () => useItem(player()));
$('startBtn').addEventListener('click', startRace);
$('againBtn').addEventListener('click', startRace);
$('resumeBtn').addEventListener('click', () => togglePause(false));
$('restartBtn').addEventListener('click', startRace);
document.querySelectorAll('.diff').forEach(b => b.addEventListener('click', () => {
  difficulty = +b.dataset.d;
  document.querySelectorAll('.diff').forEach(x => x.classList.toggle('sel', x === b));
}));

// ---------- screenshot staging (real game state, deterministic) ----------
function stageShot() {
  setupRace();
  $('hud').classList.remove('hidden');
  if (SHOT === 'start') {
    state = 'menu';                       // title panel beside the starting grid
    $('hud').classList.add('hidden');
    const ov = $('overlay'); ov.style.justifyContent = 'flex-start'; ov.style.paddingLeft = '34px';
    $('panel').style.transform = 'scale(.86)';
    const p = pointAt(-170, 0); cam.x = p.x - 330; cam.y = p.y + 40;
    return;
  }
  $('overlay').classList.add('hidden');
  state = 'race'; raceTime = 74.32;
  const place = (k, s, lat, speed) => {
    const p = pointAt(s, lat); k.x = p.x; k.y = p.y; k.ang = p.ang;
    k.vx = Math.cos(p.ang) * speed; k.vy = Math.sin(p.ang) * speed; k.speed = speed;
    k.idx = p.idx; k.s = s; k.progress = s + TRACK_LEN; k.lap = 2; k.lapStart = 38;
  };
  if (SHOT === 'play') {
    const base = TRACK_LEN * .30;
    place(player(), base, -18, 455); player().boostT = 1.2; player().item = 'cracker'; player().coins = 9; player().bestLap = 36.4;
    const offs = [[95, 40], [170, -44], [-80, 48], [-165, -30], [255, 8], [-255, 12], [340, -50]];
    karts.slice(1).forEach((k, i) => place(k, base + offs[i][0], offs[i][1], 420));
    karts[3].shieldT = 6;
    slicks.push({ x: pointAt(base + 210, -6).x, y: pointAt(base + 210, -6).y, t: 20, owner: karts[2] });
    cam.x = player().x + player().vx * .42; cam.y = player().y + player().vy * .42;
    banner('LAP 2'); toast('🧨 FIRECRACKER — Space!');
  } else if (SHOT === 'items') {
    const base = TRACK_LEN * .62;
    place(player(), base, 26, 470); player().drift = 1; player().driftCharge = 1.25; player().item = 'boost'; player().coins = 14; player().bestLap = 35.81;
    player().ang += .38;
    const offs = [[70, -48], [150, 30], [-95, -40], [-190, 44], [240, -14], [-300, -8], [330, 46]];
    karts.slice(1).forEach((k, i) => place(k, base + offs[i][0], offs[i][1], 430));
    karts[2].stunT = 1; karts[4].shieldT = 6;
    const cp = pointAt(base + 120, -20);
    crackers.push({ x: cp.x, y: cp.y, ang: cp.ang, target: karts[1], owner: player(), t: 3 });
    for (let i = 0; i < 26; i++) particles.push({ x: player().x - 30 + (rng() * 2 - 1) * 36, y: player().y + (rng() * 2 - 1) * 30, vx: 0, vy: 0, t: .5, max: .55, color: i % 2 ? '#37c8ff' : '#ffffff', r: 6 + rng() * 8 });
    cam.x = player().x; cam.y = player().y;
    toast('💨 Drift boost charging…');
  } else if (SHOT === 'end') {
    const base = -30;
    karts.forEach((k, i) => { place(k, base - i * 85, i % 2 ? 42 : -42, 380); k.progress = 3 * TRACK_LEN - i * 85; k.lap = 3; });
    player().coins = 17; player().bestLap = 34.97;
    raceTime = 108.42;
    karts.forEach((k, i) => { k.finished = i < 3; k.finishTime = 108.42 + i * 1.84; });
    cam.x = player().x; cam.y = player().y;
    state = 'race'; finishRace(); state = 'finished';
    for (let i = 0; i < 90; i++) particles.push({ x: player().x + (rng() * 2 - 1) * 420, y: player().y - 200 + rng() * 320, vx: 0, vy: 0, t: 1, max: 1.1, color: ['#ffd76a', '#ef476f', '#2a9d8f', '#4361ee'][i % 4], r: 4 + rng() * 6 });
  }
  updateStandings(); refreshHUD(true);
}

// ---------- main loop ----------
setupRace();
if (SHOT) stageShot();
else { const p = pointAt(-150, 0); cam.x = p.x; cam.y = p.y + 60; }
let last = performance.now();
function frame(now) {
  const dt = Math.min(.033, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (!SHOT) update(dt);
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0 && state === 'race') $('banner').classList.add('hidden'); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  if (state === 'menu' && !SHOT) { // gentle menu pan along the circuit
    const p = pointAt((t * 55) % TRACK_LEN, 0); cam.x = p.x; cam.y = p.y;
  }
  draw(t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
