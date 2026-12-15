import { describe, expect, it } from 'vitest';
import { normalizeAppConfig } from '../../src/lib/appConfig';
import { PERSONAL_SHOP_CATALOG } from '../../src/lib/shopCatalog';
import {
  VISUALIZER_PRESETS,
  getVisualizerBarAppearance,
} from '../../src/lib/visualizerCatalog';
import { buildScreenConstraints } from '../../src/lib/voiceConfig';

describe('Visualizer Catalog, Screen Share Audio, and Media Keys Config', () => {
  it('contains 5 solid, 3 gradient, 3 multi-color, and RGB presets', () => {
    expect(VISUALIZER_PRESETS.filter((p) => p.group === 'solid')).toHaveLength(5);
    expect(VISUALIZER_PRESETS.filter((p) => p.group === 'gradient')).toHaveLength(3);
    expect(VISUALIZER_PRESETS.filter((p) => p.group === 'multi')).toHaveLength(3);
    expect(VISUALIZER_PRESETS.filter((p) => p.group === 'rgb')).toHaveLength(1);

    const left = getVisualizerBarAppearance('multi_spectrum', 0, 24, true, 0);
    const mid = getVisualizerBarAppearance('multi_spectrum', 12, 24, true, 0);
    const right = getVisualizerBarAppearance('multi_spectrum', 23, 24, true, 0);
    expect(left.background).toBe('#A855F7');
    expect(mid.background).toBe('#3B82F6');
    expect(right.background).toBe('#EF4444');
    expect(left.boxShadow).toContain('0 0 8px');

    const rgb = getVisualizerBarAppearance('rgb_shift', 5, 24, false, 90);
    expect(rgb.background).toContain('hsl(');
    expect(rgb.boxShadow).toBeUndefined();
  });

  it('builds screen share constraints with or without audio', () => {
    const withAudio = buildScreenConstraints('screen:0:0', '720p', 60, true);
    expect(withAudio.audio).toBeTruthy();

    const withoutAudio = buildScreenConstraints('screen:0:0', '720p', 30, false);
    expect(withoutAudio.audio).toBe(false);

    const webWithAudio = buildScreenConstraints(null, '1080p', 60, true);
    expect(webWithAudio.audio).toBe(true);
  });

  it('normalizes visualizer and media key settings in appConfig', () => {
    const cfg = normalizeAppConfig({
      visualizerPresetId: 'rgb_shift',
      visualizerGlow: false,
      mediaKeysEnabled: false,
      mediaOsdOpacity: 0.55,
    });
    expect(cfg.visualizerPresetId).toBe('rgb_shift');
    expect(cfg.visualizerGlow).toBe(false);
    expect(cfg.mediaKeysEnabled).toBe(false);
    expect(cfg.mediaOsdOpacity).toBe(0.55);
  });

  it('supports independent neon glow color and requiresColor on vis_glow / vis_bass_pulse', () => {
    const app = getVisualizerBarAppearance('solid_cyan', 0, 24, true, 0, '#EC4899');
    expect(app.background).toBe('#22D3EE');
    expect(app.boxShadow).toContain('#EC4899');

    const glowItem = PERSONAL_SHOP_CATALOG.find((i) => i.id === 'vis_glow');
    const bassItem = PERSONAL_SHOP_CATALOG.find((i) => i.id === 'vis_bass_pulse');
    expect(glowItem?.requiresColor).toBe(true);
    expect(bassItem?.requiresColor).toBe(true);
  });
});
