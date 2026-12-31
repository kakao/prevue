import { access, request } from './access';
import type { ViewerState } from '../../entities/session';

const cache = new Map<string, Promise<string>>();
const displayed = new Map<string, number>();
export function retainGallery(path: string) {
  displayed.set(path, (displayed.get(path) || 0) + 1);
  return () => {
    const left = (displayed.get(path) || 1) - 1;
    if (left) { displayed.set(path, left); return; }
    displayed.delete(path);
    const url = cache.get(path);
    cache.delete(path);
    url?.then(value => URL.revokeObjectURL(value), () => {});
  };
}

export function picture(path: string) {
  if (!access || !path.startsWith('/')) return Promise.resolve(path);
  let pending = cache.get(path);
  if (!pending) {
    pending = request({ method: 'GET', path }).then(async r => {
      if (!r.ok) throw Error('Image unavailable');
      return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'image/png' }));
    }).catch(error => { if (cache.get(path) === pending) cache.delete(path); throw error; });
  }
  cache.delete(path);
  cache.set(path, pending);
  return pending;
}

export function retainPictures(state: ViewerState) {
  const images: { imageUrl: string | null }[] = [...(state.board?.groups.flatMap(group => group.cards) || []), ...(state.focus?.postures || [])];
  if (state.focus) images.push(state.focus);
  const keep = new Set(images.map(image => image.imageUrl));
  for (const [path, value] of cache) {
    if (cache.size <= 128) break;
    if (!keep.has(path) && !displayed.has(path)) {
      cache.delete(path);
      value.then(url => URL.revokeObjectURL(url), () => {});
    }
  }
}

const streams = new WeakMap<HTMLImageElement, AbortController>();
export function stopStream(img: HTMLImageElement) {
  streams.get(img)?.abort();
  streams.delete(img);
}

export function startStream(img: HTMLImageElement, path: string) {
  stopStream(img);
  img.dataset.url = path;
  if (!access) { img.src = path; return; }
  const controller = new AbortController();
  streams.set(img, controller);
  let previous = '';
  let retry: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    if (img.dataset.url !== path || controller.signal.aborted || document.hidden) return;
    request({ method: 'GET', path }, controller.signal, bytes => {
      if (controller.signal.aborted) return;
      if (img.dataset.url !== path || document.hidden) { controller.abort(); return; }
      if (bytes[0] !== 0xff && bytes[0] !== 0x89) return;
      const url = URL.createObjectURL(new Blob([bytes], { type: bytes[0] === 0xff ? 'image/jpeg' : 'image/png' }));
      img.src = url;
      if (previous) URL.revokeObjectURL(previous);
      previous = url;
    }).catch(() => { if (!controller.signal.aborted) retry = setTimeout(run, 1000); });
  };
  controller.signal.addEventListener('abort', () => {
    clearTimeout(retry);
    if (previous) URL.revokeObjectURL(previous);
  }, { once: true });
  run();
}
