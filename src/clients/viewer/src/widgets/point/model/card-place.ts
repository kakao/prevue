export type Rect = { left: number; top: number; width: number; height: number };
type Spot = { left: number; top: number };
type Spacing = { gap: number; edge: number };
type Room = { left: number; right: number; bottom: number };

export function placeCard({ room, shot, card, space }: { room: Room; shot: Rect; card: { width: number; height: number }; space: Spacing }): Spot {
  const right = shot.left + shot.width + space.gap, left = shot.left - space.gap - card.width;
  const rightOver = right + card.width - (room.right - space.edge), leftOver = room.left + space.edge - left;
  const x = rightOver <= 0 ? right : leftOver <= 0 ? left : rightOver <= leftOver ? room.right - space.edge - card.width : room.left + space.edge;
  return { left: x, top: Math.max(space.edge, Math.min(shot.top, room.bottom - space.edge - card.height)) };
}
