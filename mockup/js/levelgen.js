'use strict';
// Level generation, ported from the roguevania level kit's scripts (rng, struct, recipes, template,
// mapgen, mobs, level). A biome script builds a room tree; the stitcher places a template for each
// room so doors line up and rooms never overlap; the rooms are merged into one grid; enemies go on
// the combat rooms' floors. Every random choice goes through one seeded generator, so a seed
// always gives the same level.
G.LevelGen = (() => {
  // ---------- Park-Miller generator (the shape the kit measured) ----------
  class Rand {
    constructor(seed) { this.seed = (Math.abs(Math.floor(seed)) % 2147483646) + 1; }
    next() { this.seed = Number((BigInt(this.seed) * 16807n) % 2147483647n); return this.seed; }
    float() { return ((this.next() & 0x3fffffff) % 10007) / 10007; }
    int(n) { return n <= 0 ? 0 : (this.next() & 0x3fffffff) % n; }
    range(a, b) { return a + this.int(b - a + 1); }
    chance(p) { return this.float() < p; }
    pick(a) { return a[this.int(a.length)]; }
    shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    weighted(items, w = x => x.weight) { const t = items.reduce((s, x) => s + w(x), 0); let r = this.float() * t; for (const x of items) { r -= w(x); if (r < 0) return x; } return items[items.length - 1]; }
  }

  // ---------- the room tree ----------
  let UID = 0;
  const DEST = new Set(['Shop', 'Treasure', 'PaidTreasure', 'CursedTreasure', 'Healing', 'Merchant', 'Exit', 'Boss', 'KeyGate', 'AbilityGate']);
  const LEAF_TP = new Set(['Combat', 'Corridor', 'Entrance', 'Trap']);
  class Node {
    constructor(s, type, o = {}) {
      Object.assign(this, { s, uid: ++UID, id: o.id || null, type, template: o.template || null, group: o.group || s.group, children: [], parent: null,
        constraint: o.constraint || 'All', flags: new Set(o.flags || []), exitTo: o.exitTo || null, lock: o.lock || null, data: o.data || {} });
      s.all.push(this); if (this.id) s.byId[this.id] = this;
    }
    setParent(p) { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = p; if (p) p.children.push(this); return this; }
    chain(n) { n.setParent(this); return n; }
    depth() { let d = 0; for (let n = this; n.parent; n = n.parent) d++; return d; }
  }
  class Struct {
    constructor(seed, group) { this.rng = new Rand(seed); this.group = group; this.all = []; this.byId = {}; this.root = null; }
    node(type, o) { const n = new Node(this, type, o); if (!this.root) this.root = n; return n; }
    exit(target, o = {}) { return this.node('Exit', Object.assign({}, o, { exitTo: target })); }
    cross(id) { return this.node('Corridor', { id, flags: ['Cross'] }); }
    get(id) { if (id && id.uid) return id; const n = this.byId[id]; if (!n) throw new Error('no node ' + id); return n; }
    listBetween(start, ends, minDist = 0) {
      const s = this.get(start), out = [];
      for (const e of [].concat(ends)) {
        const path = []; let n = this.get(e);
        while (n && n !== s) { path.push(n); n = n.parent; }
        for (const k of path) if (k.depth() >= minDist && !out.includes(k)) out.push(k);
      }
      return out;
    }
    addBefore(n, ref) { const r = this.get(ref), p = r.parent; if (p) { const i = p.children.indexOf(r); p.children.splice(i, 1); n.parent = p; p.children.splice(i, 0, n); } else this.root = n; r.parent = null; r.setParent(n); return n; }
    addAfter(n, ref) { const r = this.get(ref), c = r.children[0]; n.setParent(r); if (c) c.setParent(n); return n; }
    addBetween(n, start, ends, minDist = 0) { const L = this.listBetween(start, ends, minDist); if (!L.length) { this.drop(n); return null; } return this.addBefore(n, this.rng.pick(L)); }
    branchBetween(n, start, ends, minDist = 0) { const c = this.cross(); if (!this.addBetween(c, start, ends, minDist)) { this.drop(n); return null; } n.setParent(c); return n; }
    branchOrAddBetween(n, start, ends, minDist = 0) { return this.rng.int(3) === 0 ? this.branchBetween(n, start, ends, minDist) : this.addBetween(n, start, ends, minDist); }
    addRooms(type, count, start, ends, minDist = 0) {
      const L = this.rng.shuffle(this.listBetween(start, ends, minDist)); if (!L.length) return [];
      const out = []; for (let i = 0; i < count; i++) out.push(this.addBefore(this.node(type), L[i % L.length])); return out;
    }
    drop(n) { const i = this.all.indexOf(n); if (i >= 0) this.all.splice(i, 1); }
    typeDistance(n, type) {
      const seen = new Set([n]); let q = [n], d = 0;
      while (q.length) { const nq = []; for (const k of q) { if (k.type === type) return d; for (const m of [k.parent, ...k.children]) if (m && !seen.has(m)) { seen.add(m); nq.push(m); } } q = nq; d++; }
      return 999;
    }
    addTeleports(maxDist = 2) {
      const byDepth = () => this.all.filter(n => !n.flags.has('Hidden')).sort((a, b) => a.depth() - b.depth());
      for (const n of byDepth()) if (n.type === 'Corridor' && n.children.length >= 2 && this.typeDistance(n, 'Teleport') >= 2) n.type = 'Teleport';
      for (const n of byDepth()) {
        if (this.typeDistance(n, 'Teleport') <= maxDist) continue;
        if (DEST.has(n.type) && n.parent) this.addBefore(this.node('Teleport'), n); else if (LEAF_TP.has(n.type) && !n.children.length) this.addAfter(this.node('Teleport'), n);
      }
      for (const n of byDepth()) if (n.parent && this.typeDistance(n, 'Teleport') > maxDist) this.addBefore(this.node('Teleport'), n);
    }
    addEliteRoom(chance) {
      if (!this.rng.chance(chance)) return null;
      const C = this.all.filter(n => n.parent && n.depth() >= 2 && !n.flags.has('Hidden')); if (!C.length) return null;
      return this.addBefore(this.node('EliteRoom'), this.rng.pick(C));
    }
    mainPath() { const on = new Set(); for (const e of this.all.filter(n => n.type === 'Exit')) for (let n = e; n; n = n.parent) on.add(n); return on; }
  }

  // ---------- biome scripts ----------
  const RECIPES = {
    // First biome: entrance → cross → two exits (one behind a gate), about 6 combat rooms, a shop, chests.
    start(s, o = {}) {
      const P = Object.assign({ combat: 5, extraCombatChance: 0.5, elite: 0.05 }, o);
      const x = s.node('Entrance', { id: 'start' }).chain(s.cross('cross'));
      x.chain(s.exit('next-a', { id: 'exitA' }));
      x.chain(s.node('AbilityGate', { id: 'gateB', lock: 'ability-1' })).chain(s.exit('next-b', { id: 'exitB' }));
      const ends = ['exitA', 'gateB'];
      s.addRooms('Combat', P.combat + (s.rng.chance(P.extraCombatChance) ? 1 : 0), 'start', ends, 1);
      s.branchOrAddBetween(s.node('Treasure'), 'start', ends, 2);
      s.branchOrAddBetween(s.node('Shop'), 'start', ends, 1);
      if (s.rng.chance(0.7)) s.branchOrAddBetween(s.node('PaidTreasure'), 'start', ends, 1);
      if (s.rng.chance(0.2)) s.branchOrAddBetween(s.node('PaidTreasure'), 'start', ends, 1);
      if (s.rng.chance(0.05)) s.branchOrAddBetween(s.node('Treasure'), 'start', ends, 1);
      if (s.rng.chance(0.01)) s.branchOrAddBetween(s.node('CursedTreasure'), 'start', ends, 1);
      s.addEliteRoom(P.elite); s.addTeleports(2); return s;
    },
    // A standard mid biome: about 10 combat rooms, traps, two shops, chests, a key gate, a hidden pocket.
    standard(s, o = {}) {
      const P = Object.assign({ combat: 10, traps: [0, 3], shops: 2, cursed: 0.1, elite: 0.5, hidden: 1 }, o);
      const x = s.node('Entrance', { id: 'start' }).chain(s.cross('cross'));
      x.chain(s.exit('next-a', { id: 'exitA' }));
      x.chain(s.node('KeyGate', { id: 'gate', lock: 'key' })).chain(s.exit('next-b', { id: 'exitB' }));
      const ends = ['exitA', 'gate'];
      s.addRooms('Combat', P.combat, 'start', ends, 1);
      s.addRooms('Trap', s.rng.range(P.traps[0], P.traps[1]), 'start', ends, 2);
      s.branchBetween(s.node('Treasure', { id: 'key', data: { holds: 'key' } }), 'start', ['cross'], 1);
      for (let i = 0; i < P.shops; i++) s.branchOrAddBetween(s.node('Shop'), 'start', ends, 1);
      s.branchOrAddBetween(s.node('Treasure'), 'start', ends, 2);
      s.branchOrAddBetween(s.node('Healing'), 'start', ends, 3);
      if (s.rng.chance(P.cursed)) s.branchOrAddBetween(s.node('CursedTreasure'), 'start', ends, 2);
      for (let i = 0; i < P.hidden; i++) {
        const d = s.branchBetween(s.node('HiddenDoor', { flags: ['Hidden'] }), 'start', ends, 2);
        if (d) { const inner = s.rng.weighted([{ v: 0, weight: 15 }, { v: 1, weight: 8 }, { v: 2, weight: 1 }]).v; let n = d; for (let k = 0; k < inner; k++) n = n.chain(s.node('Combat', { flags: ['Hidden'] })); n.chain(s.node('Treasure', { flags: ['Hidden'] })); }
      }
      s.addEliteRoom(P.elite); s.addTeleports(2); return s;
    },
  };

  // ---------- templates ----------
  const door = (t, l) => l.side === 'L' ? [0, l.pos + l.size - 1] : l.side === 'R' ? [t.w - 1, l.pos + l.size - 1] : l.side === 'T' ? [l.pos, 0] : [l.pos, t.h - 1];
  const OPP = { L: 'R', R: 'L', T: 'B', B: 'T' };
  const flip = t => Object.assign({}, t, {
    id: t.id + '~f', flipped: true, rows: t.rows.map(r => [...r].reverse().join('').replace(/[/\\]/g, c => (c === '/' ? '\\' : '/'))),
    links: t.links.map(l => Object.assign({}, l, { side: l.side === 'L' ? 'R' : l.side === 'R' ? 'L' : l.side, pos: 'TB'.includes(l.side) ? t.w - l.pos - l.size : l.pos })),
    rnd: (t.rnd || []).map(b => Object.assign({}, b, { x: t.w - b.x - b.w })), markers: (t.markers || []).map(k => Object.assign({}, k, { x: t.w - k.x - k.w })),
  });
  // Each random block applies with 50%.
  const variant = (t, rng) => {
    const g = t.rows.map(r => [...r]);
    for (const b of t.rnd || []) if (rng.chance(0.5)) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) g[y][x] = b.kind === 'add' ? '#' : '.';
    return g.map(r => r.join(''));
  };
  // Pool by group and type; templates without NoFlip also offer a mirrored copy.
  const pool = templates => {
    const P = {};
    const add = x => { const g = (P[x.group] = P[x.group] || {}); (g[x.type] = g[x.type] || []).push(x); };
    for (const t of templates) { add(t); if (!(t.flags || []).includes('NoFlip')) add(flip(t)); }
    return P;
  };

  // ---------- the stitcher ----------
  const MAX_TRIES = 2048, GENMAP_TRY = 5, REPEAT_PENALTY = 25000, USE_PENALTY = 200, SPREAD = 90;
  const CONSTRAINT = { All: () => true, NeverDown: s => s !== 'B', NeverUp: s => s !== 'T', NeverRight: s => s !== 'R', NeverLeft: s => s !== 'L', HorizontalOnly: s => 'LR'.includes(s), VerticalOnly: s => 'TB'.includes(s) };
  // Every n-of-m subset of the exit links (Gosper's hack), plus each subset reversed.
  const exitCombos = (links, n) => {
    const m = links.length, out = [];
    if (n === 0) return [[]]; if (n > m || m > 16) return out;
    for (let v = (1 << n) - 1; v < (1 << m);) {
      const c = []; for (let i = 0; i < m; i++) if (v & (1 << i)) c.push(links[i]);
      out.push(c); if (c.length >= 2) out.push(c.slice().reverse());
      const t = v | (v - 1); v = (t + 1) | (((~t & -~t) - 1) >> ((Math.clz32(v & -v) ^ 31) + 1)); if (!v) break;
    }
    return out;
  };
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const candidatesFor = (P, node) => {
    const g = P[node.group] || {}, c = P.common || {};
    const own = (g[node.type] || []).concat(g[node.type] && g[node.type].length ? [] : c[node.type] || []);
    return own.filter(t => t.links.filter(l => l.kind !== 'enter').length >= node.children.length);
  };
  const tryMap = (root, P, rng, st) => {
    const placed = [], rects = [], use = {}, all = [];
    (function walk(n) { all.push(n); n.children.forEach(walk); })(root);
    for (const n of all) { n.tpl = null; n.plink = null; n.clinks = []; }
    const rootPool = candidatesFor(P, root); if (!rootPool.length) return { ok: false };
    root.tpl = rng.pick(rootPool); root.x = 0; root.y = 0; placed.push(root); rects.push({ n: root, x: 0, y: 0, w: root.tpl.w, h: root.tpl.h }); use[root.tpl.id] = 1;
    let box = { x0: 0, y0: 0, x1: root.tpl.w, y1: root.tpl.h };
    const place = (child, parent, pl) => {
      if (!(CONSTRAINT[child.constraint] || CONSTRAINT.All)(pl.side)) return false;
      const want = OPP[pl.side], [pdx, pdy] = door(parent.tpl, pl), cands = [];
      for (const t of candidatesFor(P, child)) for (const l of t.links) {
        if (l.side !== want || l.kind === 'exit' || l.size !== pl.size) continue;
        if (t.links.filter(k => k !== l && k.kind !== 'enter').length < child.children.length) continue;
        const [cdx, cdy] = door(t, l); let x, y;
        if (pl.side === 'R') { x = parent.x + parent.tpl.w; y = parent.y + pdy - cdy; }
        else if (pl.side === 'L') { x = parent.x - t.w; y = parent.y + pdy - cdy; }
        else if (pl.side === 'T') { y = parent.y - t.h; x = parent.x + pdx - cdx; }
        else { y = parent.y + parent.tpl.h; x = parent.x + pdx - cdx; }
        const r = { x, y, w: t.w, h: t.h }; if (rects.some(o => overlap(o, r))) continue;
        cands.push({ t, l, x, y, score: 0, use: use[t.id] || 0 });
      }
      if (!cands.length) return false;
      rng.shuffle(cands);
      for (const c of cands) {
        if (placed.length > 5) {
          const ex = Math.max(0, box.x0 - c.x, c.x + c.t.w - box.x1), ey = Math.max(0, box.y0 - c.y, c.y + c.t.h - box.y1);
          if (box.x1 - box.x0 + ex > SPREAD || box.y1 - box.y0 + ey > SPREAD) c.score -= Math.hypot(ex, ey) / 10;
        }
        c.score -= c.use * USE_PENALTY;
      }
      cands.sort((a, b) => b.score - a.score);
      const c = cands[0];
      Object.assign(child, { tpl: c.t, plink: c.l, x: c.x, y: c.y }); placed.push(child); rects.push({ n: child, x: c.x, y: c.y, w: c.t.w, h: c.t.h }); use[c.t.id] = (use[c.t.id] || 0) + 1;
      box = { x0: Math.min(box.x0, c.x), y0: Math.min(box.y0, c.y), x1: Math.max(box.x1, c.x + c.t.w), y1: Math.max(box.y1, c.y + c.t.h) };
      return true;
    };
    const undo = n => { (function rm(k) { for (const ch of k.children) if (ch.tpl) rm(ch); const i = placed.indexOf(k); if (i >= 0) { placed.splice(i, 1); rects.splice(rects.findIndex(r => r.n === k), 1); use[k.tpl.id]--; k.tpl = null; } })(n); };
    const q = [root];
    while (q.length) {
      const n = q.shift(); if (!n.children.length) continue;
      const free = n.tpl.links.filter(l => l !== n.plink && l.kind !== 'enter');
      let ok = false;
      const combos = rng.shuffle(exitCombos(free, n.children.length));
      for (let ci = 0; ci < combos.length && !ok; ci++) {
        const order = combos[ci], done = []; ok = true;
        for (let i = 0; i < n.children.length; i++) { if (place(n.children[i], n, order[i])) done.push(n.children[i]); else { ok = false; break; } }
        if (ok) n.clinks = order; else for (const d of done) undo(d);
      }
      if (!ok) { st.errors[n.type] = (st.errors[n.type] || 0) + 1; return { ok: false }; }
      q.push(...n.children);
    }
    const rep = Math.max(...Object.values(use));
    return { ok: true, rooms: placed.map(n => ({ node: n, tpl: n.tpl, x: n.x, y: n.y, plink: n.plink, clinks: n.clinks })), score: -(rep - 1) * REPEAT_PENALTY, repeats: rep };
  };
  const generate = (root, P, seed, o = {}) => {
    const rng = new Rand(seed), st = { errors: {}, tries: 0 }, maps = [];
    for (let m = 0; m < (o.maps || GENMAP_TRY); m++) for (let t = 0; t < (o.maxTries || MAX_TRIES); t++) {
      st.tries++; const r = tryMap(root, P, rng, st);
      if (r.ok) { maps.push(Object.assign({}, r, { rooms: r.rooms.map(x => Object.assign({}, x)) })); break; }
    }
    if (!maps.length) return { ok: false, stats: st };
    maps.sort((a, b) => b.score - a.score);
    return Object.assign({ ok: true, stats: st, mapsMade: maps.length }, maps[0]);
  };

  // ---------- enemy placement (the kit's budgets; our roster) ----------
  const ROSTER = [
    { kind: 'ghoul', qf: 2, minPfSize: 6, pfCost: 1, canBeElite: true },
    { kind: 'archer', qf: 1.2, minPfSize: 5, pfCost: 1, canBeElite: false },
    { kind: 'brute', qf: 0.25, minPfSize: 11, pfCost: 2.5, canBeElite: false },
  ];
  const platforms = (L, rooms) => {
    const out = [], SOLID = c => c === '#' || c === '=';
    for (const r of rooms) {
      if (r.type !== 'Combat' || r.hidden) continue;
      for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
        let x0 = -1;
        for (let x = r.x + 1; x <= r.x + r.w - 1; x++) {
          const ok = x < r.x + r.w - 1 && L.at(x, y) === '.' && SOLID(L.at(x, y + 1)) && L.at(x, y - 1) !== '#';
          if (ok && x0 < 0) x0 = x;
          if (!ok && x0 >= 0) {
            const wid = x - x0;
            if (wid >= 4) { let hh = 0; for (let k = y; k > r.y && L.at(x0 + (wid >> 1), k) !== '#'; k--) hh++; out.push({ room: r, left: x0, wid, y, minHeight: hh, mobs: [] }); }
            x0 = -1;
          }
        }
      }
    }
    return out;
  };
  const placeMobs = (L, rooms, rng, o = {}) => {
    const density = o.density ?? 1, roster = o.roster || ROSTER;
    const P = platforms(L, rooms), byRoom = new Map();
    for (const p of P) { if (!byRoom.has(p.room)) byRoom.set(p.room, []); byRoom.get(p.room).push(p); }
    const pfMax = new Map(P.map(p => [p, Math.max(1, Math.round(p.wid / 6 * (0.6 + 0.4 * density)))]));
    const roomMax = new Map(), roomUsed = new Map(); let total = 0;
    for (const [r, ps] of byRoom) { const m = (2 + 0.55 * ps.length + ps.reduce((s, p) => s + p.wid, 0) / 30) * density; roomMax.set(r, Math.round(m)); roomUsed.set(r, 0); total += m; }
    const sumQF = roster.reduce((s, x) => s + x.qf, 0), mobs = [];
    for (const row of roster) {
      let n = Math.round(total * (0.95 + 0.1 * rng.float()) * row.qf / sumQF); if (row.qf > 0 && n === 0) n = 1;
      let list = rng.shuffle(P.slice());
      for (let i = 0; i < n; i++) {
        list = list.filter(p => p.wid >= row.minPfSize && roomUsed.get(p.room) + row.pfCost <= roomMax.get(p.room) && pfMax.get(p) >= row.pfCost);
        if (!list.length) break;
        let best = null, bs = -1e9;
        for (const p of list) { const s = 0.6 * p.wid - 10 * p.mobs.length + rng.int(10) + (p.wid < 7 ? -15 : 0); if (s > bs) { bs = s; best = p; } }
        best.mobs.push(row); pfMax.set(best, pfMax.get(best) - row.pfCost); roomUsed.set(best.room, roomUsed.get(best.room) + row.pfCost);
      }
    }
    for (const p of P) {
      const n = p.mobs.length; if (!n) continue;
      const sp = (p.wid - 2) / n; rng.shuffle(p.mobs);
      p.mobs.forEach((row, i) => {
        const x = Math.round(Math.floor(p.left + p.wid / 2) - (n - 1) * sp / 2 + i * sp) + (sp > 2 ? rng.int(3) - 1 : 0);
        mobs.push({ kind: row.kind, x, y: p.y, room: p.room.uid, elite: false, canBeElite: row.canBeElite });
      });
    }
    // Elites: one with 30%, at room depth 3 or more, kept apart.
    if (rng.chance(o.eliteWanderChance ?? 0.3)) {
      let best = null, bs = -1e9;
      for (const m of mobs) { if (!m.canBeElite) continue; const r = rooms.find(q => q.uid === m.room); if ((r.depth || 0) < 3) continue; const s = rng.float(); if (s > bs) { bs = s; best = m; } }
      if (best) best.elite = true;
    }
    return { mobs, platforms: P.length, budget: Math.round(total) };
  };

  // ---------- one level: tree → map → merged grid → enemies and markers ----------
  // ---------- reachability (the level kit's reach model) ----------
  // A hero with the measured jump envelope: walk, roll through 1-cell gaps at floor level, climb
  // ladders, drop through one-way platforms, fall, and jump arcs that rise up to `rise` cells and land
  // up to reach(dy) cells sideways, plus an automatic mantle onto a solid ledge one cell above the apex.
  const ENV = { rise: 4, rise1: 2, grab: 1, reach: dy => Math.max(1, Math.round(9 * (dy <= 0 ? 1 : 1 - (0.6 * dy) / 4))) };
  const reach = (g, starts, env = ENV) => {
    const h = g.length, w = g[0].length;
    const at = (x, y) => (x < 0 || x >= w ? '#' : y < 0 || y >= h ? '.' : g[y][x]);
    const SOLID = c => c === '#' || c === 'i' || c === 'r';
    const standable = (x, y) => { const c = at(x, y), b = at(x, y + 1); if (SOLID(c) || c === '=') return false; if (c === 'H') return true; return SOLID(b) || b === '=' || b === 'H'; };
    const clearRow = (y, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (SOLID(at(x, y))) return false; return true; };
    const fall = (x, y) => { while (y < h && !standable(x, y)) { if (SOLID(at(x, y + 1))) return null; y++; } return y >= h ? null : y; };
    const seen = new Uint8Array(w * h), q = [];
    const push = (x, y) => { if (x < 0 || x >= w || y < 0 || y >= h || seen[y * w + x]) return; seen[y * w + x] = 1; q.push(x, y); };
    for (const [x, y] of starts) { const f = standable(x, y) ? y : fall(x, y); if (f != null) push(x, f); }
    while (q.length) {
      const y = q.pop(), x = q.pop();
      for (const d of [-1, 1]) {
        let nx = x + d;
        if (at(nx, y) === 'r' && SOLID(at(x, y + 1))) while (at(nx, y) === 'r') nx += d;
        if (!SOLID(at(nx, y)) && at(nx, y) !== '=') { const f = standable(nx, y) ? y : fall(nx, y); if (f != null) push(nx, f); }
      }
      if ((at(x, y) === 'H' || at(x, y - 1) === 'H') && !SOLID(at(x, y - 1))) push(x, y - 1);
      if (at(x, y + 1) === '=' || at(x, y + 1) === 'H') { const f = fall(x, y + 1); if (f != null) push(x, f); }
      for (let up = 1; up <= env.rise + env.grab; up++) {
        if (SOLID(at(x, y - up))) break;
        const ty = y - up; if (ty < 0) break;
        const grabOnly = up > env.rise, rr = env.reach(Math.min(up, env.rise));
        for (let dx = -rr; dx <= rr; dx++) {
          const tx = x + dx;
          if (!clearRow(ty, x, tx)) continue;
          if (grabOnly && !(standable(tx, ty) && SOLID(at(tx, ty + 1)) && !SOLID(at(tx - Math.sign(dx || 1), ty + 1)))) continue;
          if (standable(tx, ty)) push(tx, ty); else { const f = fall(tx, ty); if (f != null) push(tx, f); }
        }
      }
    }
    return { has: (x, y) => x >= 0 && y >= 0 && x < w && y < h && seen[y * w + x] === 1, standable };
  };
  // Which rooms, exits and pickups the start reaches. A room counts when a standing spot in it is reached.
  const audit = (grid, rooms, markers) => {
    const st = markers.find(m => m.type === 'Start'); if (!st) return { ok: false, lost: rooms };
    const R = reach(grid, [[st.x, st.y]]);
    const inRoom = r => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (R.has(x, y) && R.standable(x, y)) return true; return false; };
    const hid = new Set(rooms.filter(r => r.hidden).map(r => r.uid));
    const lost = rooms.filter(r => !r.hidden && !inRoom(r));
    const lostMarks = markers.filter(m => !hid.has(m.room) && /ExitDoor|Teleporter|Chest|RandomLoot|HealFountain/.test(m.type) && !R.has(m.x, m.y));
    return { ok: !lost.length && !lostMarks.length, lost, lostMarks, R };
  };
  // Repair: a floor opening whose room below cannot jump up into it gets a ladder, from the floor
  // below up to the level of a floor beside the shaft in the room above.
  const addShaftLadders = (grid, rooms, A) => {
    const W = grid[0].length, H = grid.length, reached = new Set(rooms.filter(r => !A.lost.includes(r)).map(r => r.uid));
    const air = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[y][x] === '.';
    let added = 0;
    for (const up of A.lost) for (const lo of rooms) {
      if (!reached.has(lo.uid) || lo.y !== up.y + up.h) continue;
      const xa = Math.max(up.x, lo.x), xb = Math.min(up.x + up.w, lo.x + lo.w), seam = lo.y;
      const cols = []; for (let x = xa; x < xb; x++) if (air(x, seam - 1) && air(x, seam)) cols.push(x);
      if (!cols.length) continue;
      const c = cols[cols.length >> 1];
      // Up to a floor beside the column (the ladder top is then level with it), the ceiling, or 12 cells.
      let top = seam - 1;
      while (air(c, top - 1) && top - 1 > Math.max(up.y, seam - 13) && !(A.R.standable(c - 1, top - 1) || A.R.standable(c + 1, top - 1))) top--;
      let bot = seam;
      while (air(c, bot + 1) && bot + 1 < lo.y + lo.h) bot++;
      for (let y = top; y <= bot; y++) grid[y][c] = 'H';
      added++;
    }
    return added;
  };

  const build = o => {
    const P = pool(o.templates);
    let lastFail = null;
    for (let k = 0; k <= (o.retries ?? 5); k++) {
      const seed = o.seed + k * 7919, rng = new Rand(seed), s = new Struct(seed, o.group);
      RECIPES[o.recipe](s, o.recipeOpts || {});
      const g = generate(s.root, P, seed, { maps: o.maps || GENMAP_TRY });
      if (!g.ok) continue;
      const B = o.border ?? 15, main = s.mainPath();
      const x0 = Math.min(...g.rooms.map(r => r.x)) - B, y0 = Math.min(...g.rooms.map(r => r.y)) - B;
      const W = Math.max(...g.rooms.map(r => r.x + r.tpl.w)) - x0 + B, H = Math.max(...g.rooms.map(r => r.y + r.tpl.h)) - y0 + B;
      const grid = Array.from({ length: H }, () => Array(W).fill('#'));
      const L = { at: (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? '#' : grid[y][x]) };
      for (const r of g.rooms) {
        r.x -= x0; r.y -= y0;
        const rows = variant(r.tpl, rng);
        for (let y = 0; y < r.tpl.h; y++) for (let x = 0; x < r.tpl.w; x++) grid[r.y + y][r.x + x] = rows[y][x];
        // Unused links are walled over.
        const used = new Set([r.plink, ...(r.clinks || [])]);
        for (const l of r.tpl.links) if (!used.has(l)) for (let i = 0; i < l.size; i++) {
          const [cx, cy] = l.side === 'L' ? [0, l.pos + i] : l.side === 'R' ? [r.tpl.w - 1, l.pos + i] : l.side === 'T' ? [l.pos + i, 0] : [l.pos + i, r.tpl.h - 1];
          grid[r.y + cy][r.x + cx] = '#';
        }
      }
      const rooms = g.rooms.map(r => ({ uid: r.node.uid, id: r.node.id, type: r.node.type, template: r.tpl.id, x: r.x, y: r.y, w: r.tpl.w, h: r.tpl.h,
        depth: r.node.depth(), hidden: r.node.flags.has('Hidden'), main: main.has(r.node), parent: r.node.parent && r.node.parent.uid, exitTo: r.node.exitTo, lock: r.node.lock }));
      const markers = [];
      for (const r of g.rooms) for (const m of r.tpl.markers || []) markers.push({ type: m.type, x: r.x + m.x, y: r.y + m.y, w: m.w, h: m.h, room: r.node.uid });
      // Prove the stitched level: every room, the exits and the pickups reachable from the start.
      let A = audit(grid, rooms, markers), ladders = 0;
      for (let pass = 0; !A.ok && pass < 4; pass++) { const n = addShaftLadders(grid, rooms, A); if (!n) break; ladders += n; A = audit(grid, rooms, markers); }
      if (!A.ok && o.mustReach !== false) { lastFail = { seed, lost: A.lost.map(r => r.type + '#' + r.uid), marks: A.lostMarks.map(m => m.type) }; continue; }
      const M = placeMobs(L, rooms, rng, o.mobs || {});
      return { ok: true, seed, recipe: o.recipe, w: W, h: H, grid: grid.map(r => r.join('')), rooms, mobs: M.mobs, markers, rng,
        stats: { tries: g.stats.tries, maxRepeat: g.repeats, seedRetries: k, ladders, reachOk: A.ok } };
    }
    return { ok: false, lastFail };
  };

  return { Rand, Struct, RECIPES, pool, flip, variant, generate, placeMobs, build, reach, audit, ROSTER };
})();
