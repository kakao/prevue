import { useSyncExternalStore } from 'react';
import { access } from './runtime/access';
import { fetchGalleryCard, post } from './runtime/api';
import { forgetPreviewIndex } from './workspace/point';
import { previewFiles } from './preview-files';
import { flash } from './runtime/capsule';
import { picture, retainGallery } from './runtime/pictures';
import { store } from './runtime/store';
import type { Connection } from './session';
import type { Messages } from '../shared/i18n/context';
import { activeKey, type ViewerState } from '../entities/session';
import { coversBoard, createGallery, type AttachImage } from '../widgets/gallery';

export const gallery = createGallery({ loadFiles: previewFiles.load, askCard: fetchGalleryCard });

export function refreshFiles() {
  previewFiles.invalidate();
  forgetPreviewIndex();
  void gallery.load();
}

export const openGallery = () => gallery.open(activeKey(store.st), scrollY);
export const closeGallery = gallery.close;

export function watchGallery(signal: AbortSignal) {
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') gallery.filesChanged(); }, { signal });
}

export const usePreviewFiles = () => useSyncExternalStore(previewFiles.subscribe, previewFiles.getState, previewFiles.getState);
export const useGallery = () => useSyncExternalStore(gallery.subscribe, gallery.getState, gallery.getState);

export function useGalleryShown(state: ViewerState | null, connection: Connection | null) {
  const { open, over } = useGallery();
  return connection !== 'lost' && !!state?.header.repo && coversBoard({ open, over }, state.screen, activeKey(state));
}

export async function openGalleryFile(path: string, { phrase, serverText }: Messages) {
  if (path === activeKey(store.st)) { closeGallery(); return; }
  const r = await post('/viewer/open', { file: path }).then(r => r.json()).catch((e: Error) => ({ ok: false, message: phrase('open.failed', { why: e.message }) }));
  if (!r.ok) flash(serverText(r.message) || phrase('open.cannot'));
}

const showPicture: AttachImage = (image, src) => {
  let attached = true;
  const release = retainGallery(src);
  picture(src).then(url => { if (attached) image.src = url; }, () => { if (attached) image.dispatchEvent(new Event('error')); });
  return () => { attached = false; release(); };
};
export const attachPicture = access ? showPicture : undefined;
