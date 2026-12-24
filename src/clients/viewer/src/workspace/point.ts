import { fetchPreviewFiles, get, post } from '../runtime/api';
import { applyReveal, cancelReveal, reveal, setCursor, trees } from '../runtime/board';
import { flash } from '../runtime/capsule';
import { store } from '../runtime/store';
import { serverText, phrase } from '../runtime/strings';
import { activeKey, findCard, type Message, type ViewerState } from '../state';
import { boxOf, indexOf, originOf, previewsOf, treeOf, type PreviewFiles, type PreviewIndex, type TreeHit } from './card';
import { outlived, type Shown } from './pick-life';
import { pointView, type CardModifier, type CardPreview, type CardRow, type PointCardData, type PointNode, type PointSay } from './view';

export type TreeNode = PointNode & { children?: TreeNode[]; modifiers?: CardModifier[] };
export type Hit = TreeHit & { area: number; chain: string[]; uchain: string[] };

const sameBox = (a: number[], b: number[]) => a.every((v, i) => v === b[i]);
function chainAt(n: TreeNode): CardModifier[] | null {
  if (n.modifiers) return n.modifiers;
  for (const c of n.children || []) if (sameBox(c.bounds, n.bounds)) { const m = chainAt(c); if (m) return m; }
  return null;
}

export function flatten(roots: TreeNode[]): Hit[] {
  const mine = store.projectFiles.size ? (n: TreeNode) => store.projectFiles.has(n.fileName) : () => true;
  const out: Hit[] = [];
  const walk = (list: TreeNode[], chain: string[], uchain: string[], ups: number[]) => {
    for (const n of list) {
      const { children, modifiers: _, ...node } = n;
      const [l, t, r, b] = n.bounds, named = chain.concat(n.name ? [n.name] : []);
      const unamed = n.name && mine(n) ? uchain.concat([n.name]) : uchain;
      let below = ups;
      if (r > l && b > t && n.lineNumber > 0) {
        const id = out.length;
        out.push({ ...node, id, ups, mods: chainAt(n), area: (r - l) * (b - t), chain: named, uchain: unamed });
        below = ups.concat([id]);
      }
      walk(children || [], named, unamed, below);
    }
  };
  walk(roots, [], [], []);
  return out;
}
export const byPick = (a: Hit, b: Hit) => a.area - b.area || b.chain.length - a.chain.length;
export function narrow(list: Hit[]) { return store.projectFiles.size ? list.filter(n => store.projectFiles.has(n.fileName)) : list; }
export function hitIn(list: Hit[], x: number, y: number) { return list.find(n => { const [l, t, r, b] = n.bounds; return x >= l && x < r && y >= t && y < b; }); }
const natW = (img: HTMLImageElement) => +(img.dataset.fullW ?? 0) || img.naturalWidth;
const natH = (img: HTMLImageElement) => +(img.dataset.fullH ?? 0) || img.naturalHeight;
export function containScale(w: number, h: number, img: HTMLImageElement) {
  const nw = natW(img), nh = natH(img);
  if (!nw || !nh) return 0;
  return Math.min(w / nw, h / nh);
}
export function scaleOf(img: HTMLImageElement) { const r = img.getBoundingClientRect(); return containScale(r.width, r.height, img) || 1; }
export function posIn(e: MouseEvent, img: HTMLImageElement): [number, number] {
  const r = img.getBoundingClientRect(), s = scaleOf(img) || 1;
  return [Math.round((e.clientX - r.left) / s), Math.round((e.clientY - r.top) / s)];
}
function place(el: HTMLElement, n: PointNode, s: number) {
  const [l, t, r, b] = n.bounds;
  el.style.translate = `${l * s}px ${t * s}px`;
  el.style.width = (r - l) * s + 'px';
  el.style.height = (b - t) * s + 'px';
}
function drawBox(el: HTMLElement, n: PointNode, s: number) { el.hidden = false; place(el, n, s); }

export function hover(el: HTMLElement, n: PointNode | null, s: number) {
  if (!n) { el.classList.remove('on'); return; }
  place(el, n, s);
  el.classList.add('on');
}
export function leave(box: HTMLElement, marks: HTMLElement) {
  marks.classList.remove('over');
  if (!marks.classList.contains('peek')) hover(box, null, 1);
}

const drawn = new WeakMap<HTMLElement, { list: Hit[]; s: number }>();
export function outline(marks: HTMLElement, list: Hit[], s: number) {
  const last = drawn.get(marks);
  if (last && last.list === list && last.s === s) return;
  drawn.set(marks, { list, s });
  if (!store.projectFiles.size) { marks.replaceChildren(); return; }
  marks.replaceChildren(...list.map(n => { const d = document.createElement('div'); d.className = 'ol'; place(d, n, s); return d; }));
}

type Say = (msg: string | null, ref?: string, copied?: boolean, file?: string, again?: () => void) => void;
type PointReply = { ref?: string; file?: string; needChoice?: boolean; message?: Message };

async function point(n: Hit, previewId: string, say: Say) {
  const g = ++gen;
  try {
    const r: PointReply = await post('/viewer/point', { fileName: n.fileName, line: n.lineNumber, node: n.name || null, chain: n.chain || [], userChain: n.uchain || n.chain || [], bounds: n.bounds, previewId }).then(r => r.json());
    if (g !== gen) return;
    if (r.ref) copy(r.ref, say, r.file); else if (!r.needChoice) say(serverText(r.message ?? null) || `${n.fileName}:${n.lineNumber}`);
  } catch (e) { if (g === gen) { const why = (e as Error).message; say(phrase('point.failed', { why })); flash(phrase('point.failed', { why })); } }
}
let gen = 0;
const write = (text: string) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error(phrase('point.noClipboard'))));
function copy(ref: string, say: Say, file?: string) {
  const g = ++gen;
  const copied = () => { if (g === gen) say(phrase('point.copied', { ref }), ref, true, file); };
  const again = () => { write(ref).then(copied, () => { if (g === gen) say(phrase('point.copyBlocked', { ref }), ref, false, file); }); };
  write(ref).then(copied, () => { if (g === gen) say(phrase('point.copyRetry', { ref }), ref, false, file, again); });
}

const noticeSay: Say = m => { if (m) flash(m); };
let lastSay: Say = noticeSay;

let previewIndex: PreviewIndex | null = null, asked: Promise<PreviewIndex | null> | null = null, indexGen = 0;
export function forgetPreviewIndex() { previewIndex = null; asked = null; indexGen++; }
function loadPreviewIndex() {
  if (previewIndex) return Promise.resolve(previewIndex);
  const g = indexGen;
  return asked ??= fetchPreviewFiles().then((d: PreviewFiles) => {
    if (g !== indexGen) return null;
    asked = null;
    return d.ready ? (previewIndex = indexOf(d)) : null;
  }, () => { if (g === indexGen) asked = null; return null; });
}

export type PointSpot = {
  list: Hit[]; img: HTMLImageElement; picture: string | null; state: ViewerState; hover: HTMLElement; pick: HTMLElement; marks: HTMLElement; host: HTMLElement;
  scale(): number; previewId: string; dpPerPx: number | null; seen: { file: string | null; fn: string | null };
};
let spot: (PointSpot & { hit: Hit; shot: () => DOMRect | null }) | null = null;
const shots = new WeakMap<HTMLImageElement, () => DOMRect | null>();
function shotOf(img: HTMLImageElement) {
  let shot = shots.get(img);
  if (!shot) shots.set(img, shot = () => (img.isConnected ? img.getBoundingClientRect() : null));
  return shot;
}
export const pointedImage = () => spot?.img ?? null;

export function pointAt(s: PointSpot, n: Hit) {
  for (const b of document.querySelectorAll<HTMLElement>('.box.pick')) if (b !== s.pick) b.hidden = true;
  if (spot && spot.hover !== s.hover) hover(spot.hover, null, 1);
  drawBox(s.pick, n, s.scale());
  s.pick.style.animation = 'none'; void s.pick.offsetWidth; s.pick.style.animation = '';
  spot = { ...s, hit: n, shot: shotOf(s.img) };
  const say = showCard(n);
  lastSay = say;
  point(n, s.previewId, say);
}

function showCard(n: Hit): Say {
  const s = spot!;
  const tree = store.projectFiles.size ? treeOf(s.list, n) : null;
  let said: PointSay = { msg: null, ref: `${n.fileName}:${n.lineNumber}` };
  const card = (): PointCardData => ({
    node: n, say: said, box: boxOf(n, s.dpPerPx), tree, modifiers: n.mods,
    previews: previewsOf(n.name, previewIndex, s.seen), origin: originOf(n, previewIndex),
  });
  const draw = () => { if (spot?.hit === n) pointView.set({ host: s.host, shot: s.shot, card: card() }); };
  draw();
  if (!previewIndex) loadPreviewIndex().then(i => { if (i) draw(); });
  return (msg, ref, copied, file, again) => { said = { msg, ref, copied, file, again }; draw(); };
}

export function pickRow(row: CardRow) {
  const n = spot?.list.find(h => String(h.id) === row.id);
  if (spot && n) pointAt(spot, n);
}
export function peekRow(row: CardRow | null) {
  if (!spot) return;
  const n = row ? spot.list.find(h => String(h.id) === row.id) ?? null : null;
  hover(spot.hover, n, spot.scale());
  if (n) outline(spot.marks, spot.list, spot.scale());
  spot.marks.classList.toggle('peek', !!n);
}

export async function jump(p: CardPreview) {
  clearPick();
  const st = store.st;
  reveal(p.file, p.fn);
  if (p.file === activeKey(st)) {
    if (st?.screen === 'focus' && st.focus) post('/viewer/exit');
    else applyReveal();
    return;
  }
  const r: { ok?: boolean; message?: Message } = await post('/viewer/open', { file: p.file, fn: p.fn }).then(r => r.json())
    .catch(e => ({ ok: false, message: phrase('open.failed', { why: (e as Error).message }) }));
  if (r.ok) return;
  cancelReveal();
  flash(serverText(r.message ?? null) || phrase('open.cannot'));
}

export function clearPick() {
  for (const b of document.querySelectorAll<HTMLElement>('.box.pick')) b.hidden = true;
  if (spot) { hover(spot.hover, null, 1); spot.marks.classList.remove('peek'); }
  spot = null;
  pointView.set({ host: null, shot: null, card: null });
  lastSay = noticeSay; gen++;
}
export function noteShown(shown: Shown<HTMLImageElement>) { if (spot && outlived(spot, shown)) clearPick(); }
export function closeCard() { if (!spot) return false; clearPick(); return true; }

export function watchBlankClicks() {
  addEventListener('pointerdown', e => {
    if (!spot || e.button !== 0) return;
    const t = e.target as Element | null;
    if (!t?.closest || !t.closest('main') || t.closest('.point-card, .cstage, #stage')) return;
    clearPick();
  }, true);
}

export async function choose(path: string) {
  const r: { ref?: string; file?: string } = await post('/viewer/choose', { path }).then(r => r.json()).catch(() => ({}));
  if (r.ref) copy(r.ref, lastSay, r.file);
}
export function cancelChoice() { post('/viewer/cancel'); }

const GAP = 8, EDGE = 16;
function placeChooser(chooser: HTMLElement) {
  const root = document.documentElement, cw = root.clientWidth, ch = root.clientHeight;
  const w = chooser.offsetWidth, h = chooser.offsetHeight;
  const anchor = document.querySelector<HTMLElement>('.pc-float:not([data-leaving]) .pc-head');
  const a = anchor && anchor.getClientRects().length && getComputedStyle(anchor).visibility !== 'hidden' ? anchor.getBoundingClientRect() : null;
  let left: number, top: number, up = false;
  if (a) {
    left = a.left; top = a.bottom + GAP;
    if (top + h > ch - EDGE && a.top - GAP - h >= EDGE) { top = a.top - GAP - h; up = true; }
  } else {
    left = (cw - w) / 2; top = document.getElementById('bar')!.getBoundingClientRect().bottom + EDGE;
  }
  left = Math.max(EDGE, Math.min(left, cw - w - EDGE));
  top = Math.max(EDGE, Math.min(top, ch - h - EDGE));
  const l = Math.round(left) + 'px', t = Math.round(top) + 'px';
  if (chooser.style.left !== l) chooser.style.left = l;
  if (chooser.style.top !== t) chooser.style.top = t;
  chooser.classList.toggle('up', up);
}
let following = false;
export function followChooser(chooser: HTMLElement) {
  placeChooser(chooser);
  if (following) return;
  following = true;
  const follow = () => {
    if (!chooser.classList.contains('on')) { following = false; return; }
    placeChooser(chooser);
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}

export type CardParts = { stage: HTMLElement; img: HTMLImageElement; box: HTMLElement; pick: HTMLElement; marks: HTMLElement };
type TreeReply = { composeViewInfo?: TreeNode[] };
export function pointCard(i: number, { stage, img, box, pick, marks }: CardParts, signal: AbortSignal) {
  let list: Hit[] | null = null, over = false, shown = img.complete && img.naturalWidth ? img.src : '';
  const load = async () => {
    const c = findCard(store.st?.board, i);
    if (!c || !c.ok || !c.treeUrl) return null;
    const hit = trees.get(c.treeUrl) as Hit[] | undefined;
    if (hit) { list = hit; return list; }
    try {
      const d: TreeReply = await get(c.treeUrl).then(r => r.json());
      list = narrow(flatten(d.composeViewInfo || []).sort(byPick));
      trees.set(c.treeUrl, list);
    } catch { list = null; }
    return list;
  };
  stage.addEventListener('mouseenter', () => {
    list = null; over = true; marks.classList.add('over');
    load().then(l => { if (l && over) outline(marks, l, scaleOf(img)); });
  }, { signal });
  stage.addEventListener('mouseleave', () => { over = false; leave(box, marks); }, { signal });
  img.addEventListener('mousemove', e => { if (list) hover(box, hitIn(list, ...posIn(e, img)) ?? null, scaleOf(img)); }, { signal });
  img.addEventListener('load', () => { list = null; shown = img.src; noteShown({ img, picture: shown }); }, { signal });
  signal.addEventListener('abort', () => noteShown({ img, picture: null }));
  img.addEventListener('click', async e => {
    setCursor(i);
    const l = list || await load();
    if (!l) return;
    const n = hitIn(l, ...posIn(e, img));
    if (!n) { if (spot?.img === img) clearPick(); return; }
    const c = findCard(store.st?.board, i)!, full = natW(img);
    pointAt({
      list: l, img, picture: shown, state: store.st!, hover: box, pick, marks, host: document.getElementById('boardView')!, scale: () => scaleOf(img), previewId: c.previewId,
      dpPerPx: c.widthDp && full ? c.widthDp / full : null, seen: { file: store.st?.board?.file ?? null, fn: stage.closest<HTMLElement>('.card')?.dataset.fn ?? null },
    }, n);
  }, { signal });
}
