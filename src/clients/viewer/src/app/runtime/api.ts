import type { ViewerInput, ViewerResult, ViewerRoute, ViewerTransport } from '@prevue/sdk/viewer';
import { sendViewer, viewerRequest } from '@prevue/sdk/viewer';
import { access, request } from './access';
import { retainPictures } from './pictures';
import type { Listing } from '../../entities/preview-files';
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
type Reply<R extends ViewerRoute> = Exclude<ViewerResult<R>, { completion: 'failed' }>['reply'];
type PostRoute = { [R in ViewerRoute]: Reply<R> extends keyof Replies ? R : never }[ViewerRoute];

function sender(signal?: AbortSignal) {
  const transport: ViewerTransport = async input => {
    const response = await request(input, signal);
    const body = response.ok ? await response.json() : await response.json().catch(() => null);
    return { status: response.status, body };
  };
  return <R extends PostRoute>(route: R, input: ViewerInput<NoInfer<R>>) => sendViewer(transport, route, input);
}

export const post = sender();

export async function postBody<R extends PostRoute>(route: R, input: ViewerInput<NoInfer<R>>): Promise<Replies[Reply<R>]> {
  const response = await post(route, input);
  if (response.completion === 'failed') throw Error(`HTTP ${response.status}`);
  return response.body as Replies[Reply<R>];
}

export const get = (path: string) => request({ method: 'GET', path });
export const fetchApp = () => request(viewerRequest('app', {}));
export const iconPath = viewerRequest('icon', {}).path;

export function createViewerStream() {
  const viewer = Math.random().toString(36).slice(2, 10);
  const controller = new AbortController();
  const { signal } = controller;
  const send = sender(signal);
  const query = viewerRequest('stream', { v: viewer }).path.split('?')[1];
  return {
    signal,
    url: (path: string) => `${path}${path.includes("?") ? "&" : "?"}${query}`,
    reportWidth: (width: number) => send('viewport', { width, viewer }),
    resize: (body: ViewerInput<'resize'>) => send('resize', body),
    close: () => controller.abort(),
  };
}

export const fetchProjectFiles = (signal: AbortSignal): Promise<{ files?: Record<string, string[]> }> =>
  request(viewerRequest('project_files', {}), signal).then(r => r.json());

export async function fetchPreviewFiles(): Promise<Listing<PreviewFile>> {
  const response = await request(viewerRequest('preview_files', {}));
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const listing = await response.json();
  if (typeof listing?.ready !== 'boolean' || !Array.isArray(listing.files)) throw Error('Invalid Preview file list');
  return listing;
}

export const fetchGalleryCard = (path: string): Promise<CardAnswer | null> =>
  request(viewerRequest('card', { file: path })).then(async r => {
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
    const events = viewerRequest('events', {});
    if (!access) {
      const source = new EventSource(events.path);
      signal.addEventListener('abort', () => source.close(), { once: true });
      source.onopen = ready;
      source.onmessage = e => receive(e.data);
      source.onerror = e => { if (!signal.aborted) error(e); };
      return;
    }
    const decoder = new TextDecoder();
    request(events, signal, bytes => {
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
