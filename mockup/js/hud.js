'use strict';
G.hud = {
  font: 'Silkscreen, monospace',
  // Outlined text, rendered once per string at frame density and cached (six fillText calls a
  // string each frame was a large share of the frame at 2x).
  cache: new Map(),
  text(ctx, s, x, y, col, align = 'left', size = 8, scale = 1) {
    const px = Math.max(8, Math.round(size * scale)), font = `${px}px ${this.font}`;
    const ready = !document.fonts || document.fonts.check(font);
    const key = s + '|' + col + '|' + px;
    let e = ready && this.cache.get(key);
    if (!e) {
      ctx.font = font; const w = Math.ceil(ctx.measureText(s).width) + 4, h = px + 6, P = G.PX;
      const c = G.canvas(w * P, h * P), t = c.ctx;
      t.setTransform(P, 0, 0, P, 0, 0); t.font = font; t.textBaseline = 'alphabetic';
      t.fillStyle = '#05070b';
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) t.fillText(s, 2 + dx, px + 1 + dy);
      t.fillStyle = col; t.fillText(s, 2, px + 1);
      e = { c: c.c, w, h, tw: w - 4 };
      if (ready) { if (this.cache.size > 300) this.cache.clear(); this.cache.set(key, e); }
    }
    const dx = align === 'center' ? x - e.tw / 2 - 2 : align === 'right' ? x - e.tw - 2 : x - 2;
    ctx.drawImage(e.c, Math.round(dx), y - px - 1, e.w, e.h);
  },
  draw(ctx) {
    const g = G.game, h = g.hero, W = G.W, H = G.H;
    // Health with the rally segment.
    const x = 12, y = 12, w = 118;
    ctx.fillStyle = 'rgba(3,5,9,0.85)'; ctx.fillRect(x - 2, y - 2, w + 4, 11);
    ctx.fillStyle = '#2a0d10'; ctx.fillRect(x, y, w, 7);
    if (h.rally > h.hp) { ctx.fillStyle = '#e8902e'; ctx.fillRect(x, y, Math.round((w * h.rally) / h.maxHp), 7); }
    ctx.fillStyle = '#e0453a'; ctx.fillRect(x, y, Math.round((w * h.hp) / h.maxHp), 7);
    ctx.fillStyle = '#ff8a6a'; ctx.fillRect(x, y, Math.round((w * h.hp) / h.maxHp), 2);
    this.text(ctx, `${Math.ceil(h.hp)}`, x + w + 8, y + 7, '#f4ead8');
    for (let i = 0; i < h.maxFlasks; i++) {
      const fx = x + i * 11, fy = y + 13, full = i < h.flasks;
      ctx.fillStyle = '#05070b'; ctx.fillRect(fx - 1, fy - 1, 9, 11);
      ctx.fillStyle = full ? '#ffb648' : '#3a2a20'; ctx.fillRect(fx + 1, fy + 3, 5, 6); ctx.fillRect(fx + 2, fy, 3, 3);
      if (full) { ctx.fillStyle = '#fff0b0'; ctx.fillRect(fx + 2, fy + 4, 1, 3); }
    }
    // Run stats.
    const t = g.time, mm = Math.floor(t / 60), ss = String(Math.floor(t % 60)).padStart(2, '0');
    const total = g.mobs.filter(m => !m.dummy).length, dead = g.mobs.filter(m => !m.dummy && m.dead).length;
    this.text(ctx, `${dead}/${total}`, W - 12, 20, '#f4ead8', 'right');
    this.text(ctx, `${mm}:${ss}`, W - 12, 32, '#9fb8bc', 'right');
    // Area banner.
    if (g.banner && g.banner.t < 3.2) {
      const k = g.banner.t, a = Math.min(1, k * 2, (3.2 - k) * 1.5);
      ctx.globalAlpha = Math.max(0, a);
      this.text(ctx, g.banner.text, W / 2, 54, '#f4ead8', 'center', 16);
      if (g.banner.sub) this.text(ctx, g.banner.sub, W / 2, 68, '#9fd8d4', 'center');
      ctx.globalAlpha = 1;
    }
    // Controls hint until the player has moved a little.
    if (g.hintT > 0 && G.input.device !== 'touch') {
      ctx.globalAlpha = Math.min(1, g.hintT);
      const s = G.input.device === 'pad' ? 'stick move   A jump   X attack   B roll   Y flask   down+X slam'
        : 'A D move   K jump   J attack   L roll   E flask   S+J slam   ' + (G.lv.rooms ? 'Tab map' : 'T tune');
      this.text(ctx, s, W / 2, H - 12, '#d8e6e4', 'center');
      ctx.globalAlpha = 1;
    }
    if (h.state === 'dead') {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.6, h.deadT * 0.5)})`; ctx.fillRect(0, 0, W, H);
      this.text(ctx, 'You fell', W / 2, H / 2 - 4, '#f4ead8', 'center', 16);
      this.text(ctx, g.litWay ? 'rising at the waystone' : 'rising at the entrance', W / 2, H / 2 + 12, '#9fb8bc', 'center');
    }
    if (g.done) {
      ctx.fillStyle = 'rgba(2,8,10,0.72)'; ctx.fillRect(0, 0, W, H);
      this.text(ctx, 'Salt Cellars cleared', W / 2, H / 2 - 44, '#bff7e0', 'center', 16);
      this.text(ctx, `time ${mm}:${ss}    enemies ${dead}/${total}    hits taken ${h.hitsTaken}`, W / 2, H / 2 - 16, '#e8e2d4', 'center');
      this.text(ctx, 'next biome: Lantern Fen', W / 2, H / 2 + 12, '#6cf0c0', 'center');
      this.text(ctx, G.lv.kind === 'gen' ? 'press N for a new level, R to replay this one' : 'press R or Restart to play again', W / 2, H / 2 + 44, '#9fb8bc', 'center');
    }
    if (g.paused && !g.done) {
      ctx.fillStyle = 'rgba(2,6,10,0.6)'; ctx.fillRect(0, 0, W, H);
      this.text(ctx, 'Paused', W / 2, H / 2, '#f4ead8', 'center', 16);
    }
  },
};
