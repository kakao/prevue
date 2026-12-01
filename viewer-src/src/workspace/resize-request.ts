type ResizeBody =
  | { size: string }
  | { device: string; folded: boolean; orientation: 'portrait' | 'landscape-left' | 'landscape-right' };

export type ResizeSelection =
  | { kind: 'size'; sel: string }
  | { kind: 'device'; sel: string; dimensions: { w: number; h: number } }
  | { kind: 'device-right'; sel: string };

export function resizeBody(selection: ResizeSelection): ResizeBody {
  const { sel } = selection;
  if (selection.kind === 'size') return { size: sel.startsWith('custom:') ? sel.slice(7) : sel };
  const [device, state] = sel.split(':');
  const orientation = selection.kind === 'device-right' ? 'landscape-right'
    : selection.dimensions.w > selection.dimensions.h ? 'landscape-left' : 'portrait';
  return { device, folded: state === 'cover', orientation };
}

type ResizeResult = 'sent' | 'superseded' | 'failed';
type PendingResize = { body: ResizeBody; settle(result: ResizeResult): void };

// 데몬은 병렬로 받은 요청을 처리 완료 순서로 적용하므로 앞 요청이 마지막 선택을 덮을 수 있다.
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
