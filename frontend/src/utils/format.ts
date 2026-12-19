export function formatTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatShortTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function gestureLabel(classification: string): string {
  const labels: Record<string, string> = {
    pinch_sprinkle: 'Pinch / Sprinkle Gesture',
    ladle_pour: 'Spoon / Ladle Pour',
    cup_tip: 'Bowl / Katori Pour',
    stir_fold: 'Stir & Fold Motion',
    ghee_separation_sheen: 'Ghee Separation Sheen',
    color_caramelization: 'Color Caramelization Shift',
    simmer_reduction: 'Milk / Liquid Reduction',
    handful_scatter: 'Handful Garnish Scatter',
  };
  return labels[classification] || classification.replace(/_/g, ' ');
}

export function cueTypeBadge(cueType: string): { label: string; classes: string } {
  switch (cueType) {
    case 'quantity_gesture':
      return {
        label: 'Quantity Gesture',
        classes: 'bg-saffron/15 text-terracotta border-saffron/30',
      };
    case 'visual_doneness':
      return {
        label: 'Visual Doneness',
        classes: 'bg-cardamom/15 text-cardamom border-cardamom/30',
      };
    default:
      return {
        label: 'Heat & Timing',
        classes: 'bg-ghee/20 text-amber-900 border-ghee/40',
      };
  }
}
