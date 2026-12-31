import type { ViewerBody } from '../../shared/api/contract-http';
import type { ResizeResult } from '../runtime/resize-scene';

type ResizeBody = Extract<ViewerBody['/viewer/resize'], { size: string }>;
type PendingResize = { body: ResizeBody; settle(result: ResizeResult): void };

export function createResizeQueue(send: (body: ResizeBody) => Promise<void>, signal: AbortSignal, onFailure?: (reason: unknown) => void) {
  let sending: PendingResize | null = null;
  let queued: PendingResize | null = null;

  signal.addEventListener('abort', () => {
    sending?.settle('superseded');
    queued?.settle('superseded');
    queued = sending = null;
  }, { once: true });

  async function sendSize(item: PendingResize) {
    sending = item;
    try {
      await send(item.body);
      item.settle('sent');
    } catch (reason) {
      item.settle('failed');
      if (!signal.aborted && !queued) onFailure?.(reason);
    }
    const next = queued;
    queued = null;
    sending = null;
    if (next) void sendSize(next);
  }

  return (body: ResizeBody) => new Promise<ResizeResult>(settle => {
    if (signal.aborted) return settle('superseded');
    if (sending) {
      queued?.settle('superseded');
      queued = { body, settle };
    } else {
      void sendSize({ body, settle });
    }
  });
}
