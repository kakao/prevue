import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  capsuleContent,
  dismissToast,
  subscribeCapsule,
  type CapsuleContent,
  type ToastItem,
} from '../runtime/capsule';
import { useHost } from '../host';
import { useMessages } from '../messages';

type CapsuleProp = Omit<CapsuleContent, 'toasts'> & { toasts?: ToastItem[] };

const SWIPE_START = 6;
const SWIPE_DISMISS = 80;
const SWIPE_FADE = 160;

function toastsFromContent(c: CapsuleProp): ToastItem[] {
  if (c.toasts) return c.toasts;
  const list: ToastItem[] = [];
  if (c.once) list.push({ id: 'once', kind: 'once', text: c.once.text });
  if (c.error.trim()) list.push({ id: 'error', kind: 'error', text: c.error });
  if (c.log.trim()) list.push({ id: 'log', kind: 'flash', text: c.log });
  return list;
}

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

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    drag.current = { id: e.pointerId, startX: e.clientX, active: false };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.id !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    if (!state.active) {
      if (Math.abs(dx) <= SWIPE_START) return;
      state.active = true;
      setSwiping(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    }
    setOffsetX(dx);
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.id !== e.pointerId) return;
    const dx = e.clientX - state.startX;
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
      className={['toast', item.kind === 'error' && 'is-error', swiping && 'swiping'].filter(Boolean).join(' ')}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishSwipe}
      onPointerCancel={finishSwipe}
    >
      {item.kind === 'once' ? (
        <div className="cap-once" id="capOnce">
          <span id="capOnceText"><b>{head}</b>{rest.length ? ' ' + rest.join(' ') : null}</span>
          <button
            className="cap-x"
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
        <div id="sel" className="error">{item.text}</div>
      ) : (
        <div className="log" id={item.kind === 'summary' ? 'log' : undefined}>{item.text}</div>
      )}
    </div>
  );
});

export const NotificationCapsule = memo(function NotificationCapsule({
  content,
  host,
}: {
  content?: CapsuleProp;
  host?: HTMLElement | null;
}) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const live = useSyncExternalStore(subscribeCapsule, capsuleContent);
  const toasts = toastsFromContent(content ?? live);
  const on = toasts.length > 0;

  useLayoutEffect(() => { element?.classList.toggle('on', on); }, [element, on]);

  const body = toasts.map(item => (
    <ToastCard
      key={item.id}
      item={item}
      dismissLabel={phrase('capsule.dismiss')}
      onDismiss={dismissToast}
    />
  ));

  return place(body, (ref, children) => <div className="capsule" id="strip" ref={ref} role="status">{children}</div>);
});
