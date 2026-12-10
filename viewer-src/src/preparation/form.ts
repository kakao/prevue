export type Form = 'phone' | 'component' | 'tablet' | 'landscape';
export type Shape = { form: Form; flat: boolean };
export type Box = readonly [left: number, top: number, width: number, height: number, radius: number] | null;
export type Size = { width: number; height: number };
export type Measure = Size & { unit: 'dp' | 'px' };

const TABLET_SIDE = 600;
const LONG_SIDE = 480;
const ELONGATED = 1.3;
const FLAT_HEIGHT = 120;
const MAX_GROW = 2;

export const CHIP: Size = { width: 64, height: 64 };
export const NEUTRAL: Size = { width: 360, height: 450 };

export function shapeOf({ width, height, unit }: Measure): Shape {
  const ratio = width / height;
  if (unit === 'px') return { form: ratio >= ELONGATED ? 'landscape' : 1 / ratio >= ELONGATED ? 'phone' : 'component', flat: false };
  if (Math.min(width, height) >= TABLET_SIDE) return { form: 'tablet', flat: false };
  if (width >= LONG_SIDE && ratio >= ELONGATED) return { form: 'landscape', flat: false };
  if (height >= LONG_SIDE && 1 / ratio >= ELONGATED) return { form: 'phone', flat: false };
  return { form: 'component', flat: height < FLAT_HEIGHT };
}

export function roomOf(viewport: Size): Size {
  return { width: Math.min(520, viewport.width - 64), height: Math.min(viewport.height * .5, 440) };
}

export function frameSize(size: Size, room: Size): Size {
  const ratio = size.width / size.height;
  let height = room.height, width = height * ratio;
  if (width > room.width) { width = room.width; height = width / ratio; }
  const grow = Math.min(MAX_GROW, width / size.width);
  return { width: Math.round(size.width * grow), height: Math.round(size.height * grow) };
}

export const LAYOUTS: Record<'neutral' | 'flat' | Form, Box[]> = {
  neutral: [[10, 10, 80, 40, 14], [10, 58, 62, 5, 6], [10, 68, 40, 5, 6], [10, 80, 80, 5, 6], null, null, null, null],
  phone: [[6, 11, 88, 26, 16], [6, 41, 68, 3.6, 6], [6, 46.5, 46, 3.6, 6], [6, 53, 88, 5, 99], [6, 3, 88, 5, 99], [6, 62, 42, 24, 14], [52, 62, 42, 24, 14], [76, 89, 18, 7, 99]],
  component: [[8, 8, 84, 52, 12], [8, 67, 62, 6, 6], [8, 77, 38, 6, 6], null, null, null, null, [62, 86, 30, 8, 99]],
  flat: [null, [12, 36, 56, 28, 99], null, null, null, null, null, null],
  tablet: [[22, 16, 74, 30, 14], [22, 86, 40, 4, 6], [22, 92, 24, 4, 6], [22, 5, 74, 6, 99], [3, 5, 15, 90, 14], [22, 51, 23, 30, 12], [47.5, 51, 23, 30, 12], [73, 51, 23, 30, 12]],
  landscape: [[49, 10, 40, 8, 8], [49, 26, 46, 6, 6], [49, 37, 30, 6, 6], null, [4, 8, 40, 84, 14], [49, 52, 22, 36, 12], [74, 52, 22, 36, 12], null],
};

export function bonesOf(shape: Shape | null): { box: Exclude<Box, null>; off: boolean }[] {
  const layout = LAYOUTS[!shape ? 'neutral' : shape.flat ? 'flat' : shape.form];
  return layout.map((box, i) => ({ box: box ?? LAYOUTS.phone[i]!, off: !box }));
}
