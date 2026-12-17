'use strict';
// Paints the whole level once: back wall, arcade openings, architecture, props, terrain, platforms.
// Readability rule (from the brief): back wall soft and low-contrast, collision high-contrast,
// platforms and ladders in between, enemies brightest of all (drawn live, not here).
G.paintWorld = (lv) => {
  const C = G.CELL, M = G.MAT, P = new G.Paint(lv.pw, lv.ph), rng = new G.RNG(4242);
  const W = lv.w, H = lv.h, hash = G.hash;
  const solid = (x, y) => lv.at(x, y) === 1;
  const lights = [];

  // ---------- helpers ----------
  const sdArch = (px, py, o) => {
    const rx = o.w / 2, cx = o.x + rx, ry = Math.min(rx, o.h * 0.45), yc = o.y + ry;
    const box = Math.max(Math.abs(px - cx) - rx, py - (o.y + o.h), yc - py);
    const ex = (px - cx) / rx, ey = (py - yc) / ry;
    const ell = (Math.sqrt(ex * ex + ey * ey) - 1) * Math.min(rx, ry);
    return Math.min(box, py <= yc ? ell : box);
  };
  // Openings and pillars are indexed by cell, so big levels with many of them stay fast.
  const cellIndex = (list, box) => {
    const idx = new Map();
    for (const o of list) {
      const [x0, y0, x1, y1] = box(o);
      for (let cy = Math.max(0, Math.floor(y0 / C)); cy <= Math.min(H - 1, Math.floor(y1 / C)); cy++) for (let cx = Math.max(0, Math.floor(x0 / C)); cx <= Math.min(W - 1, Math.floor(x1 / C)); cx++) {
        const k = cy * W + cx; if (!idx.has(k)) idx.set(k, []); idx.get(k).push(o);
      }
    }
    return idx;
  };
  const holeIdx = cellIndex(lv.holes, o => [o.x - 12, o.y - 12, o.x + o.w + 12, o.y + o.h + 12]);
  const pilIdx = cellIndex(lv.pillars, p => [p.x, p.y0, p.x + p.w, p.y1]);
  const holeD = (px, py) => {
    const near = holeIdx.get((py >> 4) * W + (px >> 4));
    if (!near) return 1e9;
    let d = 1e9;
    for (const o of near) d = Math.min(d, sdArch(px, py, o));
    return d + (G.noise(px * 0.18, py * 0.18, 9) - 0.5) * 3;
  };
  const pillarAt = (px, py) => { const near = pilIdx.get((py >> 4) * W + (px >> 4)); if (near) for (const p of near) if (px >= p.x && px < p.x + p.w && py >= p.y0 && py < p.y1) return p; return null; };
  // Distance (px) from a pixel to the nearest solid cell, searched 2 cells around.
  const distSolid = (px, py) => {
    const cx = px >> 4, cy = py >> 4;
    let best = 99;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      if (!solid(cx + i, cy + j)) continue;
      const x0 = (cx + i) * C, y0 = (cy + j) * C;
      const dx = Math.max(x0 - px, 0, px - (x0 + C - 1)), dy = Math.max(y0 - py, 0, py - (y0 + C - 1));
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < best) best = d;
    }
    return best;
  };
  // Pixels to the solid floor directly below (up to 3 cells).
  const distBelow = (px, py) => {
    const cx = px >> 4;
    for (let j = 0; j < 4; j++) { const cy = (py >> 4) + j; if (solid(cx, cy)) return cy * C - py; }
    return 99;
  };

  // ---------- 1. back wall ----------
  const BH = 8;
  const brick = (px, py) => {
    const row = Math.floor(py / BH), ry = py - row * BH;
    const local = px + Math.floor(hash(row, 3, 1) * 16);
    let bi = Math.floor(local / 16);
    const jit = b => Math.floor(hash(b, row, 2) * 7) - 3;
    if (local < bi * 16 + jit(bi)) bi--;
    const bx0 = bi * 16 + jit(bi), bw = (bi + 1) * 16 + jit(bi + 1) - bx0, bx = local - bx0;
    if (ry === BH - 1 || bx === 0) return 0.13 + hash(px, py, 5) * 0.04;
    const h = hash(bi, row, 7);
    let l = 0.44 + (h - 0.5) * 0.14;
    if (ry === 0) l += 0.08; else if (ry === 1) l += 0.03; else if (ry === BH - 2) l -= 0.07;
    if (bx === 1) l += 0.04; else if (bx === bw - 1) l -= 0.06;
    l += (hash(px, py, 11) - 0.5) * 0.05;
    if (h < 0.1 && Math.abs(bx - ry * 1.4 - bw * 0.3) < 0.7) l = 0.18;          // crack
    if (h > 0.93 && bx > 2 && bx < bw - 2 && ry > 1 && ry < BH - 2) l -= 0.1;   // worn face
    return l;
  };
  const pillarLuma = (px, py, p) => {
    const u = (px - p.x) / p.w;
    const row = Math.floor((py - p.y0) / 12), ry = (py - p.y0) - row * 12;
    const split = row % 2 ? 0.5 : 0.33;
    let l = 0.5 + (hash(row, p.x, 4) - 0.5) * 0.1;
    if (ry === 11 || Math.abs(u - split) < 0.03 || (row % 2 === 0 && Math.abs(u - 0.66) < 0.03)) l = 0.16;
    else if (ry === 0) l += 0.07;
    l *= 0.62 + 0.5 * Math.sin(Math.PI * G.clamp(u * 1.08 - 0.02, 0, 1)) - (u > 0.8 ? 0.12 : 0);
    if (u < 0.06 || u > 0.94) l *= 0.5;
    return l + (hash(px, py, 13) - 0.5) * 0.04;
  };
  const stain = (px, py) => 0.8 + 0.4 * G.fbm(px / 70, py / 55, 3, 21);
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (solid(cx, cy)) continue;
    const isSky = lv.sky[cy * W + cx];
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const px = cx * C + x, py = cy * C + y;
      if (isSky) {
        let top = cy; while (top > 0 && lv.sky[(top - 1) * W + cx]) top--;
        let bot = cy; while (bot < H - 1 && lv.sky[(bot + 1) * W + cx]) bot++;
        const v = (py - top * C) / ((bot - top + 1) * C);
        P.px(px, py, 1 - v * 0.45 + (G.noise(px * 0.2, py * 0.05, 3) - 0.5) * 0.1, M.sky, 1);
        continue;
      }
      const pil = pillarAt(px, py);
      let l, m = M.stone;
      if (pil) l = pillarLuma(px, py, pil);
      else {
        const d = holeD(px, py);
        if (d < 0) continue;                                     // open to the parallax
        if (d < 7) {                                             // rim stones round the opening
          l = d < 1.6 ? 0.1 : 0.52 + (hash(Math.floor((px + py) / 9), 0, 8) - 0.5) * 0.12 - (d > 5.5 ? 0.12 : 0);
          if (((px + py * 2) % 13) === 0 && d > 1.6) l = 0.16;
        } else l = brick(px, py);
      }
      const ds = distSolid(px, py);
      const ao = ds < 2 ? 0.22 : 0.3 + 0.7 * G.smooth(G.clamp(ds / 40, 0, 1));
      l *= stain(px, py) * ao;
      // Salt efflorescence creeping up from the floor.
      const db = distBelow(px, py);
      if (db < 26 && !pil) {
        const k = (1 - db / 26) ** 2.4 * 0.5 * G.smooth(G.clamp(G.fbm(px / 14, py / 10, 2, 40) * 1.6 - 0.45, 0, 1));
        if (hash(px, py, 41) < k) { P.px(px, py, 0.4 + hash(px, py, 42) * 0.22, M.salt); continue; }
      }
      P.px(px, py, l, m);
    }
  }

  // ---------- 2. architecture ----------
  const backwall = (px, py) => P.mat(px, py) === M.stone;
  // String course along the hall at the top of its lower wall.
  const course = (x0, x1, y) => {
    for (let px = x0; px < x1; px++) {
      if (!backwall(px, y + 2)) continue;
      P.px(px, y, 0.7, M.stone); P.px(px, y + 1, 0.55, M.stone); P.px(px, y + 2, 0.42, M.stone);
      P.px(px, y + 3, 0.3, M.stone); P.px(px, y + 4, 0.08, M.stone); P.scale(px, y + 5, 0.5); P.scale(px, y + 6, 0.7);
    }
  };
  for (const [x0, x1, y] of lv.courses) course(x0, x1, y);
  // Arched niches with jars.
  const niche = (cx, top, w, h) => {
    const x0 = Math.round(cx - w / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x0 + x, py = top + y, u = (x + 0.5) / w * 2 - 1, archY = (1 - Math.sqrt(Math.max(0, 1 - u * u))) * (w / 2);
      if (y < archY) continue;
      if (!backwall(px, py)) continue;
      const edge = y < archY + 2 || x < 2 || x > w - 3;
      P.px(px, py, edge ? 0.5 : 0.09 + 0.08 * (y / h) + (x < 4 ? -0.03 : 0), M.stone);
    }
    for (let x = -2; x < w + 2; x++) { P.px(x0 + x, top + h, 0.66, M.stone); P.px(x0 + x, top + h + 1, 0.34, M.stone); P.px(x0 + x, top + h + 2, 0.12, M.stone); }
    return { floor: top + h, x0, w };
  };
  const jar = (x, fy, s = 1) => {
    const hgt = Math.round(7 * s), w = Math.round(5 * s);
    for (let y = 0; y < hgt; y++) {
      const v = y / hgt, hw = Math.round((w / 2) * (v < 0.25 ? 0.6 : 1) * (v > 0.85 ? 0.85 : 1));
      for (let i = -hw; i <= hw; i++) P.px(x + i, fy - hgt + y, 0.35 + (i < 0 ? 0.25 : 0) - v * 0.1 + (i === -hw + 1 && v > 0.3 ? 0.3 : 0), M.salt);
    }
    P.rect(x - 1, fy - hgt - 1, 3, 1, 0.3, M.cloth);
  };
  for (const [cx, top, w, h] of lv.niches) {
    const n = niche(cx, top, w, h);
    jar(n.x0 + 9, n.floor, 1.1); jar(n.x0 + n.w - 10, n.floor, 0.9);
    if (w > 40) jar(n.x0 + n.w / 2, n.floor, 1.3);
  }

  // Copper brine pipe along the cistern, with brackets and joints.
  const pipe = (x0, x1, y) => {
    for (let px = x0; px < x1; px++) {
      if (!backwall(px, y) && !backwall(px, y + 5)) continue;
      const joint = px % 48 < 4;
      for (let j = 0; j < 6; j++) {
        const l = [0.35, 0.75, 0.6, 0.45, 0.3, 0.12][j] + (joint ? 0.08 : 0);
        P.px(px, y + j - (joint ? 0 : 0), l, M.copper);
      }
      if (joint) { P.px(px, y - 1, 0.5, M.copper); P.px(px, y + 6, 0.2, M.copper); }
      if (px % 96 === 40) for (let j = -6; j < 0; j++) P.px(px, y + j, 0.45, M.iron);
    }
  };
  for (const [x0, x1, y] of lv.pipes) pipe(x0, x1, y);
  // Vertical pipes (the hall's feeds the furnace grates).
  for (const [x0, y0, y1] of lv.vpipes) for (let py = y0; py < y1; py++) for (let j = 0; j < 5; j++) {
    const px = x0 + j;
    if (backwall(px, py)) P.px(px, py, [0.3, 0.7, 0.55, 0.38, 0.14][j], M.copper);
  }

  // ---------- 3. hanging chains and hooks from ceilings ----------
  const chain = (px, py, len, end) => {
    for (let i = 0; i < len; i++) {
      const y = py + i, k = i % 6;
      if (k < 4) { P.px(px - 1, y, 0.55, M.iron); P.px(px + 1, y, 0.3, M.iron); if (k === 0 || k === 3) P.px(px, y, 0.45, M.iron); }
      else P.px(px, y, 0.6, M.iron);
    }
    const ey = py + len;
    if (end === 'hook') { P.px(px, ey, 0.6, M.iron); P.px(px, ey + 1, 0.6, M.iron); P.px(px + 1, ey + 2, 0.5, M.iron); P.px(px + 2, ey + 1, 0.4, M.iron); }
    else if (end === 'sack') {
      for (let y = 0; y < 11; y++) { const hw = Math.round(1 + Math.sin((y / 11) * Math.PI) * 4); for (let i = -hw; i <= hw; i++) P.px(px + i, ey + y, 0.28 + (i < 0 ? 0.18 : 0) + (y < 2 ? 0.1 : 0), M.cloth); }
    } else if (end === 'weight') P.rect(px - 2, ey, 5, 4, 0.4, M.iron);
  };
  for (let cy = 1; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!solid(cx, cy - 1) || solid(cx, cy) || lv.sky[cy * W + cx] || lv.sky[(cy - 1) * W + cx]) continue;
    if (hash(cx, cy, 77) > 0.11) continue;
    let free = 0; while (free < 8 && lv.at(cx, cy + free) === 0) free++;
    if (free < 4) continue;
    const len = Math.round((1.5 + hash(cx, cy, 78) * (free - 3.5)) * C);
    chain(cx * C + 8, cy * C, Math.min(len, (free - 2.5) * C), ['hook', 'sack', 'weight', 'hook'][Math.floor(hash(cx, cy, 79) * 4)]);
  }

  // ---------- 4. wall lamps (brine jars), crystals, floor junk ----------
  for (const [lx, ly] of lv.lamps) {
    const px = Math.round(lx * C), py = Math.round(ly * C);
    P.rect(px - 2, py - 11, 5, 3, 0.5, M.iron); P.rect(px, py - 8, 1, 3, 0.45, M.iron);
    for (let y = 0; y < 9; y++) for (let x = -3; x <= 3; x++) {
      const r = Math.hypot(x / 3.5, (y - 4.5) / 5);
      if (r > 1) continue;
      P.px(px + x, py - 5 + y, 1 - r * 0.55, M.amber, 1);
    }
    P.rect(px - 3, py - 6, 7, 1, 0.55, M.iron); P.rect(px - 2, py + 4, 5, 1, 0.4, M.iron);
    lights.push({ x: px, y: py - 1, r: 185, c: [255, 168, 78], i: 1.3, flicker: 1 });
  }
  const prism = (bx, by, hgt, w, tilt, glow) => {
    const tx = bx + Math.sin(tilt) * hgt, ty = by - Math.cos(tilt) * hgt;
    const nx = Math.cos(tilt) * w / 2, ny = Math.sin(tilt) * w / 2;
    const tip = [tx + Math.sin(tilt) * w * 0.7, ty - Math.cos(tilt) * w * 0.7];
    const m = glow ? M.glow : M.salt, e = glow ? 1 : 0;
    P.poly([[bx - nx, by - ny], [bx, by], [tx, ty], tip, [tx - nx, ty - ny]], 0.92, m, e);
    P.poly([[bx, by], [bx + nx, by + ny], [tx + nx, ty + ny], tip, [tx, ty]], 0.55, m, e);
    P.line(Math.round(bx), Math.round(by), Math.round(tx), Math.round(ty), 1, m, e);
  };
  for (const cr of lv.crystals) {
    const bx = cr.x * C, by = cr.y * C, s = cr.s;
    const n = 4 + Math.floor(s * 2);
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 4 * s + (rng.float() - 0.5) * 2;
      const hgt = (8 + rng.float() * 14) * s * (1 - Math.abs(off) / (14 * s)), tilt = off * 0.045 + (rng.float() - 0.5) * 0.25;
      prism(bx + off, by, Math.max(4, hgt), 3 + rng.float() * 2.5 * s, tilt, true);
    }
    lights.push({ x: bx, y: by - 10 * s, r: 95 * s, c: [120, 235, 245], i: 0.85, pulse: rng.float() * 6 });
  }

  // Floor junk on ground zones. Clear space round doors, the waystone, grates, ladders and the hero start.
  // Keep clear: [x, y, half-width] in cells round doors, waystones, chests, grates, crystals and the start.
  const keepClear = [[lv.start.x, lv.start.y, 2]];
  for (const d of lv.doors) keepClear.push([d.x + d.w / 2, d.y + d.h, d.w / 2 + 1]);
  for (const s of lv.waystones) keepClear.push([s.x, s.y, 2]);
  for (const c of lv.chests) keepClear.push([c.x, c.y, 1.5]);
  for (const g of lv.grates) keepClear.push([g.x + g.w / 2, g.y, g.w / 2 + 1]);
  for (const cr of lv.crystals) keepClear.push([cr.x, cr.y, 2]);
  for (const b of lv.busy) keepClear.push(b);
  let floorY = 0;
  const anyFloor = lv.kind === 'hall';   // the hall clears whole columns (its look predates rooms)
  const clear = x => keepClear.some(([a, y, r]) => Math.abs(x - a) <= r && (anyFloor || Math.abs(floorY - y) < 3));
  const barrel = (x, fy) => {
    const h = 15;
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1), hw = Math.round(4.6 + Math.sin(v * Math.PI) * 1.4);
      for (let i = -hw; i <= hw; i++) {
        const u = (i + hw) / (2 * hw);
        let l = 0.22 + 0.5 * Math.max(0, Math.cos((u - 0.32) * 2.6));
        if (i % 3 === 0) l -= 0.08;
        const hoop = y === 2 || y === 3 || y === h - 4 || y === h - 3;
        P.px(x + i, fy - h + y, hoop ? l * 0.8 + 0.12 : l, hoop ? M.iron : M.wood);
      }
    }
    for (let i = -4; i <= 4; i++) P.px(x + i, fy - h, 0.62, M.wood);
  };
  const crate = (x, fy, w = 14, h = 12) => {
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
      const edge = y < 2 || y > h - 3 || i < 2 || i > w - 3, diag = Math.abs(i - (y * w) / h) < 1.1;
      let l = edge ? 0.6 : diag ? 0.5 : 0.3 + ((i >> 2) % 2) * 0.04;
      if (y === 0 || i === 0) l += 0.12; if (y === h - 1 || i === w - 1) l -= 0.25;
      P.px(x - (w >> 1) + i, fy - h + y, l, M.wood);
    }
    P.px(x - (w >> 1) + 1, fy - h + 1, 0.7, M.iron); P.px(x + (w >> 1) - 2, fy - h + 1, 0.7, M.iron);
  };
  const sack = (x, fy) => {
    for (let y = 0; y < 10; y++) { const hw = Math.round(2 + Math.sin(((y + 2) / 12) * Math.PI) * 4); for (let i = -hw; i <= hw; i++) P.px(x + i, fy - 10 + y, 0.25 + (i < -1 ? 0.22 : 0.08) - (y > 7 ? 0.08 : 0) + (hash(x + i, y, 3) - 0.5) * 0.06, M.cloth); }
    P.rect(x - 1, fy - 12, 3, 2, 0.4, M.rope);
  };
  const saltpile = (x, fy, w = 18) => {
    const h = Math.round(w * 0.38);
    for (let i = -w / 2; i < w / 2; i++) {
      const top = Math.round(h * (1 - (2 * i / w) ** 2));
      for (let y = 0; y < top; y++) P.px(x + i, fy - 1 - y, 0.45 + (i < 0 ? 0.2 : 0) + (y === top - 1 ? 0.25 : 0) + (hash(x + i, y, 9) - 0.5) * 0.2, M.salt);
    }
  };
  const bones = (x, fy) => { P.rect(x - 5, fy - 2, 9, 2, 0.6, M.bone); P.rect(x + 3, fy - 4, 4, 4, 0.7, M.bone); P.px(x + 4, fy - 3, 0.1, M.bone); };
  const vat = (x, fy) => {
    const w = 24, h = 20;
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
      const u = i / (w - 1);
      let l = 0.2 + 0.45 * Math.max(0, Math.cos((u - 0.3) * 2.4));
      const band = y < 3 || y === 9 || y === 10 || y > h - 3;
      P.px(x - w / 2 + i, fy - h + y, band ? l * 0.8 + 0.1 : l, band ? M.iron : M.wood);
    }
    for (let i = 1; i < w - 1; i++) P.px(x - w / 2 + i, fy - h - 1, 0.65, M.salt);
  };
  const pieces = [[barrel, 12], [crate, 15], [sack, 11], [saltpile, 19], [jar, 6], [bones, 11], [vat, 26]];
  for (let cy = 1; cy < H; cy++) {
    let cx = 0;
    while (cx < W) {
      if (!(lv.at(cx, cy) === 0 && solid(cx, cy + 1) && !lv.sky[cy * W + cx])) { cx++; continue; }
      let ex = cx; while (ex < W && lv.at(ex, cy) === 0 && solid(ex, cy + 1)) ex++;
      if (ex - cx >= 3) {
        let px = cx * C + 4; floorY = cy + 1;
        while (px < ex * C - 8) {
          const [fn, w] = rng.pick(pieces);
          const mid = px + w / 2;
          if (!clear(mid / C) && rng.chance(0.42) && mid + w / 2 < ex * C - 2) {
            fn(Math.round(mid), (cy + 1) * C);
            if (rng.chance(0.4) && fn !== vat) { const [f2] = rng.pick(pieces.slice(2, 6)); f2(Math.round(mid + w / 2 + 4), (cy + 1) * C); px += 10; }
          }
          px += w + rng.int(4, 26);
        }
      }
      cx = ex;
    }
  }

  // ---------- 5. terrain ----------
  const airish = (x, y) => lv.at(x, y) !== 1;
  const nearAir = (cx, cy, r) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (airish(cx + i, cy + j)) return true; return false; };
  const stone = (px, py) => {
    const row = Math.floor(py / 11), ry = py - row * 11, off = Math.floor(hash(row, 9, 3) * 18);
    const bi = Math.floor((px + off) / 19), bx = px + off - bi * 19;
    if (ry === 10 || bx === 0) return 0.05;
    let l = 0.25 + (hash(bi, row, 5) - 0.5) * 0.1;
    if (ry === 0) l += 0.07; if (bx === 1) l += 0.04; if (ry === 9) l -= 0.06;
    return l + (hash(px, py, 6) - 0.5) * 0.04;
  };
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!solid(cx, cy)) continue;
    const near = nearAir(cx, cy, 2);
    const up = airish(cx, cy - 1), dn = airish(cx, cy + 1), lf = airish(cx - 1, cy), rt = airish(cx + 1, cy);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const px = cx * C + x, py = cy * C + y;
      if (!near) { P.px(px, py, 0.03 + G.fbm(px / 50, py / 50, 2, 3) * 0.05, M.rock); continue; }
      // Distance to open space, in pixels, from the 5x5 neighbourhood.
      let d = 99;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        if (!airish(cx + i, cy + j)) continue;
        const x0 = (cx + i) * C, y0 = (cy + j) * C;
        const dx = Math.max(x0 - px, 0, px - (x0 + C - 1)), dy = Math.max(y0 - py, 0, py - (y0 + C - 1));
        d = Math.min(d, Math.sqrt(dx * dx + dy * dy));
      }
      let l = stone(px, py) * (1 - G.smooth(G.clamp((d - 4) / 24, 0, 1)) * 0.8) + 0.02;
      let m = M.rock;
      // Lips: lit floor tops with salt crust, cooler undersides, rimmed sides.
      if (up && y < 4) { l = [0.78, 0.6, 0.38, 0.06][y]; if (y < 1 && hash(px, py, 61) < 0.3) m = M.salt; }
      else if (dn && y > C - 3) l = y === C - 1 ? 0.36 : 0.24;
      else if (lf && x < 2) l = Math.max(l, x === 0 ? 0.42 : 0.3);
      else if (rt && x > C - 3) l = Math.max(l, x === C - 1 ? 0.34 : 0.22);
      P.px(px, py, l, m);
    }
    // Salt crust and spikes on top surfaces.
    if (up && lv.at(cx, cy - 1) !== 4) for (let x = 0; x < C; x++) {
      const px = cx * C + x, py = cy * C, r = hash(px, cy, 71);
      if (r < 0.16) P.px(px, py - 1, 0.6, M.salt);
      if (r < 0.03) { const hh = 2 + Math.floor(hash(px, 2, 72) * 5); for (let k = 1; k <= hh; k++) { P.px(px, py - k, 0.9 - k * 0.06, M.salt); if (k < hh - 1) P.px(px + 1, py - k, 0.55, M.salt); } }
    }
    // Stalactites under ceilings.
    if (dn && !lv.sky[(cy + 1) * W + cx] && lv.at(cx, cy + 1) !== 4) {
      const n = Math.floor(hash(cx, cy, 81) * 3);
      for (let k = 0; k < n; k++) {
        const sx = cx * C + 2 + Math.floor(hash(cx, cy, 82 + k) * 12), len = 3 + Math.floor(hash(cx, cy, 90 + k) ** 2 * 13), w = 2 + Math.floor(hash(cx, k, 95) * 3);
        for (let j = 0; j < len; j++) {
          const hw = Math.max(0, Math.round(w * (1 - j / len)));
          for (let i = -hw; i <= hw; i++) P.px(sx + i, (cy + 1) * C + j, j > len - 3 ? 0.7 : i < 0 ? 0.4 : 0.22, j > len - 3 ? M.salt : M.rock);
        }
      }
    }
  }

  // ---------- 6. one-way platforms, scaffolding and ladders ----------
  for (let cy = 0; cy < H; cy++) {
    let cx = 0;
    while (cx < W) {
      if (lv.at(cx, cy) !== 2) { cx++; continue; }
      let ex = cx; while (lv.at(ex, cy) === 2) ex++;
      const x0 = cx * C, x1 = ex * C, y0 = cy * C;
      // Supports first, so the deck draws over them.
      const post = (px) => {
        let fy = cy + 1; while (fy < H && !solid(px >> 4, fy) && fy - cy < 12) fy++;
        if (fy - cy >= 12 || !solid(px >> 4, fy)) {
          for (let py = y0 - 1; py > 0 && !solid(px >> 4, py >> 4); py--) P.px(px, py, 0.4, M.rope);   // rope up to the ceiling
          return null;
        }
        for (let py = y0 + 5; py < fy * C; py++) for (let j = 0; j < 4; j++) P.px(px + j - 2, py, [0.5, 0.42, 0.32, 0.16][j], M.wood);
        return fy * C;
      };
      const fa = post(x0 + 4), fb = post(x1 - 5);
      if (fa && fb && ex - cx >= 4) {
        const yb = Math.min(fa, fb) - 2;
        if (yb - y0 > 24) { P.line(x0 + 6, y0 + 6, x1 - 7, yb - 4, 0.36, M.wood, 0, 2); P.line(x1 - 7, y0 + 6, x0 + 6, yb - 4, 0.3, M.wood, 0, 2); }
      }
      for (let px = x0; px < x1; px++) {
        const seam = (px - x0) % 17 === 0 && px !== x0;
        const rows = [0.86, 0.62, 0.54, 0.44, 0.2];
        for (let j = 0; j < 5; j++) P.px(px, y0 + j, seam && j > 0 && j < 4 ? 0.22 : rows[j] + (hash(px, j, 3) - 0.5) * 0.05, M.wood);
        if ((px - x0) % 32 === 10) P.rect(px, y0 + 5, 3, 4, 0.34, M.wood);
        if (seam) { P.px(px - 2, y0 + 2, 0.75, M.iron); P.px(px + 2, y0 + 2, 0.75, M.iron); }
      }
      for (const bx of [x0, x1 - 3]) { P.rect(bx, y0 - 1, 3, 7, 0.55, M.iron); P.rect(bx, y0 - 1, 3, 1, 0.8, M.iron); }
      cx = ex;
    }
  }
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (lv.at(cx, cy) !== 3) continue;
    for (let y = 0; y < C; y++) {
      const py = cy * C + y, px = cx * C;
      P.px(px + 2, py, 0.62, M.wood); P.px(px + 3, py, 0.4, M.wood); P.px(px + 12, py, 0.55, M.wood); P.px(px + 13, py, 0.32, M.wood);
      if (y % 4 === 0) for (let x = 4; x < 12; x++) P.px(px + x, py, 0.7, M.wood);
      if (y % 4 === 1) for (let x = 4; x < 12; x++) P.px(px + x, py, 0.26, M.wood);
    }
  }

  // ---------- 7. furnace grates, exit door, waystone plinth ----------
  for (const g of lv.grates) {
    const x0 = g.x * C, y0 = g.y * C, w = g.w * C;
    for (let y = 0; y < 7; y++) for (let x = 0; x < w; x++) {
      const bar = x % 4 === 0 || y === 0;
      P.px(x0 + x, y0 + y, bar ? 0.5 - y * 0.04 : 0.95 - y * 0.08, bar ? M.iron : M.ember, bar ? 0 : 1);
    }
    lights.push({ x: x0 + w / 2, y: y0 - 6, r: 120, c: [255, 120, 40], i: 1.15, flicker: 1.6 });
  }
  for (const d of lv.doors) {
    const x0 = d.x * C, y0 = d.y * C, w = d.w * C, h = d.h * C, cx = x0 + w / 2;
    const o = { x: x0, y: y0, w, h };
    for (let y = y0 - 10; y < y0 + h; y++) for (let x = x0 - 9; x < x0 + w + 9; x++) {
      const dd = sdArch(x, y, o);
      if (dd < 0) {
        const r = Math.hypot((x - cx) / (w / 2), (y - (y0 + h * 0.55)) / (h / 2));
        P.px(x, y, 0.95 - r * 0.5 + (G.noise(x * 0.3, y * 0.12, 5) - 0.5) * 0.2, M.portal, 1);
      } else if (dd < 8) {
        const seg = Math.floor(Math.atan2(y - (y0 + w / 2), x - cx) * 3.2 + 20) + Math.floor(y / 12);
        P.px(x, y, dd < 1.5 ? 0.12 : 0.55 + (hash(seg, 1, 2) - 0.5) * 0.14 + (dd < 3 ? 0.12 : 0) - (dd > 6.5 ? 0.15 : 0), M.stone);
      }
    }
    for (let k = 0; k < 2; k++) P.rect(x0 - 6 - k * 4, y0 + h - 4 + k * 0, w + 12 + k * 8, 1, 0.75, M.stone);
    lights.push({ x: cx, y: y0 + h * 0.5, r: 170, c: [90, 240, 190], i: 1.3 });
  }
  for (const s of lv.waystones) {
    const px = Math.round(s.x * C), py = s.y * C;
    P.rect(px - 12, py - 4, 24, 4, 0.55, M.stone); P.rect(px - 12, py - 4, 24, 1, 0.8, M.stone); P.rect(px - 10, py - 7, 20, 3, 0.48, M.stone);
  }

  // Light shafts from each skylight, raycast to the floor.
  const shafts = [];
  const sun = G.biome.sun;
  const seen = new Set();
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!lv.sky[cy * W + cx] || seen.has(cx + ',' + cy)) continue;
    let ex = cx; while (lv.sky[cy * W + ex]) ex++;
    let by = cy; while (lv.sky[(by + 1) * W + cx]) by++;
    for (let y = cy; y <= by; y++) for (let x = cx; x < ex; x++) seen.add(x + ',' + y);
    const sx = ((cx + ex) / 2) * C, sy = (by + 1) * C, dx = Math.sin(sun.angle), dy = Math.cos(sun.angle);
    let len = 0;
    while (len < 900 && !solid(Math.floor((sx + dx * len) / C), Math.floor((sy + dy * len) / C))) len += 4;
    shafts.push({ x: sx, y: sy - 4, w: (ex - cx) * C + 6, len: len + 10, dust: [] });
    lights.push({ x: sx + dx * len, y: sy + dy * len - 12, r: 110, c: sun.color, i: 0.9, shaft: 1 });
    lights.push({ x: sx, y: sy + 8, r: 90, c: [255, 214, 150], i: 0.8, shaft: 1 });
  }

  // Ground-mist runs: floors at least 4 cells long.
  const mist = [];
  for (let cy = 1; cy < H; cy++) {
    let cx = 0;
    while (cx < W) {
      if (!(lv.at(cx, cy) === 0 && (solid(cx, cy + 1) || lv.at(cx, cy + 1) === 4))) { cx++; continue; }
      let ex = cx; while (ex < W && lv.at(ex, cy) === 0 && (solid(ex, cy + 1) || lv.at(ex, cy + 1) === 4)) ex++;
      if (ex - cx >= 4) mist.push({ x0: cx * C, x1: ex * C, y: (cy + 1) * C });
      cx = ex;
    }
  }

  const luts = G.buildRamps(G.biome);
  const out = P.toCanvases(luts);
  return { color: out.color, emissive: out.emissive, lights, shafts, mist, luts };
};
