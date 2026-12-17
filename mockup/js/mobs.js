'use strict';
// Enemies run the kit's shared brain: end-to-end patrol, a detection band with line of sight,
// slow turns (the backstab window), fixed-order skill checks, a 0.32 s "!" before every hit,
// the hit area captured at wind-up start, breach on damage taken during a wind-up, pack stagger.
G.MOBS = {
  dummy: { w: 0.9, h: 1.7, hp: 1e9, dummy: true, skills: [] },
  ghoul: {
    w: 0.95, h: 1.45, hp: 110, walk: 2.6, chase: 4.4, turn: 0.28, kb: 1, breach: 1,
    skills: [{ id: 'claw', kind: 'melee', charge: 0.6, cd: 1.05, lock: 0.35, reach: 1.75, hgt: 1.4, dmg: 15 }],
  },
  archer: {
    w: 0.7, h: 1.65, hp: 75, walk: 2.2, chase: 2.2, turn: 0.35, kb: 1, breach: 1, ranged: true, keep: 3.5, band: 4,
    skills: [{ id: 'shot', kind: 'arrow', charge: 0.75, cd: 1.4, lock: 0.25, range: 14, dmg: 12, speed: 13.5 }],
  },
  brute: {
    w: 1.5, h: 2.25, hp: 420, walk: 1.8, chase: 3, turn: 0.8, kb: 0.25, breach: 0.55, elite: true,
    skills: [
      { id: 'rush', kind: 'rush', charge: 0.5, cd: 4.5, lock: 0.6, minDist: 4.5, range: 9, dmg: 22, speed: 13, dist: 7 },
      { id: 'slam', kind: 'slam', charge: 0.9, cd: 1.6, lock: 0.65, reach: 3.1, hgt: 2.4, dmg: 30 },
    ],
  },
};
const MFX = Math.sqrt(0.3), MFY = Math.sqrt(0.9), MBX = Math.sqrt(0.82), MBY = Math.sqrt(0.94);

G.Mob = class {
  constructor(kind, x, y, id) {
    const d = G.MOBS[kind];
    Object.assign(this, {
      kind, def: d, id, dummy: !!d.dummy, b: new G.Body(x, y, d.w, d.h), hp: d.hp, maxHp: d.hp, face: id % 2 ? 1 : -1,
      turnT: 0, pendingFace: 1, skill: null, cool: {}, gcd: 0, micro: 0, breach: 0, stun: 0, lockT: 0, aggro: false, freeze: 0, flinch: 0, ccHeat: 0, ccAt: 0,
      seenT: 0, lastSeen: -9, flash: 0, dead: false, deadT: 0, sqx: 1, sqy: 1, vsx: 0, vsy: 0, contactT: 0, hpShow: 0, hpLag: d.hp,
      popT: 0, lean: 0, tellT: -1, dps: [], phase: G.hash(id, 1, 2) * 6,
    });
  }
  update(dt, hero) {
    const b = this.b, lv = G.lv, d = this.def;
    b.px = b.x; b.py = b.y;
    // Local hit freeze: the enemy struck holds still for a few frames (its timers wait too).
    if (this.freeze > 0) { this.freeze -= dt; return; }
    for (const k of ['flash', 'micro', 'flinch', 'stun', 'lockT', 'gcd', 'contactT', 'hpShow', 'popT']) this[k] = Math.max(0, this[k] - dt);
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    this.hpLag = G.approach(this.hpLag, this.hp, this.maxHp * dt * 0.8);
    this.vsx += (1 - this.sqx) * 0.3; this.vsy += (1 - this.sqy) * 0.3; this.vsx *= 0.7; this.vsy *= 0.7; this.sqx += this.vsx; this.sqy += this.vsy;
    if (this.tellT >= 0) this.tellT += dt;

    // physics
    const ground = G.grounded(b, lv);
    G.moveX(b, lv, b.dx + b.bx);
    b.dx *= MFX; b.bx *= MBX;
    if (!ground) b.dy += (19.5 / 60) * (1 - MFY);
    if (G.moveY(b, lv, b.dy + b.by)) b.dy = 0;
    b.dy *= MFY; b.by *= MBY;
    if (this.dead) { this.deadT += dt; return; }
    if (!this.skill) this.breach = Math.max(0, this.breach - 20 * dt);
    if (this.dummy) { const now = G.t; this.dps = this.dps.filter(e => now - e[0] < 3); return; }

    // contact: a push, never damage
    if (hero.state !== 'dodge' && hero.state !== 'dead' && this.contactT <= 0 && G.boxes(b, hero.b)) {
      hero.b.bx = (Math.sign(hero.b.x - b.x) || 1) * 0.12; this.contactT = 0.3;
    }
    if (this.stun > 0) { this.skill = null; this.lean = 0; return; }

    // perception
    const hb = hero.b, dxh = hb.x - b.x, alive = hero.state !== 'dead';
    const ahead = (Math.sign(dxh) || this.face) === this.face;
    const range = (ahead ? 15 : 7) * G.tune.enemyAggro, band = d.band || 2;
    const rowD = Math.floor(hb.y - 0.01) - Math.floor(b.y - 0.01);
    const sees = alive && Math.abs(dxh) <= range && rowD >= -band && rowD <= (d.ranged ? band : 1)
      && G.sight(lv, b.x, b.y - b.h * 0.8, hb.x, hb.y - hb.h * 0.7);
    if (sees) {
      this.seenT += dt; this.lastSeen = G.t;
      if (!this.aggro && this.seenT >= 0.33) { this.aggro = true; this.popT = 0.5; }
    } else {
      this.seenT = Math.max(0, this.seenT - dt);
      if (this.aggro && G.t - this.lastSeen > 3.3) this.aggro = false;
    }
    if (!alive) this.aggro = false;

    if (this.skill) { this.updateSkill(dt, hero, ground); return; }
    this.lean = G.lerp(this.lean, 0, 0.2);
    if (this.lockT > 0 || this.flinch > 0) return;
    if (this.turnT > 0) { this.turnT -= dt; if (this.turnT <= 0) this.face = this.pendingFace; return; }

    if (this.aggro) {
      const want = Math.sign(dxh) || this.face;
      if (want !== this.face && Math.abs(dxh) > 0.4) { this.turnT = d.turn; this.pendingFace = want; return; }
      if (ground && this.gcd <= 0 && this.micro <= 0) {
        for (const s of d.skills) if (!this.cool[s.id] && this.inArea(s, hero)) { this.startSkill(s, hero); return; }
      }
      if (d.ranged) { if (Math.abs(dxh) < d.keep) this.walk(-want, d.walk); }
      else if (Math.abs(dxh) > 1.1) this.walk(want, d.chase);
    } else if (!this.walk(this.face, d.walk)) { this.turnT = d.turn; this.pendingFace = -this.face; }
  }
  walk(dir, speed) {
    const b = this.b, lv = G.lv, ax = b.x + dir * (b.w / 2 + 0.2);
    const floorAhead = lv.standable(Math.floor(ax), Math.floor(b.y + 0.05));
    const wall = lv.at(Math.floor(ax), Math.floor(b.y - 0.4)) === 1;
    if (!floorAhead || wall) return false;
    const gait = 0.7 + 0.3 * Math.abs(Math.sin(G.t * Math.PI / 0.53 + this.phase));
    b.dx += G.acc60(speed, 0.3) * dir * gait;
    return true;
  }
  meleeBox(s) {
    const b = this.b, f = this.face;
    const x0 = f > 0 ? b.x - 0.2 : b.x - s.reach, x1 = f > 0 ? b.x + s.reach : b.x + 0.2;
    return { x: (x0 + x1) / 2, w: x1 - x0, y: b.y, h: s.hgt };
  }
  inArea(s, hero) {
    const b = this.b, hb = hero.b, dx = hb.x - b.x, rowD = Math.abs(Math.floor(hb.y - 0.01) - Math.floor(b.y - 0.01));
    if (Math.sign(dx) !== this.face && Math.abs(dx) > 0.3) return false;
    if (s.kind === 'melee' || s.kind === 'slam') return G.boxes(this.meleeBox(s), hb);
    if (s.kind === 'arrow') return Math.abs(dx) <= s.range && rowD <= 4 && Math.abs(dx) > 1.5 && G.sight(G.lv, b.x, b.y - b.h * 0.7, hb.x, hb.y - hb.h * 0.6);
    if (s.kind === 'rush') return Math.abs(dx) >= s.minDist && Math.abs(dx) <= s.range && rowD <= 1;
    return false;
  }
  startSkill(s, hero) {
    this.skill = { s, t: 0, told: false, area: s.kind === 'melee' || s.kind === 'slam' ? this.meleeBox(s) : null, aim: null, phase: null, hit: false, rt: 0, x0: this.b.x };
    for (const m of G.game.mobs) if (m !== this && m.kind === this.kind && !m.dead && Math.abs(m.b.x - this.b.x) < 25)
      m.cool[s.id] = Math.max(m.cool[s.id] || 0, (s.charge + s.cd) * 0.6);
  }
  updateSkill(dt, hero, ground) {
    const k = this.skill, s = k.s, b = this.b;
    if (k.phase === 'rush') {
      k.rt += dt;
      b.dx += G.acc60(s.speed, 0.3) * this.face;
      if (!k.hit && hero.state !== 'dodge' && G.boxes(b, hero.b)) { k.hit = hero.hurt(s.dmg, b.x, 1.6) || k.hit; if (k.hit) G.fx.shake(0.3); }
      if (k.rt % 0.06 < dt) G.fx.dust(b.x * G.CELL, b.y * G.CELL, 2, 0.8);
      const ax = b.x + this.face * (b.w / 2 + 0.25), lv = G.lv;
      const blocked = !lv.standable(Math.floor(ax), Math.floor(b.y + 0.05)) || lv.at(Math.floor(ax), Math.floor(b.y - 0.4)) === 1;
      if (blocked || Math.abs(b.x - k.x0) > s.dist || k.rt > 0.7) { b.dx *= 0.3; this.endSkill(s); if (blocked) G.fx.shake(0.15); }
      return;
    }
    k.t += dt;
    if (!ground) { this.endSkill(s); return; }
    const rel = s.charge - k.t;
    this.lean = rel > 0.17 ? -Math.min(1, k.t / Math.max(0.1, s.charge - 0.17)) : G.lerp(this.lean, 1.3, 0.5);
    if (s.kind === 'arrow' && !k.told) k.aim = { x: hero.b.x, y: hero.b.y - hero.b.h * 0.55 };
    if (!k.told && rel <= 0.32) { k.told = true; this.tellT = 0; G.audio.play('tell'); }
    if (k.t < s.charge) return;
    const hb = hero.b;
    if (s.kind === 'melee') {
      G.audio.play('mobswing');
      G.fx.slashes.push({ mob: this, arc: 3, face: this.face, t: 0, max: 0.14 });
      if (G.boxes(k.area, hb)) hero.hurt(s.dmg, b.x, 1);
      this.endSkill(s);
    } else if (s.kind === 'slam') {
      G.audio.play('slam'); G.fx.shake(0.45);
      const a = k.area, x0 = (a.x - a.w / 2) * G.CELL, x1 = (a.x + a.w / 2) * G.CELL;
      for (let x = x0; x < x1; x += 6) G.fx.dust(x, b.y * G.CELL, 1, 0.6);
      G.fx.shards((b.x + this.face * 2) * G.CELL, b.y * G.CELL, 12);
      G.fx.ring((b.x + this.face * 1.8) * G.CELL, b.y * G.CELL, 50, [255, 120, 90], 0.3);
      if (G.boxes(a, hb)) hero.hurt(s.dmg, b.x, 1.8);
      this.endSkill(s);
    } else if (s.kind === 'arrow') {
      const ox = b.x + this.face * 0.45, oy = b.y - b.h * 0.68, aim = k.aim;
      let ang = Math.atan2(aim.y - oy, aim.x - ox);
      G.game.shots.push({ x: ox, y: oy, vx: Math.cos(ang) * s.speed, vy: Math.sin(ang) * s.speed, dmg: s.dmg, t: 0, stuck: 0, px: ox, py: oy });
      G.audio.play('bow');
      this.endSkill(s);
    } else if (s.kind === 'rush') {
      k.phase = 'rush'; k.rt = 0; k.x0 = b.x; G.audio.play('mobswing'); G.fx.shake(0.12);
    }
  }
  endSkill(s) { this.skill = null; this.lockT = s.lock; this.cool[s.id] = s.cd; this.gcd = 1; this.tellT = -1; }
  hurt(dmg, dir, o = {}) {
    if (this.dead) return false;
    this.flash = 0.09; this.hpShow = 2.5; this.sqx = 1.22; this.sqy = 0.84;
    if (this.dummy) { this.dps.push([G.t, dmg]); this.freeze = Math.max(this.freeze, o.freeze || 0); return false; }
    this.hp -= dmg; this.aggro = true; this.lastSeen = G.t; this.seenT = 1;
    const k = this.skill;
    if (k && !k.phase) {
      this.breach += dmg * (o.fin ? 1.5 : 1) * this.def.breach;
      if (this.breach >= 100) {
        this.breach = 0; this.skill = null; this.tellT = -1; this.stun = 1.4; this.cool[k.s.id] = k.s.cd;
        G.fx.slowmo('breach'); G.audio.play('breach');
        G.fx.ring(this.b.x * G.CELL, (this.b.y - this.b.h * 0.6) * G.CELL, 40, [255, 200, 80], 0.4);
      }
    }
    // Late in a wind-up the enemy is armoured: no flinch, no freeze, the attack still comes.
    const armour = this.skill && !this.skill.phase && this.skill.s.charge - this.skill.t < 0.52;
    // Flinch (ours): light hits hold the target in place with little push so a chain connects;
    // the finisher knocks it back with a small pop.
    if (!armour) {
      const kb = this.def.kb * G.tune.hitKnock;
      this.b.bx = dir * (o.fin ? 0.2 : 0.05) * kb; this.flinch = Math.max(this.flinch, o.fin ? 0.3 : 0.14);
      if (o.fin && this.def.kb >= 1) this.b.dy = Math.min(this.b.dy, -0.1);
      this.freeze = Math.max(this.freeze, o.freeze || 0);
    }
    // Micro-stun (kit): each hit adds up to 0.1 s in which no attack can start, with diminishing
    // returns (ours: a heat that cools 1 per second; full at 0, none at 4), so a fast chain holds
    // an enemy off for a while but it always gets to swing back.
    this.ccHeat = Math.max(0, this.ccHeat - (G.t - this.ccAt)); this.ccAt = G.t;
    this.micro += 0.1 * Math.max(0, 1 - this.ccHeat / 4); this.ccHeat += 1;
    if (this.hp <= 0) {
      this.hp = 0; this.dead = true; this.deadT = 0; this.skill = null; this.freeze = Math.max(this.freeze, 0.1);
      this.b.bx = dir * 0.45 * Math.max(0.5, this.def.kb); this.b.dy = -0.28;
      const cx = this.b.x * G.CELL, cy = (this.b.y - this.b.h * 0.5) * G.CELL;
      G.fx.shards(cx, cy, this.def.elite ? 40 : 22, [214, 92, 70]); G.fx.shards(cx, cy, 12); G.fx.glowBurst(cx, cy, 18, [255, 200, 120]);
      return true;
    }
    return false;
  }
};

// Arrows: fly straight, stick into walls, hurt on touch.
G.updateShots = (dt, hero) => {
  const lv = G.lv, shots = G.game.shots;
  for (let i = shots.length - 1; i >= 0; i--) {
    const a = shots[i];
    a.px = a.x; a.py = a.y;
    if (a.stuck) { a.stuck += dt; if (a.stuck > 1.2) shots.splice(i, 1); continue; }
    a.t += dt;
    const n = 3;
    for (let k = 0; k < n; k++) {
      a.x += (a.vx * dt) / n; a.y += (a.vy * dt) / n;
      if (lv.at(Math.floor(a.x), Math.floor(a.y)) === 1) { a.stuck = 0.001; G.audio.play('thunk'); G.fx.spark(a.x * G.CELL, a.y * G.CELL, -Math.sign(a.vx), 4, [200, 220, 220], 120); break; }
      const hb = hero.b;
      if (hero.state !== 'dead' && a.x > hb.x - hb.w / 2 && a.x < hb.x + hb.w / 2 && a.y > hb.y - hb.h && a.y < hb.y) {
        if (hero.inv <= 0) { hero.hurt(a.dmg, a.x - Math.sign(a.vx), 0.7); shots.splice(i, 1); }
        break;
      }
    }
    if (a.t > 3 && shots[i] === a) shots.splice(i, 1);
  }
};
