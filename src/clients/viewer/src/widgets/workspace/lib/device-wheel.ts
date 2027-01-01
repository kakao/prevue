type Size = { w: number; h: number };
type WheelDelta = { deltaMode: number; deltaX: number; deltaY: number };

export function deviceWheel({ deltaMode, deltaX, deltaY }: WheelDelta, [x, y]: [number, number], image: Size, pageHeight: number, scale: number) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1;
  const pixelsPerImagePixel = scale || 1;
  return {
    x: Math.max(0, Math.min(image.w, x)),
    y: Math.max(0, Math.min(image.h, y)),
    dx: deltaX * unit / pixelsPerImagePixel,
    dy: deltaY * unit / pixelsPerImagePixel,
  };
}
