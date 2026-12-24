import { transitionOf } from '../session-decision';
import type { ViewerState } from '../state';

export type PickOrigin<Image> = { img: Image; picture: string | null; state: ViewerState };
export type Shown<Image> = { img: Image; picture: string | null } | { state: ViewerState };

function movedAway(from: ViewerState, to: ViewerState): boolean {
  if (from.screen !== to.screen) return true;
  const { kind } = transitionOf(from, to);
  return kind === 'tab' || kind === 'crossfade';
}

export function outlived<Image>(pick: PickOrigin<Image>, shown: Shown<Image>): boolean {
  if ('state' in shown) return movedAway(pick.state, shown.state);
  return shown.img === pick.img && shown.picture !== pick.picture;
}
