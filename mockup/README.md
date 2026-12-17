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
| Roll (invulnerable) | Shift, L or C | B, RB or RT |
| Ground pound | S + attack in the air | down + X |
| Drop through planks | S + jump | down + A |
| Fall faster | hold S while falling | hold down |
| Cancel a roll | attack or jump late in the roll | X or A |
| Art look | G | |
| Ladder | W / S | up / down |
| Flask | E or Q | Y |
| Restart | R | |
| Tuning panel | T or ` | |
| Pause / mute | P or Esc / M | |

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
| `js/level.js` | The level layout |
| `js/decor.js` | Paints the world |
| `js/backdrop.js` | Parallax layers |
| `js/render.js` | Lighting and the frame pipeline |
| `js/hero.js` | Movement and attacks |
| `js/mobs.js` | Enemy brain and enemy types |
| `js/body.js` | Collision |
| `js/fx.js` | Hitstop, shake and particles |
| `js/audio.js` | Synthesised sound |
| `js/input.js` | Keyboard, gamepad and touch |
| `js/hud.js` | On-screen UI |
| `js/game.js` | Game state and camera |
| `js/main.js` | Startup and the main loop |

## Feel

Measured with scripted input (`feel` numbers, 60 Hz):

| Measure | Now | Before the feel pass |
|---|---|---|
| Run start to 90% speed | 0.15 s | 0.50 s |
| Turnaround to 90% speed | 0.13 s | 0.73 s |
| Full / tap / double jump height | 1.93 / 1.17 / 3.84 cells | 1.91 / 1.17 / 3.78 |
| Ghoul killed by holding a combo | 1.3 s | never (knockback broke the string) |
| Attack or jump pressed during a roll | cancels out of the roll | dropped |

What makes up the feel:
- Attacks step in toward the nearest enemy in front, so strings stay in range.
- Light hits hold the target in a short hitstun; the finisher knocks it back.
- A combo continues if you attack within 0.28 s after a swing ends.
- Hits freeze for 3 to 8 frames by weight, kick the camera and flash an impact star.
- Jumps hang briefly at the top while jump is held; holding down falls faster.
- Two air swings per jump float the hero for a moment.

The logic runs at a fixed 60 Hz. The movement numbers come from the level kit's
30 Hz values, converted to 60 Hz.
