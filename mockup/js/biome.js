'use strict';
// Biome = palette ramps + lighting + atmosphere. Everything is painted as luma and coloured here,
// so a new biome is mostly a new entry in this table.
G.MAT = { stone: 1, rock: 2, wood: 3, iron: 4, salt: 5, amber: 6, cloth: 7, sky: 8, rope: 9, glow: 10, bone: 11, copper: 12, ember: 13, portal: 14, void: 15 };

G.BIOMES = {
  salt: {
    name: 'Salt Cellars',
    ramps: {
      stone: [[0, '#050b13'], [0.18, '#0c1c2c'], [0.4, '#183650'], [0.6, '#285468'], [0.8, '#4a8290'], [1, '#a6d8d4']],
      rock: [[0, '#02050a'], [0.2, '#07111b'], [0.45, '#11283a'], [0.7, '#265062'], [0.88, '#5d9aa2'], [1, '#c4ece6']],
      wood: [[0, '#0a0605'], [0.25, '#24150f'], [0.5, '#432a1c'], [0.75, '#6e4a30'], [1, '#b68456']],
      iron: [[0, '#04060a'], [0.35, '#151d26'], [0.65, '#34424e'], [1, '#8b9ca8']],
      salt: [[0, '#14303b'], [0.35, '#3f7884'], [0.65, '#8cc6c8'], [0.85, '#cdeeea'], [1, '#ffffff']],
      amber: [[0, '#2a0e03'], [0.35, '#7a300a'], [0.65, '#e0822a'], [0.85, '#ffc15c'], [1, '#fff3c4']],
      cloth: [[0, '#0b0909'], [0.35, '#2e2420'], [0.65, '#5e4a3c'], [1, '#a48c70']],
      sky: [[0, '#6b3510'], [0.4, '#e0862c'], [0.7, '#ffc870'], [1, '#fffbe8']],
      rope: [[0, '#0a0806'], [0.5, '#3a2c1e'], [1, '#8a7050']],
      glow: [[0, '#0b2e3a'], [0.4, '#2c97a8'], [0.75, '#9df0f0'], [1, '#ffffff']],
      bone: [[0, '#1a1a1a'], [0.5, '#7d776a'], [1, '#e6dfcc']],
      copper: [[0, '#120806'], [0.35, '#4a2a1a'], [0.65, '#8a5634'], [1, '#e0a070']],
      ember: [[0, '#3a0a02'], [0.4, '#b8360a'], [0.7, '#ff8a26'], [1, '#fff0a0']],
      portal: [[0, '#06241c'], [0.4, '#178a6a'], [0.75, '#6cf0c0'], [1, '#f0fff8']],
      void: [[0, '#000000'], [1, '#05080c']],
    },
    // Parallax backdrop: deep fog colour ramp, darkest to lightest.
    backdrop: [[0, '#07131e'], [0.3, '#0f2636'], [0.55, '#1a3e50'], [0.8, '#2c6070'], [1, '#5c98a0']],
    sky: ['#050b14', '#0b1e2e', '#15394a', '#225564'],
    ambient: [0.42, 0.52, 0.64],
    sun: { color: [255, 186, 96], angle: 0.36 },     // light shafts, radians from vertical
    mist: [96, 170, 182],
    fogTop: [6, 12, 22], fogBottom: [60, 130, 145],
    hero: { body: [232, 226, 212], shade: [130, 128, 124], scarf: [214, 70, 52] },
  },
};
// Tileset preview: the Gemini sewer tiles keep their own colours, so this biome only sets the
// atmosphere around them (fog, parallax, ambient light) in the tileset's purple-brown and amber.
G.BIOMES.sewer = Object.assign({}, G.BIOMES.salt, {
  name: 'Rot Cistern',
  backdrop: [[0, '#0a0609'], [0.3, '#1b1118'], [0.55, '#2c1e25'], [0.8, '#44313a'], [1, '#6e5a54']],
  sky: ['#090508', '#170e14', '#271a1f', '#3a2a2c'],
  ambient: [0.6, 0.54, 0.56],
  sun: { color: [255, 180, 92], angle: 0.36 },
  mist: [150, 128, 84],
  fogTop: [10, 6, 10], fogBottom: [96, 74, 58],
});
G.biome = G.BIOMES.salt;
G.buildRamps = b => {
  const luts = [];
  for (const k in G.MAT) luts[G.MAT[k]] = G.lut(b.ramps[k]);
  return luts;
};
