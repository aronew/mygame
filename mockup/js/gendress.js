'use strict';
// A generated level as a playable G.Level: the merged grid becomes cells, the rooms' markers
// become the start, exit doors, waystones and chests, and the level is dressed by rules that read
// the grid (the level kit's approach: rooms carry only collision and markers; art is placed by rule).
G.GEN = { recipe: 'start', density: 0.7, border: 6 };

G.buildGenLevel = (seed, recipe = G.GEN.recipe) => {
  const L = G.LevelGen.build({ templates: G.ROOMS.cellars, group: 'cellars', recipe, seed, border: G.GEN.border, mobs: { density: G.GEN.density } });
  if (!L.ok) return null;
  const C = G.CELL, W = L.w, H = L.h, lv = new G.Level(W, H), rng = new G.LevelGen.Rand(seed * 31 + 7);
  Object.assign(lv, { kind: 'gen', seed: L.seed, recipe, stats: L.stats, roll: new Uint8Array(W * H), doors: [], waystones: [], chests: [],
    pools: [], courses: [], niches: [], pipes: [], vpipes: [], tilePipes: [], rings: [], deepY: Math.round(H * 0.55) * C });
  const code = { '#': 1, i: 1, '.': 0, r: 0, '=': 2, H: 3 };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = L.grid[y][x], i = y * W + x;
    lv.c[i] = code[ch] ?? 1;
    if (ch === 'r') lv.roll[i] = 1;
  }
  const at = (x, y) => lv.at(x, y), solid = (x, y) => at(x, y) === 1, air = (x, y) => at(x, y) === 0 && !lv.roll[y * W + x];
  const floorAt = (x, y) => air(x, y) && solid(x, y + 1);

  // ---------- rooms: camera zones from each room's open cells, names by depth ----------
  const maxD = Math.max(1, ...L.rooms.map(r => r.depth));
  lv.rooms = L.rooms.map(r => {
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (!solid(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return Object.assign({}, r, { zone: { x0: Math.max(r.x, x0 - 1), y0: Math.max(r.y, y0 - 2), x1: Math.min(r.x + r.w, x1 + 2), y1: Math.min(r.y + r.h, y1 + 2) } });
  });
  lv.roomAt = (x, y) => { for (const r of lv.rooms) if (x >= r.x && x < r.x + r.w && y > r.y && y <= r.y + r.h) return r; return null; };
  lv.zoneAt = (x, y) => { const r = lv.roomAt(x, y); return r ? r.zone : null; };
  const AREAS = {
    painted: [['Salt Cellars', 'generated from the level kit'], ['The Arcade', 'mind the archers'], ['Brine Works', 'where the salt is boiled'], ['The Deep Vaults', 'nearly out']],
    tiles: [['Rot Cistern', 'generated from the level kit'], ['The Outflow', 'mind the archers'], ['Amber Sump', 'where the rot pools'], ['The Deep Drain', 'nearly out']],
  };
  lv.areaOf = (b, look) => {
    const r = lv.roomAt(b.x, b.y); if (!r) return null;
    const k = Math.min(3, Math.floor((r.depth / (maxD + 1)) * 4));
    return AREAS[look === 'tiles' ? 'tiles' : 'painted'][k];
  };

  // ---------- markers ----------
  const fitDoor = (mx, my) => {
    let x0 = mx, x1 = mx;
    while (x1 - x0 < 2 && floorAt(x1 + 1, my)) x1++;
    while (x1 - x0 < 2 && floorAt(x0 - 1, my)) x0--;
    let h = 0; while (h < 5 && [...Array(x1 - x0 + 1)].every((_, k) => !solid(x0 + k, my - h))) h++;
    return { x: x0, y: my + 1 - h, w: x1 - x0 + 1, h };
  };
  lv.start = { x: 4, y: 4 };
  // Hidden rooms wait for hidden doors (not in yet): nothing is placed in them.
  const hidden = new Set(L.rooms.filter(r => r.hidden).map(r => r.uid));
  for (const m of L.markers) {
    if (hidden.has(m.room)) continue;
    const x = m.x + 0.5, y = m.y + 1;
    if (m.type === 'Start') lv.start = { x, y };
    else if (m.type === 'ExitDoor') lv.doors.push(fitDoor(m.x, m.y));
    else if (m.type === 'Teleporter') lv.waystones.push({ x, y });
    else if (/Chest|RandomLoot/.test(m.type)) lv.chests.push({ x, y, kind: m.type === 'CursedChest' ? 'cursed' : m.type === 'PaidChest' ? 'paid' : 'chest' });
    else if (m.type === 'HealFountain') lv.chests.push({ x, y, kind: 'fountain' });
    else if (m.type === 'EliteSpot' || m.type === 'BossSpot') lv.mobs.push(['brute', m.x, y]);
  }
  for (const m of L.mobs) if (!hidden.has(m.room)) lv.mobs.push([m.elite ? 'brute' : m.kind, m.x, m.y + 1]);
  // A training dummy on the entrance floor, a few cells from the start.
  {
    const sx = Math.floor(lv.start.x), sy = Math.floor(lv.start.y) - 1;
    for (const d of [6, -6, 8, -8, 5, -5]) if (floorAt(sx + d, sy) && floorAt(sx + d + Math.sign(d), sy) && !solid(sx + d, sy - 2)) { lv.mobs.unshift(['dummy', sx + d, sy + 1]); break; }
  }

  // ---------- dressing by rule ----------
  const busy = [];   // [x, y, r] in cells: keep props away from things you interact with
  busy.push([lv.start.x, lv.start.y, 2.5]);
  for (const d of lv.doors) busy.push([d.x + d.w / 2, d.y + d.h, 3]);
  for (const s of lv.waystones) busy.push([s.x, s.y, 2.5]);
  for (const c of lv.chests) busy.push([c.x, c.y, 2]);
  for (const m of lv.mobs) if (m[0] === 'dummy') busy.push([m[1] + 0.5, m[2], 1.5]);
  const free = (x, y, r = 0) => !busy.some(([bx, by, br]) => Math.abs(bx - x) < br + r && Math.abs(by - y) < 3);
  const spaced = (list, x, y, d) => !list.some(p => Math.hypot(p[0] - x, p[1] - y) < d);
  lv.busy = busy;
  const lampAt = [], lanternAt = [], crystalAt = [];
  for (const r of lv.rooms) {
    const x0 = r.x + 1, x1 = r.x + r.w - 1, y0 = r.y + 1, y1 = r.y + r.h - 1;
    // Floor runs.
    const runs = [];
    for (let y = y0; y < y1; y++) { let s = -1; for (let x = x0; x <= x1; x++) { const ok = x < x1 && floorAt(x, y); if (ok && s < 0) s = x; if (!ok && s >= 0) { if (x - s >= 3) runs.push({ x0: s, x1: x, y }); s = -1; } } }
    // Wall lamps about 4 cells above the floor, every 10 to 14 cells.
    for (const run of runs) for (let x = run.x0 + 2 + rng.int(3); x < run.x1 - 1; x += 10 + rng.int(5)) {
      const ly = run.y - 3;
      if (![0, 1, 2, 3].every(k => !solid(x, ly - k + 1) && at(x, ly - k + 1) !== 3)) continue;
      if (!spaced(lampAt, x, ly, 9) || !free(x + 0.5, run.y + 1, 1)) continue;
      lampAt.push([x, ly]); lv.lamps.push([x + 0.5, ly]);
    }
    // Hanging lanterns under ceilings with room to swing.
    for (let y = y0; y < y1; y++) for (let x = x0 + 2; x < x1 - 2; x++) {
      if (!solid(x, y - 1) || !air(x, y)) continue;
      let fr = 0; while (fr < 12 && !solid(x, y + fr) && at(x, y + fr) !== 3) fr++;
      if (fr < 8 || rng.float() > 0.04 || !spaced(lanternAt, x, y, 16)) continue;
      lanternAt.push([x, y]); lv.lanterns.push({ x: x + 0.5, y, len: 1.5 + rng.float() * Math.min(3.5, fr - 7) });
    }
    // Salt crystals on a few floors.
    for (const run of runs) if (run.x1 - run.x0 >= 5 && rng.chance(0.3)) {
      const x = run.x0 + 1 + rng.int(run.x1 - run.x0 - 2);
      if (free(x + 0.5, run.y + 1, 1) && spaced(crystalAt, x, run.y, 12)) { crystalAt.push([x, run.y]); lv.crystals.push({ x: x + 0.5, y: run.y + 1, s: 0.6 + rng.float() * 0.7 }); }
    }
    // Back-wall openings (arches onto the parallax) in rooms with open wall space.
    if (/Combat|Entrance|Exit|Treasure|Teleport|EliteRoom|Shop/.test(r.type)) {
      const holes = [], want = Math.min(4, Math.floor((r.w * r.h) / 260));
      for (let tries = 0; tries < 60 && holes.length < want; tries++) {
        const w = 4 + rng.int(4), h = 6 + rng.int(5), hx = x0 + 1 + rng.int(Math.max(1, r.w - w - 3)), hy = y0 + rng.int(Math.max(1, r.h - h - 3));
        let ok = true;
        for (let y = hy - 1; y <= hy + h && ok; y++) for (let x = hx - 1; x <= hx + w && ok; x++) if (at(x, y) !== 0 || lv.roll[y * W + x]) ok = false;
        if (ok) ok = [...Array(w)].some((_, k) => solid(hx + k, hy + h + 1) || solid(hx + k, hy + h + 2));   // sits near a floor
        if (!ok || holes.some(o => hx < o.x + o.w + 3 && o.x < hx + w + 3 && hy < o.y + o.h + 2 && o.y < hy + h + 2)) continue;
        holes.push({ x: hx, y: hy, w, h });
      }
      for (const o of holes) lv.holes.push({ x: o.x * C, y: o.y * C, w: o.w * C, h: (o.h + 0.5) * C });
    }
    // A pipe run along some back walls.
    if (rng.chance(0.35)) {
      for (let tries = 0; tries < 20; tries++) {
        const y = y0 + 1 + rng.int(Math.max(1, r.h - 4));
        let s = -1, best = null;
        for (let x = x0; x <= x1; x++) { const ok = x < x1 && at(x, y) === 0 && at(x, y + 1) !== 3 && !solid(x, y + 1) && !solid(x, y + 2); if (ok && s < 0) s = x; if (!ok && s >= 0) { if (x - s >= 8 && (!best || x - s > best[1] - best[0])) best = [s, x]; s = -1; } }
        if (best) { lv.pipes.push([best[0] * C, best[1] * C, y * C + 5]); lv.tilePipes.push([best[0], best[1] - 1, y]); break; }
      }
    }
    // Foreground silhouettes now and then.
    if (rng.chance(0.45)) {
      const ceil = [], flr = [];
      for (let y = y0; y < y1; y++) for (let x = x0 + 1; x < x1 - 1; x++) { if (solid(x, y - 1) && air(x, y)) ceil.push([x, y]); if (floorAt(x, y)) flr.push([x, y + 1]); }
      if (ceil.length && rng.chance(0.6)) { const [x, y] = rng.pick(ceil); lv.fg.push([rng.pick(['rope', 'chain', 'roots']), x, y]); }
      else if (flr.length) { const [x, y] = rng.pick(flr); if (free(x, y, 2)) lv.fg.push(['rubble', x, y]); }
    }
  }
  // A few furnace grates set into combat-room floors.
  for (const r of rng.shuffle(lv.rooms.filter(q => q.type === 'Combat')).slice(0, 3)) {
    for (let tries = 0; tries < 30; tries++) {
      const x = r.x + 2 + rng.int(Math.max(1, r.w - 5)), y = r.y + 2 + rng.int(Math.max(1, r.h - 3));
      if (floorAt(x, y - 1) && floorAt(x + 1, y - 1) && solid(x, y) && solid(x + 1, y) && free(x + 1, y, 1)) { lv.grates.push({ x, y, w: 2 }); break; }
    }
  }
  return lv;
};
