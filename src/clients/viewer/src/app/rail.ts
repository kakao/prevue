import { closeGallery } from '../gallery/layer';
import { post } from '../runtime/api';
import { hideOnce, showOnce } from '../runtime/capsule';
import { lastInputWasKey } from '../runtime/input';
import { motionMs, motionToken, reduced } from '../runtime/motion';
import { store } from '../runtime/store';
import { phrase } from '../runtime/strings';
import type { ViewerState } from '../state';
import { followActiveTab, isShared, type RailView } from '../widgets/file-rail';

const SHARED_ONCE = 'prevue.sharedOnce';
const tabs = () => store.st?.tabs ?? [];

const actions = {
  select: (key: string) => { post('/viewer/tab', { key }); },
  close: (key: string) => { post('/viewer/close', { key }); },
  leaveGallery: closeGallery,
};
const motion = { ms: motionMs, token: motionToken, reduced: () => reduced.matches, byKey: lastInputWasKey };

export const railView = (state: ViewerState, gallery: boolean): RailView =>
  ({ tabs: state.tabs, visible: state.screen !== 'focus', gallery, actions, motion });

export function followRail(state: ViewerState) {
  const active = state.tabs.find(tab => tab.active);
  followActiveTab(active?.key ?? null, state.screen !== 'focus');
  if (active && isShared(active.sourceSet)) showOnce(SHARED_ONCE, () => phrase('capsule.sharedOnce', { sourceSet: active.sourceSet }));
  else hideOnce(SHARED_ONCE);
}

function goTo(index: number) {
  const tab = tabs()[index];
  if (!tab) return;
  if (tab.active) closeGallery();
  else actions.select(tab.key);
}
export const tabCount = () => tabs().length;
export const jumpTab = (number: number) => goTo(number - 1);
export const stepTab = (by: number) => goTo(Math.max(0, Math.min(tabCount() - 1, tabs().findIndex(tab => tab.active) + by)));
