export type VisualizerPresetId =
  | 'solid_lime'
  | 'solid_orange'
  | 'solid_cyan'
  | 'solid_gold'
  | 'solid_pink'
  | 'grad_sunset'
  | 'grad_matrix'
  | 'grad_ocean'
  | 'multi_spectrum'
  | 'multi_toxic'
  | 'multi_neon'
  | 'rgb_shift';

export type VisualizerGroup = 'solid' | 'gradient' | 'multi' | 'rgb';

export interface VisualizerPreset {
  id: VisualizerPresetId;
  name: string;
  group: VisualizerGroup;
  free: boolean;
  shopItemId?: string;
  colors: string[];
}

export const VISUALIZER_PRESETS: VisualizerPreset[] = [
  // 5 Solid
  { id: 'solid_lime', name: 'Лайм (Стандарт)', group: 'solid', free: true, colors: ['#84CC16'] },
  { id: 'solid_orange', name: 'Оранжевый', group: 'solid', free: true, colors: ['#FB923C'] },
  { id: 'solid_cyan', name: 'Кибер-Циан', group: 'solid', free: false, shopItemId: 'vis_solid_cyan', colors: ['#22D3EE'] },
  { id: 'solid_gold', name: 'Золотой', group: 'solid', free: false, shopItemId: 'vis_solid_gold', colors: ['#FACC15'] },
  { id: 'solid_pink', name: 'Неон-Розовый', group: 'solid', free: false, shopItemId: 'vis_solid_pink', colors: ['#EC4899'] },
  // 3 Gradient
  { id: 'grad_sunset', name: 'Градиент: Закат', group: 'gradient', free: true, colors: ['#FACC15', '#FB923C', '#EF4444'] },
  { id: 'grad_matrix', name: 'Градиент: Матрица', group: 'gradient', free: false, shopItemId: 'vis_grad_matrix', colors: ['#166534', '#84CC16', '#BEF264'] },
  { id: 'grad_ocean', name: 'Градиент: Океан', group: 'gradient', free: false, shopItemId: 'vis_grad_ocean', colors: ['#1D4ED8', '#06B6D4', '#67E8F9'] },
  // 3 Multi-color (by frequency zone: bass -> mid -> high)
  { id: 'multi_spectrum', name: 'Зоны: Фиолет-Синий-Красный', group: 'multi', free: true, colors: ['#A855F7', '#3B82F6', '#EF4444'] },
  { id: 'multi_toxic', name: 'Зоны: Токсик', group: 'multi', free: false, shopItemId: 'vis_multi_toxic', colors: ['#84CC16', '#FACC15', '#FB923C'] },
  { id: 'multi_neon', name: 'Зоны: Неон', group: 'multi', free: false, shopItemId: 'vis_multi_neon', colors: ['#22D3EE', '#C084FC', '#EC4899'] },
  // RGB
  { id: 'rgb_shift', name: 'RGB Перелив', group: 'rgb', free: false, shopItemId: 'vis_rgb_shift', colors: ['#EF4444', '#FACC15', '#84CC16', '#22D3EE', '#A855F7'] },
];

export function getVisualizerPreset(id?: string): VisualizerPreset {
  return VISUALIZER_PRESETS.find((p) => p.id === id) ?? VISUALIZER_PRESETS[0];
}

export function getVisualizerBarAppearance(
  presetId: VisualizerPresetId,
  barIndex: number,
  totalBars: number,
  glowEnabled: boolean,
  rgbPhase: number,
  glowColor?: string,
): { background: string; boxShadow?: string; peakColor: string } {
  const preset = getVisualizerPreset(presetId);

  if (preset.group === 'rgb') {
    const hue = Math.round(((barIndex / Math.max(1, totalBars)) * 360 + rgbPhase) % 360);
    const color = `hsl(${hue}, 92%, 58%)`;
    return {
      background: color,
      peakColor: '#FFFFFF',
      boxShadow: glowEnabled ? `0 0 8px ${glowColor ?? color}` : undefined,
    };
  }

  if (preset.group === 'gradient') {
    const bg = `linear-gradient(to top, ${preset.colors.join(', ')})`;
    const topColor = preset.colors[preset.colors.length - 1];
    return {
      background: bg,
      peakColor: topColor,
      boxShadow: glowEnabled
        ? `0 0 8px ${glowColor ? `${glowColor}cc` : `${topColor}99`}`
        : undefined,
    };
  }

  if (preset.group === 'multi') {
    const zoneIdx = Math.min(
      preset.colors.length - 1,
      Math.floor((barIndex / Math.max(1, totalBars)) * preset.colors.length),
    );
    const color = preset.colors[zoneIdx];
    return {
      background: color,
      peakColor: color,
      boxShadow: glowEnabled
        ? `0 0 8px ${glowColor ? `${glowColor}cc` : `${color}99`}`
        : undefined,
    };
  }

  const color = preset.colors[0];
  return {
    background: color,
    peakColor: color,
    boxShadow: glowEnabled
      ? `0 0 8px ${glowColor ? `${glowColor}cc` : `${color}99`}`
      : undefined,
  };
}
