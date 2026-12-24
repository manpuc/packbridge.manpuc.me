import { expect, it } from 'vitest';
import { loadMappings } from '../rules';
import { javaToBedrockSounds } from './sounds';

it('routes experience bottles independently of eggs at the Bedrock 1.26.70 boundary', async () => {
  const payload = JSON.stringify({
    'entity.experience_bottle.throw': { sounds: ['probe/bottle'] },
    'entity.lingering_potion.throw': { sounds: ['probe/lingering'] },
    'entity.splash_potion.throw': { sounds: ['probe/splash'] },
    'entity.egg.throw': { sounds: ['probe/egg'] },
  });
  for (const [patch, expected] of [[60, 'random.bow'], [69, 'random.bow'], [70, 'entity.potion.throw'], [71, 'entity.potion.throw']] as const) {
    await loadMappings('26.4.0', `1.26.${patch}`, 'java-to-bedrock');
    const encoded = javaToBedrockSounds(payload, { sourcePackFormat: 104, targetBedrockMinEngine: [1, 26, patch] });
    const events = JSON.parse(encoded!).sound_definitions;
    const shared = ['sounds/probe/bottle', 'sounds/probe/lingering'];
    if (patch < 70) shared.push('sounds/probe/splash');
    else expect(events['entity.splash_potion.throw']?.sounds).toEqual(['sounds/probe/splash']);
    expect(events[expected]?.sounds).toEqual(shared);
    expect(events['entity.egg.throw']?.sounds).toEqual(['sounds/probe/egg']);
  }
});
