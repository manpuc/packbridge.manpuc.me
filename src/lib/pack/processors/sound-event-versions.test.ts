import { expect, it } from 'vitest';
import { loadMappings } from '../rules';
import { javaToBedrockSounds } from './sounds';

it('routes experience bottles independently of eggs at the Bedrock 1.26.70 boundary', async () => {
  const payload = JSON.stringify({
    'entity.experience_bottle.throw': { sounds: ['probe/bottle'] },
    'entity.egg.throw': { sounds: ['probe/egg'] },
  });
  for (const [patch, expected] of [[60, 'random.bow'], [70, 'entity.potion.throw']] as const) {
    await loadMappings('26.4.0', `1.26.${patch}`, 'java-to-bedrock');
    const encoded = javaToBedrockSounds(payload, { sourcePackFormat: 104, targetBedrockMinEngine: [1, 26, patch] });
    const events = JSON.parse(encoded!).sound_definitions;
    expect(events[expected]?.sounds).toEqual(['sounds/probe/bottle']);
    expect(events['entity.egg.throw']?.sounds).toEqual(['sounds/probe/egg']);
  }
});
