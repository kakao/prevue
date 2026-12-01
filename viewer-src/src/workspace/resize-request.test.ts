import { describe, expect, it, vi } from 'vitest';
import { createResizeQueue, resizeBody } from './resize-request';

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
    const request = createResizeQueue(send);

    const sent = request({ size: 'original' });
    const replaced = request({ size: 'narrow' });
    const replacedAgain = request({ size: 'ultra' });
    const latest = request({ size: 'foldable' });
    await expect(replaced).resolves.toBe('superseded');
    await expect(replacedAgain).resolves.toBe('superseded');
    expect(send.mock.calls).toEqual([[{ size: 'original' }]]);

    first.resolve();
    await expect(sent).resolves.toBe('sent');
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: 'foldable' }]]);
    last.resolve();
    await expect(latest).resolves.toBe('sent');
  });

  it('continues with the waiting request after a send fails', async () => {
    const first = deferredSend();
    const send = vi.fn().mockReturnValueOnce(first.result).mockResolvedValueOnce(undefined);
    const request = createResizeQueue(send);
    const sent = request({ size: 'original' });
    const waiting = request({ size: 'narrow' });

    first.reject(new Error('network error'));

    await expect(sent).resolves.toBe('failed');
    await expect(waiting).resolves.toBe('sent');
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: 'narrow' }]]);
  });
});

describe('resizeBody', () => {
  it.each([
    ['original', 'original'],
    ['foldable', 'foldable'],
    ['custom:517x841', '517x841'],
  ])('maps %s to a size', (selection, size) => {
    expect(resizeBody({ kind: 'size', sel: selection })).toEqual({ size });
  });

  it.each([
    ['duo:open:rot', { w: 540, h: 720 }, false, 'portrait'],
    ['duo:open', { w: 720, h: 540 }, false, 'landscape-left'],
    ['duo:cover', { w: 410, h: 820 }, true, 'portrait'],
    ['duo:cover:rot', { w: 820, h: 410 }, true, 'landscape-left'],
  ] as const)('maps %s to the selected posture and orientation', (selection, dimensions, folded, orientation) => {
    expect(resizeBody({ kind: 'device', sel: selection, dimensions })).toEqual({ device: 'duo', folded, orientation });
  });

  it('maps a right landscape selection without needing scene dimensions', () => {
    expect(resizeBody({ kind: 'device-right', sel: 'duo:cover:rot:right' }))
      .toEqual({ device: 'duo', folded: true, orientation: 'landscape-right' });
  });
});
