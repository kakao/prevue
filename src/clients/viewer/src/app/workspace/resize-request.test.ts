import { describe, expect, it, vi } from 'vitest';
import { createResizeQueue } from './resize-request';

function deferredSend() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const result = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { result, resolve, reject };
}

describe('createResizeQueue', () => {
  it('sends one request at a time and keeps only the latest waiting request', async () => {
    const first = deferredSend();
    const last = deferredSend();
    const send = vi.fn()
      .mockReturnValueOnce(first.result)
      .mockReturnValueOnce(last.result);
    const request = createResizeQueue(send, new AbortController().signal);

    const sent = request({ size: 'original' });
    const replaced = request({ size: '320x640' });
    const replacedAgain = request({ size: 'ultra-folded' });
    const latest = request({ size: '673x841' });
    await expect(replaced).resolves.toBe('superseded');
    await expect(replacedAgain).resolves.toBe('superseded');
    expect(send.mock.calls).toEqual([[{ size: 'original' }]]);

    first.resolve();
    await expect(sent).resolves.toBe('sent');
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: '673x841' }]]);
    last.resolve();
    await expect(latest).resolves.toBe('sent');
  });

  it('reports only the latest failure and continues after a stale failure', async () => {
    const first = deferredSend();
    const report = vi.fn();
    const latest = new Error('latest');
    const send = vi.fn().mockReturnValueOnce(first.result).mockRejectedValueOnce(latest);
    const request = createResizeQueue(send, new AbortController().signal, report);
    const sent = request({ size: 'original' });
    const waiting = request({ size: '320x640' });

    first.reject(new Error('network error'));

    await expect(sent).resolves.toBe('failed');
    await expect(waiting).resolves.toBe('failed');
    expect(report.mock.calls).toEqual([[latest]]);
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: '320x640' }]]);
  });

  it('retires both sizes on close and never sends the queued size after a late response', async () => {
    const first = deferredSend();
    const send = vi.fn().mockReturnValue(first.result);
    const controller = new AbortController();
    const request = createResizeQueue(send, controller.signal);
    const sent = request({ size: 'original' });
    const queued = request({ size: '320x640' });
    controller.abort();
    await expect(Promise.all([sent, queued])).resolves.toEqual(['superseded', 'superseded']);
    first.resolve();
    await expect(request({ size: '673x841' })).resolves.toBe('superseded');
    expect(send).toHaveBeenCalledOnce();
  });
});
