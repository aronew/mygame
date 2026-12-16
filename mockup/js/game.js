'use strict';
// Game state, the fixed-step loop body, camera and level triggers.
G.game = {
  init(keepTime) {
    const lv = G.lv;
    this.hero = new G.Hero(lv.start.x, lv.start.y);
    this.mobs = lv.mobs.map(([k, x, y], i) => new G.Mob(k, x + 0.5, y, i));
    this.shots = [];
    this.lanterns = lv.lanterns.map((l, i) => ({ ax: l.x * G.CELL, ay: l.y * G.CELL, len: l.len * G.CELL, ph: i * 1.7, lx: 0, ly: 0, v: 0, a: 0 }));
    this.waystone = { x: lv.waystone.x, y: lv.waystone.y, lit: false };
    this.respawnAt = { x: lv.start.x, y: lv.start.y };
    this.cam = { x: 0, y: 0, px: 0, py: 0, look: 0 };
    this.snapCam();
    this.time = 0; this.done = false; this.paused = false; this.hintT = 8; this.moved = 0;
    this.seenAreas = new Set(); this.banner = null;
    G.fx.reset();
  },
  areaOf(b) {
    if (G.look === 'tiles') {
      if (b.y >= 35) return ['Amber Sump', 'where the rot pools'];
      if (b.x >= 48) return ['The Outflow', 'mind the archers'];
      return ['Rot Cistern', 'tileset preview'];
    }
    if (b.y >= 35) return ['Brine Cistern', 'where the salt is boiled'];
    if (b.x >= 48) return ['The Arcade', 'mind the archers'];
    return ['Salt Cellars', 'test level'];
  },
  snapCam() {
    const h = this.hero.b, c = this.cam;
    c.x = c.px = this.camTarget().x; c.y = c.py = this.camTarget().y;
  },
  // Camera zones (cells): the view is clamped to the zone the hero is in, so rooms stay framed.
  zones: [
    { x0: 0, y0: 2, x1: 34, y1: 26 }, { x0: 33, y0: 9, x1: 49, y1: 26 }, { x0: 86, y0: 0, x1: 96, y1: 47 },
    { x0: 47, y0: 0, x1: 95, y1: 32 }, { x0: 55, y0: 33, x1: 111, y1: 48 },
  ],
  camTarget() {
    const h = this.hero.b, c = this.cam, C = G.CELL, lv = G.lv, W = G.W, H = G.H;
    let x = h.x * C + c.look - W / 2, y = h.y * C - H * 0.64;
    const z = this.zones.find(z => h.x >= z.x0 && h.x < z.x1 && h.y > z.y0 && h.y <= z.y1);
    if (z) {
      const zx0 = z.x0 * C, zx1 = z.x1 * C, zy0 = z.y0 * C, zy1 = z.y1 * C;
      x = zx1 - zx0 <= W ? (zx0 + zx1) / 2 - W / 2 : G.clamp(x, zx0, zx1 - W);
      y = zy1 - zy0 <= H ? (zy0 + zy1) / 2 - H / 2 : G.clamp(y, zy0, zy1 - H);
    }
    return { x: G.clamp(x, 0, lv.pw - W), y: G.clamp(y, 0, lv.ph - H) };
  },
  step(dt) {
    if (this.paused || this.done) return;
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
    const hb = h.b, ws = this.waystone;
    if (!ws.lit && Math.abs(hb.x - ws.x) < 1.6 && Math.abs(hb.y - ws.y) < 2) {
      ws.lit = true; this.respawnAt = { x: ws.x, y: ws.y }; h.flasks = h.maxFlasks;
      G.audio.play('way'); G.fx.glowBurst(ws.x * G.CELL, (ws.y - 1.4) * G.CELL, 30, [255, 170, 80]);
      this.banner = { text: 'Waystone lit', sub: 'flasks refilled, you will rise here', t: 0 };
    }
    const d = G.lv.door;
    if (hb.x > d.x + 0.8 && hb.x < d.x + d.w - 0.8 && hb.y > d.y && hb.y <= d.y + d.h + 0.01 && h.state !== 'dead') {
      this.done = true; G.audio.play('door');
    }
    const [area, sub] = this.areaOf(hb);
    if (!this.seenAreas.has(area)) { this.seenAreas.add(area); this.banner = { text: area, sub, t: 0 }; }
    if (this.banner) this.banner.t += dt;
    this.moved += Math.abs(hb.x - hb.px);
    if (this.moved > 14) this.hintT = Math.max(0, this.hintT - dt);
  },
  respawn() {
    const h = this.hero, kills = h.kills, hits = h.hitsTaken;
    h.spawn(this.respawnAt.x, this.respawnAt.y); h.kills = kills; h.hitsTaken = hits;
    for (const m of this.mobs) { m.aggro = false; m.skill = null; m.seenT = 0; }
    this.shots.length = 0;
    this.snapCam();
  },
};
