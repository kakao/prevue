import { sameTarget, transitionOf } from '../../entities/session';
import type { ViewerState } from '../../entities/session';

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

export function createPickRequests() {
  let scope: ViewerState | null = null;
  let sequence = 0;
  return {
    change(next: ViewerState | null) {
      const same = scope && sameTarget(scope, next) && scope.focus?.interactive === next?.focus?.interactive
        && scope.focus?.size?.key === next?.focus?.size?.key;
      scope = next;
      if (same) return false;
      sequence++;
      return true;
    },
    begin() {
      const request = ++sequence;
      return () => request === sequence;
    },
  };
}
