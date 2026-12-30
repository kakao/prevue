import { picture, startStream, stopStream } from '../runtime/pictures';
import { createViewerStream } from '../runtime/api';
import { flash } from '../runtime/capsule';
import { captureFrame, motionMs, motionToken, reduced } from '../runtime/motion';
import { createResizeScene, type SceneImage, type SceneRect } from '../runtime/resize-scene';
import { phrase } from '../runtime/strings';
import type { Focus, Size } from '../state';
import { createResizeQueue } from './resize-request';
import { insetOverlayView, loadingView, marksBelow } from '../widgets/workspace';
import { frameOrigin, zoomTransform, type Zoom } from './zoom';

type AnySize = Focus['postures'][number]['size'] | Size | null;

export const sizeKey = (size: AnySize) => size?.key ?? 'original';

function edgeOf(src: CanvasImageSource, w: number, h: number) {
  try {
    const c = document.createElement('canvas'); c.width = 132; c.height = 132;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(src, w - 3, 0, 3, h, 0, 0, 4, 128);
    g.drawImage(src, 0, h - 3, w, 3, 4, 128, 128, 4);
    const count = new Map<string, number[]>(), take = (d: Uint8ClampedArray) => { for (let i = 0; i < d.length; i += 4) {
      const k = `${d[i] >> 2},${d[i + 1] >> 2},${d[i + 2] >> 2}`, c = count.get(k) || [0, 0, 0, 0];
      c[0]++; c[1] += d[i]; c[2] += d[i + 1]; c[3] += d[i + 2]; count.set(k, c); } };
    take(g.getImageData(0, 0, 4, 128).data); take(g.getImageData(4, 128, 128, 4).data);
    const [n, r, gr, b] = [...count.values()].sort((a, b) => b[0] - a[0])[0];
    return `rgb(${Math.round(r / n)},${Math.round(gr / n)},${Math.round(b / n)})`;
  } catch { return 'var(--surface-container)'; }
}

const LAND_MS = 300, ANNOUNCE_MS = 3000;

const sameSize = (a: { w: number; h: number }, b: { w: number; h: number }) => Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1;

export type ResizeController = ReturnType<typeof createResizeController>;

function createRequests() {
  const stream = createViewerStream();
  const requestSize = createResizeQueue(async body => {
    const response = await stream.resize(body);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  }, stream.signal, reason => flash(phrase('resize.failed', { why: (reason as Error).message })));
  return { stream, requestSize };
}

export function createResizeController({ root, geometry, shot, stage, wrap, layout, motion, dimensions, originalSize, getZoom, preparation, firstFrame }: {
  root: HTMLElement; geometry: HTMLElement; shot: HTMLImageElement; stage: HTMLElement; wrap: HTMLElement;
  motion(moving: boolean): void;
  layout(rect: SceneRect, previous: SceneRect | null): void;
  dimensions(w?: number, h?: number): { w: number; h: number };
  originalSize(): { w: number | null; h: number | null } | null;
  getZoom(): Zoom;
  preparation(on: boolean, failed: boolean): void;
  firstFrame(): boolean;
}) {
  let frameRect: SceneRect | null = null;
  let active = false, current: Focus | null = null, key: string | null = null;
  let stream: string | null = null, loading = false, epoch = 0;
  let original: { w: number; h: number; img: SceneImage | null } | null = null, shown = false, pending = false;
  let preparing = false, arrival: Animation | null = null;
  let pictured: { w: number; h: number } | null = null, due: { w: number; h: number; at: number; announced: boolean }[] = [], watching = 0;
  const decoded = new Map<string, Promise<HTMLImageElement>>(), edges = new Map<string, string>(), below = new Map<string, boolean>();
  let requests: ReturnType<typeof createRequests> | null = null;
  const edgeOfUrl = (img: HTMLImageElement) => {
    const path = img.dataset.url || img.src;
    if (!edges.has(path)) edges.set(path, edgeOf(img, img.naturalWidth, img.naturalHeight));
    return edges.get(path)!;
  };
  const scene = createResizeScene(root, {
    motion,
    request: sel => {
      if (!requests || preparing) return Promise.resolve(false);
      return requests.requestSize({ size: sel }).then(result => result === 'superseded' ? undefined : result === 'sent');
    },
    insetOn: () => insetOverlayView.get().on,
    insetBelow: sel => below.get(sel) ?? false,
    inPlace: () => !!current?.inPlace,
    layout: (rect, moving) => {
      if (!active) return;
      const previous = frameRect;
      frameRect = rect;
      layout(rect, previous);
      pin();
      transform();
      hide(moving);
      root.classList.toggle('await-live', !shown);
    },
  });
  function hide(moving: boolean) {
    stage.classList.toggle('resize-hidden', moving || (!shown && !preparing));
    stage.classList.toggle('resize-pressable', moving && shown && !preparing && !due.length && scene.finishable());
  }
  const unsubscribe = insetOverlayView.subscribe(() => { if (active) scene.relayout(true); });
  const observer = new ResizeObserver(() => { if (active) pin(); });
  function prepare(on: boolean, failed = false) {
    preparing = on;
    root.classList.toggle('preparing', on);
    shot.setAttribute('aria-busy', String(on && !failed));
    loadingView.set({ on, failed });
    for (const el of root.querySelectorAll('input')) el.disabled = on;
    scene.dock.lock(on);
    preparation(on, failed);
  }
  function spec(img: HTMLImageElement, st: AnySize): SceneImage {
    const k = current?.pxPerDp || 2.625;
    return { url: img.src, dpW: st?.widthDp || img.naturalWidth / k, dpH: st?.heightDp || img.naturalHeight / k, edge: edgeOfUrl(img) };
  }
  function snapshot() {
    if (!shot.naturalWidth || !current || !shown) return;
    try {
      const { canvas, url } = captureFrame(shot);
      const d = dimensions(), k = current.pxPerDp || 2.625;
      scene.image(key!, { url, dpW: current.size?.widthDp || d.w / k, dpH: current.size?.heightDp || d.h / k, edge: edgeOf(canvas, canvas.width, canvas.height) });
    } catch { return; }
  }
  function load(url: string) {
    if (!decoded.has(url)) {
      const task = picture(url).then(async src => {
        const img = new Image(); img.dataset.url = url; img.src = src;
        await img.decode();
        return img;
      }).catch(e => { if (decoded.get(url) === task) decoded.delete(url); throw e; });
      decoded.set(url, task);
    }
    return decoded.get(url)!;
  }
  function prune(f: Focus) {
    const keep = new Set([f.imageUrl, ...(f.postures || []).map(p => p.imageUrl)]);
    for (const url of decoded.keys()) if (!keep.has(url)) decoded.delete(url);
    for (const url of edges.keys()) if (!keep.has(url)) edges.delete(url);
  }
  function measure(img: HTMLImageElement, f: Focus) {
    const k = f.pxPerDp || 2.625;
    const measured = { w: img.naturalWidth / k, h: img.naturalHeight / k, img: spec(img, null) };
    const changed = original?.w !== measured.w || original.h !== measured.h;
    awaitOriginal(measured.w, measured.h);
    original = measured;
    scene.setOriginal(original.w, original.h, original.img, true);
    return changed;
  }
  function adopt(img: HTMLImageElement, f: Focus, next: string, instant: boolean) {
    if (!f.size && (measure(img, f) || instant)) scene.update(target(f), instant);
    scene.image(next, spec(img, f.size));
    dimensions(img.naturalWidth, img.naturalHeight);
    pin();
  }
  function awaitOriginal(w: number, h: number) {
    const last = due.at(-1);
    if (last && !last.announced) { due[due.length - 1] = { w, h, at: performance.now(), announced: true }; return; }
    if (last || !shown || !original || sameSize(original, { w, h })) return;
    pictured = { w: original.w, h: original.h };
    due.push({ w, h, at: performance.now(), announced: true });
  }
  function target(f: Focus) {
    const s = f.size;
    return { sel: sizeKey(s), w: s?.widthDp || original?.w || 411, h: s?.heightDp || original?.h || 891 };
  }
  function cancelLoad() {
    epoch++;
    loading = false;
    shot.onload = null;
    arrival?.cancel();
    arrival = null;
  }
  function clearPin() {
    pictured = null;
    due = [];
    cancelAnimationFrame(watching);
    watching = 0;
    stage.classList.remove('pinned');
  }
  function update(f: Focus, error: unknown, held: boolean) {
    if (!f?.interactive) { disable(); return false; }
    if (document.hidden) return true;
    const next = sizeKey(f.size);
    if (error || current?.imageUrl !== f.imageUrl || current?.streamUrl !== f.streamUrl || key !== next) cancelLoad();
    const client = (requests ??= createRequests()).stream;
    document.body.classList.add('resizing-ui'); wrap.classList.add('resize-wrap');
    if (!active) {
      active = true;
      observer.observe(shot);
      prepare(true);
      stopStream(shot); shot.removeAttribute('src'); shot.dataset.url = '';
      const base = originalSize(), d = dimensions(), k = f.pxPerDp || 2.625;
      original = { w: base?.w || d.w / k || 411, h: base?.h || d.h / k || 891, img: null };
      const resized = !!f.size && sameSize(original, { w: f.size.widthDp, h: f.size.heightDp });
      const originalKnown = !resized && !!((base?.w && base?.h) || (d.w && d.h));
      root.classList.toggle('measuring', !f.size && !originalKnown);
      scene.setOriginal(original.w, original.h, null, originalKnown);
      scene.enable(true);
    }
    const following = !!current?.inPlace && next !== key && (f.size ? f.size.kind !== 'device' : f.inPlace) && shown && f.streamUrl === stream;
    const sized = !!current && next !== key && !following;
    if (sized) { snapshot(); pending = true; shown = false; hide(true); }
    const live = f.liveWidth && f.liveHeight ? { w: f.liveWidth / (f.pxPerDp || 2.625), h: f.liveHeight / (f.pxPerDp || 2.625) } : null;
    const passing = [pictured, following && original ? target(current!) : null, ...due.filter(d => d.announced)];
    const announced = !!live && (f.liveWidth !== current?.liveWidth || f.liveHeight !== current?.liveHeight) && !passing.some(size => size && sameSize(size, live));
    if (following) {
      const k = f.pxPerDp || 2.625, to = target(f);
      dimensions(Math.round(to.w * k), Math.round(to.h * k));
      pictured ??= current && original ? target(current) : null;
      due.push({ w: to.w, h: to.h, at: performance.now(), announced: !!f.size || announced || (!!live && sameSize(live, to)) });
    } else if (sized) clearPin();
    const previous = current;
    current = f; key = next;
    below.set(next, marksBelow(f.deviceInsets));
    const relayout = !sized && !!previous && marksBelow(previous.deviceInsets) !== marksBelow(f.deviceInsets);
    if (error) {
      shown = pending = false;
      stream = null;
      clearPin();
      stopStream(shot);
      shot.removeAttribute('src');
      shot.dataset.url = '';
      prepare(true, true);
      scene.update(target(f), true);
      stage.classList.remove('resize-hidden', 'resize-pressable');
      return true;
    }
    if (previous && !sized && f.imageUrl !== previous.imageUrl) {
      scene.clearImages();
      if (shown && f.streamUrl === stream) {
        const gen = epoch;
        load(f.imageUrl).then(img => {
          if (gen === epoch && !document.hidden) adopt(img, f, next, false);
        }).catch(() => {});
      }
    }
    if (shown && !sized && !following && (!due.length || (!due.at(-1)!.announced && announced)) && live) {
      const d = dimensions();
      if (!f.size) awaitOriginal(live.w, live.h);
      if (d.w !== f.liveWidth || d.h !== f.liveHeight) {
        dimensions(f.liveWidth!, f.liveHeight!);
        if (!f.size && (original?.w !== live.w || original.h !== live.h)) {
          original = { ...live, img: original?.img ?? null };
          scene.setOriginal(live.w, live.h, original.img, true);
        }
      }
    }
    for (const p of f.postures || []) {
      const gen = epoch;
      const sel = sizeKey(p.size);
      load(p.imageUrl).then(img => {
        if (document.hidden || gen !== epoch) return;
        if (current?.postures?.some(x => x.imageUrl === p.imageUrl && sizeKey(x.size) === sel)) scene.image(sel, spec(img, p.size));
      }).catch(() => {});
    }
    scene.update(target(f), preparing, following);
    pin();
    if (relayout && insetOverlayView.get().on) scene.relayout(true);
    if (preparing) prepare(true);
    if (f.streamUrl && !loading && (!pending || !held) && (f.streamUrl !== stream || !shown)) {
      attach(f, next, client.url(f.streamUrl));
    }
    prune(f);
    return true;
  }
  function attach(f: Focus, next: string, streamUrl: string) {
    const gen = epoch;
    const valid = () => gen === epoch && !document.hidden;
    loading = true;
    load(f.imageUrl).then(img => {
      if (!valid()) return;
      adopt(img, f, next, preparing);
      shot.onload = () => {
        if (!valid() || shot.src !== img.src) return;
        shot.onload = null;
        loading = pending = false;
        stream = f.streamUrl;
        shown = true;
        const first = preparing;
        prepare(false);
        root.classList.remove('await-live', 'measuring');
        hide(scene.moving());
        shot.dataset.still = img.src;
        startStream(shot, streamUrl);
        if (first && !firstFrame() && !reduced.matches) {
          arrival = shot.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('--duration-short3'), easing: motionToken('--easing-decelerate') });
        }
      };
      stopStream(shot);
      shot.src = img.src;
      shot.dataset.url = f.imageUrl;
    }).catch(e => {
      if (!valid()) return;
      loading = shown = false;
      stream = null;
      clearPin();
      stopStream(shot);
      shot.dataset.url = '';
      prepare(true, true);
      scene.update(target(f), true);
      flash(phrase('resize.image.failed', { why: (e as Error).message }));
    });
  }
  function disable() {
    if (!active) return;
    requests?.stream.close();
    requests = null;
    active = false;
    cancelLoad();
    clearPin();
    observer.disconnect();
    key = stream = null;
    current = original = frameRect = null;
    shown = pending = false;
    stopStream(shot);
    prepare(false);
    scene.enable(false); decoded.clear(); edges.clear(); below.clear();
    root.classList.remove('measuring', 'await-live', 'at-rest', 'live-held');
    geometry.classList.remove('zoom-anim');
    geometry.style.transform = '';
    document.body.classList.remove('resizing-ui'); wrap.classList.remove('resize-wrap'); stage.classList.remove('resize-hidden', 'resize-pressable');
    for (const name of ['left', 'top', 'width', 'height', 'border-radius', '--pin-x', '--pin-y']) stage.style.removeProperty(name);
  }
  function land() {
    const last = due.at(-1);
    if (!last) return;
    if (!pictured || performance.now() - last.at > (last.announced ? LAND_MS : ANNOUNCE_MS)) { pictured = null; due = []; return; }
    const got = shot.naturalWidth / shot.naturalHeight, off = (d: { w: number; h: number }) => Math.abs(got - d.w / d.h);
    let nearest = -1, least = off(pictured);
    due.forEach((d, i) => { if (off(d) < least || (off(d) === least && d.announced)) { nearest = i; least = off(d); } });
    if (nearest < 0) return;
    pictured = nearest < due.length - 1 ? due[nearest] : null;
    due = due.slice(nearest + 1);
  }
  function pin() {
    land();
    const picture = pictured ?? (current && original ? target(current) : null);
    const on = active && shown && !!picture && !!frameRect && !!current?.inPlace && (scene.drafting() || due.length > 0);
    if (!on) stage.classList.remove('pinned');
    else if (shot.naturalWidth) {
      stage.classList.add('pinned');
      stage.style.setProperty('--pin-x', String(picture!.w * frameRect!.s / shot.naturalWidth));
      stage.style.setProperty('--pin-y', String(picture!.h * frameRect!.s / shot.naturalHeight));
    }
    if (due.length && !watching) {
      const id = watching = requestAnimationFrame(() => {
        if (watching !== id) return;
        watching = 0;
        pin();
      });
    }
  }
  function transform() {
    if (!frameRect) return;
    geometry.style.transform = zoomTransform(getZoom(), frameOrigin(frameRect));
  }
  return {
    update, disable,
    reportWidth(width: number) { requests?.stream.reportWidth(width).catch(() => {}); },
    dispose() { unsubscribe(); disable(); },
    dock: scene.dock,
    preparing: () => preparing,
    suspend() { cancelLoad(); stream = null; },
    zoom(animate: boolean) { if (!active) return false; geometry.classList.toggle('zoom-anim', !!animate); transform(); return true; },
    relayout: () => { if (active) scene.relayout(); },
    pxPerDp: () => active && frameRect ? frameRect.s : null,
    moving: () => active && (!shown || scene.moving() || due.length > 0),
    settle: () => active && shown && !preparing && !due.length && scene.finish() && !scene.moving(),
  };
}
