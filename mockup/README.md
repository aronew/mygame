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
