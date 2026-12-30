import { access, request } from './access';
import { retainPictures } from './pictures';
import type { CardAnswer } from '../gallery/queue';
import type { PreviewFile } from '../match';
import type { Message, ViewerState } from '../state';

export function post(path: string, body?: unknown): Promise<Response> {
  return request(path, body || {});
}

export const get = (url: string) => request(url);

export function createViewerStream() {
  const viewer = Math.random().toString(36).slice(2, 10);
  const controller = new AbortController();
  const { signal } = controller;
  return {
    signal,
    url: (path: string) => `${path}${path.includes("?") ? "&" : "?"}v=${viewer}`,
    reportWidth: (width: number) => request("/stream/viewport", { width, viewer }, signal),
    resize: (body: { size: string }) => request("/viewer/resize", body, signal),
    close: () => controller.abort(),
  };
}

export const fetchProjectFiles = (signal: AbortSignal): Promise<{ files?: Record<string, string[]> }> =>
  request("/project-files.json", undefined, signal).then(r => r.json());

export const fetchPreviewFiles = (): Promise<{ ready: boolean; files: PreviewFile[] }> => request("/preview-files.json").then(r => r.json());

export const fetchGalleryCard = (path: string): Promise<CardAnswer | null> =>
  request(`/gallery/card?file=${encodeURIComponent(path)}`).then(async r => {
    if (!r.ok) return null;
    return r.json();
  });

type Handlers = {
  open(): void;
  state(state: ViewerState): void;
  ui(event: { kind: string; text?: Message }): void;
  error(event: Event): void;
};

export function connect({ open, state, ui, error }: Handlers) {
  let active: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(retry);
    active?.abort();
    active = undefined;
  };
  function visible() {
    if (document.hidden) { close(); return; }
    if (active) return;
    const { signal } = active = new AbortController();
    const receive = (data: string) => {
      if (signal.aborted) return;
      const ev = JSON.parse(data);
      if (ev.type === 'state') {
        if (access) retainPictures(ev.state);
        state(ev.state);
      } else if (ev.type === 'ui') ui(ev.event);
    };
    const ready = () => { if (!signal.aborted) open(); };
    if (!access) {
      const source = new EventSource('/events');
      signal.addEventListener('abort', () => source.close(), { once: true });
      source.onopen = ready;
      source.onmessage = e => receive(e.data);
      source.onerror = e => { if (!signal.aborted) error(e); };
      return;
    }
    const decoder = new TextDecoder();
    request('/events', undefined, signal, bytes => {
      const line = decoder.decode(bytes);
      if (line.startsWith('data: ')) receive(line.slice(6));
    }, ready).catch(() => {
      if (signal.aborted) return;
      close();
      retry = setTimeout(visible, 1000);
      error(new Event('error'));
    });
  }
  document.addEventListener('visibilitychange', visible);
  visible();
  return () => {
    document.removeEventListener('visibilitychange', visible);
    close();
  };
}
