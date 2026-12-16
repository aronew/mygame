SEWER DUNGEON 16x16 TILESET PACK (GODOT 4 & TILED)
==================================================

Files included:
- godot_sewer_terrain_16x16.png (128x96 px, 8x6 tiles, 16x16 grid)
  * Cols 0-3, Rows 0-3: Complete 4x4 foreground autotile block (floors, ceilings,
    left/right walls, outer corners, inner corners, solid interior fill)
  * Cols 0-3, Row 4: Thin 1-tile platforms & single rock block
  * Cols 4-7, Rows 0-3: Seamless 2x2 wrap-around background brick & cavern walls
  * Cols 4-7, Row 4: Horizontal rusted pipes & truss bridge
  * Row 5: Seamless amber liquid surface (cols 0-3), liquid fill (col 4),
    stone pillar top/base (cols 5-6), dark doorway void (col 7)
- godot_sewer_props_16x16.png (160x64 px, 10x4 tiles, 16x16 multiples)
  * Green torch (16x32), crate (16x16), alchemy vials (16x16), overflowing amber
    vat (32x32), sewer tunnel ring (48x32), stone arch (32x32), cobwebs (64x32),
    and ceiling/cliff overhangs.
- sewer_terrain_16x16.tsx & sewer_props_16x16.tsx: Ready-to-open Tiled tilesets
  with pre-mapped Terrain/Wang autotile brush and 16x16 collision boxes.

GODOT 4 QUICK SETUP:
1. Project Settings -> Rendering -> Textures -> Default Texture Filter: Nearest.
2. Add TileMapLayer nodes: Background, Props, Foreground (with Physics Layer 0).
3. Create a TileSet (Tile Size: 16x16), drag in godot_sewer_terrain_16x16.png
   and godot_sewer_props_16x16.png (Texture Region Size: 16x16).
4. Add Terrain Set 0 (Match Corners and Sides) and paint Cols 0-3, Rows 0-3
   to autotile floors, walls, ceilings, and corners automatically.
5. Add PointLight2D nodes (green on torches, warm amber over liquid/vat) for
   in-engine bloom & atmosphere.

TILED QUICK SETUP:
1. Keep the .tsx files in the same folder as the .png files.
2. Open Map -> Add External Tileset -> select sewer_terrain_16x16.tsx.
3. Select the Terrains tab -> "Cavern Rock" brush to paint rooms immediately.
