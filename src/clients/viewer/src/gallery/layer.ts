import { useSyncExternalStore } from 'react';
import { fetchPreviewFiles } from '../runtime/api';
import { store } from '../runtime/store';
import type { PreviewFile } from '../match';
import type { Connection } from '../session';
import { activeKey, type ViewerState } from '../state';

export type Sheet = { path: string; closing: boolean; byKey: boolean };
export type Layer = { open: boolean; openedOver: string | null; files: PreviewFile[] | null; ready: boolean; sheet: Sheet | null };
let layer: Layer = { open: false, openedOver: null, files: null, ready: false, sheet: null };
const listeners = new Set<() => void>();
function update(next: Partial<Layer>) {
  if ((Object.keys(next) as Array<keyof Layer>).every(k => layer[k] === next[k])) return;
  layer = { ...layer, ...next };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => layer;
export const useLayer = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export const currentLayer = () => layer;

let shown = false, asked = 0;
export const galleryShown = () => shown;
export function markShown(on: boolean) { shown = on; }

export function openGallery() { update({ open: true, openedOver: activeKey(store.st) }); }
export function closeGallery() { update({ open: false, sheet: null }); }

export function openSheet(path: string, byKey: boolean) { update({ sheet: { path, closing: false, byKey } }); }
export function closeSheet() {
  const s = layer.sheet;
  if (!s || !shown) return false;
  if (!s.closing) update({ sheet: { ...s, closing: true } });
  return true;
}
export function reopenSheet() {
  const s = layer.sheet;
  if (s?.closing && shown) update({ sheet: { ...s, closing: false } });
}
export function sheetClosed() { update({ sheet: null }); }
export const sheetOpen = () => shown && !!layer.sheet;

export async function loadFiles() {
  const n = ++asked;
  const next = await fetchPreviewFiles().then(d => ({ ready: d.ready, files: d.files }), () => ({ files: [] as PreviewFile[], ready: true }));
  if (n === asked) update(next);
}
export function galleryFilesChanged() { if (shown) loadFiles(); }

export function watchGallery(signal: AbortSignal) {
  addEventListener('visibilitychange', () => { if (shown && document.visibilityState === 'visible') loadFiles(); }, { signal });
  signal.addEventListener('abort', () => { asked++; }, { once: true });
}

export function useGalleryShown(state: ViewerState | null, connection: Connection | null) {
  const s = useLayer();
  if (connection === 'lost' || !state?.header.repo) return false;
  if (state.screen === 'empty') return true;
  return s.open && state.screen !== 'focus' && activeKey(state) === s.openedOver;
}
