type ResizeBody = { size: string };

type ResizeResult = 'sent' | 'superseded' | 'failed';
type PendingResize = { body: ResizeBody; settle(result: ResizeResult): void };

export function createResizeQueue(send: (body: ResizeBody) => Promise<void>) {
  let sending = false;
  let queued: PendingResize | null = null;

  async function sendSize({ body, settle }: PendingResize) {
    sending = true;
    try {
      await send(body);
      settle('sent');
    } catch {
      settle('failed');
    }
    const next = queued;
    queued = null;
    sending = false;
    if (next) void sendSize(next);
  }

  return (body: ResizeBody) => new Promise<ResizeResult>(settle => {
    if (sending) {
      queued?.settle('superseded');
      queued = { body, settle };
    } else {
      void sendSize({ body, settle });
    }
  });
}
