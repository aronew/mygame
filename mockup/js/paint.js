'use strict';
// A luma + material canvas. Art is drawn as brightness per pixel plus a material id; toCanvases()
// colours it through the biome ramps with ordered dithering, which keeps every layer on palette.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

G.Paint = class {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.L = new Float32Array(w * h);
    this.M = new Uint8Array(w * h);
    this.E = new Uint8Array(w * h);   // 1 = emissive (not darkened by lighting)
  }
  in(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  px(x, y, l, m, e = 0) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    this.L[i] = l < 0 ? 0 : l > 1 ? 1 : l; this.M[i] = m; this.E[i] = e;
  }
  mat(x, y) { x = Math.floor(x); y = Math.floor(y); return this.in(x, y) ? this.M[y * this.w + x] : 0; }
  lum(x, y) { x = Math.floor(x); y = Math.floor(y); return this.in(x, y) ? this.L[y * this.w + x] : 0; }
  shade(x, y, dl) {
    x = Math.floor(x); y = Math.floor(y);
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    if (this.M[i]) this.L[i] = G.clamp(this.L[i] + dl, 0, 1);
  }
  scale(x, y, k) {
    x = Math.floor(x); y = Math.floor(y);
    if (!this.in(x, y)) return;
    const i = y * this.w + x;
    if (this.M[i]) this.L[i] = G.clamp(this.L[i] * k, 0, 1);
  }
  clear(x, y) { x = Math.floor(x); y = Math.floor(y); if (this.in(x, y)) { const i = y * this.w + x; this.M[i] = 0; this.E[i] = 0; } }
  rect(x, y, w, h, l, m, e = 0) {
    for (let yy = Math.floor(y); yy < y + h; yy++) for (let xx = Math.floor(x); xx < x + w; xx++) this.px(xx, yy, l, m, e);
  }
  // f(x, y, u, v) returns luma, or null to skip the pixel.
  fill(x, y, w, h, m, f, e = 0) {
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const l = f(x + xx, y + yy, xx / Math.max(1, w - 1), yy / Math.max(1, h - 1));
      if (l != null) this.px(x + xx, y + yy, l, m, e);
    }
  }
  line(x0, y0, x1, y1, l, m, e = 0, w = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (w === 1) this.px(x, y, typeof l === 'function' ? l(i / n) : l, m, e);
      else this.rect(x - (w >> 1), y - (w >> 1), w, w, typeof l === 'function' ? l(i / n) : l, m, e);
    }
  }
  disc(cx, cy, r, l, m, e = 0) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r * r) this.px(x, y, typeof l === 'function' ? l(dx / r, dy / r) : l, m, e);
    }
  }
  // Scanline polygon fill; l may be a function of (x, y).
  poly(pts, l, m, e = 0) {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const xs = [], sy = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2)
        for (let x = Math.round(xs[i]); x < Math.round(xs[i + 1]); x++) this.px(x, y, typeof l === 'function' ? l(x, y) : l, m, e);
    }
  }
  // Colour through the ramps. levels: luma bands per material; dither: 0..1 strength of the Bayer pattern.
  toCanvases(luts, levels = 9, dither = 0.75) {
    const { w, h } = this, col = G.canvas(w, h), emi = G.canvas(w, h);
    const ci = col.ctx.createImageData(w, h), ei = emi.ctx.createImageData(w, h);
    const cd = ci.data, ed = ei.data, L = this.L, M = this.M, E = this.E, steps = levels - 1;
    let anyE = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, m = M[i];
      if (!m) continue;
      const b = (BAYER[((y & 3) << 2) | (x & 3)] / 16 - 0.47) * dither;
      let q = Math.round(L[i] * steps + b) / steps;
      q = q < 0 ? 0 : q > 1 ? 1 : q;
      const lut = luts[m], k = ((q * 255) | 0) * 3, o = i * 4;
      cd[o] = lut[k]; cd[o + 1] = lut[k + 1]; cd[o + 2] = lut[k + 2]; cd[o + 3] = 255;
      if (E[i]) { ed[o] = lut[k]; ed[o + 1] = lut[k + 1]; ed[o + 2] = lut[k + 2]; ed[o + 3] = 255; anyE = true; }
    }
    col.ctx.putImageData(ci, 0, 0);
    emi.ctx.putImageData(ei, 0, 0);
    return { color: col.c, emissive: anyE ? emi.c : null };
  }
};
