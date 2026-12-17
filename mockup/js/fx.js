'use strict';
// Game feel: hitstop, slow motion, screen shake, particles, damage numbers, slashes, afterimages.
G.fx = {
  parts: [], nums: [], slashes: [], ghosts: [], rings: [], impacts: [],
  hitstop: 0, slowT: 0, slowK: 1, trauma: 0, sx: 0, sy: 0, hurt: 0, flash: 0, kx: 0, kvx: 0, critLog: [], rt: 0,
  // Global time effects are kept for events that matter (systems kit S12). Normal hits stay local:
  // the enemy struck freezes for a few frames, flinches and flashes while the hero keeps moving.
  // [seconds, speed]
  SLOWMO: { crit: [0.12, 0.2], breach: [0.05, 0.3], bigHit: [0.3, 0.35], death: [1, 0.3] },
  reset() { this.parts.length = this.nums.length = this.slashes.length = this.ghosts.length = this.rings.length = this.impacts.length = this.critLog.length = 0; this.kx = this.kvx = 0; this.hitstop = this.slowT = this.trauma = this.hurt = this.flash = 0; this.slowK = 1; },
  // Whole-screen hitstop, scaled by the tuning slider (0 by default).
  stop(t) { this.hitstop = Math.max(this.hitstop, t * G.tune.hitstop); },
  // A request is ignored while a slower one is running.
  slow(t, k) {
    if (t <= 0 || (this.slowT > 0 && this.slowK < k)) return false;
    this.slowT = this.slowK === k ? Math.max(this.slowT, t) : t; this.slowK = k; return true;
  },
  // Named slow motion. Crits are rationed: duration × clamp(1 − recent/4, 0, 1), where recent
  // counts the crit requests of the last 3 s, so a burst of crits can't stall the game.
  slowmo(kind) {
    const [t, k] = this.SLOWMO[kind];
    if (kind !== 'crit') return this.slow(t, k);
    this.critLog = this.critLog.filter(c => this.rt - c < 3);
    const d = t * G.clamp(1 - this.critLog.length / 4, 0, 1);
    this.critLog.push(this.rt);
    return this.slow(d, k);
  },
  shake(a) { this.trauma = Math.min(1, this.trauma + a * G.tune.shake); },
  scale() { return this.slowT > 0 ? this.slowK : 1; },
  // Camera kick: a short shove in the hit direction that springs back (pixels).
  kick(dir, px) { this.kvx += dir * px * 14 * G.tune.shake; },
  // Impact star: a bright burst of streaks at the contact point for a few frames.
  impact(x, y, dir, size, col) {
    const n = 5 + Math.round(size * 2);
    const rays = Array.from({ length: n }, (_, i) => ({ a: (dir > 0 ? 0 : Math.PI) + (i / (n - 1) - 0.5) * 2.4 + (Math.random() - 0.5) * 0.3, l: (7 + Math.random() * 7) * size }));
    this.impacts.push({ x, y, t: 0, max: 0.09 + size * 0.02, size, col, rays });
  },
  // Real-time update (runs through hitstop).
  real(dt) {
    this.rt += dt;
    this.slowT = Math.max(0, this.slowT - dt); if (this.slowT <= 0) this.slowK = 1;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 9, t = performance.now() / 1000;
    this.sx = (G.noise(t * 22, 0, 1) - 0.5) * 2 * s;
    this.sy = (G.noise(0, t * 22, 2) - 0.5) * 2 * s;
    this.hurt = Math.max(0, this.hurt - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 4);
    // Kick spring (critically damped-ish), real time so it plays through hitstop.
    this.kvx += -this.kx * 900 * dt; this.kvx *= Math.exp(-28 * dt); this.kx += this.kvx * dt;
    for (let i = this.impacts.length - 1; i >= 0; i--) { const m = this.impacts[i]; m.t += dt; if (m.t > m.max) this.impacts.splice(i, 1); }
  },
  update(dt) {
    const lv = G.lv;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += (p.grav || 0) * dt;
      p.vx *= p.drag || 1; p.vy *= p.drag || 1;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (p.collide && lv && lv.at(Math.floor(nx / G.CELL), Math.floor(ny / G.CELL)) === 1) { p.vy *= -0.35; p.vx *= 0.6; }
      else { p.x = nx; p.y = ny; }
    }
    for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]; n.t += dt; n.y += n.vy * dt; n.vy += 260 * dt; if (n.vy > 0) n.vy *= 0.85; if (n.t > 0.85) this.nums.splice(i, 1); }
    for (let i = this.slashes.length - 1; i >= 0; i--) { const s = this.slashes[i]; s.t += dt; if (s.t > s.max) this.slashes.splice(i, 1); }
    for (let i = this.ghosts.length - 1; i >= 0; i--) { const g = this.ghosts[i]; g.t += dt; if (g.t > 0.28) this.ghosts.splice(i, 1); }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; if (r.t > r.max) this.rings.splice(i, 1); }
  },
  p(o) { if (this.parts.length < 900) this.parts.push(o); },
  spark(x, y, dir, n, col = [255, 236, 190], speed = 240) {
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 1.4 + (dir < 0 ? Math.PI : 0), v = speed * (0.4 + Math.random());
      this.p({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.12 + Math.random() * 0.22, max: 0.34, size: Math.random() < 0.3 ? 2 : 1, col, add: true, grav: 500, drag: 0.92 });
    }
  },
  dust(x, y, n, spread = 1, col = [150, 190, 196]) {
    for (let i = 0; i < n; i++) {
      const s = (Math.random() - 0.5) * 2;
      this.p({ x: x + s * 6 * spread, y: y - 1, vx: s * 70 * spread, vy: -10 - Math.random() * 30, life: 0.3 + Math.random() * 0.35, max: 0.65, size: 2 + (Math.random() < 0.4 ? 1 : 0), col, alpha: 0.5, grav: -20, drag: 0.9 });
    }
  },
  shards(x, y, n, col = [205, 240, 236]) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 120 + Math.random() * 220;
      this.p({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.7, max: 1.2, size: 1 + (Math.random() < 0.5 ? 1 : 0), col, grav: 700, drag: 0.985, collide: true });
    }
  },
  glowBurst(x, y, n, col) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 90;
      this.p({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + Math.random() * 0.5, max: 0.9, size: 1, col, add: true, grav: -60, drag: 0.94 });
    }
  },
  num(x, y, val, crit, col) { this.nums.push({ x: x + (Math.random() - 0.5) * 8, y, vy: crit ? -150 : -115, t: 0, text: String(val), crit, col }); },
  ring(x, y, r, col, max = 0.3) { this.rings.push({ x, y, r, col, t: 0, max }); },
  draw(ctx, cx, cy) {
    ctx.save();
    for (const p of this.parts) {
      const a = Math.min(1, p.life / (p.max * 0.5)) * (p.alpha || 1);
      ctx.globalCompositeOperation = p.add ? 'lighter' : 'source-over';
      ctx.fillStyle = G.css(p.col, a);
      ctx.fillRect(Math.round(p.x - cx), Math.round(p.y - cy), p.size, p.size);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.impacts) {
      const k = m.t / m.max, x = m.x - cx, y = m.y - cy;
      ctx.strokeStyle = G.css(m.col, 1 - k * 0.6); ctx.lineWidth = k < 0.4 ? 2 : 1;
      ctx.beginPath();
      for (const r of m.rays) {
        const r0 = 2 + r.l * k * 0.8, r1 = r0 + r.l * (1 - k * 0.7);
        ctx.moveTo(x + Math.cos(r.a) * r0, y + Math.sin(r.a) * r0); ctx.lineTo(x + Math.cos(r.a) * r1, y + Math.sin(r.a) * r1);
      }
      ctx.stroke();
      if (k < 0.35) { ctx.fillStyle = G.css([255, 255, 255], 1 - k * 2); const s = Math.round(3 + m.size * 2); ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s); }
    }
    for (const r of this.rings) {
      const k = r.t / r.max;
      ctx.strokeStyle = G.css(r.col, (1 - k) * 0.8);
      ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(r.x - cx, r.y - cy, r.r * (0.3 + k), r.r * (0.3 + k) * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  },
};
