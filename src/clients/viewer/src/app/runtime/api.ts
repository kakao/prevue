import { viewerGet, type ViewerBody, type ViewerQuery, type ViewerReply } from '../../shared/api/contract-http';
import { access, request } from './access';
import { retainPictures } from './pictures';
import type { CardAnswer, PreviewFile } from '../../widgets/gallery';
import type { Message, ViewerState } from '../../entities/session';

type Result = { ok: boolean; error?: string };
type Replies = {
  accepted: Result;
  reveal: Result;
  open: Result & { kind?: string; message?: Message };
  point: Result & { ref?: string; file?: string; needChoice?: boolean; message?: Message };
  catchup: Result & { treeUrl?: string | null };
};
type Body<Path extends keyof ViewerBody> = ViewerBody[Path] extends undefined ? [] : [body: ViewerBody[Path]];
interface Answer<T> extends Response { json(): Promise<T> }

function sender(signal?: AbortSignal) {
  return function post<Path extends keyof ViewerBody>(path: Path, ...args: Body<NoInfer<Path>>): Promise<Answer<Replies[ViewerReply[Path]]>> {
    const body = args[0] ?? {};
    return signal ? request(path, body, signal) : request(path, body);
  };
}

export const post = sender();

function query<Path extends keyof ViewerQuery>(params: ViewerQuery[Path]) {
  return Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
}

export const get = (url: string) => request(url);

export function createViewerStream() {
  const viewer = Math.random().toString(36).slice(2, 10);
  const controller = new AbortController();
  const { signal } = controller;
  const send = sender(signal);
  return {
    signal,
    url: (path: string) => `${path}${path.includes("?") ? "&" : "?"}${query<typeof viewerGet.stream>({ v: viewer })}`,
    reportWidth: (width: number) => send('/stream/viewport', { width, viewer }),
    resize: (body: ViewerBody['/viewer/resize']) => send('/viewer/resize', body),
    close: () => controller.abort(),
  };
}

export const fetchProjectFiles = (signal: AbortSignal): Promise<{ files?: Record<string, string[]> }> =>
  request(viewerGet.project_files, undefined, signal).then(r => r.json());

export const fetchPreviewFiles = (): Promise<{ ready: boolean; files: PreviewFile[] }> => request(viewerGet.preview_files).then(r => r.json());

export const fetchGalleryCard = (path: string): Promise<CardAnswer | null> =>
  request(`${viewerGet.card}?${query<typeof viewerGet.card>({ file: path })}`).then(async r => {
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
      const source = new EventSource(viewerGet.events);
      signal.addEventListener('abort', () => source.close(), { once: true });
      source.onopen = ready;
      source.onmessage = e => receive(e.data);
      source.onerror = e => { if (!signal.aborted) error(e); };
      return;
    }
    const decoder = new TextDecoder();
    request(viewerGet.events, undefined, signal, bytes => {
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
