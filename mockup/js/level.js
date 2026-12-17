'use strict';
// The test level, in the kit's grid vocabulary: # wall, . air, = one-way, H ladder, ~ water.
// Built from carve operations so rooms are easy to move while we tune.
G.C = { AIR: 0, SOLID: 1, ONEWAY: 2, LADDER: 3, WATER: 4 };

G.Level = class {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.c = new Uint8Array(w * h).fill(1);
    this.sky = new Uint8Array(w * h);      // skylight cells (bright openings to the surface)
    this.holes = [];                        // back-wall openings: {x, y, w, h} in px, arch-topped
    this.pillars = [];                      // architectural columns painted over holes: {x, w} px + room span
    this.lamps = []; this.lanterns = []; this.crystals = []; this.grates = [];
    this.fg = []; this.spawns = []; this.mobs = [];
    this.roll = new Uint8Array(w * h);      // roll-only gaps: one cell tall, passable only rolling
    this.doors = []; this.waystones = []; this.chests = []; this.pools = [];
    // Hand-placed architecture (the hall uses these; generated levels mostly leave them empty).
    this.courses = []; this.niches = []; this.pipes = []; this.vpipes = []; this.tilePipes = []; this.rings = [];
    this.deepY = Infinity; this.zones = null; this.rooms = null; this.busy = [];
    this.pw = w * G.CELL; this.ph = h * G.CELL;
  }
  at(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 1 : this.c[y * this.w + x]; }
  set(x, y, v) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = v; }
  rect(x, y, w, h, v) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, v); }
  carve(x, y, w, h) { this.rect(x, y, w, h, 0); }
  solidRect(x, y, w, h) { this.rect(x, y, w, h, 1); }
  oneway(x, y, w) { for (let i = x; i < x + w; i++) this.set(i, y, 2); }
  ladder(x, y0, y1) { for (let j = y0; j <= y1; j++) this.set(x, j, 3); }
  skylight(x, y, w, h) { this.rect(x, y, w, h, 0); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.sky[j * this.w + i] = 1; }
  isSolid(x, y) { return this.at(x, y) === 1; }
  isAirish(x, y) { const v = this.at(x, y); return v !== 1; }
  // Floor top surfaces a mob or hero can stand on (solid or one-way below an open cell).
  standable(x, y) { const v = this.at(x, y); return v === 1 || v === 2; }
  toAscii() {
    const ch = ['.', '#', '=', 'H', '~'];
    const rows = [];
    for (let y = 0; y < this.h; y++) { let r = ''; for (let x = 0; x < this.w; x++) r += ch[this.at(x, y)]; rows.push(r); }
    return rows;
  }
};

// The hand-built test hall.
G.buildLevel = () => {
  const C = G.CELL, lv = new G.Level(112, 50);
  lv.kind = 'hall';

  // A: entrance hall, lit by one skylight.
  lv.carve(2, 9, 32, 16);
  lv.solidRect(2, 21, 6, 4);
  lv.oneway(10, 21, 6);
  lv.skylight(15, 3, 3, 6);
  lv.holes.push({ x: 21 * C, y: 11 * C, w: 10 * C, h: 9 * C });

  // B: low corridor with a step.
  lv.carve(34, 16, 14, 9);
  lv.solidRect(41, 22, 7, 3);

  // C: the great hall, an arcade open to the salt vaults behind.
  lv.carve(48, 5, 46, 26);
  lv.solidRect(48, 22, 7, 9);
  lv.skylight(60, 1, 3, 4);
  lv.skylight(77, 1, 3, 4);
  lv.oneway(59, 27, 7);
  lv.oneway(68, 23, 8);
  lv.oneway(57, 19, 6);
  lv.oneway(66, 15, 7);
  lv.oneway(79, 16, 10);
  lv.oneway(82, 12, 6);
  lv.solidRect(80, 27, 6, 4);
  lv.ladder(89, 16, 30);
  lv.carve(90, 31, 4, 5);              // drop shaft into the cistern
  const bays = [[49.5, 55.5], [58.5, 65.5], [68.5, 75.5], [78.5, 85.5], [88.5, 93]];
  for (const [a, b] of bays) lv.holes.push({ x: a * C, y: 7 * C, w: (b - a) * C, h: 14.5 * C });
  for (const x of [56, 66, 76, 86]) lv.pillars.push({ x: x * C - 4, w: 2.5 * C + 8, y0: 5 * C, y1: 31 * C });

  // E: the brine cistern, with a pool and furnace grates; exit on the far right.
  lv.carve(58, 36, 51, 10);
  lv.rect(66, 46, 15, 2, 4);
  lv.oneway(70, 42, 6);
  lv.oneway(58, 41, 6);
  lv.holes.push({ x: 66 * C, y: 37 * C, w: 15 * C, h: 5.5 * C });
  lv.holes.push({ x: 83 * C, y: 37 * C, w: 12 * C, h: 6 * C });
  lv.pillars.push({ x: 81 * C - 4, w: 2 * C + 8, y0: 36 * C, y1: 46 * C });

  // Lights and set dressing (cell coordinates).
  lv.lamps.push([8, 17], [31, 19], [37, 20], [56.5, 25], [91, 24], [61, 38], [84, 41], [103, 40]);
  lv.lanterns.push({ x: 27, y: 9, len: 4 }, { x: 67, y: 5, len: 5.5 }, { x: 86.5, y: 5, len: 3.5 }, { x: 75, y: 36, len: 2.5 }, { x: 97, y: 36, len: 2 });
  lv.crystals.push({ x: 32, y: 25, s: 1 }, { x: 64.5, y: 31, s: 1.2 }, { x: 85, y: 12, s: 0.9 }, { x: 59.5, y: 46, s: 1.3 }, { x: 52.5, y: 22, s: 0.6 });
  lv.grates.push({ x: 95, y: 46, w: 2 }, { x: 100, y: 46, w: 2 });
  lv.doors.push({ x: 105, y: 41, w: 3, h: 5 });
  lv.waystones.push({ x: 51.5, y: 22 });
  lv.start = { x: 4.5, y: 21 };
  lv.pools.push({ x: 66, y: 46, w: 15, h: 2 });
  // Architecture painted on the back wall: string courses (px), niches with jars (px), pipes.
  lv.courses.push([48 * C, 94 * C, Math.round(21.6 * C)], [58 * C, 109 * C, Math.round(42.6 * C)]);
  lv.niches.push([5 * C, 13 * C, 46, 54], [38.5 * C, 17.6 * C, 34, 50], [101.5 * C, 37.5 * C, 40, 50]);
  lv.pipes.push([58 * C, 109 * C, Math.round(38.4 * C)], [34 * C, 48 * C, Math.round(17.2 * C)]);
  lv.vpipes.push([98 * C + 2, 38 * C, 46 * C]);
  lv.tilePipes.push([3, 13, 12], [34, 47, 18], [58, 108, 36], [96, 108, 43]);
  lv.rings.push([36, 25], [88, 46]);
  lv.deepY = 35 * C;
  lv.tileClear = [[89, 31, 2], [37.5, 25, 3], [89.5, 46, 3]];   // tileset look: keep props off these spots
  // Camera zones (cells): the view is clamped to the zone the hero is in, so rooms stay framed.
  lv.zones = [
    { x0: 0, y0: 2, x1: 34, y1: 26 }, { x0: 33, y0: 9, x1: 49, y1: 26 }, { x0: 86, y0: 0, x1: 96, y1: 47 },
    { x0: 47, y0: 0, x1: 95, y1: 32 }, { x0: 55, y0: 33, x1: 111, y1: 48 },
  ];
  lv.zoneAt = (x, y) => lv.zones.find(z => x >= z.x0 && x < z.x1 && y > z.y0 && y <= z.y1) || null;
  lv.areaOf = (b, look) => {
    if (look === 'tiles') {
      if (b.y >= 35) return ['Amber Sump', 'where the rot pools'];
      if (b.x >= 48) return ['The Outflow', 'mind the archers'];
      return ['Rot Cistern', 'tileset preview'];
    }
    if (b.y >= 35) return ['Brine Cistern', 'where the salt is boiled'];
    if (b.x >= 48) return ['The Arcade', 'mind the archers'];
    return ['Salt Cellars', 'test level'];
  };

  // Foreground silhouettes: kind, anchor cell, side ('top' hangs from above, 'bot' rises from below).
  lv.fg.push(['rope', 12, 9], ['rubble', 30, 25], ['chain', 58, 5], ['rubble', 91, 31], ['roots', 99, 36], ['chain', 44, 16]);

  // Enemies: kind, x, feet y.
  lv.mobs.push(['dummy', 25, 25], ['ghoul', 45, 22], ['ghoul', 63, 31], ['ghoul', 73, 31], ['ghoul', 83, 27], ['archer', 85, 16],
    ['archer', 60, 41], ['ghoul', 86, 46], ['brute', 99, 46]);
  return lv;
};
