import { describe, expect, it } from 'vitest';
import { generateJavaAnimation } from './animation';

describe('generateJavaAnimation', () => {
  it('sets interpolate only when blend_frames is explicitly true', () => {
    const unspecified = JSON.parse(
      generateJavaAnimation({
        flipbook_texture: 'textures/blocks/custom_anim',
        atlas_tile: 'custom_anim',
        ticks_per_frame: 4,
      }),
    );
    expect(unspecified.animation.interpolate).toBeUndefined();
    expect(unspecified.animation.frametime).toBe(4);

    const enabled = JSON.parse(
      generateJavaAnimation({
        flipbook_texture: 'textures/blocks/custom_anim',
        atlas_tile: 'custom_anim',
        ticks_per_frame: 4,
        blend_frames: true,
      }),
    );
    expect(enabled.animation.interpolate).toBe(true);

    const disabled = JSON.parse(
      generateJavaAnimation({
        flipbook_texture: 'textures/blocks/custom_anim',
        atlas_tile: 'custom_anim',
        ticks_per_frame: 4,
        blend_frames: false,
      }),
    );
    expect(disabled.animation.interpolate).toBeUndefined();
  });
});
