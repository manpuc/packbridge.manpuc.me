// Verified 1:1 moves with identical image bytes on both sides of each pack
// format boundary. Restrict matching to the named vanilla assets.
type TextureAlias = { before: string; after: string; since: number };
const aliases = new Map<string, TextureAlias>();
function register(since: number, before: string, after: string) {
  const entry = { before, after, since };
  aliases.set(before, entry);
  aliases.set(after, entry);
}

register(4, 'entity/sign', 'entity/signs/oak');
// Only the ordinary arrow has a projectile slot in Java 1.8.
register(2, 'entity/arrow', 'entity/projectiles/arrow');
register(84, 'entity/enchanting_table_book', 'entity/enchantment/enchanting_table_book');
// Java 26.1, RP 84. See docs/entity-reference-audit.md for the pinned
// 1.21.11 / 26.1 tree comparison, including the pre-rename arrow filenames.
register(84, 'entity/projectiles/spectral_arrow', 'entity/projectiles/arrow_spectral');
register(84, 'entity/projectiles/tipped_arrow', 'entity/projectiles/arrow_tipped');
register(84, 'entity/armorstand/wood', 'entity/armorstand/armorstand');
register(84, 'entity/banner_base', 'entity/banner/banner_base');
register(84, 'entity/beacon_beam', 'entity/beacon/beacon_beam');
register(84, 'entity/end_gateway_beam', 'entity/end_portal/end_gateway_beam');
register(84, 'entity/end_portal', 'entity/end_portal/end_portal');
register(84, 'entity/experience_orb', 'entity/experience/experience_orb');
register(84, 'entity/guardian_beam', 'entity/guardian/guardian_beam');
register(84, 'entity/lead_knot', 'entity/lead_knot/lead_knot');
register(84, 'entity/minecart', 'entity/minecart/minecart');
register(84, 'entity/trident', 'entity/trident/trident');
register(84, 'entity/trident_riptide', 'entity/trident/trident_riptide');
for (const material of ['chainmail', 'diamond', 'gold', 'iron', 'netherite']) {
  register(42, 'models/armor/' + material + '_layer_1', 'entity/equipment/humanoid/' + material);
  register(42, 'models/armor/' + material + '_layer_2', 'entity/equipment/humanoid_leggings/' + material);
}
register(42, 'entity/elytra', 'entity/equipment/wings/elytra');
register(46, 'item/broken_elytra', 'item/elytra_broken');
register(32, 'item/scute', 'item/turtle_scute');
for (const kind of ['block', 'item']) register(69, kind + '/chain', kind + '/iron_chain');
for (const stem of ['creaking_heart', 'creaking_heart_top']) register(55, 'block/' + stem + '_active', 'block/' + stem + '_awake');
for (const motif of ['archer', 'arms_up', 'prize', 'skull']) register(15, 'item/pottery_shard_' + motif, 'item/' + motif + '_pottery_sherd');
for (const shield of ['shield_base', 'shield_base_nopattern']) {
  register(84, 'entity/' + shield, 'entity/shield/' + shield);
}
for (const cat of [
  'all_black', 'black', 'british_shorthair', 'calico', 'jellie', 'persian',
  'ragdoll', 'red', 'siamese', 'tabby', 'white',
]) {
  register(84, 'entity/cat/' + cat, 'entity/cat/cat_' + cat);
}
for (const pillar of ['quartz_pillar', 'purpur_pillar']) {
  register(88, 'block/' + pillar, 'block/' + pillar + '_side');
}

/** Keep color, animation and PBR companions together, regardless of the stem used by the table. */
export function javaTextureForFormat(path: string, format: number, version?: string): string {
  const match = /^(assets\/minecraft\/textures\/)(.+?)((?:_[ns])?\.png(?:\.mcmeta)?)$/.exec(path);
  if (!match) return path;
  const alias = aliases.get(match[2]);
  if (!alias || (alias.before === 'entity/sign' && format >= 88)) return path;
  // 1.13 and 1.14 share format 4. The wood-specific sign starts in 1.14.
  const useNew = format >= alias.since && !(alias.before === 'entity/sign' && version === '1.13.0');
  return match[1] + (useNew ? alias.after : alias.before) + match[3];
}

/** Cross-edition or changed-version packs only. Leave non-vanilla namespaces alone. */
export function unavailableEntityRole(path: string, sourceJava: number | undefined, targetJava: number | undefined): string | undefined {
  const match = /^(?:assets\/minecraft\/)?textures\/(entity\/.+?|items?\/trident)(?:_(?:n|s|normal|heightmap|mers?))?\.(?:png|tga|texture_set\.json(?:\.json)?)(?:\.mcmeta)?$/.exec(path);
  if (!match) return;
  const alias = aliases.get(match[1]);
  const role = alias?.before ?? match[1];
  const first = Math.min(sourceJava ?? Infinity, targetJava ?? Infinity);
  if (/^(?:entity\/trident(?:_riptide)?|items?\/trident)$/.test(role)) {
    if (first < 4) return 'Trident icons, held/thrown models and riptide were introduced in Java 1.13';
    if (sourceJava !== undefined && role === 'items/trident') {
      return 'Inactive Java trident icon. The vanilla item has used item/trident since Java 1.13';
    }
    if (alias && (sourceJava !== undefined && sourceJava >= alias.since ? alias.after : alias.before) !== match[1]) {
      return 'This trident path is inactive in the source version. Not substituted for the active model';
    }
  }
  if (role === 'entity/projectiles/spectral_arrow' || role === 'entity/projectiles/tipped_arrow') {
    if (first < 2) return 'Java 1.8 has no spectral or tipped arrows';
    if (targetJava === undefined) return 'No separate Bedrock projectile texture verified for this arrow variant. Normal arrow kept independent';
  }
  if (role === 'entity/end_gateway_beam') {
    if (first < 2) return 'Java 1.8 has no end gateway';
    if (targetJava === undefined) return 'No separate Bedrock end gateway beam texture verified';
  }
  if (role === 'entity/banner_base' && targetJava === undefined) return 'Java banner base and Bedrock pattern masks have no verified material mapping';
}
