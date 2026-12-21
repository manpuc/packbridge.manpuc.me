import { describe, expect, it } from 'vitest';
import { downgradeLegacyPath, migrateJavaPath, normalizeLegacyPath } from './legacy';

describe('legacy path migration', () => {
  it('normalizes legacy blocks/items directories, renames, LabPBR suffixes, and mcmeta extensions', () => {
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/planks_oak.png', 4)).toBe(
      'assets/minecraft/textures/block/oak_planks.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/bow_standby.png', 15)).toBe(
      'assets/minecraft/textures/item/bow.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/planks_oak_s.png', 15)).toBe(
      'assets/minecraft/textures/block/oak_planks_s.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/fire_layer_0_n.png.mcmeta', 15)).toBe(
      'assets/minecraft/textures/block/fire_0_n.png.mcmeta'
    );
  });

  it('handles tallgrass/grass/short_grass and 1.13 pack_format=4 dye edge cases', () => {
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/tallgrass.png', 4)).toBe(
      'assets/minecraft/textures/block/grass.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/tallgrass.png', 21)).toBe(
      'assets/minecraft/textures/block/grass.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/tallgrass.png', 22)).toBe(
      'assets/minecraft/textures/block/short_grass.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/block/grass.png', 22)).toBe(
      'assets/minecraft/textures/block/short_grass.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/tallgrass.png', 3)).toBe(
      'assets/minecraft/textures/block/short_grass.png'
    );

    // pack_format 4 (1.13.x) uses rose_red / dandelion_yellow / cactus_green
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_red.png', 4)).toBe(
      'assets/minecraft/textures/item/rose_red.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_yellow.png', 4)).toBe(
      'assets/minecraft/textures/item/dandelion_yellow.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_green.png', 4)).toBe(
      'assets/minecraft/textures/item/cactus_green.png'
    );

    // pack_format 5+ (1.14+) uses modern dye names
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_red.png', 5)).toBe(
      'assets/minecraft/textures/item/red_dye.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_yellow.png', 5)).toBe(
      'assets/minecraft/textures/item/yellow_dye.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_green.png', 5)).toBe(
      'assets/minecraft/textures/item/green_dye.png'
    );

    // Unrelated paths are returned unchanged
    expect(normalizeLegacyPath('assets/minecraft/lang/en_us.json', 15)).toBe('assets/minecraft/lang/en_us.json');
  });

  it('downgrades modern block/item paths including 1.13 dyes, grass, LabPBR, and non-PNG fallbacks', () => {
    expect(downgradeLegacyPath('assets/minecraft/textures/block/oak_planks.png', 3)).toBe(
      'assets/minecraft/textures/blocks/planks_oak.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/block/grass.png', 3)).toBe(
      'assets/minecraft/textures/blocks/tallgrass.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/rose_red.png', 3)).toBe(
      'assets/minecraft/textures/items/dye_powder_red.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/dandelion_yellow.png', 3)).toBe(
      'assets/minecraft/textures/items/dye_powder_yellow.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/cactus_green.png', 3)).toBe(
      'assets/minecraft/textures/items/dye_powder_green.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/clownfish.png', 3)).toBe(
      'assets/minecraft/textures/items/fish_clownfish_raw.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/block/oak_planks_s.png.mcmeta', 3)).toBe(
      'assets/minecraft/textures/blocks/planks_oak_s.png.mcmeta'
    );

    // Non-PNG files still get folder structural downgrade
    expect(downgradeLegacyPath('assets/minecraft/textures/block/custom.json', 3)).toBe(
      'assets/minecraft/textures/blocks/custom.json'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/custom.tga', 3)).toBe(
      'assets/minecraft/textures/items/custom.tga'
    );
  });

  it('migrateJavaPath migrates only across the 1.12/1.13 pack_format boundary', () => {
    expect(migrateJavaPath('assets/minecraft/textures/blocks/planks_oak.png', 3, 4)).toBe(
      'assets/minecraft/textures/block/oak_planks.png'
    );
    expect(migrateJavaPath('assets/minecraft/textures/blocks/planks_oak.png', 3, 46)).toBe(
      'assets/minecraft/textures/block/oak_planks.png'
    );
    expect(migrateJavaPath('assets/minecraft/textures/block/oak_planks.png', 46, 3)).toBe(
      'assets/minecraft/textures/blocks/planks_oak.png'
    );

    // Same epoch transitions remain untouched
    expect(migrateJavaPath('assets/minecraft/textures/blocks/planks_oak.png', 1, 3)).toBe(
      'assets/minecraft/textures/blocks/planks_oak.png'
    );
    expect(migrateJavaPath('assets/minecraft/textures/block/oak_planks.png', 4, 46)).toBe(
      'assets/minecraft/textures/block/oak_planks.png'
    );
  });

  it('migrates previously missing 1.12.2 <-> 26.3 block/item names and respects version gates', () => {
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/wool_colored_silver.png', 84)).toBe(
      'assets/minecraft/textures/block/light_gray_wool.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/glass_red.png', 84)).toBe(
      'assets/minecraft/textures/block/red_stained_glass.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/concrete_white.png', 84)).toBe(
      'assets/minecraft/textures/block/white_concrete.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/grass_path_top.png', 4)).toBe(
      'assets/minecraft/textures/block/grass_path_top.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/grass_path_top.png', 84)).toBe(
      'assets/minecraft/textures/block/dirt_path_top.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/gold_sword.png', 84)).toBe(
      'assets/minecraft/textures/item/golden_sword.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/record_cat.png', 84)).toBe(
      'assets/minecraft/textures/item/music_disc_cat.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/sign.png', 4)).toBe(
      'assets/minecraft/textures/item/sign.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/sign.png', 84)).toBe(
      'assets/minecraft/textures/item/oak_sign.png'
    );

    expect(downgradeLegacyPath('assets/minecraft/textures/block/light_gray_wool.png', 3)).toBe(
      'assets/minecraft/textures/blocks/wool_colored_silver.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/block/red_stained_glass.png', 3)).toBe(
      'assets/minecraft/textures/blocks/glass_red.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/block/dirt_path_top.png', 3)).toBe(
      'assets/minecraft/textures/blocks/grass_path_top.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/golden_sword.png', 3)).toBe(
      'assets/minecraft/textures/items/gold_sword.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/music_disc_cat.png', 3)).toBe(
      'assets/minecraft/textures/items/record_cat.png'
    );
    expect(downgradeLegacyPath('assets/minecraft/textures/item/oak_sign.png', 3)).toBe(
      'assets/minecraft/textures/items/sign.png'
    );
  });

  it('distinguishes Java 1.13 from 1.14 using targetVersionId when pack_format is 4', () => {
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/stone_slab_side.png', 4, '1.13.2')).toBe(
      'assets/minecraft/textures/block/stone_slab_side.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/stone_slab_top.png', 4, '1.13.2')).toBe(
      'assets/minecraft/textures/block/stone_slab_top.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/sign.png', 4, '1.13.2')).toBe(
      'assets/minecraft/textures/item/sign.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_red.png', 4, '1.13.2')).toBe(
      'assets/minecraft/textures/item/rose_red.png'
    );

    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/stone_slab_side.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/block/smooth_stone_slab_side.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/blocks/stone_slab_top.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/block/smooth_stone.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/sign.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/item/oak_sign.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_red.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/item/red_dye.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_yellow.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/item/yellow_dye.png'
    );
    expect(normalizeLegacyPath('assets/minecraft/textures/items/dye_powder_green.png', 4, '1.14.4')).toBe(
      'assets/minecraft/textures/item/green_dye.png'
    );
  });
});
