type Size = { w: number; h: number };
type Point = { x: number; y: number };

export function containScale(box: Size, image: Size) {
  if (!image.w || !image.h) return 0;
  return Math.min(box.w / image.w, box.h / image.h);
}

export function imagePoint(at: Point, box: Point & Size, image: Size): [number, number] {
  const scale = containScale(box, image) || 1;
  return [Math.round((at.x - box.x) / scale), Math.round((at.y - box.y) / scale)];
}
