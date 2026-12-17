'use strict';
// Characters are drawn row by row as crisp pixel spans with an outline, a lit band toward the
// strongest nearby light and a rim highlight. Enemies keep most of their saturation under any light.
const OUT = '#06080d';
G.draw = {
  tint(c, L, k) {
    const f = v => Math.min(1.35, v);
    return [Math.min(255, c[0] * (1 - k + k * f(L.r))), Math.min(255, c[1] * (1 - k + k * f(L.g))), Math.min(255, c[2] * (1 - k + k * f(L.b)))];
  },
  shape(ctx, cx, fy, h, hw, off, col, side) {
    const top = Math.round(fy - h), rows = [];
    for (let i = 0; i < Math.round(h); i++) {
      const v = (i + 0.5) / h, w = hw(v);
      if (w <= 0.35) { rows.push(null); continue; }
      const o = off ? off(v) : 0;
      rows.push([Math.round(cx + o - w), Math.round(cx + o + w)]);
    }
    let first = -1, last = -1;
    ctx.fillStyle = col.o;
    rows.forEach((r, i) => { if (!r) return; if (first < 0) first = i; last = i; ctx.fillRect(r[0] - 1, top + i, r[1] - r[0] + 2, 1); });
    if (first < 0) return { top, rows };
    ctx.fillRect(rows[first][0], top + first - 1, rows[first][1] - rows[first][0], 1);
    ctx.fillRect(rows[last][0], top + last + 1, rows[last][1] - rows[last][0], 1);
    rows.forEach((r, i) => {
      if (!r) return;
      const y = top + i, w = r[1] - r[0];
      ctx.fillStyle = col.m; ctx.fillRect(r[0], y, w, 1);
      const lb = Math.max(1, Math.round(w * 0.32)), db = Math.max(1, Math.round(w * 0.24));
      ctx.fillStyle = col.l; side > 0 ? ctx.fillRect(r[1] - lb, y, lb, 1) : ctx.fillRect(r[0], y, lb, 1);
      ctx.fillStyle = col.d; side > 0 ? ctx.fillRect(r[0], y, db, 1) : ctx.fillRect(r[1] - db, y, db, 1);
      if (col.r) { ctx.fillStyle = col.r; side > 0 ? ctx.fillRect(r[1] - 1, y, 1, 1) : ctx.fillRect(r[0], y, 1, 1); }
    });
    if (col.top) { const r = rows[first]; ctx.fillStyle = col.top; ctx.fillRect(r[0] + 1, top + first, Math.max(1, r[1] - r[0] - 2), 1); }
    return { top, rows, first, last };
  },
  palette(base, shade, L, k, flash, rimK) {
    if (flash) return { o: '#ffffff', m: '#ffffff', l: '#ffffff', d: '#e8f4ff', r: null };
    const m = this.tint(base, L, k), d = this.tint(shade, L, k), l = G.mixc(m, [255, 250, 240], 0.35);
    const rim = L.best && L.bk > 0.12 ? G.css(G.mixc(L.best.c, [255, 255, 255], 0.45), Math.min(1, L.bk * rimK)) : null;
    return { o: OUT, m: G.css(m), d: G.css(d), l: G.css(l), r: rim, top: G.css(G.mixc(l, [255, 255, 255], 0.3)) };
  },
  capsule(w, h) {
    const r = w / 2;
    return v => { const y = v * h; if (y < r) return Math.sqrt(Math.max(0, r * r - (r - y) ** 2)) - 0.3; if (y > h - r) return Math.sqrt(Math.max(0, r * r - (y - (h - r)) ** 2)) - 0.3; return r - 0.3; };
  },
  hero(ctx, hero, alpha, camX, camY) {
    if (hero.state === 'dead') return;
    const b = hero.b, C = G.CELL;
    const x = G.lerp(b.px, b.x, alpha) * C - camX, y = Math.round(G.lerp(b.py, b.y, alpha) * C - camY);
    const blink = hero.inv > 0 && hero.state !== 'dodge' && Math.floor(G.t * 20) % 2 === 0;
    ctx.globalAlpha = blink ? 0.35 : 1;
    const w = 12 * hero.sqx, h = 26 * hero.sqy, f = hero.face;
    const L = G.R.lightAt(x + camX, y + camY - 13);
    const side = L.best && L.bk > 0.1 ? Math.sign(L.best.x - (x + camX)) || f : f;
    const hc = G.biome.hero;
    // Scarf, behind the body.
    ctx.fillStyle = G.css(this.tint(hc.scarf, L, 0.4));
    const sc = hero.scarf;
    for (let i = 1; i < sc.length; i++) {
      const a = sc[i - 1], q = sc[i], n = 3;
      for (let k = 0; k <= n; k++) { const px = G.lerp(a.x, q.x, k / n) - camX, py = G.lerp(a.y, q.y, k / n) - camY; ctx.fillRect(Math.round(px), Math.round(py), i < 3 ? 2 : 1, 2); }
    }
    const col = this.palette(hc.body, hc.shade, L, 0.45, hero.flash > 0, 1.2);
    const lean = hero.lean * f * 2.5 + (hero.state === 'dodge' ? f * 3 : 0);
    const s = this.shape(ctx, x, y, h, this.capsule(w, h), v => lean * (1 - v), col, side);
    // Visor and eye on the facing side.
    if (s.first >= 0 && hero.state !== 'ladder') {
      const ry = s.top + Math.round(h * 0.22), r = s.rows[Math.round(h * 0.22)];
      if (r) {
        const mid = Math.round((r[0] + r[1]) / 2);
        ctx.fillStyle = '#121822';
        if (f > 0) ctx.fillRect(mid, ry, r[1] - mid, 3); else ctx.fillRect(r[0], ry, mid - r[0], 3);
        ctx.fillStyle = hero.flash > 0 ? '#ffffff' : '#9ff6ff';
        ctx.fillRect(f > 0 ? r[1] - 3 : r[0] + 1, ry + 1, 2, 1);
      }
    }
    if (hero.state === 'drink') { ctx.fillStyle = '#ffb648'; ctx.fillRect(Math.round(x + f * 5) - 1, y - 20, 3, 4); }
    ctx.globalAlpha = 1;
  },
  ghosts(ctx, camX, camY) {
    ctx.globalCompositeOperation = 'lighter';
    const hw = this.capsule(12, 26);
    for (const g of G.fx.ghosts) {
      const a = (1 - g.t / 0.28) * 0.4, x = g.x * G.CELL - camX, y = Math.round(g.y * G.CELL - camY), top = y - 26;
      ctx.fillStyle = `rgba(110,210,255,${a})`;
      for (let i = 0; i < 26; i++) { const w = hw((i + 0.5) / 26); ctx.fillRect(Math.round(x - w + g.face * (1 - i / 26) * 3), top + i, Math.round(w * 2), 1); }
    }
    ctx.globalCompositeOperation = 'source-over';
  },
  mob(ctx, m, alpha, camX, camY) {
    const b = m.b, C = G.CELL;
    const jit = m.freeze > 0 ? (Math.round(G.t * 60) % 2 ? 1 : -1) : 0; // a frozen (just struck) enemy shivers
    const x = G.lerp(b.px, b.x, alpha) * C - camX + jit, y = Math.round(G.lerp(b.py, b.y, alpha) * C - camY);
    if (x < -60 || x > G.W + 60 || y < -60 || y > G.H + 80) return;
    if (m.dead) { if (m.deadT > 0.5) return; ctx.globalAlpha = 1 - m.deadT / 0.5; }
    const L = G.R.lightAt(x + camX, y + camY - b.h * 8);
    const f = m.face, side = L.best && L.bk > 0.1 ? Math.sign(L.best.x - (x + camX)) || f : -f;
    const k = m.skill && !m.skill.phase ? G.clamp(m.skill.t / m.skill.s.charge, 0, 1) : 0;
    const flash = m.flash > 0 || (m.dead && m.deadT < 0.08);
    const pal = (base, shade) => {
      const p = this.palette(base, shade, L, 0.32, flash, 1.4);
      if (k > 0 && !flash) { p.o = G.css(G.mixc([6, 8, 13], [255, 170, 60], k * k)); }
      if (m.stun > 0 && !flash) p.o = '#ffe066';
      return p;
    };
    const sq = { x: m.sqx, y: m.sqy }, lean = m.lean;
    if (m.kind === 'dummy') {
      const p = pal([176, 140, 98], [96, 72, 50]);
      ctx.fillStyle = '#2a1c12'; ctx.fillRect(Math.round(x) - 1, y - 26, 3, 26);
      ctx.fillRect(Math.round(x) - 9, y - 21, 18, 2);
      this.shape(ctx, x + (m.flash > 0 ? 1 : 0), y - 6, 19 * sq.y, this.capsule(12 * sq.x, 19), null, p, side);
      ctx.fillStyle = '#3b2a1c'; ctx.fillRect(Math.round(x) - 6, y - 17, 12, 1); ctx.fillRect(Math.round(x) - 6, y - 12, 12, 1);
    } else if (m.kind === 'ghoul') {
      const p = pal([214, 88, 60], [112, 36, 40]), h = 23 * sq.y;
      const hw = v => (v < 0.32 ? 4.8 * Math.sqrt(Math.max(0, 1 - ((v - 0.17) / 0.17) ** 2)) : 5.6 + 2.2 * Math.sin(Math.min(1, (v - 0.3) / 0.62) * Math.PI * 0.85)) * sq.x;
      const off = v => f * (1 - v) ** 1.5 * 5 + lean * f * (1 - v) * 5;
      const s = this.shape(ctx, x, y, h, hw, off, p, side);
      // salt spikes along the back
      ctx.fillStyle = flash ? '#fff' : '#dff6f2';
      for (let i = 0; i < 3; i++) { const r = s.rows[8 + i * 3]; if (!r) continue; const bx = f > 0 ? r[0] - 1 : r[1]; ctx.fillRect(bx - f * 1, s.top + 8 + i * 3, 2, 2); ctx.fillRect(bx - f * 2, s.top + 7 + i * 3, 1, 1); }
      // eye and claw arm
      const hr = s.rows[4];
      if (hr) { ctx.fillStyle = m.aggro ? '#fff27a' : '#c8b050'; ctx.fillRect(f > 0 ? hr[1] - 3 : hr[0] + 1, s.top + 4, 2, 1); }
      const sx = x + f * 4 + off(0.45), sy = s.top + 11;
      const reach = lean < 0 ? -5 : lean > 0.5 ? 10 : 6, ay = lean < 0 ? -6 : 3;
      this.limb(ctx, sx, sy, sx + f * reach, sy + ay, p);
    } else if (m.kind === 'archer') {
      const p = pal([156, 92, 222], [74, 40, 116]), h = 26 * sq.y;
      const hw = v => (v < 0.1 ? (v / 0.1) * 2 : v < 0.3 ? 2 + ((v - 0.1) / 0.2) * 2.4 : 4.4 + (v - 0.3) * 2.4) * sq.x;
      const off = v => f * (1 - v) * 1.2 + lean * f * (1 - v) * 2;
      const s = this.shape(ctx, x, y, h, hw, off, p, side);
      const r = s.rows[6];
      if (r) { ctx.fillStyle = '#100818'; ctx.fillRect(f > 0 ? r[1] - 4 : r[0] + 1, s.top + 5, 3, 3); ctx.fillStyle = '#fff07a'; ctx.fillRect(f > 0 ? r[1] - 3 : r[0] + 2, s.top + 6, 1, 1); }
      // bow
      const bx = x + f * 7, by = s.top + 13;
      ctx.strokeStyle = flash ? '#fff' : '#d39a5a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); f > 0 ? ctx.arc(bx - 4, by, 7, -1.05, 1.05) : ctx.arc(bx + 4, by, 7, Math.PI - 1.05, Math.PI + 1.05); ctx.stroke();
      ctx.strokeStyle = 'rgba(230,230,230,0.7)'; ctx.lineWidth = 1;
      const pull = k > 0 ? -f * 4 * k : 0;
      ctx.beginPath(); ctx.moveTo(bx - f * 0.5 + f * (7 * Math.cos(1.05) - 4), by - 6); ctx.lineTo(bx + pull - f * 1, by); ctx.lineTo(bx - f * 0.5 + f * (7 * Math.cos(1.05) - 4), by + 6); ctx.stroke();
    } else if (m.kind === 'brute') {
      const p = pal([190, 44, 66], [92, 18, 36]), H = 36 * sq.y, th = H * 0.72;
      const rushing = m.skill && m.skill.phase === 'rush';
      const tilt = (lean + (rushing ? 1.4 : 0)) * f;
      // legs
      const gait = Math.sin(G.t * 9 + m.phase) * (Math.abs(b.dx) > 0.02 ? 2 : 0);
      for (const sgn of [-1, 1]) {
        const lx = Math.round(x + sgn * 5 + (sgn === f ? gait : -gait));
        ctx.fillStyle = OUT; ctx.fillRect(lx - 3, y - 12, 7, 12);
        ctx.fillStyle = p.d; ctx.fillRect(lx - 2, y - 11, 5, 11); ctx.fillStyle = p.m; ctx.fillRect(lx - 2, y - 11, 2, 9);
      }
      const hw = v => (v < 0.2 ? 5.2 * Math.sqrt(Math.max(0, 1 - ((v - 0.11) / 0.11) ** 2)) : v < 0.24 ? 3.5 : v < 0.45 ? 9 + ((v - 0.24) / 0.21) * 5 : 14 - (v - 0.45) * 7) * sq.x;
      const off = v => f * (1 - v) ** 1.3 * 6 + tilt * (1 - v) * 6;
      const s = this.shape(ctx, x, y - H + th + 1, th, hw, off, p, side);
      ctx.fillStyle = flash ? '#fff' : '#dcefea';
      for (const v of [0.3, 0.36]) { const r = s.rows[Math.round(v * th)]; if (r) { ctx.fillRect(r[0] + 1, s.top + Math.round(v * th), 7, 2); ctx.fillRect(r[1] - 8, s.top + Math.round(v * th), 7, 2); } }
      const hr = s.rows[4];
      if (hr) { ctx.fillStyle = '#ffd84a'; ctx.fillRect(f > 0 ? hr[1] - 4 : hr[0] + 2, s.top + 4, 2, 1); }
      // salt hammer: rests on the shoulder, swings back on wind-up, slams forward
      const slam = m.skill && m.skill.s.kind === 'slam';
      let ang = -2.5;
      if (slam) ang = k < 1 ? G.lerp(-2.5, -3.4, Math.min(1, k * 1.25)) : 1.3;
      else if (m.lockT > 0 && (m.cool.slam || 0) > 0.9) ang = 1.3;
      else if (rushing) ang = -1.6;
      const hx = x + f * 8 + off(0.4), hy = s.top + 11;
      ctx.save(); ctx.translate(Math.round(hx), Math.round(hy)); ctx.scale(f, 1); ctx.rotate(ang);
      ctx.fillStyle = OUT; ctx.fillRect(-2, -1, 4, 22); ctx.fillStyle = flash ? '#fff' : '#5a3a22'; ctx.fillRect(-1, 0, 2, 20);
      ctx.fillStyle = OUT; ctx.fillRect(-8, 18, 16, 12); ctx.fillStyle = flash ? '#fff' : '#cfe8e2'; ctx.fillRect(-7, 19, 14, 10);
      ctx.fillStyle = flash ? '#fff' : '#8fb8b4'; ctx.fillRect(-7, 26, 14, 3); ctx.fillStyle = '#ffffff'; ctx.fillRect(-6, 19, 5, 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  },
  limb(ctx, x0, y0, x1, y1, p) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) { const x = Math.round(G.lerp(x0, x1, i / n)), y = Math.round(G.lerp(y0, y1, i / n)); ctx.fillStyle = OUT; ctx.fillRect(x - 1, y - 1, 3, 3); }
    for (let i = 0; i <= n; i++) { const x = Math.round(G.lerp(x0, x1, i / n)), y = Math.round(G.lerp(y0, y1, i / n)); ctx.fillStyle = i > n - 2 ? '#fff3d0' : p.m; ctx.fillRect(x, y, 1, 1); }
  },
  shots(ctx, alpha, camX, camY) {
    for (const a of G.game.shots) {
      const x = G.lerp(a.px, a.x, alpha) * G.CELL - camX, y = G.lerp(a.py, a.y, alpha) * G.CELL - camY;
      const sp = Math.hypot(a.vx, a.vy) || 1, ux = a.vx / sp, uy = a.vy / sp;
      ctx.globalAlpha = a.stuck ? Math.max(0, 1 - a.stuck / 1.2) : 1;
      ctx.strokeStyle = '#1a1008'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - ux * 9, y - uy * 9); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = '#f0c27a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - ux * 9, y - uy * 9); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 2, 2);
      ctx.globalAlpha = 1;
    }
  },
  slashes(ctx, alpha, camX, camY) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const s of G.fx.slashes) {
      const o = s.hero || s.mob, b = o.b, k = s.t / s.max;
      const x = G.lerp(b.px, b.x, alpha) * G.CELL - camX, y = G.lerp(b.py, b.y, alpha) * G.CELL - camY;
      ctx.save(); ctx.translate(Math.round(x + s.face * 4), Math.round(y - b.h * G.CELL * 0.55)); ctx.scale(s.face, 1);
      if (s.arc === 3) {
        for (let i = 0; i < 3; i++) { ctx.strokeStyle = `rgba(255,150,90,${(1 - k) * 0.9})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(4, -10 + i * 5); ctx.lineTo(24, -2 + i * 5); ctx.stroke(); }
        ctx.restore(); continue;
      }
      const R = s.arc === 2 ? 30 : 23, ang = [[-2.0, 0.95], [1.05, -1.7], [-2.7, 1.35]][s.arc];
      const p = Math.min(1, k / 0.3), tail = Math.max(0, (k - 0.25) / 0.75);
      const a0 = G.lerp(ang[0], ang[1], tail), a1 = G.lerp(ang[0], ang[1], p), ccw = ang[1] < ang[0];
      const warm = s.arc === 2 ? [255, 196, 96] : [150, 226, 255];
      for (const [lw, c, al] of [[8, warm, 0.16], [4.5, [210, 240, 255], 0.4], [1.8, [255, 255, 255], 0.95]]) {
        ctx.strokeStyle = G.css(c, al * (1 - tail)); ctx.lineWidth = lw * (s.arc === 2 ? 1.25 : 1);
        ctx.beginPath(); ctx.arc(0, 0, R, a0, a1, ccw); ctx.stroke();
      }
      ctx.strokeStyle = G.css(warm, 0.3 * (1 - tail)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-2, 0, R - 5, a0, a1, ccw); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  },
  // On top of everything: telegraphs, aim lines, health bars, stun stars, numbers.
  overlays(ctx, alpha, camX, camY) {
    const C = G.CELL;
    for (const m of G.game.mobs) {
      if (m.dead) continue;
      const b = m.b, x = Math.round(G.lerp(b.px, b.x, alpha) * C - camX), y = Math.round(G.lerp(b.py, b.y, alpha) * C - camY), top = y - Math.round(b.h * C) - 6;
      if (x < -40 || x > G.W + 40 || y < -40 || y > G.H + 60) {
        if (m.tellT >= 0 && m.skill) { // off-screen telegraph marker at the screen edge
          const ex = G.clamp(x, 6, G.W - 9), ey = G.clamp(top, 6, G.H - 14);
          this.bang(ctx, ex, ey, 1);
        }
        continue;
      }
      const sk = m.skill;
      if (sk && sk.s.kind === 'arrow' && !sk.phase && sk.aim) {
        const k = G.clamp(sk.t / sk.s.charge, 0, 1), ox = x + m.face * 7, oy = y - b.h * C * 0.68;
        const ax = sk.aim.x * C - camX, ay = sk.aim.y * C - camY, dx = ax - ox, dy = ay - oy, d = Math.hypot(dx, dy) || 1;
        const len = 14 * C, ex = ox + (dx / d) * len, ey = oy + (dy / d) * len;
        ctx.strokeStyle = sk.told ? `rgba(255,90,60,${0.55 + 0.45 * Math.sin(G.t * 40)})` : `rgba(255,80,60,${0.15 + k * 0.3})`;
        ctx.lineWidth = sk.told ? 1.5 : 1; ctx.setLineDash(sk.told ? [] : [3, 3]);
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]);
      }
      if (m.tellT >= 0 && sk && !sk.phase) this.bang(ctx, x - 1, top - 12, Math.min(1, m.tellT / 0.06));
      if (m.popT > 0 && !sk) { ctx.fillStyle = `rgba(255,240,150,${m.popT * 2})`; ctx.font = '8px Silkscreen, monospace'; ctx.fillText('?', x - 2, top - 2 - (0.5 - m.popT) * 10); }
      if (m.stun > 0) for (let i = 0; i < 3; i++) { const a = G.t * 6 + (i * Math.PI * 2) / 3; ctx.fillStyle = '#ffe066'; ctx.fillRect(Math.round(x + Math.cos(a) * 8), Math.round(top + Math.sin(a) * 3), 2, 2); }
      if (m.dummy) {
        if (m.dps.length) { const tot = m.dps.reduce((s, e) => s + e[1], 0), span = Math.max(1, G.t - m.dps[0][0]); G.hud.text(ctx, 'DPS ' + Math.round(tot / Math.max(1, span)), x, top - 6, '#e8e2d4', 'center'); }
        continue;
      }
      if (m.hpShow > 0 || m.aggro) {
        const w = m.def.elite ? 34 : 22, bx = x - w / 2, by = top;
        ctx.fillStyle = 'rgba(4,6,10,0.85)'; ctx.fillRect(bx - 1, by - 1, w + 2, 5);
        ctx.fillStyle = '#f4f0e6'; ctx.fillRect(bx, by, Math.round((w * m.hpLag) / m.maxHp), 3);
        ctx.fillStyle = m.def.elite ? '#ff4a3a' : '#ff6a4a'; ctx.fillRect(bx, by, Math.round((w * m.hp) / m.maxHp), 3);
        if (m.breach > 0) { ctx.fillStyle = 'rgba(4,6,10,0.85)'; ctx.fillRect(bx - 1, by + 4, w + 2, 3); ctx.fillStyle = '#ffc040'; ctx.fillRect(bx, by + 5, Math.round((w * Math.min(100, m.breach)) / 100), 1); }
      }
    }
    for (const n of G.fx.nums) {
      const a = n.t > 0.6 ? 1 - (n.t - 0.6) / 0.25 : 1, pop = n.t < 0.08 ? 1.6 - n.t * 7 : 1;
      ctx.globalAlpha = Math.max(0, a);
      G.hud.text(ctx, n.text, Math.round(n.x - camX), Math.round(n.y - camY), G.css(n.col), 'center', n.crit ? 16 : 8, pop);
      ctx.globalAlpha = 1;
    }
  },
  bang(ctx, x, y, s) {
    const h = Math.round(9 * (0.8 + 0.4 * s));
    ctx.fillStyle = OUT; ctx.fillRect(x - 2, y - 1, 5, h + 2);
    ctx.fillStyle = '#fff3a0'; ctx.fillRect(x - 1, y, 3, h - 4); ctx.fillRect(x - 1, y + h - 2, 3, 2);
    ctx.fillStyle = 'rgba(255,200,80,0.35)'; ctx.fillRect(x - 3, y - 2, 7, h + 4);
  },
};
