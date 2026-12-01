import { describe, expect, it, vi } from 'vitest';
import { createResizeQueue, resizeBody } from './resize-request';

function deferredSend() {
  let resolve!: (ok: boolean) => void;
  let reject!: (error: Error) => void;
  const result = new Promise<boolean>((ok, fail) => {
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
    await expect(replaced).resolves.toBe(true);
    await expect(replacedAgain).resolves.toBe(true);
    expect(send.mock.calls).toEqual([[{ size: 'original' }]]);

    first.resolve(true);
    await expect(sent).resolves.toBe(true);
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: 'foldable' }]]);
    last.resolve(true);
    await expect(latest).resolves.toBe(true);
  });

  it.each(['false', 'rejection'])('continues with the waiting request after %s', async failure => {
    const first = deferredSend();
    const send = vi.fn().mockReturnValueOnce(first.result).mockResolvedValueOnce(true);
    const request = createResizeQueue(send);
    const sent = request({ size: 'original' });
    const waiting = request({ size: 'narrow' });

    if (failure === 'false') first.resolve(false);
    else first.reject(new Error('network error'));

    await expect(sent).resolves.toBe(false);
    await expect(waiting).resolves.toBe(true);
    expect(send.mock.calls).toEqual([[{ size: 'original' }], [{ size: 'narrow' }]]);
  });
});

describe('resizeBody', () => {
  it.each([
    ['original', 'original'],
    ['foldable', 'foldable'],
    ['custom:517x841', '517x841'],
  ])('maps %s to a size', (selection, size) => {
    expect(resizeBody(selection, false, null)).toEqual({ size });
  });

  it.each([
    ['duo:open:rot', { w: 540, h: 720 }, false, 'portrait'],
    ['duo:open', { w: 720, h: 540 }, false, 'landscape-left'],
    ['duo:cover', { w: 410, h: 820 }, true, 'portrait'],
    ['duo:cover:rot', { w: 820, h: 410 }, true, 'landscape-left'],
    ['duo:cover:rot:right', { w: 410, h: 820 }, true, 'landscape-right'],
  ] as const)('maps %s to the selected posture and orientation', (selection, dimensions, folded, orientation) => {
    expect(resizeBody(selection, true, dimensions)).toEqual({ device: 'duo', folded, orientation });
  });
});
