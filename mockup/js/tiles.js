'use strict';
// Second art mode: the same level built from the Gemini sewer tileset (16x16 tiles, Tiled/Godot
// layout), lit by the same light map, shafts, fog and parallax as the painted mode.
// Terrain uses quarter-tile autotiling, so any wall shape works with the 4x4 blob block.
G.TILESET = {
  base: 'tiles/sewer/',
  terrain: null, props: null,
  load() {
    const get = f => new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(im); im.onerror = () => no(new Error('missing ' + f));
      im.src = this.base + f;
    });
    return Promise.all([get('godot_sewer_terrain_16x16.png'), get('godot_sewer_props_16x16.png')])
      .then(([t, p]) => { this.terrain = t; this.props = p; return true; });
  },
};

G.tileWorld = (lv, base) => {
  const C = G.CELL, ter = G.TILESET.terrain, pro = G.TILESET.props, hash = G.hash;
  const W = lv.w, H = lv.h, PW = lv.pw, PH = lv.ph;
  const solid = (x, y) => lv.at(x, y) === 1;
  const mk = () => { const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingEnabled = false; return { c: cv, ctx }; };
  const out = mk(), c = out.ctx, em = mk(), e = em.ctx;
  const lights = base.lights.filter(L => L.shaft);
  const tile = (id, dx, dy) => c.drawImage(ter, (id % 8) * 16, (id >> 3) * 16, 16, 16, dx, dy, 16, 16);
  // Props by 16 px grid cell on the prop sheet; flip mirrors horizontally.
  const prop = (col, row, w, h, dx, dy, flip) => {
    if (!flip) { c.drawImage(pro, col * 16, row * 16, w, h, Math.round(dx), Math.round(dy), w, h); return; }
    c.save(); c.translate(Math.round(dx) + w, Math.round(dy)); c.scale(-1, 1);
    c.drawImage(pro, col * 16, row * 16, w, h, 0, 0, w, h); c.restore();
  };
  const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

  // ---------- 1. back wall: 32x32 seamless brick blocks, cobble in the cistern ----------
  const blocks = [[64, 0], [96, 0], [64, 32], [96, 32]];
  for (let by = 0; by < PH; by += 32) for (let bx = 0; bx < PW; bx += 32) {
    const r = hash(bx / 32, by / 32, 7), deep = by >= lv.deepY;
    const k = deep ? (r < 0.45 ? 2 : r < 0.85 ? 0 : 3) : (r < 0.72 ? 0 : r < 0.9 ? 1 : r < 0.97 ? 2 : 3);
    c.drawImage(ter, blocks[k][0], blocks[k][1], 32, 32, bx, by, 32, 32);
  }

  // ---------- 2. per-pixel pass: contact shadow near walls, arcade openings with stone rims ----------
  {
    const img = c.getImageData(0, 0, PW, PH), d = img.data;
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
      if (solid(cx, cy)) continue;
      const L = solid(cx - 1, cy), R = solid(cx + 1, cy), U = solid(cx, cy - 1), D = solid(cx, cy + 1);
      const UL = solid(cx - 1, cy - 1), UR = solid(cx + 1, cy - 1), DL = solid(cx - 1, cy + 1), DR = solid(cx + 1, cy + 1);
      if (!(L || R || U || D || UL || UR || DL || DR)) continue;
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        let q = 99;
        if (L) q = Math.min(q, x); if (R) q = Math.min(q, 15 - x);
        if (U) q = Math.min(q, y); if (D) q = Math.min(q, (15 - y) * 1.6);
        if (UL) q = Math.min(q, Math.hypot(x, y)); if (UR) q = Math.min(q, Math.hypot(15 - x, y));
        if (DL) q = Math.min(q, Math.hypot(x, 15 - y)); if (DR) q = Math.min(q, Math.hypot(15 - x, 15 - y));
        if (q >= 15) continue;
        const k = 0.42 + 0.58 * G.smooth(q / 15), i = ((cy * 16 + y) * PW + cx * 16 + x) * 4;
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
      }
    }
    const sdArch = (px, py, o) => {
      const rx = o.w / 2, cx = o.x + rx, ry = Math.min(rx, o.h * 0.45), yc = o.y + ry;
      const box = Math.max(Math.abs(px - cx) - rx, py - (o.y + o.h), yc - py);
      const ex = (px - cx) / rx, ey = (py - yc) / ry;
      const ell = (Math.sqrt(ex * ex + ey * ey) - 1) * Math.min(rx, ry);
      return Math.min(box, py <= yc ? ell : box);
    };
    const stones = ['#584445', '#483639', '#56423c', '#4f3c3e'].map(hex), mortar = hex('#2a1c26'), lit = hex('#735b52'), ink = hex('#080508');
    for (const o of lv.holes) {
      const rx = o.w / 2, cxo = o.x + rx, yc = o.y + Math.min(rx, o.h * 0.45);
      for (let py = Math.max(0, Math.floor(o.y - 9)); py < Math.min(PH, o.y + o.h + 9); py++) {
        for (let px = Math.max(0, Math.floor(o.x - 9)); px < Math.min(PW, o.x + o.w + 9); px++) {
          if (solid(px >> 4, py >> 4)) continue;
          const q = sdArch(px, py, o) + (G.noise(px * 0.2, py * 0.2, 9) - 0.5) * 2.2, i = (py * PW + px) * 4;
          if (q < 0) { d[i + 3] = 0; continue; }
          if (q >= 6.5) continue;
          let col;
          if (q < 1.4) col = ink;
          else {
            const v = Math.atan2(py - yc, px - cxo) * 4.2 + py / 11, seg = Math.floor(v);
            col = v - seg < 0.16 || q > 5.6 ? mortar : (q < 2.6 && py < yc + 6) ? lit : stones[Math.floor(hash(seg, 3, 5) * 4)];
          }
          d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
        }
      }
    }
    c.putImageData(img, 0, 0);
  }

  // ---------- 3. skylights: warm openings to the surface ----------
  {
    const seen = new Set();
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
      if (!lv.sky[cy * W + cx] || seen.has(cx + ',' + cy)) continue;
      let ex = cx; while (lv.sky[cy * W + ex]) ex++;
      let by = cy; while (lv.sky[(by + 1) * W + cx]) by++;
      for (let y = cy; y <= by; y++) for (let x = cx; x < ex; x++) seen.add(x + ',' + y);
      for (const ctx of [c, e]) {
        const g = ctx.createLinearGradient(0, cy * C, 0, (by + 1) * C);
        g.addColorStop(0, '#fff1c0'); g.addColorStop(0.5, '#f5ce5c'); g.addColorStop(1, ctx === e ? 'rgba(222,153,43,0.5)' : '#de992b');
        ctx.fillStyle = g; ctx.fillRect(cx * C, cy * C, (ex - cx) * C, (by + 1 - cy) * C);
      }
    }
  }

  // ---------- 4. architecture on the back wall: pillars, pipes, outflow rings ----------
  for (const p of lv.pillars) {
    c.save(); c.beginPath(); c.rect(p.x, p.y0, p.w, p.y1 - p.y0); c.clip();
    for (let y = p.y0; y < p.y1; y += 32) for (let x = p.x; x < p.x + p.w; x += 32) c.drawImage(ter, 96, 0, 32, 32, x, y, 32, 32);
    c.restore();
    c.fillStyle = '#140d13'; c.fillRect(p.x, p.y0, 1, p.y1 - p.y0); c.fillRect(p.x + p.w - 1, p.y0, 1, p.y1 - p.y0);
    c.fillStyle = 'rgba(115,91,82,0.55)'; c.fillRect(p.x + 1, p.y0, 1, p.y1 - p.y0);
    c.fillStyle = 'rgba(8,5,8,0.4)'; c.fillRect(p.x + p.w - 5, p.y0, 4, p.y1 - p.y0);
    for (let y = p.y0 + 56; y < p.y1 - 40; y += 96) { c.fillStyle = '#2a1c26'; c.fillRect(p.x - 1, y, p.w + 2, 4); c.fillStyle = '#69534b'; c.fillRect(p.x - 1, y, p.w + 2, 1); }
  }
  for (const [x0, x1, y] of lv.tilePipes) for (let x = x0; x <= x1; x++) if (!solid(x, y)) tile((x - x0) % 6 === 3 ? 37 : 36, x * C, y * C);
  for (const [x, y] of lv.rings) prop(4, 0, 48, 32, x * C, y * C - 32);

  // ---------- 5. lights and props: torches, vials, vats, crates ----------
  for (const [x, y] of lv.lamps) {
    prop(0, 0, 16, 32, x * C - 8, y * C - 13);
    lights.push({ x: x * C, y: y * C - 2, r: 150, c: [110, 235, 120], i: 1.15, flicker: 1.3 });
  }
  for (const k of lv.crystals) {
    prop(1, 1, 16, 16, k.x * C - 8, k.y * C - 16);
    lights.push({ x: k.x * C, y: k.y * C - 6, r: 70, c: [120, 240, 130], i: 0.6, pulse: hash(k.x, k.y, 3) * 6 });
  }
  for (const g of lv.grates) {
    prop(2, 0, 32, 32, g.x * C, g.y * C - 32);
    lights.push({ x: g.x * C + 16, y: g.y * C - 22, r: 130, c: [255, 170, 60], i: 1.1, flicker: 0.8 });
  }
  {
    // [x, floor y, half-width] in cells; the hall clears whole columns, generated levels near the floor only.
    const clear = [[lv.start.x, lv.start.y, 3]];
    for (const s of lv.waystones) clear.push([s.x, s.y, 3]);
    for (const d of lv.doors) clear.push([d.x + d.w / 2, d.y + d.h, d.w / 2 + 2.5]);
    for (const k of lv.chests) clear.push([k.x, k.y, 2]);
    for (const g of lv.grates) clear.push([g.x + 1, g.y, 2]);
    for (const k of lv.crystals) clear.push([k.x, k.y, 1.5]);
    for (const b of lv.tileClear || []) clear.push(b);
    for (const b of lv.busy) clear.push(b);
    const anyRow = lv.kind === 'hall';
    for (let cy = 1; cy < H - 1; cy++) for (let cx = 1; cx < W - 1; cx++) {
      if (lv.at(cx, cy) !== 0 || !solid(cx, cy + 1)) continue;
      if (clear.some(([x, y, r]) => Math.abs(cx + 0.5 - x) < r && (anyRow || Math.abs(cy + 1 - y) < 3))) continue;
      const r = hash(cx, cy, 17);
      if (r < 0.06) { prop(1, 0, 16, 16, cx * C, cy * C); if (r < 0.025 && lv.at(cx, cy - 1) === 0) prop(1, 0, 16, 16, cx * C + 1, cy * C - 14); }
      else if (r < 0.085) prop(1, 1, 16, 16, cx * C, cy * C);
    }
  }

  // ---------- 6. exit: a void doorway between two stone pillars ----------
  for (const d of lv.doors) {
    for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) tile(47, x * C, y * C);
    for (const px of [d.x - 1, d.x + d.w]) for (let y = d.y; y < d.y + d.h; y++) {
      if (y === d.y) tile(45, px * C, y * C);
      else if (y === d.y + d.h - 1) tile(46, px * C, y * C);
      else { c.drawImage(ter, 5 * 16, 5 * 16 + 8, 16, 8, px * C, y * C, 16, 8); c.drawImage(ter, 5 * 16, 5 * 16 + 8, 16, 8, px * C, y * C + 8, 16, 8); }
    }
    for (let x = d.x - 1; x <= d.x + d.w; x++) tile(x === d.x - 1 ? 32 : x === d.x + d.w ? 34 : 33, x * C, (d.y - 1) * C + 4);
    const cx = (d.x + d.w / 2) * C, cy = (d.y + d.h * 0.6) * C;
    const g = e.createRadialGradient(cx, cy, 2, cx, cy, d.h * C * 0.55);
    g.addColorStop(0, 'rgba(180,255,170,0.95)'); g.addColorStop(0.45, 'rgba(90,200,100,0.55)'); g.addColorStop(1, 'rgba(40,110,60,0)');
    e.fillStyle = g; e.fillRect(d.x * C, d.y * C, d.w * C, d.h * C);
    lights.push({ x: cx, y: cy, r: 170, c: [110, 240, 140], i: 1.25 });
  }
  for (const s of lv.waystones) {
    const px = Math.round(s.x * C), py = s.y * C;
    c.fillStyle = '#2a1c26'; c.fillRect(px - 13, py - 8, 26, 8);
    c.fillStyle = '#483639'; c.fillRect(px - 12, py - 4, 24, 4); c.fillRect(px - 10, py - 7, 20, 3);
    c.fillStyle = '#735b52'; c.fillRect(px - 12, py - 4, 24, 1); c.fillRect(px - 10, py - 7, 20, 1);
  }

  // ---------- 7. liquid: amber sludge, surface row on top ----------
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (lv.at(cx, cy) !== 4) continue;
    tile(lv.at(cx, cy - 1) === 4 ? 44 : 40 + (cx % 4), cx * C, cy * C);
    if (lv.at(cx, cy - 1) !== 4 && cx % 3 === 0) lights.push({ x: cx * C + 8, y: cy * C + 4, r: 95, c: [255, 160, 50], i: 0.7, pulse: cx * 0.7 });
  }

  // ---------- 8. terrain: quarter-tile autotile from the 4x4 blob block ----------
  // Each 8x8 quarter looks at its two edge neighbours and the corner between them.
  const Q = [
    // [qx, qy, dx, dy, outer, edge (vertical side open), side (horizontal side open), inner]
    [0, 0, -1, -1, 0, 1, 8, 24], [1, 0, 1, -1, 3, 2, 11, 25],
    [0, 1, -1, 1, 16, 17, 8, 26], [1, 1, 1, 1, 19, 18, 11, 27],
  ];
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (!solid(cx, cy)) continue;
    for (const [qx, qy, dx, dy, outer, edge, side, inner] of Q) {
      const v = solid(cx, cy + dy), h = solid(cx + dx, cy), dg = solid(cx + dx, cy + dy);
      const id = !v && !h ? outer : !v ? edge : !h ? side : !dg ? inner : 9;
      c.drawImage(ter, (id % 8) * 16 + qx * 8, (id >> 3) * 16 + qy * 8, 8, 8, cx * C + qx * 8, cy * C + qy * 8, 8, 8);
    }
  }

  // ---------- 9. ceiling dressing: hanging rock fringes and cobwebs ----------
  // Only the fringe parts of the overhang sprites are used; their solid tops would read as holes.
  for (let cy = 1; cy < H; cy++) {
    let cx = 0;
    while (cx < W) {
      const open = x => lv.at(x, cy) !== 1 && solid(x, cy - 1) && !lv.sky[cy * W + x] && !lv.sky[(cy - 1) * W + x] && lv.at(x, cy) !== 3;
      if (!open(cx)) { cx++; continue; }
      let ex = cx; while (ex < W && open(ex)) ex++;
      for (let x = cx + 1; x < ex - 2;) {
        const r = hash(x, cy, 23);
        if (r < 0.3) { prop(7, 2, 32, 16, x * C, cy * C - 3, r < 0.15); x += 3; }
        else if (r < 0.62) { prop(4, 3, 32, 16, x * C, cy * C - 2, r < 0.46); x += 3; }
        else x += 2;
      }
      cx = ex;
    }
  }
  for (let cy = 1; cy < H - 2; cy++) for (let cx = 1; cx < W - 1; cx++) {
    if (lv.at(cx, cy) !== 0 || !solid(cx, cy - 1) || lv.sky[cy * W + cx]) continue;
    if (solid(cx - 1, cy) && lv.at(cx + 1, cy) === 0 && lv.at(cx + 2, cy) === 0) prop(0, 2, 64, 32, cx * C, cy * C);
    else if (solid(cx + 1, cy) && lv.at(cx - 1, cy) === 0 && lv.at(cx - 2, cy) === 0) prop(0, 2, 64, 32, (cx + 1) * C - 64, cy * C, true);
  }

  // ---------- 10. jump-through trusses and ladders ----------
  for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) {
    if (lv.at(cx, cy) === 2) tile(cx % 2 ? 39 : 38, cx * C, cy * C - 2);
    if (lv.at(cx, cy) === 3) {
      const x0 = cx * C, y0 = cy * C;
      for (const rx of [3, 11]) { c.fillStyle = '#2a1c26'; c.fillRect(x0 + rx - 1, y0, 4, 16); c.fillStyle = '#6c4933'; c.fillRect(x0 + rx, y0, 2, 16); c.fillStyle = '#8d6b53'; c.fillRect(x0 + rx, y0, 1, 16); }
      for (let k = 0; k < 4; k++) { const y = y0 + k * 4 + 1; c.fillStyle = '#2a1c26'; c.fillRect(x0 + 5, y + 2, 6, 1); c.fillStyle = '#6c4933'; c.fillRect(x0 + 5, y, 6, 2); c.fillStyle = '#8d6b53'; c.fillRect(x0 + 5, y, 6, 1); }
    }
  }

  // ---------- 11. emissive: the tileset's flame greens and bright ambers glow through the dark ----------
  {
    const glow = { '#f5ce5c': 0.85, '#edd590': 1, '#f2c13a': 0.85, '#e1ae4c': 0.6, '#de992b': 0.4, '#b98833': 0.3,
      '#63a05c': 0.8, '#67cd5b': 1, '#93dd70': 1, '#b5ec80': 1, '#398642': 0.5, '#3e6542': 0.3, '#2f5933': 0.3 };
    const key = {}; for (const k in glow) { const [r, g, b] = hex(k); key[(r << 16) | (g << 8) | b] = glow[k]; }
    const src = c.getImageData(0, 0, PW, PH).data, dst = e.getImageData(0, 0, PW, PH), dd = dst.data;
    for (let i = 0; i < src.length; i += 4) {
      if (src[i + 3] === 0) continue;
      const a = key[(src[i] << 16) | (src[i + 1] << 8) | src[i + 2]];
      if (!a || dd[i + 3] > a * 255) continue;
      dd[i] = src[i]; dd[i + 1] = src[i + 1]; dd[i + 2] = src[i + 2]; dd[i + 3] = a * 255;
    }
    e.putImageData(dst, 0, 0);
  }

  return { color: out.c, emissive: em.c, lights, shafts: base.shafts, mist: base.mist, luts: base.luts, tiles: true };
};
