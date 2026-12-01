type Point = { x: number; y: number };
type Size = { w: number; h: number };
type Frame = { cx: number; w: number; y: number };
type ZoomBounds = { stage: Point & Size; wrap: Size };

export type Zoom = Readonly<Point & { z: number }>;

export function realZoom(sceneScale: number | null, imageScale: number | null, pxPerDp: number | null) {
  if (sceneScale) return 1 / sceneScale;
  return imageScale && pxPerDp ? 1 / (imageScale * pxPerDp) : null;
}

export function zoomLabel({ z }: Zoom, real: number | null) {
  return { pct: Math.round((real ? z / real : z) * 100), real: !!real, atFit: z === 1 };
}

function limitScale(z: number, real: number | null) {
  const actual = real || 1;
  return Math.min(Math.max(8, actual * 4), Math.max(Math.min(1, actual), z));
}

function constrainPan({ z, x, y }: Zoom, { stage, wrap }: ZoomBounds): Zoom {
  if (z <= 1) return { z, x: stage.w * (1 - z) / 2, y: stage.h * (1 - z) / 2 };
  const maxX = wrap.w / 2 - stage.x, maxY = wrap.h / 2 - stage.y;
  return {
    z,
    x: Math.min(maxX, Math.max(maxX - stage.w * z, x)),
    y: Math.min(maxY, Math.max(maxY - stage.h * z, y)),
  };
}

export function clampZoom(zoom: Zoom, real: number | null, bounds: ZoomBounds): Zoom {
  return constrainPan({ ...zoom, z: limitScale(zoom.z, real) }, bounds);
}

export function zoomAt(zoom: Zoom, requested: number, cursor: Point, stageOnScreen: Point, real: number | null, bounds: ZoomBounds): Zoom {
  const z = limitScale(requested, real);
  const left = stageOnScreen.x - zoom.x, top = stageOnScreen.y - zoom.y;
  const localX = (cursor.x - stageOnScreen.x) / zoom.z, localY = (cursor.y - stageOnScreen.y) / zoom.z;
  return constrainPan({ z, x: cursor.x - left - localX * z, y: cursor.y - top - localY * z }, bounds);
}

export function frameOrigin({ cx, w, y }: Frame): Point {
  return { x: cx - w / 2, y };
}

export function rebaseZoom(zoom: Zoom, previous: Frame | null, next: Frame): Zoom {
  if (!previous || zoom.z === 1) return zoom;
  const from = frameOrigin(previous), to = frameOrigin(next);
  return {
    z: zoom.z,
    x: zoom.x + (1 - zoom.z) * (from.x - to.x),
    y: zoom.y + (1 - zoom.z) * (from.y - to.y),
  };
}

export function zoomTransform(zoom: Zoom, origin?: Point) {
  const x = origin ? zoom.x + (1 - zoom.z) * origin.x : zoom.x;
  const y = origin ? zoom.y + (1 - zoom.z) * origin.y : zoom.y;
  return `translate(${x}px, ${y}px) scale(${zoom.z})`;
}

export function wheelInput(
  { deltaMode, deltaX, deltaY }: { deltaMode: number; deltaX: number; deltaY: number },
  [x, y]: [number, number], image: Size, pageHeight: number, layoutScale: number, z: number,
) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? pageHeight : 1;
  const per = layoutScale * z || 1;
  return {
    x: Math.max(0, Math.min(image.w, x)),
    y: Math.max(0, Math.min(image.h, y)),
    dx: deltaX * unit / per,
    dy: deltaY * unit / per,
  };
}
