import type { DeviceInsets } from '../../../entities/session';

export const INSET_KINDS = ['statusBars', 'navigationBars', 'captionBar', 'displayCutout', 'systemOverlays'] as const;
export const EDGES = ['top', 'right', 'bottom', 'left'] as const;
export type Kind = typeof INSET_KINDS[number];
export type Edge = typeof EDGES[number];
export type Side = 'right' | 'bottom' | 'left' | 'top';

export function sideOf(kind: Kind, edge: Edge): Side {
  const vertical = edge === 'top' || edge === 'bottom';
  if (kind === 'displayCutout') return vertical ? 'left' : 'top';
  return vertical ? 'right' : 'bottom';
}

export const marksBelow = (insets: DeviceInsets | null | undefined) =>
  !!insets && INSET_KINDS.some(k => EDGES.some(e => sideOf(k, e) === 'bottom' && insets.values[k][e] > 0));
