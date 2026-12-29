// IDs from the 1.12.2 / 1.13 sounds.json boundary. Match whole events only:
// a pack may define its own event under any of these prefixes.
const modern = new Map<string, string>([
  ['entity.zombie.attack_door_wood', 'entity.zombie.attack_wooden_door'],
  ['entity.zombie.break_door_wood', 'entity.zombie.break_wooden_door'],
  ['entity.polar_bear.baby_ambient', 'entity.polar_bear.ambient_baby'],
  ['entity.villager.trading', 'entity.villager.trade'],
  ['entity.parrot.imitate.enderdragon', 'entity.parrot.imitate.ender_dragon'],
  ['entity.parrot.imitate.evocation_illager', 'entity.parrot.imitate.evoker'],
  ['entity.parrot.imitate.illusion_illager', 'entity.parrot.imitate.illusioner'],
  ['entity.parrot.imitate.magmacube', 'entity.parrot.imitate.magma_cube'],
  ['entity.parrot.imitate.vindication_illager', 'entity.parrot.imitate.vindicator'],
]);

function rename(from: string, to: string, actions: string, suffix = '') {
  for (const action of actions.split(' ')) modern.set(`${from}.${action}`, `${to}.${action}${suffix}`);
}

rename('block.enderchest', 'block.ender_chest', 'close open');
rename('block.cloth', 'block.wool', 'break fall hit place step');
rename('block.slime', 'block.slime_block', 'break fall hit place step');
rename('block.waterlily', 'block.lily_pad', 'place');
rename('block.wood_button', 'block.wooden_button', 'click_on click_off');
rename('block.wood_pressureplate', 'block.wooden_pressure_plate', 'click_on click_off');
rename('block.metal_pressureplate', 'block.metal_pressure_plate', 'click_on click_off');
rename('block.stone_pressureplate', 'block.stone_pressure_plate', 'click_on click_off');
rename('entity.armorstand', 'entity.armor_stand', 'break fall hit place');
rename('entity.bobber', 'entity.fishing_bobber', 'retrieve splash throw');
rename('entity.enderdragon', 'entity.ender_dragon', 'ambient death flap growl hurt shoot');
rename('entity.enderdragon_fireball', 'entity.dragon_fireball', 'explode');
rename('entity.endereye', 'entity.ender_eye', 'death launch');
rename('entity.endermen', 'entity.enderman', 'ambient death hurt scream stare teleport');
rename('entity.enderpearl', 'entity.ender_pearl', 'throw');
rename('entity.evocation_fangs', 'entity.evoker_fangs', 'attack');
rename('entity.evocation_illager', 'entity.evoker', 'ambient cast_spell death hurt prepare_attack prepare_summon prepare_wololo');
rename('entity.firework', 'entity.firework_rocket', 'blast blast_far large_blast large_blast_far launch shoot twinkle twinkle_far');
rename('entity.illusion_illager', 'entity.illusioner', 'ambient cast_spell death hurt mirror_move prepare_blindness prepare_mirror');
rename('entity.irongolem', 'entity.iron_golem', 'attack death hurt step');
rename('entity.itemframe', 'entity.item_frame', 'add_item break place remove_item rotate_item');
rename('entity.leashknot', 'entity.leash_knot', 'break place');
rename('entity.lightning', 'entity.lightning_bolt', 'impact thunder');
rename('entity.lingeringpotion', 'entity.lingering_potion', 'throw');
rename('entity.magmacube', 'entity.magma_cube', 'death hurt jump squish');
rename('entity.small_magmacube', 'entity.magma_cube', 'death hurt squish', '_small');
rename('entity.small_slime', 'entity.slime', 'death hurt jump squish', '_small');
rename('entity.snowman', 'entity.snow_golem', 'ambient death hurt shoot');
rename('entity.vindication_illager', 'entity.vindicator', 'ambient death hurt');

function reverse(ids: Map<string, string>) {
  return new Map([...ids].map(([old, current]) => [current, old]));
}

export const java113Events = modern;
export const java112Events = reverse(modern);

// Do not round-trip these through Bedrock: 1.8's neutral/hostile/player
// actions would collapse into the same event, for example.
export const java19Events = new Map([
  ['ambient.cave.cave', 'ambient.cave'],
  ['dig.glass', 'block.glass.break'],
  ['fireworks.blast', 'entity.firework_rocket.blast'],
  ['fireworks.blast_far', 'entity.firework_rocket.blast_far'],
  ['fireworks.largeblast', 'entity.firework_rocket.large_blast'],
  ['fireworks.largeblast_far', 'entity.firework_rocket.large_blast_far'],
  ['fireworks.launch', 'entity.firework_rocket.launch'],
  ['fireworks.twinkle', 'entity.firework_rocket.twinkle'],
  ['fireworks.twinkle_far', 'entity.firework_rocket.twinkle_far'],
  ['game.potion.smash', 'entity.splash_potion.break'],
  ['game.tnt.primed', 'entity.tnt.primed'],
  ['item.firecharge.use', 'item.firecharge.use'],
  ['mob.bat.loop', 'entity.bat.loop'],
  ['mob.wolf.howl', 'entity.wolf.howl'],
  ['mob.zombie.infect', 'entity.zombie.infect'],
  ['mob.zombie.metal', 'entity.zombie.attack_iron_door'],
  ['note.bassattack', 'block.note_block.bass'],
  ['random.successful_hit', 'entity.arrow.hit_player'],
]);
for (const actor of ['player', 'hostile', 'neutral']) {
  const group = actor === 'neutral' ? 'generic' : actor;
  for (const [old, action] of Object.entries({
    'hurt.fall.big': 'big_fall', 'hurt.fall.small': 'small_fall',
    swim: 'swim', 'swim.splash': 'splash', hurt: 'hurt', die: 'death',
  })) java19Events.set(`game.${actor}.${old}`, `entity.${group}.${action}`);
}
export const java18Events = reverse(java19Events);

export function originalJava18Case(id: string) {
  if (id === 'item.firecharge.use') return 'item.fireCharge.use';
  return id.replace(/^fireworks\.largeblast(_far)?$/, 'fireworks.largeBlast$1');
}

// 1.8 IDs differ from both the newer Java registry and Bedrock's event keys.
export const java18ToBedrock = new Map([
  ['ambient.cave.cave', 'ambient.cave'],
  ['dig.glass', 'random.glass'],
  ['fireworks.blast', 'firework.blast'],
  ['fireworks.largeblast', 'firework.large_blast'],
  ['fireworks.launch', 'firework.launch'],
  ['fireworks.twinkle', 'firework.twinkle'],
  ['mob.wither.idle', 'mob.wither.ambient'],
  ['mob.guardian.idle', 'mob.guardian.ambient'],
  ['mob.guardian.attack', 'mob.guardian.attack_loop'],
  ['mob.guardian.land.idle', 'mob.guardian.land_idle'],
  ['mob.guardian.land.hit', 'mob.guardian.land_hit'],
  ['mob.guardian.land.death', 'mob.guardian.land_death'],
  ['mob.guardian.elder.idle', 'mob.elderguardian.idle'],
  ['mob.guardian.elder.hit', 'mob.elderguardian.hit'],
  ['mob.guardian.elder.death', 'mob.elderguardian.death'],
  ['mob.guardian.curse', 'mob.elderguardian.curse'],
  ['mob.enderdragon.end', 'mob.enderdragon.death'],
  ['mob.enderdragon.wings', 'mob.enderdragon.flap'],
]);
export const bedrockToJava18 = reverse(java18ToBedrock);

// bedrock-samples v1.26.70.3, behavior_pack/entities/zombie_villager{,_v2}.json
// begin_transform_sound = remedy, transformation_sound = unfect. The transport
// mapping for these two IDs is reversed relative to both packs' resource events.
export const resourceEvents = new Map([
  ['entity.zombie_villager.cure', 'mob.zombie.remedy'],
  ['entity.zombie_villager.converted', 'mob.zombie.unfect'],
  ['entity.zombie.break_wooden_door', 'mob.zombie.woodbreak'],
  ['entity.ghast.hurt', 'mob.ghast.scream'],
  ['entity.ghast.shoot', 'mob.ghast.fireball'],
  ['entity.ghast.warn', 'mob.ghast.charge'],
  ['entity.ghast.scream', 'mob.ghast.affectionate_scream'],
  ['entity.skeleton_horse.hurt', 'mob.horse.skeleton.hit'],
  ['block.lava.pop', 'liquid.lavapop'],
]);
export const javaResourceEvents = reverse(resourceEvents);
