import { expect, it, vi } from 'vitest';
import { createPreviewFiles } from './files';

it('shares an in-flight request and keeps the ready answer for point lookups', async () => {
  const request = vi.fn(async () => ({ ready: true, files: ['a'] }));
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
    .mockResolvedValueOnce({ ready: false, files: [] })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ready: true, files: ['new'] });
  const list = createPreviewFiles<string>(request);
  const old = list.load();
  list.invalidate();
  await list.load();
  const show = vi.fn();
  list.watchReady(show)();
  const failed = { ready: false, files: [], failure: 'load' };
  expect(await list.load()).toEqual(failed);
  expect(list.getState()).toEqual(failed);
  list.watchReady(show)();
  await list.load();
  fail(new Error('late'));
  expect(await old).toEqual(failed);
  expect(list.getState()).toEqual({ ready: true, files: ['new'] });
  expect(request).toHaveBeenCalledTimes(4);
});

it('updates an open card from the replacement request and stops when closed', async () => {
  let finish!: (listing: { ready: boolean; files: string[] }) => void;
  const stale = new Promise<{ ready: boolean; files: string[] }>(resolve => { finish = resolve; });
  const fresh = { ready: true, files: ['new'] };
  const list = createPreviewFiles<string>(vi.fn().mockReturnValueOnce(stale).mockResolvedValue(fresh));
  const show = vi.fn();
  const stop = list.watchReady(show);
  list.refresh();
  await list.load();
  finish({ ready: true, files: ['old'] });
  await stale;
  expect(show.mock.calls).toEqual([[undefined], [fresh]]);
  stop();
  list.reset();
  expect(show).toHaveBeenCalledTimes(2);
});
