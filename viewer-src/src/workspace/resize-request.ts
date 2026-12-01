type ResizeBody =
  | { size: string }
  | { device: string; folded: boolean; orientation: 'portrait' | 'landscape-left' | 'landscape-right' };

export function resizeBody(sel: string, isDevice: boolean, dimensions: { w: number; h: number } | null): ResizeBody {
  if (!isDevice) return { size: sel.startsWith('custom:') ? sel.slice(7) : sel };
  const [device, state, ...turns] = sel.split(':');
  const orientation = turns.includes('right') ? 'landscape-right'
    : dimensions!.w > dimensions!.h ? 'landscape-left' : 'portrait';
  return { device, folded: state === 'cover', orientation };
}

type PendingResize = { body: ResizeBody; settle(ok: boolean): void };

// 데몬은 병렬로 받은 요청을 처리 완료 순서로 적용하므로 앞 요청이 마지막 선택을 덮을 수 있다.
export function createResizeQueue(send: (body: ResizeBody) => Promise<boolean>) {
  let sending = false;
  let queued: PendingResize | null = null;

  async function sendSize({ body, settle }: PendingResize) {
    sending = true;
    try {
      settle(await send(body));
    } catch {
      settle(false);
    }
    const next = queued;
    queued = null;
    sending = false;
    if (next) void sendSize(next);
  }

  return (body: ResizeBody) => new Promise<boolean>(settle => {
    if (sending) {
      queued?.settle(true);
      queued = { body, settle };
    } else {
      void sendSize({ body, settle });
    }
  });
}
