'use strict';
// Frame composition, back to front:
// sky -> parallax (+ fog sheets) -> world (lit by a multiplied light map) -> emissive -> characters
// -> additive glow, shafts, particles -> water -> foreground silhouettes -> mist, vignette -> HUD.
G.R = {
  init(cv) {
    // The frame is drawn at the low internal resolution, then presented to the page canvas.
    this.cv = cv; this.dctx = cv.getContext('2d');
    // Frame and light buffers are G.PX times the game resolution (32 px per cell). Drawing code works
    // in game pixels under a scale transform, so 16 px art is shown at 2x and 32 px art at full detail.
    const P = G.PX, buf = () => { const b = G.canvas(G.W * P, G.H * P); b.ctx.setTransform(P, 0, 0, P, 0, 0); return b; };
    this.frame = buf(); this.ctx = this.frame.ctx; this.up = null; this.wf = buf();
    // The sky and parallax, the light map and its mask are smooth or 16 px art: they stay at game
    // resolution and are scaled up once, which keeps the 2x frame cheap.
    this.bg = G.canvas(G.W, G.H); this.lm = G.canvas(G.W, G.H); this.mk = G.canvas(G.W, G.H);
    const a = G.biome.ambient;
    this.amb = a; this.ambCss = `rgb(${a[0] * 255 | 0},${a[1] * 255 | 0},${a[2] * 255 | 0})`;
    this.frameLights = [];
  },
  // Lights for this frame: static ones from the painter plus moving ones.
  gather(cx, cy) {
    const out = this.frameLights; out.length = 0;
    const t = G.t, W = G.W, H = G.H, C = G.CELL, lv = G.lv;
    const add = (x, y, r, c, i) => { if (x + r > cx && x - r < cx + W && y + r > cy && y - r < cy + H) out.push({ x, y, r, c, i }); };
    G.world.lights.forEach((L, n) => {
      let i = L.i;
      if (L.flicker) i *= 1 + 0.07 * L.flicker * Math.cos(t * 3.1 + n) + 0.06 * L.flicker * (G.noise(t * 8, n, 4) - 0.5);
      if (L.pulse != null) i *= 0.85 + 0.15 * Math.sin(t * 1.7 + L.pulse);
      add(L.x, L.y, L.r, L.c, i);
    });
    for (const ln of G.game.lanterns) add(ln.lx, ln.ly + 4, 190, [255, 176, 92], 1.15 * (1 + 0.05 * Math.sin(t * 9 + ln.ph)));
    for (const ws of G.game.waystones) add(ws.x * C, (ws.y - 1.3) * C, ws.lit ? 230 : 170, ws.lit ? [255, 150, 70] : [90, 140, 255], ws.lit ? 1.4 + 0.1 * Math.sin(t * 4) : 0.7);
    for (const k of G.game.chests) if (!k.open || k.t < 1.2) add(k.x * C, (k.y - 0.6) * C, k.open ? 140 : 70, k.kind === 'cursed' ? [190, 80, 255] : k.kind === 'fountain' ? [120, 220, 255] : [255, 200, 90], k.open ? 1.3 * (1 - k.t / 1.2) : 0.55);
    for (const m of G.game.mobs) if (m.def.elite && !m.dead) add(m.b.x * C, (m.b.y - 1.2) * C, 150, [255, 50, 40], 1.0);
    for (const s of G.game.shots) if (!s.stuck) add(s.x * C, s.y * C, 40, [255, 200, 120], 0.6);
    const h = G.game.hero.b;
    add(h.x * C, (h.y - 1) * C, 120, [190, 215, 255], 0.32);
    return out;
  },
  lightAt(x, y) {
    let r = this.amb[0], g = this.amb[1], b = this.amb[2], best = null, bk = 0;
    for (const L of this.frameLights) {
      const d = Math.hypot(L.x - x, L.y - y);
      if (d >= L.r) continue;
      const k = (1 - d / L.r) ** 2 * L.i;
      r += (L.c[0] / 255) * k; g += (L.c[1] / 255) * k; b += (L.c[2] / 255) * k;
      if (k > bk) { bk = k; best = L; }
    }
    return { r, g, b, best, bk };
  },
  draw(alpha) {
    const ctx = this.ctx, W = G.W, H = G.H, C = G.CELL, game = G.game, lv = G.lv, world = G.world, bd = G.backdrop;
    const cam = game.cam;
    const camX = Math.round(G.lerp(cam.px, cam.x, alpha) + G.fx.sx + G.fx.kx), camY = Math.round(G.lerp(cam.py, cam.y, alpha) + G.fx.sy);
    this.camX = camX; this.camY = camY;
    const lights = this.gather(camX, camY);

    // Sky and parallax, at game resolution.
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    const fogB = G.biome.fogBottom;
    { const ctx = this.bg.ctx;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(bd.sky, 0, 0);
    bd.layers.forEach((L, i) => {
      const ox = Math.round(camX * L.s), oy = Math.round(camY * L.s);
      ctx.drawImage(L.c, ox, oy, W, H, 0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, G.css(fogB, 0)); g.addColorStop(1, G.css(fogB, 0.16 + i * 0.04));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
    // Faint far shafts in the void.
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 4; k++) {
      const x = ((k * 230 - camX * 0.2) % (W + 200) + W + 200) % (W + 200) - 100;
      ctx.save(); ctx.globalAlpha = 0.18; ctx.translate(x, -20); ctx.rotate(-G.biome.sun.angle); ctx.drawImage(bd.shafts.hazeA, -40, 0, 80, H * 1.4); ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over'; }
    ctx.drawImage(this.bg.c, 0, 0, W, H);

    // World layer into its own buffer, plus animated props that take light.
    const wctx = this.wf.ctx;
    wctx.globalCompositeOperation = 'source-over';
    wctx.clearRect(0, 0, W, H);
    wctx.drawImage(world.color, camX, camY, W, H, 0, 0, W, H);
    this.drawLanterns(wctx, camX, camY, false);
    this.drawWaystone(wctx, camX, camY, false); this.drawChests(wctx, camX, camY, false);

    // Light map: ambient + lights + shafts, masked to the world's shape, multiplied in.
    const l = this.lm.ctx;
    l.globalCompositeOperation = 'source-over'; l.fillStyle = this.ambCss; l.fillRect(0, 0, W, H);
    l.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      const x = L.x - camX, y = L.y - camY, i = Math.min(1.6, L.i);
      const g = l.createRadialGradient(x, y, 0, x, y, L.r);
      g.addColorStop(0, G.css(L.c, Math.min(1, 0.75 * i)));
      g.addColorStop(0.3, G.css(L.c, 0.42 * i));
      g.addColorStop(0.65, G.css(L.c, 0.12 * i));
      g.addColorStop(1, G.css(L.c, 0));
      l.fillStyle = g; l.fillRect(x - L.r, y - L.r, L.r * 2, L.r * 2);
    }
    for (const s of world.shafts) this.drawShaft(l, s, camX, camY, bd.shafts.light, 0.6);
    const m = this.mk.ctx;
    m.globalCompositeOperation = 'copy'; m.drawImage(this.lm.c, 0, 0);
    m.globalCompositeOperation = 'destination-in'; m.drawImage(this.wf.c, 0, 0, W, H);
    wctx.globalCompositeOperation = 'multiply'; wctx.drawImage(this.mk.c, 0, 0, W, H);
    wctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.wf.c, 0, 0, W, H);
    if (world.emissive) ctx.drawImage(world.emissive, camX, camY, W, H, 0, 0, W, H);
    this.drawLanterns(ctx, camX, camY, true);
    this.drawWaystone(ctx, camX, camY, true); this.drawChests(ctx, camX, camY, true);
    this.drawDoor(ctx, camX, camY);

    // Characters.
    for (const mob of game.mobs) G.draw.mob(ctx, mob, alpha, camX, camY);
    G.draw.shots(ctx, alpha, camX, camY);
    G.draw.ghosts(ctx, camX, camY);
    G.draw.hero(ctx, game.hero, alpha, camX, camY);

    // Additive light: halos, shafts, dust, slashes, particles.
    ctx.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      const x = L.x - camX, y = L.y - camY, r = L.r * 0.32;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, G.css(L.c, 0.28 * Math.min(1.4, L.i))); g.addColorStop(1, G.css(L.c, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const wob = 0.5 + 0.5 * Math.sin(G.t * 0.6);
    for (const s of world.shafts) {
      this.drawShaft(ctx, s, camX, camY, bd.shafts.hazeA, 0.42 * wob + 0.12);
      this.drawShaft(ctx, s, camX, camY, bd.shafts.hazeB, 0.42 * (1 - wob) + 0.12);
      this.drawDust(ctx, s, camX, camY);
    }
    ctx.globalCompositeOperation = 'source-over';
    G.draw.slashes(ctx, alpha, camX, camY);
    G.fx.draw(ctx, camX, camY);
    this.drawWater(ctx, camX, camY);

    // Foreground silhouettes.
    for (const [kind, ax, ay] of lv.fg) {
      const img = bd.fg[kind], s = 1.25;
      const sx = Math.round((ax * C - (camX + W / 2)) * s + W / 2 - img.width / 2);
      let sy = Math.round((ay * C - (camY + H / 2)) * 1.12 + H / 2);
      if (kind === 'pillar' || kind === 'rubble') sy -= img.height;
      if (sx > W || sx + img.width < 0 || sy > H || sy + img.height < 0) continue;
      ctx.globalAlpha = 0.96; ctx.drawImage(img, sx, sy); ctx.globalAlpha = 1;
    }

    // Ground mist, fog and vignette.
    ctx.globalCompositeOperation = 'screen';
    for (const r of world.mist) {
      if (r.x1 < camX - 40 || r.x0 > camX + W + 40 || r.y < camY - 20 || r.y > camY + H + 60) continue;
      const w = r.x1 - r.x0 + 40;
      for (let k = 0; k < 2; k++) {
        const dx = Math.sin(G.t * 0.25 + r.x0 * 0.01 + k * 2) * 14;
        ctx.globalAlpha = 0.2 - k * 0.06;
        ctx.drawImage(bd.mist, r.x0 - 20 - camX + dx, r.y - 30 - camY + k * 4, w, 36);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    const fog = ctx.createLinearGradient(0, 0, 0, H);
    fog.addColorStop(0, G.css(G.biome.fogTop, 0.25)); fog.addColorStop(0.5, G.css(G.biome.fogTop, 0)); fog.addColorStop(1, G.css(fogB, 0.1));
    ctx.fillStyle = fog; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(bd.vignette, 0, 0);
    if (G.fx.hurt > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.6);
      g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, `rgba(170,10,10,${0.45 * G.fx.hurt})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    G.draw.overlays(ctx, alpha, camX, camY);
    G.hud.draw(ctx);
    this.present();
    if (G.game.mapOpen) this.drawMap();
  },
  // The map screen (Tab): visited rooms in blue with white outlines on navy, drawn at the page
  // canvas's own resolution so the lines stay thin. The image is rebuilt when a room is first visited.
  drawMap() {
    const d = this.dctx, cw = this.cv.width, ch = this.cv.height, lv = G.lv, g = G.game, W = lv.w, H = lv.h;
    if (!lv.rooms) return;
    const p = Math.max(1, Math.floor(Math.min((cw * 0.92) / W, (ch * 0.8) / H)));
    const key = g.visited.size + ':' + p;
    if (!this.map || this.map.key !== key || this.map.lv !== lv || this.map.set !== g.visited) {
      if (!lv.roomIdx) {
        lv.roomIdx = new Int16Array(W * H).fill(-1);
        lv.rooms.forEach((r, n) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (x >= 0 && y >= 0 && x < W && y < H) lv.roomIdx[y * W + x] = n; });
      }
      const m = G.canvas(W * p, H * p), c = m.ctx, lw = Math.max(1, Math.round(p / 3));
      const open = (x, y) => {
        if (x < 0 || y < 0 || x >= W || y >= H) return false;
        const n = lv.roomIdx[y * W + x];
        return n >= 0 && g.visited.has(lv.rooms[n].uid) && lv.at(x, y) !== 1;
      };
      c.fillStyle = '#3f74c8';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (open(x, y)) c.fillRect(x * p, y * p, p, p);
      c.fillStyle = '#5d92e0';   // ladders and platforms, a shade lighter
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (open(x, y) && (lv.at(x, y) === 2 || lv.at(x, y) === 3)) c.fillRect(x * p + (lv.at(x, y) === 3 ? p / 3 : 0), y * p, lv.at(x, y) === 3 ? Math.ceil(p / 3) : p, Math.max(1, Math.round(p / 3)));
      c.fillStyle = '#f2f6ff';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!open(x, y)) continue;
        if (!open(x - 1, y)) c.fillRect(x * p - lw, y * p - lw, lw, p + 2 * lw);
        if (!open(x + 1, y)) c.fillRect(x * p + p, y * p - lw, lw, p + 2 * lw);
        if (!open(x, y - 1)) c.fillRect(x * p - lw, y * p - lw, p + 2 * lw, lw);
        if (!open(x, y + 1)) c.fillRect(x * p - lw, y * p + p, p + 2 * lw, lw);
      }
      this.map = { key, lv, set: g.visited, c: m.c, p, open };
    }
    const M = this.map, ox = Math.round((cw - W * p) / 2), oy = Math.round((ch - H * p) / 2 + ch * 0.03);
    d.fillStyle = 'rgba(9,18,44,0.94)'; d.fillRect(0, 0, cw, ch);
    d.imageSmoothingEnabled = false; d.drawImage(M.c, ox, oy);
    const dot = (x, y, r, col, shape) => {
      const px = ox + x * p, py = oy + y * p, s = Math.max(3, r * p);
      d.fillStyle = '#09122c'; d.fillRect(px - s / 2 - 1, py - s / 2 - 1, s + 2, s + 2);
      d.fillStyle = col;
      if (shape === 'diamond') { d.beginPath(); d.moveTo(px, py - s / 2); d.lineTo(px + s / 2, py); d.lineTo(px, py + s / 2); d.lineTo(px - s / 2, py); d.fill(); }
      else d.fillRect(px - s / 2, py - s / 2, s, s);
    };
    const seen = (x, y) => M.open(Math.floor(x), Math.floor(y - 0.5));
    for (const w of g.waystones) if (seen(w.x, w.y)) dot(w.x, w.y - 1, 1.6, w.lit ? '#ffa24a' : '#7fb0ff', 'diamond');
    for (const k of g.chests) if (!k.open && seen(k.x, k.y)) dot(k.x, k.y - 0.5, 1.1, k.kind === 'fountain' ? '#8fe6ff' : k.kind === 'cursed' ? '#c07bff' : '#ffd25a');
    for (const dr of lv.doors) if (seen(dr.x + dr.w / 2, dr.y + dr.h)) dot(dr.x + dr.w / 2, dr.y + dr.h / 2, 2.2, '#6cf0c0');
    const hb = g.hero.b;
    dot(hb.x, hb.y - 0.8, 2, Math.floor(performance.now() / 280) % 2 ? '#ffffff' : '#ffe08a', 'diamond');
    // Title and legend.
    const fs = Math.max(10, Math.round(ch / 30));
    d.font = `${fs}px ${G.hud.font}`; d.textAlign = 'center'; d.textBaseline = 'alphabetic';
    const ar = g.areaOf(hb);
    d.fillStyle = '#f2f6ff'; d.fillText(ar ? ar[0] : 'Map', cw / 2, Math.round(fs * 1.8));
    // Legend, one coloured key per item, centred as a line.
    d.font = `${Math.round(fs * 0.7)}px ${G.hud.font}`; d.textAlign = 'left';
    const seed = G.levelSpec && G.levelSpec.seed ? `level #${G.levelSpec.seed}` : '';
    const parts = [[seed, '#9fb6e8'], [`rooms ${g.visited.size}/${lv.rooms.length}`, '#9fb6e8'], ['◆ you', '#ffffff'], ['◆ waystone', '#ffa24a'], ['■ chest', '#ffd25a'], ['■ fountain', '#8fe6ff'], ['■ exit', '#6cf0c0'], ['Tab to close', '#9fb6e8']].filter(q => q[0]);
    const gap = fs * 1.4, total = parts.reduce((a, q) => a + d.measureText(q[0]).width, 0) + gap * (parts.length - 1);
    let lx = (cw - total) / 2; const ly = ch - Math.round(fs * 0.9);
    for (const [t, col] of parts) { d.fillStyle = col; d.fillText(t, lx, ly); lx += d.measureText(t).width + gap; }
  },
  // Sharp-bilinear upscale: nearest-neighbour to the largest whole multiple, then a smooth
  // resize for the remainder. Pixels stay square and even at any window size.
  present() {
    const cv = this.cv, d = this.dctx, W = G.W * G.PX, H = G.H * G.PX;
    const k = Math.max(1, Math.floor(Math.min(cv.width / W, cv.height / H)));
    if (k * W === cv.width && k * H === cv.height) {
      d.imageSmoothingEnabled = false; d.drawImage(this.frame.c, 0, 0, cv.width, cv.height); return;
    }
    if (!this.up || this.up.k !== k || this.up.c.width !== W * k) { this.up = G.canvas(W * k, H * k); this.up.k = k; }
    this.up.ctx.imageSmoothingEnabled = false;
    this.up.ctx.drawImage(this.frame.c, 0, 0, W * k, H * k);
    d.imageSmoothingEnabled = true; d.imageSmoothingQuality = 'medium';
    d.drawImage(this.up.c, 0, 0, cv.width, cv.height);
  },
  drawShaft(c, s, camX, camY, tex, a) {
    const x = s.x - camX, y = s.y - camY;
    if (x < -400 || x > G.W + 200 || y > G.H + 50 || y + s.len < -50) return;
    c.save(); c.globalAlpha = a; c.translate(x, y); c.rotate(-G.biome.sun.angle);
    c.drawImage(tex, -s.w * 0.95, 0, s.w * 1.9, s.len); c.restore();
  },
  drawDust(ctx, s, camX, camY) {
    if (!s.dust.length) for (let i = 0; i < 46; i++) s.dust.push({ u: Math.random() - 0.5, v: Math.random(), p: Math.random() * 6, sp: 0.2 + Math.random() * 0.6 });
    const ang = G.biome.sun.angle, ca = Math.cos(ang), sa = Math.sin(ang);
    for (const d of s.dust) {
      d.v += 0.0006 * d.sp; if (d.v > 1) d.v = 0;
      const along = d.v * s.len * 0.9, across = d.u * s.w * (0.6 + d.v * 0.6) + Math.sin(G.t * 0.7 + d.p) * 4;
      const x = s.x + sa * along + ca * across - camX, y = s.y + ca * along - sa * across - camY;
      const a = (0.35 + 0.65 * Math.abs(Math.sin(G.t * d.sp * 2 + d.p))) * (1 - d.v) * 0.8;
      ctx.fillStyle = `rgba(255,226,170,${a})`; ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
  },
  drawLanterns(c, camX, camY, emissive) {
    for (const ln of G.game.lanterns) {
      const ax = ln.ax - camX, ay = ln.ay - camY, x = ln.lx - camX, y = ln.ly - camY;
      if (x < -40 || x > G.W + 40 || y < -100 || ay > G.H + 20) continue;
      if (!emissive) {
        c.strokeStyle = '#2b2219'; c.lineWidth = 1; c.beginPath(); c.moveTo(ax + 0.5, ay); c.lineTo(x + 0.5, y - 7); c.stroke();
        c.fillStyle = '#20262e'; c.fillRect(Math.round(x) - 3, Math.round(y) - 8, 7, 2); c.fillRect(Math.round(x) - 2, Math.round(y) + 6, 5, 2);
        c.fillStyle = '#3c4854'; c.fillRect(Math.round(x) - 4, Math.round(y) - 6, 1, 12); c.fillRect(Math.round(x) + 4, Math.round(y) - 6, 1, 12);
      } else {
        c.fillStyle = '#ffb648'; c.fillRect(Math.round(x) - 3, Math.round(y) - 6, 7, 12);
        c.fillStyle = '#fff1b8'; c.fillRect(Math.round(x) - 1, Math.round(y) - 3, 3, 6);
      }
    }
  },
  drawWaystone(c, camX, camY, emissive) { for (const w of G.game.waystones) this.drawStone(c, w, camX, camY, emissive); },
  drawStone(c, w, camX, camY, emissive) {
    const x = Math.round(w.x * G.CELL - camX), y = Math.round(w.y * G.CELL - camY) - 7;
    if (x < -40 || x > G.W + 40 || y < -60 || y > G.H + 60) return;
    if (!emissive) {
      c.fillStyle = '#06080d'; c.beginPath(); c.moveTo(x - 8, y + 1); c.lineTo(x - 7, y - 33); c.lineTo(x, y - 41); c.lineTo(x + 7, y - 33); c.lineTo(x + 8, y + 1); c.fill();
      c.fillStyle = '#24425a'; c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x - 6, y - 32); c.lineTo(x, y - 39); c.lineTo(x + 6, y - 32); c.lineTo(x + 7, y); c.fill();
      c.fillStyle = '#4a7c90'; c.fillRect(x - 6, y - 32, 3, 32); c.fillStyle = '#132636'; c.fillRect(x + 3, y - 32, 4, 32);
      c.fillStyle = '#5d93a4'; c.fillRect(x - 1, y - 38, 2, 3);
    } else {
      const col = w.lit ? `rgba(255,${170 + 30 * Math.sin(G.t * 5) | 0},80,1)` : 'rgba(120,170,255,0.8)';
      c.fillStyle = col;
      c.fillRect(x - 1, y - 30, 2, 9); c.fillRect(x - 4, y - 26, 8, 1); c.fillRect(x - 1, y - 18, 2, 6); c.fillRect(x - 3, y - 15, 1, 2); c.fillRect(x + 2, y - 15, 1, 2);
      c.fillRect(x - 2, y - 9, 4, 1);
    }
  },
  // Chests: a lit box that bursts open when struck; fountains refill flasks.
  drawChests(c, camX, camY, emissive) {
    const C = G.CELL;
    for (const k of G.game.chests) {
      const x = Math.round(k.x * C - camX), y = Math.round(k.y * C - camY);
      if (x < -30 || x > G.W + 30 || y < -30 || y > G.H + 30) continue;
      const glow = k.kind === 'cursed' ? '#c070ff' : k.kind === 'fountain' ? '#8ae8ff' : '#ffcf6a';
      if (k.kind === 'fountain') {
        if (!emissive) { c.fillStyle = '#0a0d12'; c.fillRect(x - 9, y - 8, 18, 8); c.fillStyle = '#3c4c5a'; c.fillRect(x - 8, y - 7, 16, 6); c.fillRect(x - 2, y - 18, 4, 11); c.fillStyle = '#5f7686'; c.fillRect(x - 8, y - 7, 16, 1); }
        else if (!k.open) { c.fillStyle = glow; c.fillRect(x - 6, y - 7, 12, 2); for (let i = 0; i < 3; i++) c.fillRect(x - 1 + i - 1, Math.round(y - 20 - ((G.t * 14 + i * 5) % 9)), 1, 2); }
        continue;
      }
      const lid = k.open ? -5 : 0, shake = !k.open && k.hit > 0 ? Math.round(Math.sin(G.t * 90)) : 0;
      if (!emissive) {
        c.fillStyle = '#07090d'; c.fillRect(x - 9 + shake, y - 11, 18, 11);
        c.fillStyle = k.kind === 'cursed' ? '#3a2247' : '#5a3a22'; c.fillRect(x - 8 + shake, y - 10, 16, 9);
        c.fillStyle = '#2a1a10'; c.fillRect(x - 8 + shake, y - 6, 16, 1);
        c.fillStyle = '#8a6a3a'; c.fillRect(x - 8 + shake, y - 10 + lid, 16, 2);
        c.fillStyle = '#c9a050'; c.fillRect(x - 1 + shake, y - 7, 2, 3);
      } else if (!k.open) { c.fillStyle = glow; c.fillRect(x - 1 + shake, y - 7, 2, 2); c.fillRect(x - 7 + shake, y - 11, 14, 1); }
      else if (k.t < 0.8) { c.globalAlpha = 1 - k.t / 0.8; c.fillStyle = glow; c.fillRect(x - 7, y - 12, 14, 3); c.globalAlpha = 1; }
    }
  },
  drawDoor(c, camX, camY) { for (const d of G.lv.doors) this.drawPortal(c, d, camX, camY); },
  drawPortal(c, d, camX, camY) {
    const x0 = d.x * G.CELL - camX, y0 = d.y * G.CELL - camY, cw = d.w * G.CELL, ch = d.h * G.CELL;
    if (x0 > G.W + 20 || x0 < -80 || y0 > G.H + 20 || y0 < -100) return;
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) {
      const p = (G.t * 0.3 + i / 10) % 1, a = Math.sin(p * Math.PI);
      const x = x0 + cw / 2 + Math.sin(i * 2.3 + G.t) * cw * 0.3 * (1 - p), y = y0 + ch - 4 - p * (ch - 14);
      c.fillStyle = `rgba(150,255,210,${a * 0.8})`; c.fillRect(Math.round(x), Math.round(y), 1, 2);
    }
    c.globalCompositeOperation = 'source-over';
  },
  drawWater(c, camX, camY) { for (const p of G.lv.pools) this.drawPool(c, p, camX, camY); },
  drawPool(c, pool, camX, camY) {
    const C = G.CELL, x0 = pool.x * C - camX, y0 = pool.y * C - camY, w = pool.w * C, h = pool.h * C;
    if (x0 > G.W || x0 + w < 0 || y0 > G.H || y0 + h < -10) return;
    if (G.world.tiles) {
      // Tileset look: the sludge is in the tile art; add slow bubbles and glints on top.
      c.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 12; k++) {
        const p = (G.t * (0.25 + (k % 4) * 0.06) + k * 0.37) % 1, bx = x0 + ((k * 53) % w), by = y0 + 14 - p * 9;
        c.fillStyle = `rgba(255,214,110,${Math.sin(p * Math.PI) * 0.55})`; c.fillRect(Math.round(bx), Math.round(by), p > 0.85 ? 2 : 1, 1);
      }
      for (let k = 0; k < 6; k++) {
        const gx = x0 + ((k * 41 + G.t * 7) % w), a = 0.25 + 0.25 * Math.sin(G.t * 2.4 + k);
        c.fillStyle = `rgba(255,236,170,${a})`; c.fillRect(Math.round(gx), y0 + 9 + (k % 2) * 3, 3, 1);
      }
      c.globalCompositeOperation = 'source-over';
      return;
    }
    c.fillStyle = 'rgba(30,110,120,0.55)'; c.fillRect(x0, y0 + 1, w, h);
    const g = c.createLinearGradient(0, y0, 0, y0 + h);
    g.addColorStop(0, 'rgba(120,220,220,0.25)'); g.addColorStop(1, 'rgba(10,40,50,0.4)');
    c.fillStyle = g; c.fillRect(x0, y0 + 1, w, h);
    for (let x = 0; x < w; x += 2) {
      const yy = Math.round(y0 + Math.sin(x * 0.09 + G.t * 2.2) * 1 + Math.sin(x * 0.23 - G.t * 1.3) * 0.6);
      c.fillStyle = (x / 2) % 5 < 2 ? 'rgba(210,250,245,0.8)' : 'rgba(140,210,210,0.55)';
      c.fillRect(x0 + x, yy, 2, 1);
    }
    c.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 8; k++) {
      const gx = x0 + ((k * 37 + G.t * 9) % w), a = 0.3 + 0.3 * Math.sin(G.t * 3 + k);
      c.fillStyle = `rgba(255,220,150,${a})`; c.fillRect(Math.round(gx), y0 + 3 + (k % 3) * 4, 3, 1);
    }
    c.globalCompositeOperation = 'source-over';
  },
};
