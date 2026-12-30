import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from 'vitest';
import tabs from '../../../../server/app/src/test/contract/viewer.state.tabs.json';
import { startViewer } from '../session';
import { session, store } from '../runtime/store';
import { transition } from '../runtime/motion';
import { connect, createViewerStream, fetchGalleryCard, post } from '../runtime/api';
import { startStream, stopStream } from '../runtime/pictures';
import type { Workspace } from '../workspace/focus';

const feed = vi.hoisted(() => ({ access: false, request: vi.fn() }));
vi.mock('../runtime/access', () => feed);
vi.mock('../widgets/preview-board', () => ({ clearTrees: vi.fn() }));
vi.mock('../runtime/strings', () => ({ phrase: (key: string) => key }));
vi.mock('../runtime/motion', () => ({ transition: vi.fn() }));
vi.mock('../workspace/point', () => ({ noteShown: vi.fn() }));
vi.mock('../workspace/focus', () => ({}));

class Source {
  static opened: Source[] = [];
  closed = false;
  onopen?: () => void;
  onmessage?: (e: MessageEvent) => void;
  onerror?: (e: Event) => void;
  constructor() { Source.opened.push(this); }
  close() { this.closed = true; }
  send(data: object) { this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(data) })); }
  state(version: number, swap = false) {
    const state = { ...tabs.example, screen: 'board', boot: 'one', version };
    if (swap) state.tabs = state.tabs.map((tab, i) => ({ ...tab, active: i === 1 }));
    this.send({ type: 'state', state });
  }
}

const start = (resetSession = vi.fn()) => startViewer({
  workspace: { renarrow: vi.fn(), resetSession } as unknown as Workspace,
  onStreamOpen: vi.fn(), onPreviewFiles: vi.fn(), onGalleryShots: vi.fn(),
});
const page = Object.assign(new EventTarget(), {
  hidden: false, getElementById: () => ({ hidden: true }),
  documentElement: { style: { setProperty: vi.fn() }, classList: { add: vi.fn(), remove: vi.fn() } },
});
function hide(hidden: boolean) {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', page);
  vi.stubGlobal('EventSource', Source);
  Source.opened = [];
  feed.access = false;
  page.hidden = false;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('keeps one visible stream, closes on replacement and ignores retired callbacks and timers', () => {
  const first = start();
  const last = start();
  first();
  hide(false);
  expect(Source.opened.map(s => s.closed)).toEqual([true, false]);
  hide(true);
  expect(Source.opened.every(s => s.closed)).toBe(true);
  hide(false);
  hide(false);
  expect(Source.opened.map(s => s.closed)).toEqual([true, true, false]);
  Source.opened[1].state(99);
  Source.opened[1].onerror?.(new Event('error'));
  expect(session.server.getState().latest).toBeNull();
  const live = Source.opened[2];
  live.state(1);
  expect(store.st?.version).toBe(1);
  live.send({ type: 'ui', event: { kind: 'restart' } });
  expect(session.connection()).toBe('restarting');
  last();
  last();
  live.state(2);
  hide(false);
  expect(vi.getTimerCount()).toBe(0);
  expect(Source.opened.map(s => s.closed)).toEqual([true, true, true]);
  expect(store.st).toBeNull();
});

it('releases the workspace and pending file request before the next session receives data', () => {
  const reset = vi.fn();
  feed.request.mockReturnValueOnce(new Promise(() => {}));
  const first = start(reset);
  Source.opened[0].onopen!();
  const [url, , signal] = feed.request.mock.calls[0];
  const last = start();
  try {
    first();
    expect(reset).toHaveBeenCalledOnce();
    expect(url).toBe('/project-files.json');
    expect(signal.aborted).toBe(true);
  } finally { last(); }
});

it.each(['completed', 'cancelled'])('flushes only the latest frame on a %s transition', outcome => {
  const stop = start();
  try {
    const source = Source.opened[0];
    source.state(1);
    source.state(2, true);
    const [update, finish] = vi.mocked(transition).mock.calls[0];
    source.state(4, true);
    source.state(3, true);
    expect(store.st?.version).toBe(1);
    expect(session.server.getState().latest?.version).toBe(4);
    if (outcome === 'completed') update();
    finish!();
    expect(store.st?.version).toBe(4);
    expect(session.display.getState().draw).toBe(2);
    source.state(5);
    const stale = vi.mocked(transition).mock.calls[1];
    stop();
    stale[0]();
    stale[1]!();
    expect(store.st).toBeNull();
  } finally { stop(); }
});

it('aborts signed streams, discards late events and cancels a scheduled retry', async () => {
  feed.access = true;
  const handlers = { open: vi.fn(), state: vi.fn(), ui: vi.fn(), error: vi.fn() };
  feed.request.mockReturnValueOnce(new Promise(() => {})).mockRejectedValueOnce(Error('lost'));
  const stop = connect(handlers);
  const [, , signal, receive, open] = feed.request.mock.calls[0];
  hide(true);
  expect(signal.aborted).toBe(true);
  open();
  receive(new TextEncoder().encode('data: {"type":"ui","event":{"kind":"restart"}}'));
  expect(handlers.open).not.toHaveBeenCalled();
  expect(handlers.ui).not.toHaveBeenCalled();
  hide(false);
  await Promise.resolve();
  expect(handlers.error).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(1);
  stop();
  expect(vi.getTimerCount()).toBe(0);
  hide(false);
  expect(feed.request).toHaveBeenCalledTimes(2);
});

it('cancels the image stream retry when the workspace releases the image', async () => {
  feed.access = true;
  const shot = { dataset: {} } as HTMLImageElement;
  feed.request.mockRejectedValueOnce(Error('lost'));
  startStream(shot, '/stream');
  await Promise.resolve();
  expect(vi.getTimerCount()).toBe(1);
  stopStream(shot);
  expect(vi.getTimerCount()).toBe(0);
  expect(feed.request.mock.calls[0][2].aborted).toBe(true);
});

it('sends only viewer intents and preserves the gallery file query', async () => {
  expectTypeOf(post<'/viewer/touch'>).parameter(1).toEqualTypeOf<{ x: number; y: number; type?: 'tap' | 'press' | 'drag' | 'release' | 'long' }>();
  expectTypeOf<{ size: string; device: string }>().not.toExtend<Parameters<typeof post<'/viewer/resize'>>[1]>();
  expectTypeOf(post<'/viewer/point'>).parameter(1).toHaveProperty('node').toEqualTypeOf<string | null | undefined>();
  feed.request.mockResolvedValue(new Response('{}'));
  await post('/viewer/exit');
  await post('/viewer/point', { fileName: 'Card.kt', line: 5, node: null });
  await fetchGalleryCard('/Cards & #1.kt');
  expect(feed.request.mock.calls).toEqual([
    ['/viewer/exit', {}],
    ['/viewer/point', { fileName: 'Card.kt', line: 5, node: null }],
    ['/gallery/card?file=%2FCards%20%26%20%231.kt'],
  ]);
});

it('retires viewport and resize requests together and gives the next stream a new identity', () => {
  const first = createViewerStream();
  const id = new URLSearchParams(first.url('/stream').split('?')[1]).get('v');
  first.reportWidth(400);
  first.resize({ size: '320x640' });
  expect(feed.request.mock.calls).toEqual([
    ['/stream/viewport', { width: 400, viewer: id }, first.signal],
    ['/viewer/resize', { size: '320x640' }, first.signal],
  ]);
  first.close();
  expect(first.signal.aborted).toBe(true);
  const next = createViewerStream();
  expect(next.url('/stream')).not.toBe(first.url('/stream'));
  expect(next.signal.aborted).toBe(false);
  next.close();
});
