'use strict';
// Grid collision in cell units. A body's (x, y) is its feet centre; w, h its box.
G.Body = class {
  constructor(x, y, w, h) {
    Object.assign(this, { x, y, w, h, px: x, py: y, dx: 0, dy: 0, bx: 0, by: 0, hitWall: 0, hitCeil: false, dropRow: -1 });
  }
};
G.overlapSolid = (lv, x0, y0, x1, y1) => {
  const cx0 = Math.floor(x0), cx1 = Math.floor(x1 - 1e-6), cy0 = Math.floor(y0), cy1 = Math.floor(y1 - 1e-6);
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) if (lv.at(cx, cy) === 1) return true;
  return false;
};
// A one-way surface at row k: a one-way cell, or the top cell of a ladder.
G.platformRow = (lv, x0, x1, k) => {
  for (let cx = Math.floor(x0); cx <= Math.floor(x1 - 1e-6); cx++) {
    const v = lv.at(cx, k);
    if (v === 2 || (v === 3 && lv.at(cx, k - 1) !== 3)) return true;
  }
  return false;
};
G.moveX = (b, lv, d) => {
  b.hitWall = 0;
  const n = Math.ceil(Math.abs(d) / 0.2), s = n ? d / n : 0;
  for (let i = 0; i < n; i++) {
    const nx = b.x + s;
    if (G.overlapSolid(lv, nx - b.w / 2, b.y - b.h + 0.01, nx + b.w / 2, b.y - 0.01)) {
      b.hitWall = Math.sign(s);
      b.x = s > 0 ? Math.floor(nx + b.w / 2) - b.w / 2 - 0.001 : Math.floor(nx - b.w / 2) + 1 + b.w / 2 + 0.001;
      return false;
    }
    b.x = nx;
  }
  return true;
};
// Returns true on landing. opt.noOneWay ignores platforms (ladders, ground pound).
G.moveY = (b, lv, d, noOneWay) => {
  b.hitCeil = false;
  const n = Math.ceil(Math.abs(d) / 0.2), s = n ? d / n : 0;
  const x0 = b.x - b.w / 2 + 0.01, x1 = b.x + b.w / 2 - 0.01;
  for (let i = 0; i < n; i++) {
    const ny = b.y + s;
    if (s > 0) {
      if (G.overlapSolid(lv, x0, ny - b.h, x1, ny)) { b.y = Math.floor(ny); return true; }
      const k = Math.floor(ny);
      if (!noOneWay && b.y <= k + 1e-4 && ny > k + 1e-6 && k > b.dropRow && G.platformRow(lv, x0, x1, k)) { b.y = k; return true; }
      b.y = ny;
    } else {
      if (G.overlapSolid(lv, x0, ny - b.h, x1, ny - 0.01)) { b.y = Math.floor(ny - b.h) + 1 + b.h + 1e-4; b.hitCeil = true; return false; }
      b.y = ny;
    }
  }
  if (b.dropRow >= 0 && b.y > b.dropRow + 1.2) b.dropRow = -1;
  return false;
};
G.grounded = (b, lv, noOneWay) => {
  const x0 = b.x - b.w / 2 + 0.01, x1 = b.x + b.w / 2 - 0.01;
  if (G.overlapSolid(lv, x0, b.y + 0.001, x1, b.y + 0.06)) return true;
  const k = Math.round(b.y);
  return !noOneWay && Math.abs(b.y - k) < 0.003 && k > b.dropRow && G.platformRow(lv, x0, x1, k);
};
G.onOneWay = (b, lv) => {
  const x0 = b.x - b.w / 2 + 0.01, x1 = b.x + b.w / 2 - 0.01, k = Math.round(b.y);
  return Math.abs(b.y - k) < 0.003 && !G.overlapSolid(lv, x0, b.y + 0.001, x1, b.y + 0.06) && G.platformRow(lv, x0, x1, k);
};
G.boxes = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 && a.x + a.w / 2 > b.x - b.w / 2 && a.y - a.h < b.y && a.y > b.y - b.h;
// Line of sight through solid cells (cell units).
G.sight = (lv, x0, y0, x1, y1) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3);
  for (let i = 1; i < n; i++) { const t = i / n; if (lv.at(Math.floor(x0 + (x1 - x0) * t), Math.floor(y0 + (y1 - y0) * t)) === 1) return false; }
  return true;
};
