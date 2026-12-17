'use strict';
// The capsule hero. Numbers follow the kit's movement envelope (run 9.86 c/s, jump apex 1.95 cells,
// double 3.85, roll ~6 cells in 0.4 s, invulnerable) at 60 Hz, with every value live-tunable.
const FX30 = 0.3, FY30 = 0.9;
const FX = Math.sqrt(FX30), FY = Math.sqrt(FY30), BXF = Math.sqrt(0.82), BYF = Math.sqrt(0.94);
// A strike is charge (wind-up, cancellable by roll or jump) → release (the hit lands, sweeping for
// `sweep` s) → lock (committed). The shape follows the systems kit's light-light-heavy chain; the
// numbers are our own. step: forward step in cells with nothing in reach; magnet: the most it
// will close toward a target; freeze: how long the enemy struck holds still.
G.SWINGS = [
  { charge: 0.1, sweep: 0.05, lock: 0.15, pow: 24, reach: 1.8, hgt: 1.35, step: 0.22, magnet: 1.25, snd: 'swing', arc: 0, freeze: 0.05 },
  { charge: 0.1, sweep: 0.05, lock: 0.15, pow: 28, reach: 1.8, hgt: 1.35, step: 0.25, magnet: 1.25, snd: 'swing2', arc: 1, freeze: 0.05 },
  { charge: 0.22, sweep: 0.07, lock: 0.3, pow: 42, reach: 2.2, hgt: 1.75, step: 0.5, magnet: 1.4, snd: 'swing3', arc: 2, fin: true, freeze: 0.08 },
];
G.COMBO_MEMORY = 1.0; // the chain resets this long after a strike ends, and at once on a roll

G.Hero = class {
  constructor(x, y) { this.b = new G.Body(x, y, 0.75, G.Hero.H); this.spawn(x, y); this.kills = 0; this.hitsTaken = 0; }
  // Room to stand up here (a roll ducks the box to fit 1-cell crawl gaps).
  canStand() { const b = this.b; return !G.overlapSolid(G.lv, b.x - b.w / 2, b.y - G.Hero.H, b.x + b.w / 2, b.y - 0.01); }
  spawn(x, y) {
    const b = this.b;
    Object.assign(b, { x, y, px: x, py: y, dx: 0, dy: 0, bx: 0, by: 0, dropRow: -1, h: G.Hero.H });
    Object.assign(this, {
      hp: 100, maxHp: 100, rally: 0, lastHit: -9, flasks: 2, maxFlasks: 2, state: 'free', face: 1, ramp: 0, lastDir: 0,
      coyote: 0, holdN: 99, airJumps: 1, dodgeCD: 0, inv: 0, lock: 0, atk: null, stun: 0, wasGround: true, fallFrom: y,
      sqx: 1, sqy: 1, vsx: 0, vsy: 0, mant: null, pound: null, drinkT: 0, deadT: 0, dodgeT: 0, ghostT: 0, ladderT: 0,
      lean: 0, stepT: 0, inWater: false, flash: 0, comboT: 0, comboNext: 0, airStalls: 2, staggers: [],
    });
    this.scarf = Array.from({ length: 6 }, () => ({ x: x * G.CELL, y: (y - 1.3) * G.CELL, vx: 0, vy: 0 }));
  }
  get g60() { return (G.tune.fall / 60) * (1 - FY); }
  canAct() { return this.state === 'free' && this.lock <= 0 && this.stun <= 0; }

  update(dt) {
    const T = G.tune, I = G.input, h = I.held, lv = G.lv, b = this.b;
    b.px = b.x; b.py = b.y;
    for (const k of ['dodgeCD', 'inv', 'lock', 'coyote', 'stun', 'flash', 'comboT']) this[k] = Math.max(0, this[k] - dt);
    if (this.state === 'dead') { this.deadT += dt; if (this.deadT > 2.2) G.game.respawn(); return; }
    if (this.state !== 'dodge' && b.h !== G.Hero.H && this.canStand()) b.h = G.Hero.H;

    const dir = (h.right ? 1 : 0) - (h.left ? 1 : 0);
    const ground = G.grounded(b, lv, this.state === 'pound' || this.state === 'ladder');
    if (ground) { this.coyote = T.coyote; this.airJumps = 1; this.airStalls = 2; if (!this.wasGround) this.land(); }
    this.inWater = lv.at(Math.floor(b.x), Math.floor(b.y - 0.3)) === 4;

    // Rally pool drains after 0.3 s.
    if (this.rally > 0 && G.t - this.lastHit > 0.3) { this.rally -= 8 * dt; if (this.rally <= this.hp) this.rally = 0; }

    // ---- actions ----
    // Commit only after release: a roll or jump cancels a swing during its wind-up. Once the hit
    // lands the hero is locked; a roll pressed then waits up to 0.3 s and fires when the lock ends,
    // a jump pressed then is dropped (defence is buffered, mobility is precise).
    const winding = this.state === 'attack' && this.atk.phase === 'charge', open = this.lock <= 0 && this.stun <= 0;
    if ((this.state === 'free' || winding || this.state === 'drink') && this.dodgeCD <= 0 && open && I.peek('dodge', 0.3)) {
      I.take('dodge', 0.3); this.startDodge(dir);
    }
    if ((this.state === 'free' || winding) && open) {
      if (this.coyote > 0 && I.peek('jump', T.jumpBuffer)) {
        I.take('jump', T.jumpBuffer);
        this.state = 'free'; this.atk = null;
        if (h.down && G.onOneWay(b, lv)) { b.dropRow = Math.round(b.y); b.y += 0.02; this.coyote = 0; }
        else this.jump();
      } else if (!ground && this.coyote <= 0 && this.airJumps > 0 && I.peek('jump', 0.05)) {
        I.take('jump', 0.05); this.state = 'free'; this.atk = null; this.doubleJump();
      }
    }
    if (this.state === 'free' && open) {
      if (I.peek('attack', 0.3)) {
        I.take('attack', 0.3);
        if (!ground && h.down && this.heightAboveGround() >= 1.5) this.startPound();
        else this.startSwing(this.comboT > 0 ? this.comboNext : 0, dir);
      } else if (ground && I.take('flask', 0.2) && this.flasks > 0 && this.hp < this.maxHp) {
        this.state = 'drink'; this.drinkT = 0; G.audio.play('flask');
      } else this.tryLadder(h, ground);
    }

    // ---- per state ----
    let mul = 1, gravity = true, noOneWay = false;
    switch (this.state) {
      case 'attack': mul = this.updateAttack(dt, dir, ground); break;
      case 'dodge': {
        this.dodgeT += dt; this.ghostT -= dt;
        if (this.ghostT <= 0) { this.ghostT = 0.035; G.fx.ghosts.push({ x: b.x, y: b.y, t: 0, face: this.face }); }
        b.dx += G.acc60(T.dodgeDist / T.dodgeTime, FX30) * this.ddir * (ground ? 1 : 0.7);
        mul = 0;
        // Cancels: jump out of the back 60% of a roll (momentum kept), attack out of the back 45%.
        // Presses made during the roll are held for the whole roll, so nothing is dropped.
        // Under a crawl gap the roll carries on until there is room to stand, and nothing cancels it.
        const low = !this.canStand();
        if (low) { this.inv = Math.max(this.inv, 0.06); if (this.dodgeT >= this.dodgeLen - dt) this.dodgeLen = this.dodgeT + dt; if (!ground) this.ddir = this.ddir || this.face; }
        const k = this.dodgeT / this.dodgeLen, hold = this.dodgeLen + 0.05;
        if (!low && k >= 0.4 && I.peek('jump', hold) && (this.coyote > 0 || ground || this.airJumps > 0)) {
          I.take('jump', hold); this.state = 'free'; this.inv = Math.min(this.inv, 0.06);
          if (this.coyote > 0 || ground) this.jump(); else this.doubleJump();
          b.dx *= 0.9; break;
        }
        if (!low && k >= 0.55 && I.peek('attack', hold)) {
          I.take('attack', hold); this.inv = Math.min(this.inv, 0.06); b.dx *= 0.55;
          this.startSwing(0, dir); break;
        }
        if (this.dodgeT >= this.dodgeLen) {
          if (!this.extended && G.game.mobs.some(m => !m.dead && G.boxes(b, m.b))) { this.extended = true; this.dodgeLen += 0.1; this.inv = Math.max(this.inv, 0.12); }
          else { this.state = 'free'; b.dx *= 0.75; }
        }
        break;
      }
      case 'ladder': {
        gravity = false; noOneWay = true; mul = 0; this.ladderT += dt;
        b.dx = 0; b.x = G.lerp(b.x, Math.floor(b.x) + 0.5, 0.5);
        const climb = T.ladderSpeed / 60 * Math.min(1, 0.45 + this.ladderT * 4.5); // eases in over 0.12 s
        b.dy = ((h.down ? 1 : 0) - (h.up ? 1 : 0)) * climb;
        if (I.take('jump', 0.1)) { this.state = 'free'; b.dy = h.down ? 0 : -T.jump * 0.85; this.holdN = 99; if (dir) b.dx = dir * 0.15; this.lock = 0.1; break; }
        const lc = Math.floor(b.x);
        if (dir && G.grounded(b, lv, true)) { this.state = 'free'; break; }
        if (b.dy < 0 && lv.at(lc, Math.floor(b.y - 0.001)) !== 3) { b.y = Math.floor(b.y - 0.001) + 1; b.dy = 0; this.state = 'free'; }
        else if (lv.at(lc, Math.floor(b.y - 0.3)) !== 3 && lv.at(lc, Math.floor(b.y - 1)) !== 3) this.state = 'free';
        break;
      }
      case 'mantle': {
        const m = this.mant; m.t += dt;
        const k = G.smooth(Math.min(1, m.t / m.dur));
        b.x = G.lerp(m.x0, m.x1, k); b.y = G.lerp(m.y0, m.y1, Math.min(1, k * 1.6));
        b.dx = b.dy = 0;
        if (m.t >= m.dur) { this.state = 'free'; this.lock = 0.05; this.wasGround = true; b.dx = this.face * 0.06; }
        this.post(dt, true); return;
      }
      case 'pound': {
        noOneWay = true; mul = 0; b.dx *= 0.5;
        this.pound.t += dt;
        if (this.pound.t > 0.08) b.dy = Math.min(0.62, b.dy + this.g60 * 5);
        gravity = false;
        break;
      }
      case 'poundLand': mul = 0; this.pound.t += dt; if (this.pound.t > 0.22) this.state = 'free'; break;
      case 'drink':
        mul = 0.3; this.drinkT += dt;
        if (this.drinkT >= 0.67) {
          this.flasks--; this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.6)); this.rally = 0; this.state = 'free';
          G.fx.glowBurst(b.x * G.CELL, (b.y - 1) * G.CELL, 24, [255, 190, 90]);
        }
        break;
    }
    if (this.stun > 0 || this.lock > 0) mul = Math.min(mul, this.stun > 0 ? 0 : 0.2);

    // ---- run ----
    if (this.state !== 'ladder' && this.state !== 'pound') {
      if (dir !== 0 && mul > 0) {
        if (dir !== this.lastDir) this.ramp = this.lastDir === -dir ? Math.min(this.ramp, 0.35) : 0;
        this.ramp += (1 - this.ramp) * (1 - Math.sqrt(1 - T.runRamp));
        b.dx += G.acc60(T.runSpeed, FX30) * this.ramp * dir * mul * (this.inWater ? 0.7 : 1);
        if (this.state === 'free') this.face = dir;
      } else this.ramp = 0;
    }
    this.lastDir = dir;

    // ---- physics ----
    const wantX = b.dx + b.bx;
    G.moveX(b, lv, wantX);
    if (b.hitWall && b.hitWall === dir && this.state === 'free' && this.lock <= 0) this.tryMantle(dir, ground);
    if (this.state === 'mantle') { this.post(dt, true); return; }
    b.dx *= FX; b.bx *= BXF;
    if (gravity && !G.grounded(b, lv, noOneWay)) {
      let g = this.g60 * (this.inWater ? 0.6 : 1);
      if (this.state === 'free' && h.jump && Math.abs(b.dy) < 0.045) g *= T.apexHang;      // hang at the top while jump is held
      if (this.state === 'free' && h.down && b.dy > 0) g *= T.fastFall;                    // hold down to drop faster
      if (this.state === 'attack' && this.atk.air && (this.atk.phase === 'charge' || this.atk.t < 0.1)) g *= 0.3; // air swings float briefly
      b.dy += g;
    }
    if (this.state !== 'ladder' && this.holdN < 6) { if (h.jump || this.holdN < 2) { b.dy -= T.jumpHold; this.holdN++; } else this.holdN = 99; }
    const landed = G.moveY(b, lv, b.dy + b.by, noOneWay);
    if (b.hitCeil) { if (!this.cornerNudge()) { b.dy = 0; this.holdN = 99; } }
    if (landed) b.dy = 0;
    if (this.state !== 'pound') b.dy *= this.inWater ? FY * 0.94 : FY;
    b.by *= BYF;
    if (this.state === 'pound' && landed) this.poundLand();
    this.post(dt, false);
  }

  post(dt, skipGround) {
    const b = this.b, lv = G.lv;
    const ground = skipGround ? true : G.grounded(b, lv, this.state === 'ladder');
    if (this.apexFrom != null) { this.apexMin = Math.min(this.apexMin, b.y); if (ground && !this.wasGround) { G.lastApex = this.apexFrom - this.apexMin; this.apexFrom = null; } }
    if (ground || this.state === 'ladder') this.fallFrom = b.y; else this.fallFrom = Math.min(this.fallFrom, b.y);
    this.wasGround = ground;
    // Squash and stretch spring.
    this.vsx += (1 - this.sqx) * 0.35; this.vsy += (1 - this.sqy) * 0.35;
    this.vsx *= 0.72; this.vsy *= 0.72; this.sqx += this.vsx; this.sqy += this.vsy;
    if (!ground && this.state === 'free') { const s = G.clamp(-b.dy * 0.6, -0.12, 0.16); this.sqy = G.lerp(this.sqy, 1 + s, 0.25); this.sqx = G.lerp(this.sqx, 1 - s * 0.7, 0.25); }
    // Footsteps.
    if (ground && Math.abs(b.dx) > 0.08 && this.state === 'free') { this.stepT -= dt; if (this.stepT <= 0) { this.stepT = 0.26; G.audio.play('step'); if (Math.random() < 0.5) G.fx.dust(b.x * G.CELL - this.face * 4, b.y * G.CELL, 1, 0.4); } }
    // Water entry.
    const inW = lv.at(Math.floor(b.x), Math.floor(b.y - 0.3)) === 4;
    if (inW && !this.wasInWater) { let sy = Math.floor(b.y - 0.3); while (sy > 0 && lv.at(Math.floor(b.x), sy - 1) === 4) sy--; G.audio.play('splash'); for (let i = 0; i < 14; i++) G.fx.p({ x: b.x * G.CELL + (Math.random() - 0.5) * 10, y: sy * G.CELL - 1, vx: (Math.random() - 0.5) * 120, vy: -80 - Math.random() * 140, life: 0.5, max: 0.5, size: 1, col: [150, 220, 220], grav: 600 }); }
    this.wasInWater = inW;
    // Scarf follows the neck.
    const nx = b.x * G.CELL - this.face * 3, ny = (b.y - 1.25) * G.CELL;
    let prev = { x: nx, y: ny };
    for (let i = 0; i < this.scarf.length; i++) {
      const s = this.scarf[i];
      s.vx += -this.face * 4 - b.dx * 6 + Math.sin(G.t * 7 + i) * 2; s.vy += 18;
      s.vx *= 0.8; s.vy *= 0.8; s.x += s.vx * dt; s.y += s.vy * dt;
      const dx = s.x - prev.x, dy = s.y - prev.y, d = Math.hypot(dx, dy) || 1, L = 2.6;
      s.x = prev.x + (dx / d) * L; s.y = prev.y + (dy / d) * L;
      prev = s;
    }
    this.scarf[0].x = nx; this.scarf[0].y = ny;
  }

  heightAboveGround() {
    const b = this.b, lv = G.lv;
    for (let k = 0; k < 20; k++) { const r = Math.floor(b.y + k * 0.25); if (lv.at(Math.floor(b.x), r) === 1) return r - b.y; }
    return 20;
  }
  jump() {
    const b = this.b;
    b.dy = -G.tune.jump; this.holdN = 0; this.coyote = 0; this.apexFrom = this.apexMin = b.y;
    this.sqx = 0.72; this.sqy = 1.3;
    G.fx.dust(b.x * G.CELL, b.y * G.CELL, 5, 0.8); G.audio.play('jump');
  }
  doubleJump() {
    const b = this.b;
    b.dy = -G.tune.doubleJump; this.holdN = 99; this.airJumps--;
    this.sqx = 0.7; this.sqy = 1.32;
    G.fx.ring(b.x * G.CELL, b.y * G.CELL, 14, [180, 240, 255], 0.25); G.fx.dust(b.x * G.CELL, b.y * G.CELL, 4, 0.6, [190, 230, 235]);
    G.audio.play('djump');
  }
  land() {
    const b = this.b, fall = b.y - this.fallFrom, floors = fall / 6;
    if (fall < 0.3) return;
    const k = G.clamp(fall / 8, 0.2, 1);
    this.sqx = 1 + 0.45 * k; this.sqy = 1 - 0.38 * k;
    G.fx.dust(b.x * G.CELL, b.y * G.CELL, 4 + Math.round(8 * k), 1 + k); G.audio.play('land', 0.5 + k);
    if (this.state === 'dodge') return;
    const rolled = G.input.peek('dodge', 0.12) ? 0.65 : 1;
    const f = floors * rolled;
    if (f > 2) { this.stun = 0.6; G.fx.shake(0.35); } else if (f > 1.3) { this.stun = 0.1; G.fx.shake(0.15); }
  }
  tryLadder(h, ground) {
    const b = this.b, lv = G.lv, lc = Math.floor(b.x);
    const body = lv.at(lc, Math.floor(b.y - 0.5)) === 3 || lv.at(lc, Math.floor(b.y - 1.2)) === 3;
    const below = lv.at(lc, Math.floor(b.y + 0.05)) === 3;
    if ((h.up && body) || (h.down && below && ground)) {
      this.state = 'ladder'; this.ladderT = 0; b.dx = b.dy = 0;
      if (h.down && below) b.y += 0.05;
    }
  }
  tryMantle(dir, ground) {
    const b = this.b, lv = G.lv;
    if (!ground && b.dy > 0.25) return false;
    const fc = dir > 0 ? Math.floor(b.x + b.w / 2 + 0.02) : Math.floor(b.x - b.w / 2 - 0.02);
    const maxRise = ground ? 1.05 : 1.55;
    for (let r = Math.floor(b.y - 0.001); r >= Math.floor(b.y - maxRise) - 1; r--) {
      if (lv.at(fc, r) === 1 && lv.at(fc, r - 1) !== 1) {
        const rise = b.y - r;
        if (rise <= 0.02 || rise > maxRise) return false;
        const nx = dir > 0 ? fc + b.w / 2 + 0.06 : fc + 1 - b.w / 2 - 0.06;
        if (G.overlapSolid(lv, nx - b.w / 2, r - b.h, nx + b.w / 2, r - 0.01)) return false;
        if (G.overlapSolid(lv, b.x - b.w / 2, r - b.h, b.x + b.w / 2, b.y - 0.01)) return false;
        this.state = 'mantle';
        this.mant = { x0: b.x, y0: b.y, x1: nx, y1: r, t: 0, dur: ground ? 0.07 : 0.15 };
        if (!ground) { this.sqx = 0.85; this.sqy = 1.15; }
        return true;
      }
    }
    return false;
  }
  cornerNudge() {
    const b = this.b, lv = G.lv;
    if (b.dy >= 0) return false;
    for (const s of [0.12, -0.12, 0.24, -0.24, 0.32, -0.32]) {
      if (!G.overlapSolid(lv, b.x + s - b.w / 2, b.y - b.h - 0.15, b.x + s + b.w / 2, b.y - 0.01)) { b.x += s; return true; }
    }
    return false;
  }
  startDodge(dir) {
    const b = this.b, T = G.tune;
    b.h = G.Hero.Hroll;
    this.state = 'dodge'; this.atk = null; this.dodgeT = 0; this.comboT = 0; this.comboNext = 0; this.dodgeLen = T.dodgeTime; this.extended = false;
    this.ddir = dir || this.face; this.face = this.ddir;
    this.inv = Math.max(this.inv, T.dodgeTime + 0.02); this.dodgeCD = T.dodgeTime + T.dodgeCooldown;
    this.sqx = 1.25; this.sqy = 0.78; this.ghostT = 0;
    G.fx.dust(b.x * G.CELL, b.y * G.CELL, 6, 1.2); G.audio.play('dodge');
  }
  startSwing(i, dir) {
    if (dir) this.face = dir;
    const b = this.b, air = !G.grounded(b, G.lv);
    this.state = 'attack'; this.comboT = 0;
    this.atk = { i, t: 0, phase: 'charge', hit: new Set(), air: air && this.airStalls > 0 };
    if (this.atk.air) { this.airStalls--; b.dy = Math.min(b.dy, 0.02); }
    this.lean = -0.6;
  }
  // The nearest enemy in front within reach of a magnet step, or null.
  target(sw) {
    const b = this.b, f = this.face;
    let best = null, bd = 1e9;
    for (const m of G.game.mobs) {
      if (m.dead) continue;
      const gap = (m.b.x - b.x) * f - (m.b.w + b.w) / 2;
      if (gap < -0.6 || gap > sw.reach - 0.1 + sw.magnet * G.tune.lunge) continue;
      if (m.b.y - m.b.h > b.y + 0.2 || m.b.y < b.y - b.h - 0.4) continue;
      if (gap < bd) { bd = gap; best = m; }
    }
    return best ? { m: best, gap: bd } : null;
  }
  updateAttack(dt, dir, ground) {
    const a = this.atk, sw = G.SWINGS[a.i];
    a.t += dt * G.tune.attackSpeed;
    if (a.phase === 'charge') {
      this.lean = G.lerp(this.lean, -1, 0.3);
      if (a.t >= sw.charge) this.release(sw);
    }
    if (a.phase === 'lock') {
      if (a.t < sw.sweep) this.hitCheck(sw); else this.lean = G.lerp(this.lean, 0, 0.2);
      if (a.t >= sw.lock) {
        if (G.input.press.jump >= a.at) G.input.press.jump = -9; // a jump pressed during the lock is dropped
        this.state = 'free'; this.atk = null; this.lean = 0;
        this.comboT = sw.fin ? 0 : G.COMBO_MEMORY; this.comboNext = sw.fin ? 0 : a.i + 1;
      }
    }
    return ground ? 0.1 : 0.6;
  }
  // The release frame: the hit lands now (and for `sweep` s), and the strike can no longer be cancelled.
  release(sw) {
    const a = this.atk, b = this.b;
    a.phase = 'lock'; a.t = 0; a.at = G.t; a.face = this.face; this.lean = 1.4;
    // Step in: close to striking distance of the nearest enemy in front, or a small step forward.
    const tg = this.target(sw);
    const want = tg ? G.clamp(tg.gap - 0.3, 0, sw.magnet * G.tune.lunge) : sw.step * Math.min(1, G.tune.lunge);
    if (want > 0.01) b.dx = this.face * want * (1 - FX);
    G.fx.slashes.push({ hero: this, arc: sw.arc, face: this.face, t: 0, max: 0.16 + (sw.fin ? 0.06 : 0) });
    G.audio.play(sw.snd);
    this.sqx = 1.12; this.sqy = 0.92;
  }
  hitBox(sw) {
    const b = this.b, f = (this.atk && this.atk.face) || this.face, cy = b.y - b.h * 0.55;
    const x0 = f > 0 ? b.x - 0.25 : b.x - sw.reach, x1 = f > 0 ? b.x + sw.reach : b.x + 0.25;
    return { x: (x0 + x1) / 2, w: x1 - x0, y: cy + sw.hgt / 2, h: sw.hgt };
  }
  hitCheck(sw) {
    const box = this.hitBox(sw);
    for (const k of G.game.chests) if (!k.open && k.kind !== 'fountain' && G.boxes(box, { x: k.x, y: k.y, w: 1.1, h: 0.8 })) { k.hit = 0.15; G.game.openChest(k); }
    for (const m of G.game.mobs) {
      if (m.dead || this.atk.hit.has(m) || !G.boxes(box, m.b)) continue;
      this.atk.hit.add(m);
      this.strike(m, sw.pow, sw.fin, this.atk.face, sw.freeze);
    }
  }
  strike(m, pow, fin, dir, freeze = 0.08, isPound) {
    const back = m.face === dir && !m.dummy, crit = back || m.stun > 0;
    let dmg = pow * (0.9 + Math.random() * 0.2) * (crit ? (fin ? 3 : 2) : 1);
    dmg = Math.max(1, Math.round(dmg));
    // Local hit reaction: only the enemy struck holds still for a few frames; the hero keeps moving.
    const killed = m.hurt(dmg, dir, { fin, crit, pound: isPound, freeze: crit ? Math.max(freeze, 0.08) : freeze });
    if (crit) G.fx.slowmo('crit');
    const hx = (m.b.x - dir * m.b.w * 0.3) * G.CELL, hy = (m.b.y - m.b.h * 0.55) * G.CELL;
    G.fx.spark(hx, hy, dir, crit ? 16 : fin ? 12 : 8, crit ? [255, 230, 120] : [255, 245, 220]);
    G.fx.impact(hx, hy, dir, killed || crit ? 2 : fin ? 1.5 : 1, crit ? [255, 226, 120] : [255, 250, 235]);
    G.fx.num(hx, hy - 10, dmg, crit, crit ? [255, 214, 70] : [255, 255, 255]);
    G.fx.stop(killed ? 0.13 : crit ? 0.1 : fin ? 0.09 : 0.05);
    G.fx.shake(killed ? 0.3 : crit ? 0.26 : fin ? 0.2 : 0.09);
    G.fx.kick(dir, killed ? 6 : crit ? 5 : fin ? 4 : 2);
    G.audio.play(crit ? 'crit' : 'hit', fin ? 1.2 : 1);
    if (killed) { G.audio.play('kill'); this.kills++; }
    if (this.rally > this.hp) this.hp = Math.min(this.rally, this.hp + Math.min(dmg * 0.12, this.maxHp * 0.2));
    return killed;
  }
  startPound() {
    const b = this.b;
    this.state = 'pound'; this.pound = { t: 0, y0: b.y }; b.dy = -0.08; b.dx = 0; this.sqx = 0.8; this.sqy = 1.25;
    G.audio.play('swing3');
  }
  poundLand() {
    const b = this.b, fall = b.y - this.pound.y0, big = fall >= 6;
    const r = big ? 2.5 : 1.6, pow = (big ? 90 : 35) * (fall >= 15 ? 1.5 : 1);
    this.state = 'poundLand'; this.pound.t = 0; this.sqx = 1.5; this.sqy = 0.6;
    for (const m of G.game.mobs) {
      if (m.dead) continue;
      const dx = m.b.x - b.x, dy = (m.b.y - m.b.h / 2) - (b.y - 0.5);
      if (Math.abs(dx) < r + m.b.w / 2 && Math.abs(dy) < 1.5 + m.b.h / 2) this.strike(m, pow, true, Math.sign(dx) || this.face, 0.1, true);
    }
    G.fx.ring(b.x * G.CELL, b.y * G.CELL, r * G.CELL * 1.6, [255, 220, 160], 0.35);
    G.fx.dust(b.x * G.CELL, b.y * G.CELL, 16, 2.4); G.fx.shards(b.x * G.CELL, b.y * G.CELL - 2, 10);
    G.fx.shake(big ? 0.5 : 0.32); G.fx.stop(0.07); G.audio.play('pound');
  }
  hurt(dmg, srcX, kb = 1) {
    if (this.inv > 0 || this.state === 'dead') return false;
    const b = this.b;
    dmg = Math.max(1, Math.round(dmg * G.tune.enemyDamage));
    const before = this.hp;
    if (G.t - this.lastHit > 1.2 || this.rally <= 0) this.rally = before;
    this.rally -= dmg * 0.2;
    this.hp -= dmg; this.lastHit = G.t; this.hitsTaken++;
    const s = Math.sign(b.x - srcX) || -this.face;
    b.bx = s * 0.15 * kb; b.dy = -0.11 * kb; b.dx = 0;
    if (this.state !== 'ladder') this.state = 'free';
    // Stagger by the size of the hit (kit: < 10% of max life 0.15 s, up to 25% 0.25 s, more 0.5 s).
    // Each stagger in the last 5 s takes a quarter off the next (our reading of the kit's falloff).
    const ratio = dmg / this.maxHp;
    this.staggers = this.staggers.filter(t => G.t - t < 5);
    const stagger = (ratio < 0.1 ? 0.15 : ratio <= 0.25 ? 0.25 : 0.5) * Math.max(0, 1 - this.staggers.length / 4);
    this.staggers.push(G.t);
    this.atk = null; this.stun = Math.max(this.stun, stagger); this.inv = 0.5; this.flash = 0.12;
    G.fx.hurt = 1; G.fx.shake(0.25 + Math.min(0.4, ratio * 1.5)); G.fx.stop(0.07); G.audio.play('hurt');
    G.input.rumble(G.clamp(ratio * 4, 0.2, 1), Math.max(ratio * 2, 0.15));
    if (ratio >= 0.3) G.fx.slowmo('bigHit');
    G.fx.num(b.x * G.CELL, (b.y - b.h) * G.CELL - 4, dmg, false, [255, 90, 70]);
    G.fx.spark(b.x * G.CELL, (b.y - 0.9) * G.CELL, -s, 10, [255, 90, 60]);
    if (this.hp <= 0) { this.hp = 0; this.rally = 0; this.state = 'dead'; this.deadT = 0; G.fx.slowmo('death'); G.fx.shards(b.x * G.CELL, (b.y - 0.8) * G.CELL, 30, [232, 226, 212]); }
    return true;
  }
};
G.Hero.H = 1.625;     // standing box height in cells
G.Hero.Hroll = 0.9;   // rolling: fits a 1-cell crawl gap
