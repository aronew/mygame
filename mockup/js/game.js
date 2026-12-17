'use strict';
// Game state, the fixed-step loop body, camera and level triggers.
G.game = {
  init(keepTime) {
    const lv = G.lv;
    this.hero = new G.Hero(lv.start.x, lv.start.y);
    this.mobs = lv.mobs.map(([k, x, y], i) => new G.Mob(k, x + 0.5, y, i));
    this.shots = [];
    this.lanterns = lv.lanterns.map((l, i) => ({ ax: l.x * G.CELL, ay: l.y * G.CELL, len: l.len * G.CELL, ph: i * 1.7, lx: 0, ly: 0, v: 0, a: 0 }));
    this.waystones = lv.waystones.map(w => ({ x: w.x, y: w.y, lit: false }));
    this.chests = lv.chests.map(k => ({ x: k.x, y: k.y, kind: k.kind, open: false, t: 0, hit: 0 }));
    this.visited = new Set(); this.mapOpen = false;
    this.respawnAt = { x: lv.start.x, y: lv.start.y };
    this.cam = { x: 0, y: 0, px: 0, py: 0, look: 0 };
    this.snapCam();
    this.time = 0; this.done = false; this.paused = false; this.hintT = 8; this.moved = 0;
    this.seenAreas = new Set(); this.banner = null;
    G.fx.reset();
  },
  areaOf(b) { return G.lv.areaOf(b, G.look); },
  get litWay() { return this.waystones.some(w => w.lit); },
  snapCam() {
    const h = this.hero.b, c = this.cam;
    c.x = c.px = this.camTarget().x; c.y = c.py = this.camTarget().y;
  },
  // Camera: the view is clamped to the zone the hero is in (the hall's hand-set zones, or each
  // generated room's open area), so rooms stay framed.
  camTarget() {
    const h = this.hero.b, c = this.cam, C = G.CELL, lv = G.lv, W = G.W, H = G.H;
    let x = h.x * C + c.look - W / 2, y = h.y * C - H * 0.64;
    const z = lv.zoneAt(h.x, h.y);
    if (z) {
      const zx0 = z.x0 * C, zx1 = z.x1 * C, zy0 = z.y0 * C, zy1 = z.y1 * C;
      x = zx1 - zx0 <= W ? (zx0 + zx1) / 2 - W / 2 : G.clamp(x, zx0, zx1 - W);
      y = zy1 - zy0 <= H ? (zy0 + zy1) / 2 - H / 2 : G.clamp(y, zy0, zy1 - H);
    }
    return { x: G.clamp(x, 0, lv.pw - W), y: G.clamp(y, 0, lv.ph - H) };
  },
  step(dt) {
    if (this.paused || this.done || this.mapOpen) return;
    G.t += dt; this.time += dt;
    const h = this.hero;
    h.update(dt);
    for (const m of this.mobs) m.update(dt, h);
    G.updateShots(dt, h);
    G.fx.update(dt);
    for (const l of this.lanterns) {
      l.v += -Math.sin(l.a) * 0.0035 + Math.sin(G.t * 0.8 + l.ph) * 0.0004; l.v *= 0.995; l.a += l.v;
      const hb = h.b;
      if (Math.abs(hb.x * G.CELL - (l.ax + Math.sin(l.a) * l.len)) < 10 && Math.abs((hb.y - 1) * G.CELL - (l.ay + l.len)) < 18) l.v += hb.dx * 0.004;
      l.lx = l.ax + Math.sin(l.a) * l.len; l.ly = l.ay + Math.cos(l.a) * l.len;
    }
    // Camera: lead in the facing direction, faster vertical follow when falling.
    const c = this.cam;
    c.px = c.x; c.py = c.y;
    c.look = G.lerp(c.look, h.face * G.W * 0.06, 0.03);
    const t = this.camTarget();
    c.x += (t.x - c.x) * 0.11;
    c.y += (t.y - c.y) * (h.b.dy > 0.2 ? 0.22 : 0.08);
    // Triggers.
    const hb = h.b;
    for (const ws of this.waystones) if (!ws.lit && Math.abs(hb.x - ws.x) < 1.6 && Math.abs(hb.y - ws.y) < 2) {
      ws.lit = true; this.respawnAt = { x: ws.x, y: ws.y }; h.flasks = h.maxFlasks;
      G.audio.play('way'); G.fx.glowBurst(ws.x * G.CELL, (ws.y - 1.4) * G.CELL, 30, [255, 170, 80]);
      this.banner = { text: 'Waystone lit', sub: 'flasks refilled, you will rise here', t: 0 };
    }
    for (const k of this.chests) {
      if (k.open) { k.t += dt; continue; }
      k.hit = Math.max(0, k.hit - dt);
      if (k.kind === 'fountain' && Math.abs(hb.x - k.x) < 1.4 && Math.abs(hb.y - k.y) < 2) this.openChest(k);
    }
    for (const d of G.lv.doors) if (hb.x > d.x + 0.4 && hb.x < d.x + d.w - 0.4 && hb.y > d.y && hb.y <= d.y + d.h + 0.01 && h.state !== 'dead') {
      this.done = true; G.audio.play('door');
    }
    if (G.lv.roomAt) { const r = G.lv.roomAt(hb.x, hb.y); if (r) this.visited.add(r.uid); }
    const ar = this.areaOf(hb);
    if (ar && !this.seenAreas.has(ar[0])) { this.seenAreas.add(ar[0]); this.banner = { text: ar[0], sub: ar[1], t: 0 }; }
    if (this.banner) this.banner.t += dt;
    this.moved += Math.abs(hb.x - hb.px);
    if (this.moved > 14) this.hintT = Math.max(0, this.hintT - dt);
  },
  // A chest opens when struck (fountains on touch): a flask back, some life, a burst of light.
  openChest(k) {
    const h = this.hero, C = G.CELL;
    k.open = true; k.t = 0;
    if (k.kind === 'fountain') { h.flasks = h.maxFlasks; h.hp = h.maxHp; this.banner = { text: 'Fountain', sub: 'life and flasks restored', t: 0 }; }
    else if (k.kind === 'cursed') { h.flasks = h.maxFlasks; this.banner = { text: 'Cursed chest', sub: 'flasks refilled (the curse is not in yet)', t: 0 }; }
    else { h.flasks = Math.min(h.maxFlasks, h.flasks + 1); h.hp = Math.min(h.maxHp, h.hp + 25); this.banner = { text: 'Chest', sub: 'a flask and some life', t: 0 }; }
    G.audio.play('way'); G.fx.glowBurst(k.x * C, (k.y - 0.6) * C, 34, k.kind === 'cursed' ? [200, 110, 255] : [255, 200, 90]); G.fx.shake(0.15);
  },
  respawn() {
    const h = this.hero, kills = h.kills, hits = h.hitsTaken;
    h.spawn(this.respawnAt.x, this.respawnAt.y); h.kills = kills; h.hitsTaken = hits;
    for (const m of this.mobs) { m.aggro = false; m.skill = null; m.seenT = 0; }
    this.shots.length = 0;
    this.snapCam();
  },
};
