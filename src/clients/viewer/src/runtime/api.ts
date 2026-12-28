import { access, request } from './access';
import { picture, retainPictures } from './pictures';
import type { CardAnswer } from '../gallery/queue';
import type { PreviewFile } from '../match';
import type { Message, ViewerState } from '../state';

export function post(path: string, body?: unknown): Promise<Response> {
  return request(path, body || {});
}

export const get = (url: string) => request(url);

const viewerId = Math.random().toString(36).slice(2, 10);
export const viewerStream = (url: string) => `${url}${url.includes("?") ? "&" : "?"}v=${viewerId}`;
export const reportStreamWidth = (width: number) => post("/stream/viewport", { width, viewer: viewerId });

export const fetchProjectFiles = (): Promise<{ files?: Record<string, string[]> }> => request("/project-files.json").then(r => r.json());

export const fetchPreviewFiles = (): Promise<{ ready: boolean; files: PreviewFile[] }> => request("/preview-files.json").then(r => r.json());

export const fetchGalleryCard = (path: string): Promise<CardAnswer | null> =>
  request(`/gallery/card?file=${encodeURIComponent(path)}`).then(async r => {
    if (!r.ok) return null;
    const result: CardAnswer = await r.json();
    await Promise.all(result.front.map(async item => { item.image.url = await picture(item.image.url); }));
    return result;
  });

export function connect({ open, state, ui, error }: { open(): void; state(state: ViewerState): void; ui(event: { kind: string; text?: Message }): void; error(event: Event): void }): void {
  if (access) {
    let active: AbortController | undefined;
    const decoder = new TextDecoder();
    const reconnect = () => {
      if (document.hidden) { active?.abort(); active = undefined; return; }
      if (active) return;
      const connection = active = new AbortController();
      request('/events', undefined, connection.signal, bytes => {
        const line = decoder.decode(bytes);
        if (!line.startsWith('data: ')) return;
        const ev = JSON.parse(line.slice(6));
        if (ev.type === 'state') {
          retainPictures(ev.state);
          if (!connection.signal.aborted) state(ev.state);
        } else if (ev.type === 'ui') ui(ev.event);
      }, open).catch(() => {
        if (connection.signal.aborted) return;
        active = undefined;
        error(new Event('error'));
        setTimeout(reconnect, 1000);
      });
    };
    document.addEventListener('visibilitychange', reconnect);
    reconnect();
    return;
  }
  let es: EventSource | null = null;
  function visible() {
    if (document.hidden) { es?.close(); es = null; return; }
    if (es) return;
    const next = new EventSource("/events");
    es = next;
    next.onopen = () => { if (es === next) open(); };
    next.onmessage = e => {
      if (es !== next) return;
      const ev = JSON.parse(e.data);
      if (ev.type === "state") state(ev.state);
      else if (ev.type === "ui") ui(ev.event);
    };
    next.onerror = e => { if (es === next) error(e); };
  }
  document.addEventListener("visibilitychange", visible);
  visible();
}
