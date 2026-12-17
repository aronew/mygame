# Salt Cellars: test level

A playable mockup for testing the art pipeline, movement and combat feel. The
hero is a capsule on purpose. The art is all original and drawn in code; no
sprites are loaded.

Open `index.html` in a browser. There is no build step and nothing to install.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Move | A / D or arrows | stick or d-pad |
| Jump, double jump | Space, K or Z | A |
| Attack (3-hit combo) | J, X or click | X |
| Roll (invulnerable, fits under 1-cell gaps) | Shift, L or C | B, RB or RT |
| Ground pound | S + attack in the air | down + X |
| Drop through planks | S + jump | down + A |
| Fall faster | hold S while falling | hold down |
| Cancel a roll | attack or jump late in the roll | X or A |
| Art look | G | |
| Map | Tab | View / Back |
| New generated level | N | |
| Test hall / generated level | H | |
| Ladder | W / S | up / down |
| Flask | E or Q | Y |
| Restart | R | |
| Tuning panel | T or ` | |
| Pause / mute | P or Esc / M | |

## Levels

By default you play a **generated level**, made the way the level kit makes
them. The hand-built **test hall** is still there (H, or the Level button).

- **Rooms.** `rooms/cellars.js` holds 144 original room templates made with
  the level kit's template maker (group cellars, seed 11). A room only carries
  collision, its doorways and markers (start, exits, waystones, chests,
  fountains, elite and boss spots). The art is placed later, by rule.
- **Stitching.** `js/levelgen.js` is a port of the kit's generator. A recipe
  builds a room tree (about 17 rooms for `start`): a spine from the entrance
  to the exits with side branches. Rooms are picked so their doorways line up
  without overlaps, repeats are penalised, and the best of 5 maps is kept.
  Unused doorways are walled over. Enemies are placed by the kit's budgets.
- **Every level is proven playable.** The generator runs the kit's reach model
  (the hero's measured jump, double jump, ledge grab, ladders, platforms and
  roll gaps) from the start. Every room, every exit, every waystone and every
  chest must be reachable. If a floor opening is too high to jump into, a ladder
  is added in the shaft. If a level still fails, the next seed is used.
- **Stricter rooms.** The kit's room maker checks doorway-to-doorway paths
  only. Our library was rebuilt with a stricter check as well: every mix of
  random blocks, floor openings tried one column at a time, and the start and
  pickups able to reach every doorway. Without it, about 2 in 3 stitched levels
  had a room you couldn't get to.
- **Dressing.** `js/gendress.js` turns markers into the start, exit doors,
  waystones, chests and fountains. It then dresses the level by reading the
  grid: wall lamps over floor runs, hanging lanterns under high ceilings, salt
  crystals, arches onto the parallax, pipes, foreground silhouettes and grates.
  Both art looks use it.
- **Map.** Tab shows the rooms you have visited: blue on navy with white
  outlines, plus you, waystones, chests and exits.
- **Links.** The URL hash keeps the level: `#seed=123`, `#hall`, and `#sewer`
  for the tileset look, combined with `&` (for example `#sewer&seed=123`).

Not in yet: spikes and traps, shops and merchants, key and ability gates (left
open), hidden doors, breakable floors, teleporting between waystones, and gold
(paid chests are free for now).

## Resolution: 32 px per cell

The frame is drawn at **32 pixels per cell**: a 30-cell-wide view is 960×540,
exactly half of 1080p, so it scales by whole numbers to 1080p and 4K. Movement
and level data are in cells, so the switch didn't change how anything plays.

The current art (the code-painted look and the 16×16 sewer tileset) is 16 px
art shown at 2×: each art pixel is 2×2, so it looks as it did. Anything made
at 32 px per cell shows at full detail. Characters, effects and text already
use the extra resolution.

To keep the 2× frame cheap, the sky, parallax and light map stay at
480×270 and are scaled up once, and HUD text is rendered once per string.

**Sizes for new art**
- A cell is 32×32 px. The hero is about 1.6 cells tall (52 px).
- Tiles: 32×32. Stamps (overlays that break up the grid): multiples of 32,
  plus odd-sized edge and corner pieces that overlap cell edges.
- Platforms: 2 cells tall (32×64 per piece), plank in the top cell, supports
  hanging into the one below.
- A room painting is the room's size in cells × 32. A typical 30×19-cell room
  is 960×608 px. With AI tools, generate at 2× or 4× and scale down.
- Keep glow and light as a separate image from the object, so the game can
  light the object and add the glow on top.

## How the art works

- Every surface is painted as luma plus a material id, then coloured through a
  per-biome gradient ramp with ordered dithering. Changing the biome means
  changing the ramps (`js/biome.js`), not repainting.
- Lighting is a light map: ambient light, plus additive lamp and shaft lights,
  multiplied onto the world. Emissive pixels and a bloom pass go on top.
- Depth comes from 3 parallax layers seen through fog, foreground silhouettes,
  ground mist and a vignette.
- Readability: the background is low contrast and collision is highest.
  Platforms and ladders sit in between, and enemies are the warmest, most
  saturated things on screen.

## Files

| File | Role |
|---|---|
| `js/core.js` | Shared helpers and the default tuning values |
| `js/biome.js` | Palettes for the biomes |
| `js/paint.js` | The luma and material painter |
| `js/level.js` | The level structure and the hand-built test hall |
| `rooms/cellars.js` | Room templates for generated levels |
| `js/levelgen.js` | The level kit's generator, ported: room tree, stitching, enemy placement, reach check |
| `js/gendress.js` | Turns a generated level into a playable, dressed level |
| `js/decor.js` | Paints the world |
| `js/backdrop.js` | Parallax layers |
| `js/render.js` | Lighting and the frame pipeline |
| `js/hero.js` | Movement and attacks |
| `js/mobs.js` | Enemy brain and enemy types |
| `js/body.js` | Collision |
| `js/fx.js` | Rationed slow motion, shake, particles and hit effects |
| `js/audio.js` | Synthesised sound |
| `js/input.js` | Keyboard, gamepad and touch |
| `js/hud.js` | On-screen UI |
| `js/game.js` | Game state and camera |
| `js/main.js` | Startup and the main loop |

## Feel

Measured with scripted input (`feel` numbers, 60 Hz):

| Measure | Now |
|---|---|
| Run start to 90% speed | 0.15 s |
| Turnaround to 90% speed | 0.13 s |
| Full / tap / double jump height | 1.93 / 1.17 / 3.84 cells |
| Full chain (light, light, finisher) | 1.02 s |
| Roll pressed after a hit lands | fires when the lock ends (0.17 s later) |
| Ghoul, mashing and rolling on its "!" | dead in about 2.5 s, no hits taken |

### Combat rules from the systems kit

- **Commit only after the hit lands.** Each strike is wind-up, hit, then lock.
  - During the wind-up, a roll or a jump cancels the swing.
  - Once the hit lands, you are committed for the lock: 0.15 s on light hits, 0.3 s on the finisher.
  - A roll pressed during the lock waits up to 0.3 s and fires when the lock ends.
  - A jump pressed during the lock is dropped.
- **The chain is remembered for 1 s** after a strike ends. A roll resets it.
- **Normal hits don't stop the screen.** Only the enemy struck freezes, for 3 to 6 frames, and shivers.
  - Whole-screen hitstop is a TUNE slider, off by default.
- **Being hit staggers you by the size of the hit.**
  - Under 10% of max life: 0.15 s. Up to 25%: 0.25 s. More: 0.5 s.
  - Each stagger in the last 5 s takes a quarter off the next one.
  - Then 0.5 s of invulnerability.
- **Slow motion is rationed.**
  - Crits get 0.12 s at 20% speed, shrinking with each crit in the last 3 s, so 10 crits in 1 s add up to 0.25 s.
  - A breach gets 0.05 s at 30%.
  - A hit for 30% of your life or more gets 0.3 s at 35%, plus gamepad rumble.
  - A request is ignored while a slower one runs.
- **Enemies get a micro-stun of up to 0.1 s per hit**, shrinking with repeated hits, during which they can't start an attack.
  - A long chain holds an enemy off for a while, but it always gets to swing back.
  - Watch for the "!" and roll.

### Our own additions

- Attacks step in toward the nearest enemy in front, so chains stay in range.
- Light hits make the enemy flinch, with little push; the finisher knocks it back.
- You can jump or attack out of the back part of a roll.
- Jumps hang briefly at the top while jump is held; holding down falls faster.
- Two air swings per jump float the hero for a moment.

The logic runs at a fixed 60 Hz. The movement numbers come from the level kit's
30 Hz values, converted to 60 Hz.
