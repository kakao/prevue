import { createPortal } from 'react-dom';
import { placeTooltip } from '../lib/tooltip-place';
import { createTipClock, type TipKind } from '../lib/tooltip-timing';
import { motionMs } from './motion-token';
import styles from './Tooltip.module.css';

const TARGET = '[data-tip], [data-tip-card]';
const GAP = 6;
const EDGE = 8;

const kindOf = (el: HTMLElement): TipKind => (el.hasAttribute('data-tip-card') ? 'card' : 'tip');

function targetOf(node: EventTarget | null): HTMLElement | null {
  const el = node instanceof Element ? node.closest<HTMLElement>(TARGET) : null;
  if (!el) return null;
  return kindOf(el) === 'card' || el.dataset.tip ? el : null;
}

function installTooltips(mount: HTMLElement | null) {
  if (!mount) return;
  const doc = mount.ownerDocument;
  const win = doc.defaultView!;
  const root = doc.documentElement;
  if (root.hasAttribute('data-tip-layer')) return;
  root.setAttribute('data-tip-layer', '');
  const bubble = doc.createElement('div');
  bubble.className = styles.tip;
  bubble.dataset.tipBubble = '';
  bubble.setAttribute('aria-hidden', 'true');
  const description = doc.createElement('div');
  description.id = 'pvTipText';
  description.hidden = true;
  mount.append(bubble, description);

  let shown: HTMLElement | null = null;
  let card: HTMLElement | null = null;
  let frame = 0;
  let pressed: Node | null = null;

  const place = (el: HTMLElement) => {
    const side = el.closest<HTMLElement>('[data-tip-side]');
    const pos = placeTooltip(
      el.getBoundingClientRect(),
      { w: bubble.offsetWidth, h: bubble.offsetHeight },
      { w: root.clientWidth, h: root.clientHeight },
      GAP,
      EDGE,
      side?.getBoundingClientRect(),
    );
    bubble.style.translate = `${pos.left}px ${pos.top}px`;
    bubble.style.transformOrigin = pos.origin;
  };
  const follow = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    if (!shown) return;
    const text = shown.dataset.tip;
    if (!shown.isConnected || !text) return clock.dismiss();
    if (bubble.textContent !== text) bubble.textContent = text;
    place(shown);
    frame = win.requestAnimationFrame(follow);
  };
  const closeCard = () => {
    if (card) delete card.dataset.tipOpen;
    card = null;
  };
  const hideBubble = (instant: boolean) => {
    shown = null;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    bubble.toggleAttribute('data-instant', instant);
    delete bubble.dataset.open;
    if (bubble.parentElement !== mount) mount.append(bubble);
  };

  const times = { delay: motionMs('--tooltip-delay'), warm: motionMs('--duration-medium2'), grace: motionMs('--duration-short3') };
  const clock = createTipClock<HTMLElement>(times, {
    set: (run, ms) => win.setTimeout(run, ms),
    clear: handle => win.clearTimeout(handle as number),
    now: () => win.performance.now(),
  }, {
    open(el, kind, instant) {
      if (kind === 'card') {
        hideBubble(true);
        card = el;
        el.dataset.tipOpen = '';
        return;
      }
      closeCard();
      shown = el;
      const host = el.closest('dialog') ?? mount;
      if (bubble.parentElement !== host) host.append(bubble);
      bubble.textContent = el.dataset.tip ?? '';
      bubble.toggleAttribute('data-instant', instant);
      if (!instant) {
        bubble.dataset.from = '';
        place(el);
        void bubble.offsetWidth;
        delete bubble.dataset.from;
      }
      bubble.dataset.open = '';
      follow();
    },
    close(instant) {
      closeCard();
      hideBubble(instant);
    },
  });

  const describe = (el: HTMLElement) => {
    const text = el.dataset.tip;
    if (!text || text === el.getAttribute('aria-label') || text === el.textContent?.trim()) return;
    description.textContent = text;
    const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    if (!ids.includes(description.id)) el.setAttribute('aria-describedby', [...ids, description.id].join(' '));
  };
  const undescribe = (el: HTMLElement) => {
    const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id && id !== description.id);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const leaves = (el: HTMLElement, to: EventTarget | null) => !(to instanceof Node && el.contains(to));
  const listeners: [string, (e: Event) => void, AddEventListenerOptions?][] = [
    ['pointerover', e => {
      const pointer = e as PointerEvent;
      if (pointer.pointerType === 'touch' || pointer.buttons !== 0) return;
      const el = targetOf(e.target);
      if (el) clock.hover(el, kindOf(el));
    }],
    ['pointerout', e => {
      const el = targetOf(e.target);
      if (!el || !leaves(el, (e as PointerEvent).relatedTarget)) return;
      if (kindOf(el) === 'card' && el.contains(doc.activeElement)) return;
      clock.unhover(el);
    }],
    ['focusin', e => {
      const el = targetOf(e.target);
      if (!el) return;
      if (kindOf(el) === 'card') return clock.hover(el, 'card');
      describe(el);
      const byPointer = pressed != null && el.contains(pressed);
      if (el === e.target && !byPointer && el.matches(':focus-visible')) clock.hover(el, 'tip');
    }],
    ['focusout', e => {
      const el = targetOf(e.target);
      if (!el || !leaves(el, (e as FocusEvent).relatedTarget)) return;
      undescribe(el);
      clock.unhover(el);
    }],
    ['pointerdown', e => {
      pressed = e.target instanceof Node ? e.target : null;
      if (card && e.target instanceof Node && card.contains(e.target)) return;
      clock.dismiss();
    }, { capture: true }],
    ['keydown', e => {
      pressed = null;
      const open = clock.open;
      if (open && ((e as KeyboardEvent).key === 'Escape' || !open.contains(doc.activeElement))) clock.dismiss();
    }, { capture: true }],
    ['scroll', () => { if (clock.open) clock.dismiss(); }, { capture: true, passive: true }],
  ];
  for (const [type, run, options] of listeners) doc.addEventListener(type, run, options);

  return () => {
    clock.dismiss();
    for (const [type, run, options] of listeners) doc.removeEventListener(type, run, options);
    bubble.remove();
    description.remove();
    root.removeAttribute('data-tip-layer');
  };
}

export const TooltipLayer = () => createPortal(<div ref={installTooltips} />, document.body);
