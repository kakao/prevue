import { memo, useRef, useState, type PointerEvent } from 'react';
import styles from './NotificationCapsule.module.css';

export type ToastKind = 'once' | 'error' | 'flash' | 'summary';
export type ToastItem = { id: string; kind: ToastKind; text: string };

const SWIPE_START = 6;
const SWIPE_DISMISS = 80;
const SWIPE_FADE = 160;

const ToastCard = memo(function ToastCard({
  item,
  dismissLabel,
  onDismiss,
}: {
  item: ToastItem;
  dismissLabel: string;
  onDismiss: (id: string) => void;
}) {
  const drag = useRef<{ id: number; startX: number; active: boolean } | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    drag.current = { id: event.pointerId, startX: event.clientX, active: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    if (!state.active) {
      if (Math.abs(dx) <= SWIPE_START) return;
      state.active = true;
      setSwiping(true);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    }
    setOffsetX(dx);
  };

  const finishSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const wasActive = state.active;
    drag.current = null;
    setSwiping(false);
    setOffsetX(0);
    if (wasActive && Math.abs(dx) >= SWIPE_DISMISS) onDismiss(item.id);
  };

  const [head, ...rest] = item.kind === 'once' ? item.text.split(/(?<=[.。])\s+/) : [];
  const style = swiping
    ? { transform: `translateX(${offsetX}px)`, opacity: Math.max(0.2, 1 - Math.abs(offsetX) / SWIPE_FADE) }
    : undefined;

  return (
    <div
      className={[styles.toast, item.kind === 'error' && styles.failed, swiping && styles.swiping].filter(Boolean).join(' ')}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishSwipe}
      onPointerCancel={finishSwipe}
    >
      {item.kind === 'once' ? (
        <div className={styles.once} id="capOnce">
          <span id="capOnceText"><b>{head}</b>{rest.length ? ' ' + rest.join(' ') : null}</span>
          <button
            className={styles.close}
            id="capOnceX"
            type="button"
            data-tip={dismissLabel}
            aria-label={dismissLabel}
            onClick={() => onDismiss(item.id)}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="m5 5 6 6M11 5l-6 6" />
            </svg>
          </button>
        </div>
      ) : item.kind === 'error' ? (
        <div id="sel" className={styles.error}>{item.text}</div>
      ) : (
        <div className={styles.log} id={item.kind === 'summary' ? 'log' : undefined}>{item.text}</div>
      )}
    </div>
  );
});

export function NotificationCapsule({ toasts, dismissLabel, onDismiss }: {
  toasts: ToastItem[];
  dismissLabel: string;
  onDismiss: (id: string) => void;
}) {
  return <div className={styles.capsule} id="strip" role="status" data-open={toasts.length > 0 || undefined}>
    {toasts.map(item => <ToastCard key={item.id} item={item} dismissLabel={dismissLabel} onDismiss={onDismiss} />)}
  </div>;
}
