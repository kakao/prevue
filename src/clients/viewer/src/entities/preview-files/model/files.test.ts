import { expect, it, vi } from 'vitest';
import { createPreviewFiles, parseListing } from './files';

it('shares an in-flight request and keeps the ready answer for point lookups', async () => {
  const request = vi.fn(async () => ({ status: 'ready' as const, files: ['a'] }));
  const list = createPreviewFiles<string>(request);
  const first = list.load();
  expect(list.load()).toBe(first);
  const show = vi.fn();
  const stop = list.watchReady(show);
  expect(show).toHaveBeenCalledWith(undefined);
  expect(await first).toBe(list.getState());
  expect(show).toHaveBeenLastCalledWith(list.getState());
  stop();
  list.watchReady(show)();
  expect(show).toHaveBeenLastCalledWith(list.getState());
  expect(request).toHaveBeenCalledTimes(1);
});

it('retries incomplete and failed lists and ignores an old failure after invalidation', async () => {
  let fail!: (error: Error) => void;
  const stale = new Promise<never>((_, reject) => { fail = reject; });
  const request = vi.fn().mockReturnValueOnce(stale)
    .mockResolvedValueOnce({ status: 'loading', files: null })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ status: 'ready', files: ['new'] });
  const list = createPreviewFiles<string>(request);
  const old = list.load();
  list.invalidate();
  await list.load();
  const show = vi.fn();
  list.watchReady(show)();
  const failed = { status: 'loadFailed', files: null };
  expect(await list.load()).toEqual(failed);
  expect(list.getState()).toEqual(failed);
  list.watchReady(show)();
  await list.load();
  fail(new Error('late'));
  expect(await old).toEqual(failed);
  expect(list.getState()).toEqual({ status: 'ready', files: ['new'] });
  expect(request).toHaveBeenCalledTimes(4);
});

it('updates an open card from the replacement request and stops when closed', async () => {
  let finish!: (listing: { status: 'ready'; files: string[] }) => void;
  const stale = new Promise<{ status: 'ready'; files: string[] }>(resolve => { finish = resolve; });
  const fresh = { status: 'ready', files: ['new'] };
  const list = createPreviewFiles<string>(vi.fn().mockReturnValueOnce(stale).mockResolvedValue(fresh));
  const show = vi.fn();
  const stop = list.watchReady(show);
  list.refresh();
  await list.load();
  finish({ status: 'ready', files: ['old'] });
  await stale;
  expect(show.mock.calls).toEqual([[undefined], [fresh]]);
  stop();
  list.reset();
  expect(show).toHaveBeenCalledTimes(2);
});

it('only accepts a complete list as ready and retains point lookup data', () => {
  const files = [{ previews: [{ fn: 'Card', calls: ['Badge'] }] }];
  const composables = [{ name: 'Badge', module: ':app' }];
  expect(parseListing({ ready: true, files, composables })).toMatchObject({ status: 'ready', files, composables });
  expect(parseListing({ ready: false, files: [] })).toEqual({ status: 'loading', files: null });
  expect(parseListing({ ready: false, files: [], failure: 'index' })).toEqual({ status: 'indexFailed', files: null });
  for (const value of [null, {}, { ready: true, files, failure: 'index' }, { ready: false, files }, { ready: false, files: [], failure: 'bad' }]) {
    expect(parseListing(value)).toEqual({ status: 'loadFailed', files: null });
  }
});
