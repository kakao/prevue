export const TIP_DELAY = 500;
export const TIP_WARM = 300;
export const CARD_GRACE = 150;

export type TipKind = 'tip' | 'card';

export type TipTimers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
  now: () => number;
};

export type TipOutput<T> = {
  open: (target: T, kind: TipKind, instant: boolean) => void;
  close: (instant: boolean) => void;
};

export function createTipClock<T>(timers: TipTimers, out: TipOutput<T>) {
  let current: { target: T; kind: TipKind } | null = null;
  let pending: { target: T; handle: unknown } | null = null;
  let closing: unknown = null;
  let closedAt = -Infinity;

  const cancelPending = () => { if (pending) { timers.clear(pending.handle); pending = null; } };
  const cancelClosing = () => { if (closing != null) { timers.clear(closing); closing = null; } };
  const open = (target: T, kind: TipKind, instant: boolean) => {
    cancelPending();
    cancelClosing();
    current = { target, kind };
    out.open(target, kind, instant);
  };
  const close = (instant: boolean) => {
    cancelClosing();
    if (!current) return;
    current = null;
    closedAt = timers.now();
    out.close(instant);
  };

  return {
    hover(target: T, kind: TipKind) {
      if (current?.target === target) { cancelClosing(); return; }
      if (pending?.target === target) return;
      if (kind === 'card') return open(target, kind, false);
      const warm = current != null || timers.now() - closedAt < TIP_WARM;
      if (warm) return open(target, kind, true);
      cancelPending();
      pending = { target, handle: timers.set(() => { pending = null; open(target, kind, false); }, TIP_DELAY) };
    },
    unhover(target: T) {
      if (pending?.target === target) cancelPending();
      if (current?.target !== target) return;
      if (current.kind === 'card') {
        cancelClosing();
        closing = timers.set(() => { closing = null; close(false); }, CARD_GRACE);
      } else close(false);
    },
    dismiss() {
      cancelPending();
      close(true);
      closedAt = -Infinity;
    },
    get open() { return current?.target ?? null; },
  };
}
