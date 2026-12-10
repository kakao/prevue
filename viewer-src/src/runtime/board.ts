import type { Board } from "../state";
import { store } from "./store";
import { reduced } from "./motion";

const cardsEl = () => document.getElementById("cards");
function cardEl(i: number | null) { return cardsEl()?.querySelector<HTMLElement>(`.card[data-i="${i}"]`) || null; }
function isShown(el: HTMLElement) { return !!el.offsetParent; }

export type BoardMarks = { cursor: number | null; returned: number | null };
let marks: BoardMarks = { cursor: null, returned: null };
const listeners = new Set<() => void>();
function mark(next: Partial<BoardMarks>) {
  if ((Object.keys(next) as (keyof BoardMarks)[]).every(key => marks[key] === next[key])) return;
  marks = { ...marks, ...next };
  for (const listener of listeners) listener();
}
export const boardMarks = () => marks;
export function subscribeBoard(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const trees = new Map<string, unknown[]>();
export function clearTrees() { trees.clear(); }

let lastFocus: number | null = null, drawnFile: string | null = null;
export function syncBoard(b: Board | null) {
  drawnFile = b ? b.file : drawnFile;
  if (!b) return;
  const has = b.groups.some(g => g.cards.some(c => c.index === marks.cursor));
  if (b.focus !== lastFocus || !has) { lastFocus = b.focus; mark({ cursor: b.focus }); }
}
export function setCursor(i: number) { mark({ cursor: i }); }
export function moveCursor(d: number) {
  const root = cardsEl();
  const list = root ? [...root.querySelectorAll<HTMLElement>(".card")].filter(isShown).map(el => Number(el.dataset.i)) : [];
  if (!list.length) return;
  const at = marks.cursor == null ? -1 : list.indexOf(marks.cursor);
  const next = at < 0 ? list[0] : list[Math.max(0, Math.min(list.length - 1, at + d))];
  mark({ cursor: next });
  cardEl(next)!.scrollIntoView({ block: "nearest", behavior: reduced.matches ? "auto" : "smooth" });
}

let pending: { file: string; fn: string | null } | null = null, revealed: number | null = null, revealedAt = 0;
let relayout = () => {};
export function onRelayout(f: () => void) { relayout = f; }
export function reveal(file: string, fn: string | null) { pending = { file, fn }; }
export function cancelReveal() { pending = null; }
export function applyReveal() {
  if (!pending || pending.file !== drawnFile || !store.st || store.st.screen !== "board") return;
  const { fn } = pending;
  pending = null;
  if (!fn) return;
  const d = [...cardsEl()!.querySelectorAll<HTMLElement>(".group")].find(g => g.dataset.fn === fn);
  const first = d && d.querySelector<HTMLElement>(".card");
  if (!first) return;
  mark({ cursor: Number(first.dataset.i) });
  revealed = marks.cursor; revealedAt = performance.now();
  relayout();
  pin(d);
}

let unpin = () => {};
function pin(el: HTMLElement) {
  unpin();
  const go = () => {
    const cs = getComputedStyle(document.body);
    const off = parseFloat(cs.getPropertyValue("--chrome-top")) + 8;
    scrollTo(0, Math.max(0, el.getBoundingClientRect().top + scrollY - off));
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(go));
  const stop = () => { ro.disconnect(); for (const t of ["wheel", "touchmove", "keydown"]) removeEventListener(t, stop); unpin = () => {}; };
  unpin = stop;
  go();
  ro.observe(cardsEl()!);
  for (const t of ["wheel", "touchmove", "keydown"]) addEventListener(t, stop, { passive: true });
  setTimeout(stop, 2000);
}

export function cardAt(index: number | null) { const el = cardEl(index); return el && isShown(el) ? el : null; }
export function returnCard(index: number | null) {
  const r = performance.now() - revealedAt < 1000 ? revealed : null;
  revealed = null;
  const el = cardEl(r ?? index);
  return el && isShown(el) ? el : null;
}
export function cardStage(el: HTMLElement | null) {
  const s = el && el.querySelector<HTMLElement>(".cstage");
  if (!s) return null;
  const r = s.getBoundingClientRect(), cs = getComputedStyle(document.body);
  const top = stuckHead(s)?.bottom ?? parseFloat(cs.getPropertyValue("--chrome-top"));
  return r.width && r.bottom > top && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? s : null;
}
export function stuckHead(el: HTMLElement | null): { top: number; bottom: number } | null {
  const group = el && el.isConnected ? el.closest(".group") : null, h = group?.querySelector(".ghead");
  if (!group || !h) return null;
  const r = h.getBoundingClientRect(), cs = getComputedStyle(h);
  if (r.top > parseFloat(cs.top) + .5 || group.getBoundingClientRect().top >= r.top - .5) return null;
  const fade = parseFloat(cs.getPropertyValue("--fade"));
  return { top: r.top + r.height * (Number.isFinite(fade) ? fade / 100 : 1), bottom: r.bottom };
}
let returnTimer: ReturnType<typeof setTimeout> | undefined;
export function ringCard(el: HTMLElement | null) {
  if (!el) return;
  clearTimeout(returnTimer);
  el.classList.remove("returned");
  void el.offsetWidth;
  el.classList.add("returned");
  mark({ returned: Number(el.dataset.i) });
  returnTimer = setTimeout(() => mark({ returned: null }), 900);
}
