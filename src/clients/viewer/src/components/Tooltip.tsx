import { useEffect } from 'react';
import { createTipClock, type TipKind } from '../tooltip-timing';

const TARGET = '[data-tip], [data-tip-card]';
const GAP = 6;
const EDGE = 8;

const kindOf = (el: HTMLElement): TipKind => (el.hasAttribute('data-tip-card') ? 'card' : 'tip');

function targetOf(node: EventTarget | null): HTMLElement | null {
  const el = node instanceof Element ? node.closest<HTMLElement>(TARGET) : null;
  if (!el) return null;
  return kindOf(el) === 'card' || el.dataset.tip ? el : null;
}

export function installTooltips(mount: HTMLElement = document.body) {
  const doc = mount.ownerDocument;
  const win = doc.defaultView!;
  const root = doc.documentElement;
  if (root.hasAttribute('data-tip-layer')) return () => {};
  root.setAttribute('data-tip-layer', '');
  const bubble = doc.createElement('div');
  bubble.className = 'tip';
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
    const r = el.getBoundingClientRect();
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const below = r.bottom + GAP + h <= root.clientHeight - EDGE || r.top - GAP - h < EDGE;
    const top = below ? r.bottom + GAP : r.top - GAP - h;
    const left = Math.max(EDGE, Math.min(r.left + r.width / 2 - w / 2, root.clientWidth - EDGE - w));
    bubble.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
    bubble.style.transformOrigin = `${Math.round(r.left + r.width / 2 - left)}px ${below ? 0 : '100%'}`;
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
    bubble.classList.toggle('instant', instant);
    delete bubble.dataset.open;
    if (bubble.parentElement !== mount) mount.append(bubble);
  };

  const token = (name: string) => parseFloat(win.getComputedStyle(root).getPropertyValue(name)) || 0;
  const times = { delay: token('--tooltip-delay'), warm: token('--duration-medium2'), grace: token('--duration-short3') };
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
      bubble.classList.toggle('instant', instant);
      if (!instant) {
        bubble.classList.add('from');
        place(el);
        void bubble.offsetWidth;
        bubble.classList.remove('from');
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

export function TooltipLayer() {
  useEffect(() => installTooltips(), []);
  return null;
}
