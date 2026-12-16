'use strict';
// Parallax layers, foreground silhouettes, light-shaft textures, mist and vignette.
// Backdrops are painted as luma through one fog ramp: far layers light and flat, near layers dark,
// so the background colours fade into each other and never fight the playfield.
G.buildBackdrop = (lv) => {
  const W = G.W, H = G.H, b = G.biome, rng = new G.RNG(777);
  const lut = [null, G.lut(b.backdrop)];
  const layers = [];

  const mkLayer = (s, draw) => {
    const w = Math.ceil(W + (lv.pw - W) * s) + 8, h = Math.ceil(H + (lv.ph - H) * s) + 8;
    const P = new G.Paint(w, h);
    draw(P, w, h);
    layers.push({ s, c: P.toCanvases(lut, 10, 0.8).color, w, h });
  };

  // Far: the nave of a salt cathedral, arches with salt fringe.
  mkLayer(0.12, (P, w, h) => {
    const spring = h * 0.42, rise = h * 0.2;
    let x = -20;
    const cols = [];
    while (x < w + 60) { cols.push(x); x += 92 + rng.int(0, 26); }
    for (let i = 0; i < cols.length - 1; i++) {
      const a = cols[i] + 26, z = cols[i + 1];
      for (let px = a; px < z; px++) {
        const u = ((px - a) / (z - a)) * 2 - 1, top = spring - Math.sqrt(Math.max(0, 1 - u * u)) * rise;
        for (let py = 0; py < top; py++) P.px(px, py, 0.6 + (py > top - 3 ? 0.08 : 0) + (G.noise(px * 0.05, py * 0.05) - 0.5) * 0.06, 1);
        if (rng.chance(0.12)) for (let k = 0; k < rng.int(3, 14); k++) P.px(px, top + k, 0.66, 1);
      }
      // gallery of small arches above
      for (let k = 0; k < 3; k++) {
        const gx = a + ((z - a) * (k + 0.5)) / 3, gy = spring - rise - 34;
        for (let py = gy; py < gy + 22; py++) for (let px = gx - 6; px < gx + 6; px++) {
          const u = (px - gx) / 6, t = gy + 6 - Math.sqrt(Math.max(0, 1 - u * u)) * 6;
          if (py > t) P.px(px, py, 0.5, 1);
        }
      }
    }
    for (const c of cols) for (let py = 0; py < h; py++) for (let px = c; px < c + 26; px++) {
      const u = (px - c) / 26;
      P.px(px, py, 0.56 + Math.sin(u * Math.PI) * 0.08 - (u > 0.85 ? 0.06 : 0) + ((py % 28) === 0 ? -0.05 : 0), 1);
    }
  });

  // Mid: colossal pillars, a winch wheel, scaffolds and chains.
  mkLayer(0.3, (P, w, h) => {
    let x = 30;
    while (x < w) {
      const pw = 40 + rng.int(0, 14);
      for (let py = 0; py < h; py++) for (let px = x; px < x + pw; px++) {
        const u = (px - x) / pw, row = Math.floor(py / 22);
        let l = 0.36 + Math.sin(u * Math.PI) * 0.1 - (u > 0.8 ? 0.08 : 0);
        if (py % 22 === 0 || (Math.abs(u - (row % 2 ? 0.5 : 0.3)) < 0.025)) l -= 0.07;
        P.px(px, py, l, 1);
      }
      for (let k = -6; k < pw + 6; k++) { P.px(x + k, h * 0.3, 0.44, 1); P.px(x + k, h * 0.3 + 1, 0.4, 1); P.px(x + k, h * 0.3 + 2, 0.26, 1); }
      const gap = 150 + rng.int(0, 90);
      // Scaffold between this pillar and the next.
      if (rng.chance(0.7)) {
        const sy = h * (0.45 + rng.float() * 0.3);
        for (let px = x + pw; px < x + pw + gap - 10; px++) { P.px(px, sy, 0.34, 1); P.px(px, sy + 1, 0.3, 1); P.px(px, sy + 2, 0.24, 1); }
        for (let k = 0; k < 3; k++) { const px0 = x + pw + 10 + k * (gap / 3); P.line(px0, sy + 3, px0, sy + 40, 0.26, 1, 0, 2); }
        P.line(x + pw + 10, sy + 40, x + pw + gap * 0.6, sy + 3, 0.24, 1, 0, 2);
      }
      if (rng.chance(0.6)) {
        const cx = x + pw + gap * 0.5, len = 40 + rng.int(0, 120);
        for (let py = 0; py < len; py++) if (py % 5 < 3) { P.px(cx, py, 0.3, 1); P.px(cx + 1, py, 0.26, 1); }
      }
      x += pw + gap;
    }
    // Winch wheel.
    const wx = w * 0.55, wy = h * 0.45, r = 74;
    for (let py = wy - r - 2; py < wy + r + 2; py++) for (let px = wx - r - 2; px < wx + r + 2; px++) {
      const d = Math.hypot(px - wx, py - wy);
      if (d < r && d > r - 7) P.px(px, py, d > r - 2 ? 0.28 : 0.4, 1);
      else if (d < 12) P.px(px, py, 0.38, 1);
    }
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; P.line(wx, wy, wx + Math.cos(a) * (r - 4), wy + Math.sin(a) * (r - 4), 0.34, 1, 0, 3); }
    P.line(wx, wy, wx + 40, h, 0.3, 1, 0, 6); P.line(wx, wy, wx - 46, h, 0.3, 1, 0, 6);
  });

  // Near: ropes, broken beams, stalactites, rubble.
  mkLayer(0.55, (P, w, h) => {
    for (let x = 40; x < w; x += 70 + rng.int(0, 120)) {
      const kind = rng.int(0, 3);
      if (kind === 0) { const len = 60 + rng.int(0, 140); for (let py = 0; py < len; py++) P.px(x + Math.sin(py * 0.05) * 1.5, py, 0.18, 1); P.rect(x - 5, len, 10, 13, 0.2, 1); }
      else if (kind === 1) { const y = h * (0.25 + rng.float() * 0.5); P.line(x - 50, y, x + 60, y + rng.int(-30, 30), 0.17, 1, 0, 6); }
      else if (kind === 2) { const len = 30 + rng.int(0, 70), wd = 10 + rng.int(0, 16); P.poly([[x - wd, 0], [x + wd, 0], [x + 2, len]], 0.16, 1); }
      else { const hh = 20 + rng.int(0, 40), wd = 40 + rng.int(0, 60); P.poly([[x - wd, h], [x - wd * 0.4, h - hh], [x + wd * 0.3, h - hh * 0.7], [x + wd, h]], 0.14, 1); }
    }
  });

  // Sky / void: a smooth gradient with a warm glow where the shafts come from.
  const sky = G.canvas(W, H);
  {
    const g = sky.ctx.createLinearGradient(0, 0, 0, H);
    b.sky.forEach((c, i) => g.addColorStop(i / (b.sky.length - 1), c));
    sky.ctx.fillStyle = g; sky.ctx.fillRect(0, 0, W, H);
    const r = sky.ctx.createRadialGradient(W * 0.72, -40, 10, W * 0.72, -40, W * 0.8);
    r.addColorStop(0, 'rgba(255,190,110,0.35)'); r.addColorStop(0.4, 'rgba(120,150,150,0.12)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    sky.ctx.fillStyle = r; sky.ctx.fillRect(0, 0, W, H);
  }

  // Light-shaft textures: a widening beam with streaks, fading along its length.
  const shaftTex = (color, seed, alpha) => {
    const tw = 96, th = 256, t = G.canvas(tw, th), img = t.ctx.createImageData(tw, th);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const v = y / th, half = 0.3 + v * 0.2, u = Math.abs(x / tw - 0.5);
      const edge = G.clamp((half - u) / 0.09, 0, 1);
      const along = Math.min(1, v * 14) * (1 - v) ** 1.3;
      const streak = 0.55 + 0.45 * G.noise(x * 0.22 + v * 3, seed, seed);
      const a = edge * along * streak * alpha, o = (y * tw + x) * 4;
      img.data[o] = color[0]; img.data[o + 1] = color[1]; img.data[o + 2] = color[2]; img.data[o + 3] = a * 255;
    }
    t.ctx.putImageData(img, 0, 0);
    return t.c;
  };
  const sunC = b.sun.color;
  const shafts = { hazeA: shaftTex(sunC, 3, 0.5), hazeB: shaftTex(sunC, 9, 0.5), light: shaftTex([255, 205, 140], 5, 0.85) };

  // Soft mist puff.
  const mist = G.canvas(160, 40);
  {
    const img = mist.ctx.createImageData(160, 40);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 160; x++) {
      const dx = (x - 80) / 80, dy = (y - 26) / 16, d = dx * dx + dy * dy;
      const a = Math.max(0, 1 - d) ** 1.6 * (0.6 + 0.4 * G.fbm(x / 22, y / 10, 3, 4)), o = (y * 160 + x) * 4;
      img.data[o] = b.mist[0]; img.data[o + 1] = b.mist[1]; img.data[o + 2] = b.mist[2]; img.data[o + 3] = a * 255;
    }
    mist.ctx.putImageData(img, 0, 0);
  }

  // Foreground silhouettes, nearly black with a faint rim.
  const fgLut = [null, G.lut([[0, '#010306'], [0.6, '#06111a'], [1, '#14303c']])];
  const fgSprite = (w, h, draw) => { const P = new G.Paint(w, h); draw(P, w, h); return P.toCanvases(fgLut, 6, 0.5).color; };
  const fg = {
    rope: fgSprite(30, 230, (P, w, h) => { for (let y = 0; y < h - 30; y++) { P.px(14 + Math.sin(y * 0.04) * 2, y, 0.2, 1); P.px(15 + Math.sin(y * 0.04) * 2, y, 0.5, 1); } for (let y = 0; y < 30; y++) { const hw = Math.round(3 + Math.sin((y / 30) * Math.PI) * 10); for (let i = -hw; i <= hw; i++) P.px(15 + i, h - 30 + y, i < -hw + 2 ? 0.7 : 0.15, 1); } }),
    chain: fgSprite(24, 200, (P, w, h) => { for (let y = 0; y < h; y++) { const k = y % 14; if (k < 10) { P.px(8, y, 0.6, 1); P.px(9, y, 0.2, 1); P.px(15, y, 0.2, 1); if (k < 2 || k > 7) for (let x = 9; x < 15; x++) P.px(x, y, 0.2, 1); } else for (let x = 11; x < 14; x++) P.px(x, y, 0.3, 1); } }),
    pillar: fgSprite(76, 480, (P, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w; let l = u < 0.08 ? 0.75 : 0.12 + (y % 34 === 0 ? -0.1 : 0); P.px(x, y, l, 1); } }),
    rubble: fgSprite(200, 70, (P, w, h) => { for (let k = 0; k < 9; k++) { const cx = 20 + k * 20 + rng.int(-6, 6), r = 12 + rng.int(0, 16); P.disc(cx, h - 4, r, (dx, dy) => (dx < -0.6 && dy < 0 ? 0.65 : 0.1), 1); } }),
    roots: fgSprite(160, 140, (P, w, h) => { for (let k = 0; k < 7; k++) { let x = 20 + rng.int(0, 120), y = 0; const len = 40 + rng.int(0, 100); for (let i = 0; i < len; i++) { x += rng.range(-0.8, 0.8); y++; P.px(x, y, 0.15, 1); P.px(x + 1, y, i % 9 === 0 ? 0.6 : 0.12, 1); } } P.rect(0, 0, w, 6, 0.1, 1); }),
  };

  // Vignette and top shade.
  const vig = G.canvas(W, H);
  {
    const g = vig.ctx.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, W * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,3,8,0.62)');
    vig.ctx.fillStyle = g; vig.ctx.fillRect(0, 0, W, H);
    const t = vig.ctx.createLinearGradient(0, 0, 0, H);
    t.addColorStop(0, 'rgba(2,6,12,0.35)'); t.addColorStop(0.3, 'rgba(2,6,12,0)'); t.addColorStop(1, 'rgba(2,6,12,0)');
    vig.ctx.fillStyle = t; vig.ctx.fillRect(0, 0, W, H);
  }
  return { layers, sky: sky.c, shafts, mist: mist.c, fg, vignette: vig.c };
};
