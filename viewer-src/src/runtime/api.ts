import type { CardAnswer } from '../gallery/queue';
import type { PreviewFile } from '../match';
import type { Message, ViewerState } from '../state';

export function post(path: string, body?: unknown): Promise<Response> {
  return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
}

export const get = (url: string) => fetch(url);

const viewerId = Math.random().toString(36).slice(2, 10);
export const viewerStream = (url: string) => `${url}${url.includes("?") ? "&" : "?"}v=${viewerId}`;
export const reportStreamWidth = (width: number, full?: number) => post("/stream/viewport", { width, viewer: viewerId, ...(full ? { full } : {}) });

export const fetchProjectFiles = (): Promise<{ files?: Record<string, string[]> }> => fetch("/project-files.json").then(r => r.json());

export const fetchPreviewFiles = (): Promise<{ ready: boolean; files: PreviewFile[] }> => fetch("/preview-files.json").then(r => r.json());

export const fetchGalleryCard = (path: string): Promise<CardAnswer | null> =>
  fetch(`/gallery/card?file=${encodeURIComponent(path)}`).then(r => (r.ok ? r.json() : null));

export function connect({ open, state, ui, error }: { open(): void; state(state: ViewerState): void; ui(event: { kind: string; text?: Message }): void; error(event: Event): void }): void {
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
