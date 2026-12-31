import { expect, it, vi } from 'vitest';
import { createPreviewFiles } from './files';

it('shares an in-flight request and keeps the ready answer for point lookups', async () => {
  const request = vi.fn(async () => ({ ready: true, files: ['a'] }));
  const list = createPreviewFiles<string>(request);
  const first = list.load();
  expect(list.load()).toBe(first);
  expect(list.read()).toBe(first);
  expect(await list.read()).toBe(await first);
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
  await expect(list.read()).rejects.toThrow('offline');
  await list.read();
  fail(new Error('late'));
  await expect(old).rejects.toThrow('late');
  expect(list.getState()).toEqual({ ready: true, files: ['new'] });
  expect(request).toHaveBeenCalledTimes(4);
});
