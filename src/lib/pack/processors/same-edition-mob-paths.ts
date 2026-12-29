// Only selected releases are listed. A missing slot is not a request to paint
// an adult, baby or another variant with the closest-looking texture.
type Stage = [since: string, name: string];
type Slots = Map<string, Stage[]>;
export const javaMobSlots: Slots = new Map();
export const bedrockMobSlots: Slots = new Map();

function slot(index: Slots, ...stages: Stage[]) {
  for (const [, name] of stages) if (name) index.set(name, stages);
}

function java(...stages: Stage[]) {
  slot(javaMobSlots, ...stages);
}

function bedrock(...stages: Stage[]) {
  slot(bedrockMobSlots, ...stages);
}

const colors = 'black blue brown cyan gray green light_blue light_gray lime magenta orange pink purple red white yellow'.split(' ');
for (const color of colors) {
  java(['1.11.0', 'llama/decor/decor_' + (color === 'light_gray' ? 'silver' : color)],
    ['1.13.0', 'llama/decor/' + color], ['1.21.2', 'equipment/llama_body/' + color]);
  java(['1.21.6', 'equipment/happy_ghast_body/' + color + '_harness']);
  bedrock(['1.26.50', 'harness/harness_' + color]);
}
for (const color of ['brown', 'creamy', 'gray', 'white']) {
  const name = 'llama/llama_' + color;
  java(['1.11.0', name], ['1.13.0', 'llama/' + color], ['26.1.0', name]);
}
for (const material of ['chainmail', 'diamond', 'gold', 'iron', 'leather', 'netherite']) {
  const start = material === 'netherite' ? '1.16.0' : '1.8.0';
  for (const suffix of material === 'leather' ? ['', '_overlay'] : ['']) {
    java([start, 'models/armor/' + material + '_layer_1' + suffix], ['1.21.2', 'equipment/humanoid/' + material + suffix]);
    java([start, 'models/armor/' + material + '_layer_2' + suffix], ['1.21.2', 'equipment/humanoid_leggings/' + material + suffix]);
  }
}
for (const material of ['diamond', 'gold', 'iron', 'leather']) {
  java([material === 'leather' ? '1.14.0' : '1.8.0', 'horse/armor/horse_armor_' + material],
    ['1.21.2', 'equipment/horse_body/' + material]);
}
for (const cat of ['black', 'red', 'siamese', 'all_black', 'british_shorthair', 'calico', 'jellie', 'persian', 'ragdoll', 'tabby', 'white']) {
  java([['black', 'red', 'siamese'].includes(cat) ? '1.8.0' : '1.14.0', 'cat/' + cat], ['26.1.0', 'cat/cat_' + cat]);
}
for (const variant of ['aggressive', 'brown', 'lazy', 'playful', 'weak', 'worried']) {
  java(['1.14.0', 'panda/' + variant + '_panda'], ['26.1.0', 'panda/panda_' + variant]);
}
for (const state of ['exposed', 'oxidized', 'weathered']) {
  for (const layer of ['', '_eyes']) {
    java(['1.21.9', 'copper_golem/' + state + '_copper_golem' + layer], ['26.1.0', 'copper_golem/copper_golem' + layer + '_' + state]);
  }
}
bedrock(['1.12.0', 'wolf/wolf_tame']);
bedrock(['1.12.0', 'pig/pig'], ['1.26.50', 'pig/pig_v3']);
bedrock(['1.12.0', 'pig/pig_saddle'], ['1.26.50', 'saddle_v2']);
for (const color of ['ashen', 'black', 'chestnut', 'rusty', 'snowy', 'spotted', 'striped', 'woods']) {
  for (const state of ['', '_angry', '_tame']) {
    const name = 'wolf/wolf_' + color + state;
    java(['1.20.5', name]);
    bedrock(['1.20.80', name]);
  }
}

java(['1.11.0', 'illager/fangs'], ['1.13.0', 'illager/evoker_fangs']);
java(['1.12.2', 'illager/illusionist'], ['1.13.0', 'illager/illusioner']);
java(['1.11.0', 'shulker/shulker_silver'], ['1.13.0', 'shulker/shulker_light_gray']);
java(['1.8.0', 'snowman'], ['1.13.0', 'snow_golem'], ['26.1.0', 'snow_golem/snow_golem']);
java(['1.8.0', 'iron_golem'], ['1.15.0', 'iron_golem/iron_golem']);
java(['1.8.0', 'squid'], ['1.17.0', 'squid/squid']);
java(['1.9.0', 'elytra'], ['1.21.2', 'equipment/wings/elytra']);
java(['1.14.0', 'llama/decor/trader_llama'], ['1.21.2', 'equipment/llama_body/trader_llama']);
java(['1.20.5', 'wolf/wolf_armor'], ['1.21.2', 'equipment/wolf_body/armadillo_scute']);
java(['1.20.5', 'wolf/wolf_armor_overlay'], ['1.21.2', 'equipment/wolf_body/armadillo_scute_overlay']);
java(['1.13.0', 'models/armor/turtle_layer_1'], ['1.21.2', 'equipment/humanoid/turtle_scute']);
java(['1.8.0', 'chicken'], ['1.21.5', 'chicken/temperate_chicken'], ['26.1.0', 'chicken/chicken_temperate']);
java(['1.16.0', 'strider/strider_saddle'], ['1.21.5', 'equipment/strider_saddle/saddle']);
java(['1.20.5', 'armadillo'], ['26.1.0', 'armadillo/armadillo']);
java(['1.8.0', 'armorstand/wood'], ['26.1.0', 'armorstand/armorstand']);
java(['1.8.0', 'bat'], ['26.1.0', 'bat/bat']);
java(['1.8.0', 'blaze'], ['26.1.0', 'blaze/blaze']);
java(['1.21.5', 'chicken/cold_chicken'], ['26.1.0', 'chicken/chicken_cold']);
java(['1.21.5', 'chicken/warm_chicken'], ['26.1.0', 'chicken/chicken_warm']);
java(['1.14.0', 'cow/brown_mooshroom'], ['26.1.0', 'cow/mooshroom_brown']);
java(['1.21.5', 'cow/cold_cow'], ['26.1.0', 'cow/cow_cold']);
java(['1.8.0', 'cow/mooshroom'], ['1.14.0', 'cow/red_mooshroom'], ['26.1.0', 'cow/mooshroom_red']);
java(['1.21.5', 'cow/temperate_cow'], ['26.1.0', 'cow/cow_temperate']);
java(['1.21.5', 'cow/warm_cow'], ['26.1.0', 'cow/cow_warm']);
java(['1.13.0', 'dolphin'], ['26.1.0', 'dolphin/dolphin']);
java(['1.8.0', 'endermite'], ['26.1.0', 'endermite/endermite']);
java(['1.14.0', 'fox/snow_fox'], ['26.1.0', 'fox/fox_snow']);
java(['1.14.0', 'fox/snow_fox_sleep'], ['26.1.0', 'fox/fox_snow_sleep']);
java(['1.19.0', 'frog/cold_frog'], ['26.1.0', 'frog/frog_cold']);
java(['1.19.0', 'frog/temperate_frog'], ['26.1.0', 'frog/frog_temperate']);
java(['1.19.0', 'frog/warm_frog'], ['26.1.0', 'frog/frog_warm']);
java(['1.8.0', 'guardian'], ['26.1.0', 'guardian/guardian']);
java(['1.8.0', 'guardian_beam'], ['26.1.0', 'guardian/guardian_beam']);
java(['1.8.0', 'guardian_elder'], ['26.1.0', 'guardian/guardian_elder']);
java(['1.11.0', 'llama/spit'], ['26.1.0', 'llama/llama_spit']);
java(['1.13.0', 'phantom'], ['26.1.0', 'phantom/phantom']);
java(['1.13.0', 'phantom_eyes'], ['26.1.0', 'phantom/phantom_eyes']);
java(['1.21.5', 'pig/cold_pig'], ['26.1.0', 'pig/pig_cold']);
java(['1.8.0', 'pig/pig'], ['1.21.5', 'pig/temperate_pig'], ['26.1.0', 'pig/pig_temperate']);
java(['1.21.5', 'pig/warm_pig'], ['26.1.0', 'pig/pig_warm']);
java(['1.8.0', 'silverfish'], ['26.1.0', 'silverfish/silverfish']);
java(['1.8.0', 'slime/magmacube']);
java(['1.8.0', 'sign'], ['1.14.0', 'signs/oak'], ['26.2.0', '']);
java(['1.8.0', 'spider_eyes'], ['26.1.0', 'spider/spider_eyes']);
java(['1.13.0', 'turtle/big_sea_turtle'], ['26.1.0', 'turtle/turtle']);
java(['1.14.0', 'wandering_trader'], ['26.1.0', 'wandering_trader/wandering_trader']);
java(['1.8.0', 'witch'], ['26.1.0', 'witch/witch']);
java(['1.8.0', 'pig/pig_saddle'], ['1.21.5', 'equipment/pig_saddle/saddle']);
java(['1.8.0', 'sheep/sheep_fur'], ['1.21.5', 'sheep/sheep_wool']);

bedrock(['1.12.0', 'chicken'], ['1.26.50', 'chicken/chicken']);
bedrock(['1.12.0', 'polarbear'], ['1.26.50', 'polar_bear']);
bedrock(['1.12.0', 'wither_boss/wither_armor'], ['1.14.0', 'wither_boss/wither_armor_white']);
bedrock(['1.12.0', 'slime/magmacube'], ['1.26.50', 'slime/magmacube_v2']);

// NPC skin identifiers on Bedrock are case-sensitive.
for (const group of ['apiary', 'construction', 'teacher', 'Agriculture', 'BusinessMobs', 'EverydayBusiness', 'Kiosk']) {
  const since = /^[A-Z]/.test(group) ? '1.20.0' : '1.19.0';
  for (let i = 1; i <= (group === 'Agriculture' ? 10 : 5); i++) {
    bedrock([since, 'npc/npc_' + group + '_' + i]);
  }
}

// No compatible target outside these ranges. Keep the original bytes and report the gap.
function available(index: Slots, since: string, names: string, until?: string) {
  for (const name of names.trim().split(/\s+/)) {
    if (until) slot(index, [since, name], [until, '']);
    else slot(index, [since, name]);
  }
}

available(javaMobSlots, '1.8.0', 'enderdragon/dragon enderdragon/dragon_eyes enderdragon/dragon_exploding');
available(javaMobSlots, '1.8.0', `
  villager/butcher villager/farmer villager/librarian villager/priest villager/smith
`, '1.14.0');
available(javaMobSlots, '1.8.0', 'zombie_pigman', '1.16.0');
available(javaMobSlots, '1.8.0', 'zombie/zombie_villager', '1.17.0');
available(javaMobSlots, '1.8.0', 'cow/cow', '1.21.5');
available(javaMobSlots, '1.8.0', `
  rabbit/black rabbit/brown rabbit/caerbannog rabbit/gold rabbit/salt rabbit/toast rabbit/white
  rabbit/white_splotched
`, '26.1.0');
available(javaMobSlots, '1.9.0', `
  enderdragon/dragon_fireball shulker/spark zombie_villager/zombie_villager
`);
available(javaMobSlots, '1.9.0', 'shulker/endergolem', '1.11.0');
available(javaMobSlots, '1.9.0', `
  zombie_villager/zombie_butcher zombie_villager/zombie_farmer zombie_villager/zombie_librarian
  zombie_villager/zombie_priest zombie_villager/zombie_smith
`, '1.14.0');
available(javaMobSlots, '1.10.0', 'bear/polarbear skeleton/stray skeleton/stray_overlay zombie/husk');
available(javaMobSlots, '1.11.0', `
  illager/evoker illager/vex illager/vex_charging illager/vindicator shulker/shulker_black shulker/shulker_blue
  shulker/shulker_brown shulker/shulker_cyan shulker/shulker_gray shulker/shulker_green
  shulker/shulker_light_blue shulker/shulker_lime shulker/shulker_magenta shulker/shulker_orange
  shulker/shulker_pink shulker/shulker_purple shulker/shulker_red shulker/shulker_white shulker/shulker_yellow
`);
available(javaMobSlots, '1.11.0', 'llama/llama', '1.13.0');
available(javaMobSlots, '1.12.2', `
  parrot/parrot_blue parrot/parrot_green parrot/parrot_grey parrot/parrot_red_blue parrot/parrot_yellow_blue
`);
available(javaMobSlots, '1.13.0', `
  fish/cod fish/pufferfish fish/salmon fish/tropical_a fish/tropical_a_pattern_1 fish/tropical_a_pattern_2
  fish/tropical_a_pattern_3 fish/tropical_a_pattern_4 fish/tropical_a_pattern_5 fish/tropical_a_pattern_6
  fish/tropical_b fish/tropical_b_pattern_1 fish/tropical_b_pattern_2 fish/tropical_b_pattern_3
  fish/tropical_b_pattern_4 fish/tropical_b_pattern_5 fish/tropical_b_pattern_6 shulker/shulker zombie/drowned
  zombie/drowned_outer_layer
`);
available(javaMobSlots, '1.14.0', `
  cat/cat_collar fox/fox fox/fox_sleep illager/pillager illager/ravager panda/panda villager/profession/armorer
  villager/profession/butcher villager/profession/cartographer villager/profession/cleric
  villager/profession/farmer villager/profession/fisherman villager/profession/fletcher
  villager/profession/leatherworker villager/profession/librarian villager/profession/mason
  villager/profession/nitwit villager/profession/shepherd villager/profession/toolsmith
  villager/profession/weaponsmith villager/profession_level/diamond villager/profession_level/emerald
  villager/profession_level/gold villager/profession_level/iron villager/profession_level/stone
  villager/type/desert villager/type/jungle villager/type/plains villager/type/savanna villager/type/snow
  villager/type/swamp villager/type/taiga zombie_villager/profession/armorer zombie_villager/profession/butcher
  zombie_villager/profession/cartographer zombie_villager/profession/cleric zombie_villager/profession/farmer
  zombie_villager/profession/fisherman zombie_villager/profession/fletcher
  zombie_villager/profession/leatherworker zombie_villager/profession/librarian zombie_villager/profession/mason
  zombie_villager/profession/nitwit zombie_villager/profession/shepherd zombie_villager/profession/toolsmith
  zombie_villager/profession/weaponsmith zombie_villager/profession_level/diamond
  zombie_villager/profession_level/emerald zombie_villager/profession_level/gold
  zombie_villager/profession_level/iron zombie_villager/profession_level/stone zombie_villager/type/desert
  zombie_villager/type/jungle zombie_villager/type/plains zombie_villager/type/savanna zombie_villager/type/snow
  zombie_villager/type/swamp zombie_villager/type/taiga
`);
available(javaMobSlots, '1.15.0', `
  bee/bee bee/bee_angry bee/bee_angry_nectar bee/bee_nectar bee/bee_stinger iron_golem/iron_golem_crackiness_high
  iron_golem/iron_golem_crackiness_low iron_golem/iron_golem_crackiness_medium
`);
available(javaMobSlots, '1.16.0', `
  hoglin/hoglin hoglin/zoglin piglin/piglin piglin/zombified_piglin strider/strider strider/strider_cold
`);
available(javaMobSlots, '1.16.0', `
  models/armor/piglin_leather_layer_1 models/armor/piglin_leather_layer_1_overlay
`, '1.17.0');
available(javaMobSlots, '1.16.2', 'piglin/piglin_brute');
available(javaMobSlots, '1.17.0', `
  axolotl/axolotl_blue axolotl/axolotl_cyan axolotl/axolotl_gold axolotl/axolotl_lucy axolotl/axolotl_wild
  goat/goat squid/glow_squid
`);
available(javaMobSlots, '1.19.0', `
  allay/allay tadpole/tadpole warden/warden warden/warden_bioluminescent_layer warden/warden_heart
  warden/warden_pulsating_spots_1 warden/warden_pulsating_spots_2
`);
available(javaMobSlots, '1.19.3', 'camel/camel');
available(javaMobSlots, '1.19.4', 'sniffer/sniffer');
available(javaMobSlots, '1.20.3', 'breeze/breeze breeze/breeze_wind');
available(javaMobSlots, '1.20.5', `
  breeze/breeze_eyes skeleton/bogged skeleton/bogged_overlay wolf/wolf_armor_crackiness_high
  wolf/wolf_armor_crackiness_low wolf/wolf_armor_crackiness_medium
`);
available(javaMobSlots, '1.21.2', 'creaking/creaking creaking/creaking_eyes');
available(javaMobSlots, '1.21.5', `
  equipment/camel_saddle/saddle equipment/donkey_saddle/saddle equipment/horse_saddle/saddle
  equipment/mule_saddle/saddle equipment/skeleton_horse_saddle/saddle equipment/zombie_horse_saddle/saddle
  sheep/sheep_wool_undercoat
`);
available(javaMobSlots, '1.21.6', 'ghast/happy_ghast ghast/happy_ghast_baby ghast/happy_ghast_ropes');
available(javaMobSlots, '1.21.9', `
  copper_golem/copper_golem copper_golem/copper_golem_eyes equipment/horse_body/copper equipment/humanoid/copper
  equipment/humanoid_leggings/copper
`);
available(javaMobSlots, '1.21.11', `
  camel/camel_husk equipment/camel_husk_saddle/saddle equipment/horse_body/leather_overlay
  equipment/horse_body/netherite equipment/nautilus_body/copper equipment/nautilus_body/diamond
  equipment/nautilus_body/gold equipment/nautilus_body/iron equipment/nautilus_body/netherite
  equipment/nautilus_saddle/saddle nautilus/nautilus nautilus/nautilus_baby nautilus/zombie_nautilus
  nautilus/zombie_nautilus_coral skeleton/parched
`);
available(javaMobSlots, '26.1.0', `
  armadillo/armadillo_baby axolotl/axolotl_blue_baby axolotl/axolotl_cyan_baby axolotl/axolotl_gold_baby
  axolotl/axolotl_lucy_baby axolotl/axolotl_wild_baby bear/polarbear_baby bee/bee_angry_baby
  bee/bee_angry_nectar_baby bee/bee_baby bee/bee_nectar_baby camel/camel_baby cat/cat_all_black_baby
  cat/cat_black_baby cat/cat_british_shorthair_baby cat/cat_calico_baby cat/cat_collar_baby cat/cat_jellie_baby
  cat/cat_persian_baby cat/cat_ragdoll_baby cat/cat_red_baby cat/cat_siamese_baby cat/cat_tabby_baby
  cat/cat_white_baby cat/ocelot_baby chicken/chicken_cold_baby chicken/chicken_temperate_baby
  chicken/chicken_warm_baby cow/cow_cold_baby cow/cow_temperate_baby cow/cow_warm_baby cow/mooshroom_brown_baby
  cow/mooshroom_red_baby dolphin/dolphin_baby equipment/humanoid_baby/chainmail equipment/humanoid_baby/copper
  equipment/humanoid_baby/diamond equipment/humanoid_baby/gold equipment/humanoid_baby/iron
  equipment/humanoid_baby/leather equipment/humanoid_baby/leather_overlay equipment/humanoid_baby/netherite
  equipment/humanoid_baby/turtle_scute equipment/llama_body/trader_llama_baby fox/fox_baby fox/fox_sleep_baby
  fox/fox_snow_baby fox/fox_snow_sleep_baby goat/goat_baby hoglin/hoglin_baby hoglin/zoglin_baby
  horse/donkey_baby horse/horse_black_baby horse/horse_brown_baby horse/horse_chestnut_baby
  horse/horse_creamy_baby horse/horse_darkbrown_baby horse/horse_gray_baby horse/horse_markings_blackdots_baby
  horse/horse_markings_white_baby horse/horse_markings_whitedots_baby horse/horse_markings_whitefield_baby
  horse/horse_skeleton_baby horse/horse_white_baby horse/horse_zombie_baby horse/mule_baby llama/llama_brown_baby
  llama/llama_creamy_baby llama/llama_gray_baby llama/llama_white_baby panda/aggressive_panda_baby
  panda/brown_panda_baby panda/lazy_panda_baby panda/panda_baby panda/playful_panda_baby panda/weak_panda_baby
  panda/worried_panda_baby pig/pig_cold_baby pig/pig_temperate_baby pig/pig_warm_baby piglin/piglin_baby
  piglin/zombified_piglin_baby rabbit/rabbit_black rabbit/rabbit_black_baby rabbit/rabbit_brown
  rabbit/rabbit_brown_baby rabbit/rabbit_caerbannog rabbit/rabbit_caerbannog_baby rabbit/rabbit_gold
  rabbit/rabbit_gold_baby rabbit/rabbit_salt rabbit/rabbit_salt_baby rabbit/rabbit_toast rabbit/rabbit_toast_baby
  rabbit/rabbit_white rabbit/rabbit_white_baby rabbit/rabbit_white_splotched rabbit/rabbit_white_splotched_baby
  sheep/sheep_baby sheep/sheep_wool_baby sniffer/snifflet squid/glow_squid_baby squid/squid_baby
  strider/strider_baby strider/strider_cold_baby turtle/turtle_baby villager/baby/desert villager/baby/jungle
  villager/baby/plains villager/baby/savanna villager/baby/snow villager/baby/swamp villager/baby/taiga
  villager/villager_baby wolf/wolf_angry_baby wolf/wolf_ashen_angry_baby wolf/wolf_ashen_baby
  wolf/wolf_ashen_tame_baby wolf/wolf_baby wolf/wolf_black_angry_baby wolf/wolf_black_baby
  wolf/wolf_black_tame_baby wolf/wolf_chestnut_angry_baby wolf/wolf_chestnut_baby wolf/wolf_chestnut_tame_baby
  wolf/wolf_collar_baby wolf/wolf_rusty_angry_baby wolf/wolf_rusty_baby wolf/wolf_rusty_tame_baby
  wolf/wolf_snowy_angry_baby wolf/wolf_snowy_baby wolf/wolf_snowy_tame_baby wolf/wolf_spotted_angry_baby
  wolf/wolf_spotted_baby wolf/wolf_spotted_tame_baby wolf/wolf_striped_angry_baby wolf/wolf_striped_baby
  wolf/wolf_striped_tame_baby wolf/wolf_tame_baby wolf/wolf_woods_angry_baby wolf/wolf_woods_baby
  wolf/wolf_woods_tame_baby zombie/drowned_baby zombie/drowned_outer_layer_baby zombie/husk_baby
  zombie/zombie_baby zombie_villager/baby/desert zombie_villager/baby/jungle zombie_villager/baby/plains
  zombie_villager/baby/savanna zombie_villager/baby/snow zombie_villager/baby/swamp zombie_villager/baby/taiga
  zombie_villager/zombie_villager_baby
`);
available(javaMobSlots, '26.2.0', `
  sulfur_cube/sulfur_cube_inner sulfur_cube/sulfur_cube_inner_small sulfur_cube/sulfur_cube_outer
  sulfur_cube/sulfur_cube_outer_small
`);
available(javaMobSlots, '26.4.0', `
  zombie/frostbite zombie/frostbite_baby zombie/frostbite_outer_layer
`);

available(bedrockMobSlots, '1.14.0', `
  cow/brown_mooshroom fox/arctic_fox fox/fox villager2/levels/level_emerald villager2/levels/level_stone
  wither_boss/wither_armor_blue bee/bee bee/bee_angry bee/bee_angry_nectar bee/bee_nectar
`);
available(bedrockMobSlots, '1.16.0', `
  hoglin/hoglin piglin/piglin piglin/zombie_piglin strider/strider strider/strider_saddled
  strider/strider_suffocated strider/strider_suffocated_saddled zoglin/zoglin models/armor/netherite_1
  models/armor/netherite_2
`);
available(bedrockMobSlots, '1.17.0', `
  axolotl/axolotl_blue axolotl/axolotl_cyan axolotl/axolotl_gold axolotl/axolotl_lucy axolotl/axolotl_wild
  glow_squid/glow_squid goat/goat piglin/piglin_brute
`);
available(bedrockMobSlots, '1.19.0', `
  allay/allay frog/cold_frog frog/temperate_frog frog/warm_frog iron_golem/cracked_high iron_golem/cracked_low
  iron_golem/cracked_medium iron_golem/cracked_none iron_golem/iron_golem tadpole/tadpole warden/warden
  warden/warden_bioluminescent_layer warden/warden_ears warden/warden_heart warden/warden_pulsating_spots_1
  warden/warden_pulsating_spots_2 warden/warden_tendrils
`);
available(bedrockMobSlots, '1.20.0', 'camel/camel sniffer/sniffer');
available(bedrockMobSlots, '1.20.50', 'bat_v2 zombie_villager2/professions/unskilled');
available(bedrockMobSlots, '1.20.80', `
  armadillo wolf/wolf_armor wolf/wolf_armor_cracked_high wolf/wolf_armor_cracked_low
  wolf/wolf_armor_cracked_medium wolf/wolf_armor_cracked_none wolf/wolf_armor_dyed
`);
available(bedrockMobSlots, '1.21.0', `
  breeze/breeze breeze/breeze_eyes breeze/breeze_wind skeleton/bogged skeleton/bogged_clothes
`);
available(bedrockMobSlots, '1.21.50', 'creaking/creaking creaking/creaking_eyes');
available(bedrockMobSlots, '1.26.50', `
  armadillo/armadillo_baby axolotl/axolotl_blue_baby axolotl/axolotl_cyan_baby axolotl/axolotl_gold_baby
  axolotl/axolotl_lucy_baby axolotl/axolotl_wild_baby bee/bee_angry_baby bee/bee_angry_nectar_baby bee/bee_baby
  bee/bee_nectar_baby camel/camel_baby camel_husk/camel_husk cat/allblackcat_baby cat/allblackcat_tame_baby
  cat/britishshorthair_baby cat/britishshorthair_tame_baby cat/calico_baby cat/calico_tame_baby cat/jellie_baby
  cat/jellie_tame_baby cat/ocelot_baby cat/ocelot_tame_baby cat/persian_baby cat/persian_tame_baby
  cat/ragdoll_baby cat/ragdoll_tame_baby cat/redtabby_baby cat/redtabby_tame_baby cat/siamese_baby
  cat/siamese_tame_baby cat/tabby_baby cat/tabby_tame_baby cat/tuxedo_baby cat/tuxedo_tame_baby cat/white_baby
  cat/white_tame_baby chicken/chicken_cold chicken/chicken_cold_baby chicken/chicken_temperate_baby
  chicken/chicken_warm chicken/chicken_warm_baby copper_golem/copper_golem copper_golem/copper_golem_exposed
  copper_golem/copper_golem_eyes copper_golem/copper_golem_eyes_exposed copper_golem/copper_golem_eyes_oxidized
  copper_golem/copper_golem_eyes_weathered copper_golem/copper_golem_flower copper_golem/copper_golem_oxidized
  copper_golem/copper_golem_weathered cow/brown_mooshroom_v2 cow/cow_cold cow/cow_cold_baby
  cow/cow_temperate_baby cow/cow_v2 cow/cow_warm cow/cow_warm_baby cow/mooshroom_brown_baby
  cow/mooshroom_red_baby cow/mooshroom_v2 dolphin/dolphin_baby fox/fox_baby fox/fox_sleep_baby fox/fox_snow_baby
  fox/fox_snow_sleep_baby glow_squid/glow_squid_baby goat/goat_baby happy_ghast/ghastling happy_ghast/happy_ghast
  happy_ghast/happy_ghast_ropes hoglin/hoglin_baby horse2/armor/horse_armor_copper
  horse2/armor/horse_armor_netherite horse2/baby_horse_markings_blackdots horse2/baby_horse_markings_white
  horse2/baby_horse_markings_whitedots horse2/baby_horse_markings_whitefield horse2/donkey_baby
  horse2/horse_black_baby horse2/horse_brown_baby horse2/horse_chestnut_baby horse2/horse_creamy_baby
  horse2/horse_darkbrown_baby horse2/horse_gray_baby horse2/horse_skeleton_baby horse2/horse_white_baby
  horse2/horse_zombie_baby horse2/mule_baby llama/llama_brown_baby llama/llama_creamy_baby llama/llama_gray_baby
  llama/llama_white_baby llama/trader_llama_baby nautilus/armor/nautilus_armor_copper
  nautilus/armor/nautilus_armor_diamond nautilus/armor/nautilus_armor_gold nautilus/armor/nautilus_armor_iron
  nautilus/armor/nautilus_armor_netherite nautilus/nautilus nautilus/nautilus_baby nautilus/nautilus_saddle
  nautilus/zombie_nautilus nautilus/zombie_nautilus_coral panda/panda_aggressive_baby panda/panda_baby
  panda/panda_brown_baby panda/panda_lazy_baby panda/panda_playful_baby panda/panda_weak_baby
  panda/panda_worried_baby parched/parched pig/pig_cold pig/pig_cold_baby pig/pig_temperate_baby
  pig/pig_warm pig/pig_warm_baby piglin/piglin_baby piglin/zombie_piglin_baby polar_bear/polar_bear_baby
  rabbit/rabbit_black rabbit/rabbit_black_baby rabbit/rabbit_brown rabbit/rabbit_brown_baby rabbit/rabbit_gold
  rabbit/rabbit_gold_baby rabbit/rabbit_salt rabbit/rabbit_salt_baby rabbit/rabbit_toast rabbit/rabbit_toast_baby
  rabbit/rabbit_white rabbit/rabbit_white_baby rabbit/rabbit_white_splotched rabbit/rabbit_white_splotched_baby
  sheep/sheep_baby sniffer/snifflet squid/squid_baby strider/strider_baby strider/strider_cold_baby
  sulfur_cube/sulfur_cube_inner sulfur_cube/sulfur_cube_inner_small sulfur_cube/sulfur_cube_outer
  sulfur_cube/sulfur_cube_outer_small sulfur_cube/sulfur_cube_tnt turtle/sea_turtle_baby
  villager2/biomes/biome_desert_baby villager2/biomes/biome_jungle_baby villager2/biomes/biome_plains_baby
  villager2/biomes/biome_savanna_baby villager2/biomes/biome_snow_baby villager2/biomes/biome_swamp_baby
  villager2/biomes/biome_taiga_baby villager2/villager_baby wolf/wolf_angry_baby wolf/wolf_ashen_angry_baby
  wolf/wolf_ashen_baby wolf/wolf_ashen_tame_baby wolf/wolf_baby wolf/wolf_black_angry_baby wolf/wolf_black_baby
  wolf/wolf_black_tame_baby wolf/wolf_chestnut_angry_baby wolf/wolf_chestnut_baby wolf/wolf_chestnut_tame_baby
  wolf/wolf_collar_baby wolf/wolf_rusty_angry_baby wolf/wolf_rusty_baby wolf/wolf_rusty_tame_baby
  wolf/wolf_snowy_angry_baby wolf/wolf_snowy_baby wolf/wolf_snowy_tame_baby wolf/wolf_spotted_angry_baby
  wolf/wolf_spotted_baby wolf/wolf_spotted_tame_baby wolf/wolf_striped_angry_baby wolf/wolf_striped_baby
  wolf/wolf_striped_tame_baby wolf/wolf_tame_baby wolf/wolf_woods_angry_baby wolf/wolf_woods_baby
  wolf/wolf_woods_tame_baby zoglin/zoglin_baby zombie/drowned_baby zombie/husk_baby zombie/zombie_baby
  zombie_villager2/biomes/biome_desert_baby zombie_villager2/biomes/biome_jungle_baby
  zombie_villager2/biomes/biome_plains_baby zombie_villager2/biomes/biome_savanna_baby
  zombie_villager2/biomes/biome_snow_baby zombie_villager2/biomes/biome_swamp_baby
  zombie_villager2/biomes/biome_taiga_baby zombie_villager2/zombie-villager_baby models/armor/chainmail_baby
  models/armor/copper_1 models/armor/copper_2 models/armor/copper_baby models/armor/diamond_baby
  models/armor/gold_baby models/armor/iron_baby models/armor/leather_baby models/armor/netherite_baby
  models/armor/turtle_scute_baby
`);
available(bedrockMobSlots, '1.26.70', 'frostbite/frostbite frostbite/frostbite_baby');
