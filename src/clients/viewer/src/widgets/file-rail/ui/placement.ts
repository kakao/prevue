import { fit, fontOf, measure } from '../../../shared/ui/fit';
import { closeRailDrawer } from '../model/drawer';
import type { Tab } from '../model/rows';

export type RailMotion = { ms(name: string): number; token(name: string): string; reduced(): boolean; byKey(): boolean };
export type Placement = { tabs: Tab[]; visible: boolean; gallery: boolean; motion: RailMotion; gone(key: string): void };

const PLACE_MIN = 56;
const part = (row: HTMLElement, name: string) => row.querySelector<HTMLElement>(`[data-part=${name}]`)!;
const px = (value: string) => parseFloat(value) || 0;

function fitNames(list: HTMLElement, force = false) {
  const rows = [...list.querySelectorAll<HTMLElement>('[role=tab]:not([data-leaving])')];
  if (!rows.length || !list.clientWidth) return;
  const nameFont = fontOf(part(rows[0], 'name')), placeFont = fontOf(part(rows[0], 'place'));
  const gap = px(getComputedStyle(rows[0]).columnGap);
  const stamp = (row: HTMLElement) => [row.dataset.name, part(row, 'place').textContent, list.clientWidth].join('|');
  const changed = rows.filter(row => force || row.dataset.fitted !== stamp(row));
  for (const row of changed) part(row, 'place').style.maxWidth = '0px';
  const rooms = changed.map(row => part(row, 'name').clientWidth + (part(row, 'place').textContent ? gap : 0));
  changed.forEach((row, index) => {
    const name = row.dataset.name!, place = part(row, 'place');
    let room = rooms[index];
    if (place.textContent) {
      const wanted = Math.ceil(measure(place.textContent, placeFont));
      const width = Math.min(wanted, Math.max(room - gap - Math.ceil(measure(name, nameFont)), PLACE_MIN));
      place.style.maxWidth = width + 'px';
      room -= gap + width;
    } else place.style.maxWidth = '';
    part(row, 'name').textContent = fit(name, room, nameFont);
    row.dataset.fitted = stamp(row);
  });
}

export function createPlacement() {
  let list: HTMLElement | null = null;
  let now: Placement | null = null;
  let activeKey: string | null = null;
  let top = 0;
  let slide: Animation | null = null;
  let press: { key: string; end: AbortController; timer?: ReturnType<typeof setTimeout> } | null = null;
  const leaving = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (!list?.querySelector('[data-leaving]')) move(!!slide); });

  const still = () => now!.motion.reduced() || document.hidden;
  const visibleRow = (selector: string) => list!.querySelector<HTMLElement>(`[role=tab]${selector}:not([data-leaving])`);

  function move(sliding: boolean) {
    if (!list || !now || now.gallery) return;
    const glider = part(list, 'glider');
    const row = (press && visibleRow(`[data-key="${CSS.escape(press.key)}"]`)) || visibleRow('[aria-selected=true]');
    if (!row) return;
    let y = row.offsetTop, collapsing = false;
    for (const left of list.querySelectorAll<HTMLElement>('[data-leaving]')) {
      if (left.offsetTop >= row.offsetTop) continue;
      y -= left.offsetHeight + px(getComputedStyle(list).rowGap) + px(getComputedStyle(left).marginBottom);
      collapsing = true;
    }
    const { motion } = now;
    if (motion.byKey() && !press) sliding = false;
    if ((sliding || collapsing) && !motion.reduced() && y !== top) {
      const from = slide ? new DOMMatrix(getComputedStyle(glider).transform).m42 : top;
      slide?.cancel();
      const next = slide = glider.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${y}px)` }],
        { duration: motion.ms('--duration-medium1'), easing: motion.token(collapsing && !sliding ? '--easing-standard' : '--easing-spring') });
      next.finished.then(() => { if (slide === next) slide = null; }, () => {});
    } else if (!sliding && !collapsing) stopSlide();
    top = y;
    glider.style.transform = `translateY(${y}px)`;
  }
  function stopSlide() {
    slide?.cancel();
    slide = null;
  }
  function release(back: boolean) {
    if (!press) return;
    clearTimeout(press.timer);
    press.end.abort();
    press = null;
    if (back) move(true);
  }
  function finishLeaving() {
    for (const [row, timer] of leaving) if (!row.hasAttribute('data-leaving')) { clearTimeout(timer); leaving.delete(row); }
    for (const row of list!.querySelectorAll<HTMLElement>('[data-leaving]')) {
      const done = () => now!.gone(row.dataset.key!);
      if (still()) done();
      else if (!leaving.has(row)) leaving.set(row, setTimeout(done, now!.motion.ms('--duration-medium1') + 200));
    }
  }

  return {
    connect(rail: HTMLElement | null) {
      if (!rail) return;
      const life = new AbortController();
      const { signal } = life;
      const refit = () => { if (!signal.aborted && list) fitNames(list, true); };
      document.fonts.ready.then(refit);
      document.fonts.addEventListener('loadingdone', refit, { signal });
      matchMedia('(max-width: 640px)').addEventListener('change', closeRailDrawer, { signal });
      rail.addEventListener('click', event => { if ((event.target as Element).closest('#railOpen, #railAll')) closeRailDrawer(); }, { signal });
      return () => {
        life.abort();
        release(false);
        stopSlide();
        observer?.disconnect();
        closeRailDrawer();
        document.body.classList.remove('rail-on', 'rail-drawer');
        list = now = activeKey = null;
      };
    },
    connectRow(row: HTMLElement | null) {
      if (!row) return;
      observer?.observe(row);
      let frame = 0;
      if (now?.visible && !still()) {
        row.dataset.entering = '';
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { delete row.dataset.entering; }); });
      }
      return () => {
        cancelAnimationFrame(frame);
        observer?.unobserve(row);
        clearTimeout(leaving.get(row));
        leaving.delete(row);
      };
    },
    place(node: HTMLElement, next: Placement) {
      const before = now;
      const rowsOnly = before?.tabs === next.tabs && before.visible === next.visible && before.gallery === next.gallery;
      list = node;
      now = next;
      finishLeaving();
      if (rowsOnly) { move(!!slide); return; }
      fitNames(node);
      const key = next.tabs.find(tab => tab.active)?.key ?? null;
      const moved = !!before?.visible && next.visible && activeKey !== null && key !== activeKey;
      const settled = !!press && (moved || press.key === key || !next.tabs.some(tab => tab.key === press!.key));
      if (settled) release(false);
      activeKey = key;
      move(moved || settled);
    },
    press(key: string, row: HTMLElement) {
      release(false);
      const end = new AbortController();
      const mine = press = { key, end, timer: undefined as ReturnType<typeof setTimeout> | undefined };
      move(true);
      const up = (event: PointerEvent) => {
        end.abort();
        if (event.type === 'pointercancel' || !row.contains(event.target as Node)) release(true);
        else mine.timer = setTimeout(() => release(true), 2000);
      };
      addEventListener('pointerup', up, { signal: end.signal });
      addEventListener('pointercancel', up, { signal: end.signal });
    },
  };
}
