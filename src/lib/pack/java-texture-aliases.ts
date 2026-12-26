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
register(84, 'entity/enchanting_table_book', 'entity/enchantment/enchanting_table_book');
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

/** The mapping tables use the earlier stems. Keep color, animation and PBR companions together. */
export function javaTextureForFormat(path: string, format: number, version?: string): string {
  const match = /^(assets\/minecraft\/textures\/)(.+?)((?:_[ns])?\.png(?:\.mcmeta)?)$/.exec(path);
  if (!match) return path;
  const alias = aliases.get(match[2]);
  if (!alias || (alias.before === 'entity/sign' && format >= 88)) return path;
  // 1.13 and 1.14 share format 4. The wood-specific sign starts in 1.14.
  const useNew = format >= alias.since && !(alias.before === 'entity/sign' && version === '1.13.0');
  return match[1] + (useNew ? alias.after : alias.before) + match[3];
}
