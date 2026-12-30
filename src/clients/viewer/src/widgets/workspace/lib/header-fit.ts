export const HEADER_GAP = 12, BACK_MIN = 48;
const TITLE_MIN = 56, TITLE_SHARE = .34;

type Span = { left: number; right: number };

export function panelShift(panel: Span, room: Span) {
  if (panel.right - panel.left > room.right - room.left) return null;
  if (panel.left < room.left) return room.left - panel.left;
  return panel.right > room.right ? room.right - panel.right : 0;
}

export function backNameWidth(width: number, overlap: number) {
  const kept = width - overlap;
  return kept < BACK_MIN ? null : kept;
}

export const titleWidth = (text: number, padding: number, row: number) => Math.min(text + 1 + padding, row * TITLE_SHARE);

export function titleBeside(wanted: number, { left, right }: Span) {
  const width = Math.min(wanted, right - left);
  return width < TITLE_MIN ? null : { center: left + width / 2, width };
}

export const centeredTitleLeft = (wanted: number, row: number, right: number) => Math.min(row / 2 - wanted / 2, right - wanted);

export function titleCentered(wanted: number, at: number, { left, right }: Span) {
  const start = Math.max(at, left), width = Math.max(0, Math.min(wanted, right - start));
  return { center: start + width / 2, width };
}
