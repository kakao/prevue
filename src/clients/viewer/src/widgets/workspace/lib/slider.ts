export type SizeRange = { min: number; max: number };

export const sliderPosition = (value: number, { min, max }: SizeRange) => `${((value - min) / (max - min) * 100).toFixed(3)}%`;

export function sliderValue(x: number, track: { left: number; width: number }, { min, max }: SizeRange) {
  return min + Math.min(1, Math.max(0, (x - track.left) / track.width)) * (max - min);
}
