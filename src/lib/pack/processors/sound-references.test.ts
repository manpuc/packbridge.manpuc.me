import { expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { convertBuffer } from '../convert-core';
import { JAVA_VERSIONS } from '../versions';

const java = 'assets/minecraft/sounds.json';
const bedrock = 'sounds/sound_definitions.json';
const j = 'assets/minecraft/sounds/';
const b = 'sounds/';
const json = (v: unknown) => strToU8(JSON.stringify(v));
const sound = (name: string) => ({ sounds: [name] });
// Distinguishable synthetic payloads, no recordings or codec needed.
const a = strToU8('OggS-a');
const z = strToU8('OggS-z');
const root = (ambient: unknown) => json({ entity_sounds: { entities: { zombie: { events: { ambient } } } } });
const current = 'B1.26.70';
const old = 'J1.12.2';

async function convert(from: string, to: string, files: Record<string, Uint8Array>, reverse = false) {
  const src = from.slice(1);
  const dst = to.slice(1);
  const je = from.startsWith('J');
  const outJava = to.startsWith('J');
  const header: Record<string, Uint8Array> = je
    ? { 'pack.mcmeta': json({ pack: { pack_format: JAVA_VERSIONS.find(v => v.id === src)!.packFormat, description: 'S1' } }) }
    : { 'manifest.json': json({ header: { name: 'S1', min_engine_version: src.split('.').map(Number) } }) };
  const input = zipSync({ ...header, ...reverse ? Object.fromEntries(Object.entries(files).reverse()) : files });
  const { buffer, report } = await convertBuffer(input.slice().buffer, je ? 'test.zip' : 'test.mcpack', {
    direction: je ? outJava ? 'java-to-java' : 'java-to-bedrock' : outJava ? 'bedrock-to-java' : 'bedrock-to-bedrock',
    javaVersionId: outJava ? dst : je ? src : undefined,
    bedrockVersionId: !outJava ? dst : !je ? src : undefined,
    sourceJavaVersionId: je ? src : undefined,
    sourceBedrockVersionId: je ? undefined : src,
    enableGuiConversion: false, enableAudioReencode: false,
  });
  expect(report.errorCount).toBe(0);
  const out = unzipSync(buffer);
  const bytes = out[outJava ? java : bedrock];
  const data = bytes && JSON.parse(strFromU8(bytes));
  return { out, report, data, defs: data?.sound_definitions ?? data };
}

it('uses Java 1.12.2 triggers for thunder, impact, paintings and both zombie treatment phases', async () => {
  const ids = {
    'ambient.weather.thunder': 'entity.lightning.thunder',
    'ambient.weather.lightning.impact': 'entity.lightning.impact',
    'block.painting.place': 'entity.painting.place',
    'block.painting.break': 'entity.painting.break',
    'mob.zombie.remedy': 'entity.zombie_villager.cure',
    'mob.zombie.unfect': 'entity.zombie_villager.converted',
  };
  const input = Object.fromEntries(Object.keys(ids).map(id => [id, sound('sounds/fx/' + id)]));
  const { defs } = await convert(current, old, { [bedrock]: json({ sound_definitions: input }) });
  for (const [be, je] of Object.entries(ids)) expect(defs[je]).toEqual({ replace: true, sounds: ['fx/' + be] });
  const back = await convert(old, current, { [java]: json(defs) });
  for (const [be, event] of Object.entries(input)) expect(back.defs[be]?.sounds).toEqual(event.sounds);
});

it.each([
  ['J1.8.0', 'J1.9.0', 'ambient.weather.thunder', 'entity.lightning.thunder'],
  [old, 'J1.13.0', 'entity.lightning.thunder', 'entity.lightning_bolt.thunder'],
  ['J1.13.0', old, 'entity.zombie.attack_wooden_door', 'entity.zombie.attack_door_wood'],
  ['J1.8.0', old, 'mob.guardian.idle', 'entity.guardian.ambient'],
  ['J1.8.0', old, 'mob.zombie.remedy', 'entity.zombie_villager.cure'],
])('moves Java definitions and event references together %s → %s (%s)', async (src, dst, before, after) => {
  const { defs } = await convert(src, dst, { [java]: json({
    [before]: { replace: false, sounds: ['fx/demo'] },
    link: { sounds: [{ type: 'event', name: 'minecraft:' + before, weight: 2 }, { type: 'event', name: 'other:' + before }] },
  }) });
  expect(defs[after]).toMatchObject({ replace: false, sounds: ['fx/demo'] });
  expect(defs[before]).toBeUndefined();
  expect(defs.link.sounds).toEqual([{ type: 'event', name: after, weight: 2 }, { type: 'event', name: 'other:' + before }]);
  const back = await convert(dst, src, { [java]: json(defs) });
  expect(back.defs.link.sounds[0].name).toBe(before);
  expect(back.defs[before].sounds).toEqual(['fx/demo']);
});

it.each([true, false])('binds the selected BE root trigger, not a dormant default (reverse %s)', async reverse => {
  const rows = [
    ['mob.zombie.say', sound('sounds/default')],
    ['probe.call', { sounds: [{ name: 'sounds/active', volume: 0.5, weight: 3, stream: true }] }],
  ] as const;
  const { defs, out, report } = await convert(current, old, {
    'sounds.json': root({ sound: 'probe.call', volume: 0.4, pitch: 1.25 }),
    [bedrock]: json(Object.fromEntries(reverse ? [...rows].reverse() : rows)),
    'sounds/active.ogg': a, 'sounds/default.ogg': z,
  }, reverse);
  expect(defs['entity.zombie.ambient']).toEqual({ replace: true, sounds: [
    { name: 'active', volume: 0.2, pitch: 1.25, weight: 3, stream: true },
  ] });
  expect(defs['probe.call'].sounds[0].volume).toBe(0.5);
  expect(out[j + 'active.ogg']).toEqual(a);
  expect(report.details.filter(d => d.filename === 'sounds.json')).toHaveLength(1);
  expect(report.details.find(d => d.filename === 'sounds.json')?.reason).not.toMatch(/unmapped/i);
});

it('does not substitute a dormant ambient for a missing BE root reference', async () => {
  const { defs, report } = await convert(current, old, {
    'sounds.json': root('missing.call'), [bedrock]: json({ 'mob.zombie.say': sound('sounds/default') }), 'sounds/default.ogg': a,
  });
  expect(defs?.['entity.zombie.ambient']).toBeUndefined();
  expect(report.details.some(d => d.warning && /trigger/i.test(d.reason ?? ''))).toBe(true);
});

it.each(['missing.call', { sound: 'mob.zombie.say', volume: 0 }])('does not activate a Java-spelled alias for an unresolved or muted root %j', async ambient => {
  const { defs, report } = await convert(current, old, {
    'sounds.json': root(ambient),
    [bedrock]: json({ 'mob.zombie.say': sound('sounds/old'), 'entity.zombie.ambient': sound('sounds/alias') }),
    'sounds/old.ogg': a, 'sounds/alias.ogg': z,
  });
  expect(defs?.['entity.zombie.ambient']).toBeUndefined();
  expect(report.details.some(d => d.warning && /trigger/i.test(d.reason ?? ''))).toBe(true);
});

it('retains sounds in a gui directory with GUI conversion disabled in both directions', async () => {
  const { defs, out } = await convert(current, old, {
    [bedrock]: json({ 'mob.zombie.say': sound('sounds/gui/call') }), 'sounds/gui/call.ogg': a,
  });
  expect(out[j + defs['entity.zombie.ambient'].sounds[0] + '.ogg']).toEqual(a);
  const back = await convert(old, current, out);
  expect(back.out[back.defs['mob.zombie.say'].sounds[0] + '.ogg']).toEqual(a);
});

it.each([true, false])('moves the original OGG with a same-stem fallback (reverse %s)', async reverse => {
  const { out, defs } = await convert(current, old, {
    [bedrock]: json({ 'mob.cow.milk': sound('sounds/mob/cow/milk1') }),
    'sounds/mob/cow/milk1.ogg': a, 'sounds/mob/cow/milk1.wav': z,
  }, reverse);
  const stem = j + defs['entity.cow.milk'].sounds[0];
  expect(stem).toBe(j + 'entity/cow/milk1');
  expect(out[stem + '.ogg']).toEqual(a);
  expect(out[stem + '.wav']).toEqual(z);
});

it('updates explicit minecraft references in other Java namespaces without remapping their own events', async () => {
  const custom = 'assets/demo/sounds.json';
  const name = 'entity/guardian/ambient1';
  const file = 'assets/demo/sounds/' + name + '.ogg';
  const { out } = await convert(old, 'J1.21.6', {
    [custom]: json({ 'entity.lightning.thunder': { replace: false, sounds: [
      'demo:' + name, 'minecraft:' + name, { type: 'event', name: 'minecraft:entity.lightning.thunder' },
    ] } }),
    [j + name + '.ogg']: a, [file]: z,
  });
  expect(JSON.parse(strFromU8(out[custom]))).toEqual({ 'entity.lightning.thunder': { replace: false, sounds: [
    'demo:' + name, 'minecraft:mob/guardian/guardian_idle1', { type: 'event', name: 'minecraft:entity.lightning_bolt.thunder' },
  ] } });
  expect(out[j + 'mob/guardian/guardian_idle1.ogg']).toEqual(a);
  expect(out[file]).toEqual(z);
});

it.each([
  [current, old, 'mob/cow/milk1', 'entity/cow/milk1'],
  ['B1.12.0', 'J26.4.0', 'mob/cow/milk3', 'entity/cow/milk3'],
  ['J1.21.5', 'J1.21.6', 'entity/glow_squid/ambient1', 'mob/glow_squid/ambient1'],
  ['J1.21.5', 'J1.21.6', 'entity/pufferfish/flop4', 'mob/pufferfish/flop4'],
  ['J1.21.5', 'J1.21.6', 'entity/horse/eat5', 'mob/horse/eat5'],
  ['J1.21.5', 'J1.21.6', 'entity/guardian/ambient4', 'mob/guardian/guardian_idle4'],
  ['J1.8.0', 'J1.9.0', 'mob/guardian/guardian_idle2', 'entity/guardian/ambient2'],
  [current, 'J26.4.0', 'mob/guardian/ambient2', 'mob/guardian/guardian_idle2'],
])('uses real default filenames without a definition, %s ↔ %s (%s)', async (src, dst, before, after) => {
  const f = (src.startsWith('J') ? j : b) + before + '.ogg';
  const g = (dst.startsWith('J') ? j : b) + after + '.ogg';
  expect((await convert(src, dst, { [f]: a })).out[g]).toEqual(a);
  expect((await convert(dst, src, { [g]: a })).out[f]).toEqual(a);
});

it.each([true, false])('preserves two distinct files and their own references on a path collision (reverse %s)', async reverse => {
  const { defs, out, report } = await convert(current, old, {
    [bedrock]: json({
      'mob.cow.milk': sound('sounds/mob/cow/milk1'),
      'other.event': sound('sounds/entity/cow/milk1'),
    }),
    'sounds/mob/cow/milk1.ogg': a, 'sounds/entity/cow/milk1.ogg': z,
  }, reverse);
  expect(out[j + 'entity/cow/milk1.ogg']).toEqual(a);
  expect(defs['entity.cow.milk'].sounds).toEqual(['entity/cow/milk1']);
  expect(out[j + defs['other.event'].sounds[0] + '.ogg']).toEqual(z);
  expect(report.details.some(d => d.warning && /alias|collision/i.test(d.reason ?? ''))).toBe(true);
});

it('keeps non-default namespaces and file options separate from event aliases', async () => {
  const name = 'entity/squid/hurt1';
  const foreign = 'other:' + name;
  const pack = {
    [java]: json({ test: { replace: true, sounds: [foreign, { type: 'file', name: 'minecraft:' + name, stream: true }] } }),
    [j + name + '.ogg']: a, ['assets/other/sounds/' + name + '.ogg']: z,
  };
  const { defs, out } = await convert('J1.21.5', 'J1.21.6', pack);
  expect(defs.test.sounds).toEqual([foreign, { type: 'file', name: 'minecraft:mob/squid/hurt1', stream: true }]);
  expect(out['assets/other/sounds/' + name + '.ogg']).toEqual(z);
  expect(out[j + 'mob/squid/hurt1.ogg']).toEqual(a);
  const be = await convert('J1.21.5', current, pack);
  expect(be.defs.test.sounds).toEqual([{ name: 'sounds/mob/squid/hurt1', stream: true }]);
  expect(be.report.details.some(d => d.filename === java && d.warning)).toBe(true);
});

it('does not count unresolved Java references as an empty converted Bedrock definition', async () => {
  const { report, out } = await convert(old, current, { [java]: json({
    broken: { sounds: ['other:ping', { type: 'unknown', name: 'fx/unsupported' }, { type: 'event', name: 'missing' }] },
  }) });
  expect(out[bedrock]).toBeUndefined();
  expect(report.convertedCount).toBe(0);
  expect(report.details.some(d => d.filename === java && d.warning && d.status === 'skipped')).toBe(true);
});

it('handles flat and wrapped Bedrock definitions and preserves same-version metadata bytes', async () => {
  const plain = { 'mob.zombie.say': sound('sounds/fx/test') };
  const files = { [bedrock]: strToU8(JSON.stringify(plain, null, 4)), 'sounds.json': root('mob.zombie.say') };
  const up = await convert('B1.12.0', current, files);
  expect(up.data.sound_definitions).toEqual(plain);
  expect(up.out['sounds.json']).toEqual(files['sounds.json']);
  const down = await convert(current, 'B1.12.0', up.out);
  expect(down.data).toEqual(plain);
  const cases: [string, Record<string, Uint8Array>][] = [
    ['B1.12.0', files], [current, up.out], [old, { [java]: json({ fx: sound('x') }) }],
  ];
  for (const [src, pack] of cases) {
    const same = await convert(src, src, pack);
    const path = src.startsWith('J') ? java : bedrock;
    expect(same.out[path]).toEqual(pack[path]);
  }
});
it.each([
  [current, 'J26.4.0', 'random/click', 'ui.button.click'],
  ['J1.13.0', 'J1.14.0', 'random/click', 'ui.button.click'],
  ['J1.14.0', 'J1.13.0', 'random/click_stereo', 'ui.button.click'],
  ['J1.21.6', 'J1.8.0', 'random/click_stereo', 'gui.button.press'],
  ['J1.14.0', current, 'random/click_stereo', 'random.click'],
])('routes button-only clicks across shared and separate file layouts %s → %s', async (src, dst, path, id) => {
  const target = dst.startsWith('J') ? j : b;
  const { out, defs, report } = await convert(src, dst, { [(src === current ? b : j) + path + '.ogg']: a });
  expect(out[target + path + '.ogg']).toEqual(a);
  expect(defs?.[id]?.sounds).toEqual([target === b ? b + path : path]);
  if (target === j) expect(defs[id].replace).toBe(true);
  else expect(report.details.some(d => d.warning && /shared/i.test(d.reason ?? ''))).toBe(true);
  expect(report.convertedCount).toBe(3); // Audio, generated definition and pack metadata.
  expect(report.details.filter(d => d.outputPath === (target === b ? bedrock : java))).toHaveLength(1);
  expect(out['textures/textures_list.json']).toBeUndefined();
});

it('retains separate block audio and explicit click events instead of synthesizing over them', async () => {
  const files = { [j + 'random/click.ogg']: a, [j + 'random/click_stereo.ogg']: z };
  const { defs, out } = await convert('J1.14.0', old, { ...files, [java]: json({ other: sound('random/click') }) });
  expect(out[j + 'random/click.ogg']).toEqual(a);
  expect(out[j + 'random/click_stereo.ogg']).toEqual(z);
  expect(defs['ui.button.click']?.sounds).toEqual(['random/click_stereo']);
  expect(defs.other.sounds).toEqual(['random/click']);
  const explicit = { ...files, [java]: json({ 'ui.button.click': { ...sound('fx/user'), replace: false } }) };
  const override = await convert('J1.14.0', current, explicit);
  expect(override.defs['random.click'].sounds).toEqual(['sounds/fx/user']);
  expect(override.report.details.some(d => d.warning && /replace:false/.test(d.reason ?? ''))).toBe(true);
});

it.each([true, false])('prefers the active source ID over a target-spelled alias (reverse %s)', async reverse => {
  const rows = [
    ['entity.lightning.thunder', sound('fx/old')], ['entity.lightning_bolt.thunder', sound('fx/current')],
  ];
  const input = { [java]: json(Object.fromEntries(reverse ? rows.reverse() : rows)) };
  const up = await convert(old, 'J1.13.0', input);
  expect(up.defs['entity.lightning_bolt.thunder'].sounds).toEqual(['fx/old']);
  const down = await convert('J1.13.0', old, input);
  expect(down.defs['entity.lightning.thunder'].sounds).toEqual(['fx/current']);
  const be = await convert(old, current, input);
  expect(be.defs['ambient.weather.thunder'].sounds).toEqual(['sounds/fx/old']);
  expect(be.report.details.some(d => d.warning && /alias/i.test(d.reason ?? ''))).toBe(true);
  const aliases = [['mob.zombie.say', sound('sounds/fx/zombie')], ['entity.zombie.ambient', sound('sounds/fx/custom')]];
  const je = await convert(current, old, { [bedrock]: json(Object.fromEntries(reverse ? aliases.reverse() : aliases)) });
  expect(je.defs['entity.zombie.ambient'].sounds).toEqual(['fx/zombie']);
});

it('retains a custom sound with a warning when Bedrock has no verified painting trigger', async () => {
  for (const dst of ['B1.26.60', 'B1.26.71']) {
    const file = 'entity/painting/place1';
    const { out, defs, report } = await convert(old, dst, {
      [java]: json({ 'entity.painting.place': sound(file) }), [j + file + '.ogg']: a,
    });
    expect(out[b + file + '.ogg']).toEqual(a);
    expect(defs['entity.painting.place'].sounds).toEqual(['sounds/' + file]);
    expect(report.details.some(d => d.warning && /trigger|playback/.test(d.reason ?? ''))).toBe(true);
    const only = await convert(old, dst, { [j + file + '.ogg']: a });
    expect(only.report.details.some(d => d.warning && /trigger/.test(d.reason ?? ''))).toBe(true);
  }
});

it('keeps unknown file-only paths and an unavailable old-version role with a warning', async () => {
  const { out, report } = await convert(current, old, {
    'sounds/mob/glow_squid/hurt1.ogg': a, 'sounds/probe/voice.ogg': z,
  });
  for (const stem of ['mob/glow_squid/hurt1', 'probe/voice']) {
    expect(out[j + stem + '.ogg']).toBeDefined();
    expect(report.details.some(d => d.filename === b + stem + '.ogg' && d.warning)).toBe(true);
  }
});

it.each([
  [current, old, 'mob.glow_squid.death'],
  ['J1.21.6', old, 'entity.glow_squid.death'],
  [current, 'B1.26.60', 'block.painting.place'],
  ['J1.21.6', 'B1.16.0', 'entity.squid.squirt'],
  [current, 'J1.8.0', 'probe.call'],
  ['J1.8.0', current, 'probe.call'],
])('warns when the target trigger is absent or custom (%s → %s, %s)', async (src, dst, id) => {
  const je = src.startsWith('J');
  const path = (je ? j : b) + 'fx/unique.ogg';
  const { defs, out, report } = await convert(src, dst, {
    [je ? java : bedrock]: json({ [id]: sound((je ? '' : b) + 'fx/unique') }), [path]: a,
  });
  expect(Object.keys(defs)).toHaveLength(1);
  expect(out[(dst.startsWith('J') ? j : b) + 'fx/unique.ogg']).toEqual(a);
  expect(report.details.some(d => d.warning && /trigger|playback/i.test(d.reason ?? ''))).toBe(true);
});

it('marks file-only overrides as unverified on an uninspected Bedrock version', async () => {
  const file = 'mob/zombie/say1.ogg';
  const { out, report } = await convert('B1.26.71', old, { [b + file]: z });
  expect(out[j + file]).toEqual(z);
  expect(report.details.some(d => d.filename === b + file && d.warning)).toBe(true);
});

it('uses the explicitly selected source even if a Bedrock pack declares an older minimum', async () => {
  const { out } = await convert(current, 'J1.21.5', {
    'manifest.json': json({ header: { name: 'S1', min_engine_version: [1, 12, 0] } }),
    'sounds/mob/glow_squid/hurt1.ogg': a,
  });
  expect(out[j + 'entity/glow_squid/hurt1.ogg']).toEqual(a);
});

it('maps older Java action IDs directly without collapsing hostile, neutral and player actions', async () => {
  const ids = {
    'ambient.cave.cave': 'ambient.cave',
    'mob.horse.skeleton.hit': 'entity.skeleton_horse.hurt',
    'mob.ghast.fireball': 'entity.ghast.shoot',
    'mob.ghast.scream': 'entity.ghast.hurt',
    'mob.ghast.charge': 'entity.ghast.warn',
    'game.hostile.hurt.fall.big': 'entity.hostile.big_fall',
    'game.player.swim.splash': 'entity.player.splash',
    'game.neutral.hurt': 'entity.generic.hurt',
    'game.hostile.hurt': 'entity.hostile.hurt',
    'game.player.hurt': 'entity.player.hurt',
    'mob.zombie.metal': 'entity.zombie.attack_iron_door',
    'mob.zombie.wood': 'entity.zombie.attack_door_wood',
    'game.potion.smash': 'entity.splash_potion.break',
    'dig.glass': 'block.glass.break',
    'fireworks.largeBlast': 'entity.firework.large_blast',
  };
  const events = Object.fromEntries(Object.keys(ids).map((id, i) => [id, sound('fx/s' + i)]));
  const { out, defs } = await convert('J1.8.0', 'J1.9.0', { [java]: json(events) });
  const back = await convert('J1.9.0', 'J1.8.0', out);
  for (const [before, after] of Object.entries(ids)) {
    expect(defs[after]?.sounds, after).toEqual(events[before].sounds);
    expect(back.defs[before]?.sounds, before).toEqual(events[before].sounds);
  }
});

it('uses the separate ghast and skeleton horse actions from Bedrock entity_sounds', async () => {
  const events = {
    'mob.ghast.scream': 'entity.ghast.hurt',
    'mob.ghast.charge': 'entity.ghast.warn',
    'mob.ghast.fireball': 'entity.ghast.shoot',
    'mob.horse.skeleton.hit': 'entity.skeleton_horse.hurt',
    'mob.horse.hit': 'entity.horse.hurt',
  };
  const records = Object.fromEntries(Object.keys(events).map(k => [k, sound('sounds/fx/' + k)]));
  const { defs, out } = await convert(current, old, { [bedrock]: json(records) });
  const back = await convert(old, current, out);
  for (const [be, je] of Object.entries(events)) {
    expect(defs[je]?.sounds, je).toEqual(['fx/' + be]);
    expect(back.defs[be]?.sounds, be).toEqual(records[be].sounds);
  }
});

it('keeps the mixed-case fireworks filename through the Java 1.10 → 1.11 boundary and Bedrock', async () => {
  const f = 'fireworks/largeBlast1';
  const file = { [j + f + '.ogg']: a, [java]: json({ 'entity.firework.large_blast': sound(f) }) };
  const lower = await convert('J1.10.0', 'J1.11.0', file);
  expect(lower.out[j + f.toLowerCase() + '.ogg']).toEqual(a);
  expect(lower.defs['entity.firework.large_blast'].sounds).toEqual([f.toLowerCase()]);
  const be = await convert('J1.11.0', current, lower.out);
  expect(be.out[b + f + '.ogg']).toEqual(a);
  expect(be.defs['firework.large_blast'].sounds).toEqual([b + f]);
  const oldJe = await convert(current, 'J1.10.0', be.out);
  expect(oldJe.out[j + f + '.ogg']).toEqual(a);
  expect(oldJe.defs['entity.firework.large_blast'].sounds).toEqual([f]);
});

it('binds a namespaced root without accidentally retaining the overridden zombie definition', async () => {
  const { defs } = await convert(current, old, {
    'sounds.json': root('minecraft:probe.active'),
    [bedrock]: json({ 'minecraft:mob.zombie.say': sound('sounds/dormant'), 'probe.active': sound('sounds/active') }),
    'sounds/active.ogg': a, 'sounds/dormant.ogg': z,
  });
  expect(defs['entity.zombie.ambient'].sounds).toEqual(['active']);
});

it('keeps native Bedrock aliases of the same event without discarding either definition', async () => {
  const { defs } = await convert(current, 'J26.4.0', {
    [bedrock]: json({ 'break.tuff': sound('sounds/custom/one'), 'block.tuff.break': sound('sounds/custom/two') }),
  });
  expect(defs['block.tuff.break'].sounds.sort()).toEqual(['custom/one', 'custom/two']);
});

it('does not treat a many-to-one fallback as a verified Java 1.8 spelling', async () => {
  const { defs } = await convert(old, 'J1.8.0', { [java]: json({
    'block.end_portal.spawn': sound('custom/portal'),
    'block.end_gateway.spawn': sound('custom/gateway'),
  }) });
  expect(defs['block.end_portal.spawn'].sounds).toContain('custom/portal');
});

it.each([
  [current, old, 'ambient.weather.thunder', 'entity.lightning.thunder'],
  [current, old, 'block.painting.place', 'entity.painting.place'],
  [old, current, 'entity.painting.place', 'block.painting.place'],
  [current, 'J1.8.0', 'mob.guardian.ambient', 'mob.guardian.idle'],
  ['J1.8.0', current, 'mob.guardian.idle', 'mob.guardian.ambient'],
  ['J1.8.0', old, 'mob.guardian.idle', 'entity.guardian.ambient'],
  [old, 'J1.8.0', 'entity.guardian.ambient', 'mob.guardian.idle'],
])('selects the source event when the target ID also exists in the pack (%s → %s, %s)', async (src, dst, id, alias) => {
  const prefix = src === current ? b : '';
  const rows = [[id, sound(prefix + 'active')], [alias, sound(prefix + 'inactive')]];
  for (const reverse of [false, true]) {
    const { defs, report } = await convert(src, dst, {
      [src === current ? bedrock : java]: json(Object.fromEntries(reverse ? [...rows].reverse() : rows)),
      [(src === current ? b : j) + 'active.ogg']: a, [(src === current ? b : j) + 'inactive.ogg']: z,
    }, reverse);
    expect(defs[alias].sounds).toEqual([(dst === current ? b : '') + 'active']);
    expect(report.details.some(d => d.warning && /alias/.test(d.reason ?? ''))).toBe(true);
  }
});

it.each([false, true])('keeps every guardian and horse ambient sound reachable across Java 1.21.6 (explicit %s)', async explicit => {
  const oldId = 'J1.21.5', newId = 'J1.21.6';
  const slots = (id: string) => ({
    'entity.guardian.ambient': Array.from({ length: 4 }, (_, n) =>
      (id === oldId ? 'entity/guardian/ambient' : 'mob/guardian/guardian_idle') + (n + 1)),
    'entity.horse.ambient': ['mob/horse/idle1', 'mob/horse/idle2', 'mob/horse/idle3'],
  });
  for (const [src, dst] of [[oldId, newId], [newId, oldId]]) {
    const files: Record<string, Uint8Array> = {};
    const expected = slots(dst);
    let marker = 0;
    for (const stem of Object.values(slots(src)).flat()) files[j + stem + '.ogg'] = strToU8('OggS' + ++marker);
    if (explicit) files[java] = json(Object.fromEntries(Object.entries(slots(src)).map(([id, sounds]) =>
      [id, { replace: true, sounds }])));
    const { defs, out, report } = await convert(src, dst, files);
    expect(report.details.some(d => d.warning)).toBe(false);
    if (!explicit) expect(out[java]).toBeUndefined();
    marker = 0;
    for (const [id, names] of Object.entries(expected)) {
      const actual = explicit ? defs[id].sounds : names;
      expect(actual).toEqual(names);
      for (const stem of actual) expect(out[j + stem + '.ogg']).toEqual(strToU8('OggS' + ++marker));
    }
  }
});

it.each([
  [old, 'B1.16.0', false],
  ['J1.16.2', 'B1.21.0', true],
  ['J26.4.0', current, false],
  ['J26.4.0', current, true],
] as const)('keeps a real sounds/ subdirectory in Java file IDs (%s to %s, reversed %s)', async (from, to, reverse) => {
  const { defs, out } = await convert(from, to, {
    [java]: json({
      'entity.zombie.ambient': {
        replace: true, sounds: [
          { name: 'minecraft:sounds/fx/test', weight: 3, volume: 0.8, pitch: 0.9, stream: true },
          'sounds/sounds/second', 'fx/test',
        ],
      },
    }),
    [j + 'sounds/fx/test.ogg']: a, [j + 'sounds/sounds/second.ogg']: a, [j + 'fx/test.ogg']: z,
  }, reverse);
  const list = defs['mob.zombie.say'].sounds;
  expect(list).toEqual([
    { name: 'sounds/sounds/fx/test', weight: 3, volume: 0.8, pitch: 0.9, stream: true },
    'sounds/sounds/sounds/second', 'sounds/fx/test',
  ]);
  expect(out[list[0].name + '.ogg']).toEqual(a);
  expect(out[list[1] + '.ogg']).toEqual(a);
  expect(out[list[2] + '.ogg']).toEqual(z);
  const restored = await convert(to, from, out, !reverse);
  const files = restored.defs['entity.zombie.ambient'].sounds;
  expect(files[0].name).toBe('sounds/fx/test');
  expect(files.slice(1)).toEqual(['sounds/sounds/second', 'fx/test']);
  expect(restored.out[j + files[0].name + '.ogg']).toEqual(a);
});
