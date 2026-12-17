'use strict';
// Shared namespace, math, seeded RNG, noise and colour helpers.
const G = (window.G = {
  W: 480, H: 270,      // internal resolution (pixels), set by G.setView
  CELL: 16,            // game pixels per level cell (positions, sizes and the current art use these)
  PX: 2,               // frame pixels per game pixel: the frame is drawn at CELL * PX = 32 px per cell
  STEP: 1 / 60,        // fixed logic step
  t: 0,                // game time (seconds)
});

G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
G.lerp = (a, b, t) => a + (b - a) * t;
G.smooth = t => t * t * (3 - 2 * t);
G.sign = v => (v < 0 ? -1 : v > 0 ? 1 : 0);
G.approach = (v, t, d) => (v < t ? Math.min(v + d, t) : Math.max(v - d, t));

G.hash = (x, y, s = 0) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
G.noise = (x, y, s = 0) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = G.hash(xi, yi, s), b = G.hash(xi + 1, yi, s), c = G.hash(xi, yi + 1, s), d = G.hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
G.fbm = (x, y, oct = 4, s = 0) => {
  let t = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { t += amp * G.noise(x * f, y * f, s + i * 31); n += amp; amp *= 0.5; f *= 2; }
  return t / n;
};

// Park-Miller generator, as in the level kit: one seeded stream for every random choice.
G.RNG = class {
  constructor(seed) { this.s = Math.abs(seed | 0) % 2147483647 || 1; }
  next() { return (this.s = (this.s * 16807) % 2147483647); }
  float() { return (this.next() - 1) / 2147483646; }
  range(a, b) { return a + this.float() * (b - a); }
  int(a, b) { return a + Math.floor(this.float() * (b - a + 1)); }
  chance(p) { return this.float() < p; }
  pick(a) { return a[Math.floor(this.float() * a.length)]; }
};

G.hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
G.mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
G.css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
// A 256-entry colour ramp from [t, '#hex'] stops: art is painted as luma and coloured through these.
G.lut = stops => {
  const s = stops.map(([t, h]) => [t, G.hex(h)]), out = new Uint8Array(768);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < s.length - 2 && t > s[j + 1][0]) j++;
    const [t0, c0] = s[j], [t1, c1] = s[j + 1], k = G.clamp((t - t0) / (t1 - t0 || 1), 0, 1);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(c0[c] + (c1[c] - c0[c]) * k);
  }
  return out;
};
G.canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
};

// Physics is authored in the kit's 30 Hz units (cells per step) and converted to 60 Hz here.
G.f60 = f30 => Math.sqrt(f30);
G.acc60 = (cellsPerSec, f30) => (cellsPerSec / 60) * (1 - Math.sqrt(f30));

// Live-tunable feel values (the tuning panel edits these).
G.TUNE_DEFAULT = {
  runSpeed: 9.86,      // cells/s steady run
  runRamp: 0.5,        // 30 Hz ramp lerp (the kit measured 0.15; raised for a snappier start)
  fall: 19.5,          // terminal fall, cells/s
  jump: 0.18,          // jump impulse, cells/step (60 Hz)
  jumpHold: 0.025,     // added per held step, 6 steps
  doubleJump: 0.325,
  coyote: 0.12,
  jumpBuffer: 0.13,
  dodgeTime: 0.4,
  dodgeDist: 6,        // cells
  dodgeCooldown: 0.37,
  attackSpeed: 1,
  hitstop: 0,
  shake: 1,
  enemyDamage: 1,
  enemyAggro: 1,
  ladderSpeed: 6,      // cells/s climbing
  apexHang: 0.5,       // gravity multiplier near the top of a held jump
  fastFall: 1.7,       // gravity multiplier while holding down in a fall
  lunge: 1,            // attack step-in strength (0 = none)
  hitKnock: 1,         // enemy knockback multiplier
  view: 30,            // cells across the screen (camera distance)
};
G.tune = Object.assign({}, G.TUNE_DEFAULT);
try {
  const saved = JSON.parse(localStorage.getItem('saltcellars.tune') || 'null');
  // Saved values keep everything except defaults that changed since they were saved
  // (v2: feel pass; v3: whole-screen hitstop off, hits freeze only the enemy struck).
  const v = (saved && saved._v) || 1;
  const stale = [].concat(v < 2 ? ['runRamp', 'jumpBuffer'] : [], v < 3 ? ['hitstop'] : []);
  if (saved) for (const k in G.tune) if (typeof saved[k] === 'number' && !stale.includes(k)) G.tune[k] = saved[k];
} catch (e) { /* storage may be unavailable */ }
// Camera distance: the view is `cells` wide at 16:9. Fewer cells = closer camera, bigger hero.
G.setView = cells => { G.W = Math.round(cells) * G.CELL; G.H = Math.round(G.W * 9 / 16); };
G.setView(G.tune.view);
G.saveTune = () => { try { localStorage.setItem('saltcellars.tune', JSON.stringify(Object.assign({ _v: 3 }, G.tune))); } catch (e) {} };
