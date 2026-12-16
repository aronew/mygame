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

The logic runs at a fixed 60 Hz. The movement numbers come from the level kit's
30 Hz values, converted to 60 Hz.
