import { stopStream } from '../runtime/pictures';
import { get, post } from '../runtime/api';
import { flash, setStatus, setSummary } from '../runtime/capsule';
import { frameMorph, freeze, isStream, MORPH_LEAD, motionMs, radiiOf, reduced, swapImage, transition, type Radii } from '../runtime/motion';
import { stuckHead } from '../../widgets/preview-board';
import { focusTarget, type SystemUiChoice } from '../../entities/session';
import { session, store } from '../runtime/store';
import { phrase } from '../runtime/strings';
import { findCard, type Focus, type ViewerState } from '../../entities/session';
import { byPick, clearPick, flatten, hitIn, hover, imageSize, leave, narrow, noteShown, outline, pointAt, pointedImage, posIn, type Hit, type TreeNode } from './point';
import { createPickRequests } from './pick-life';
import { createResizeController } from './resize';
import { connectStageInput, createDeviceInput, deviceWheel, menus, zoomView } from '../../widgets/workspace';
import { containScale } from '../../shared/lib/image-point';
import { clampZoom, frameOrigin, realZoom, rebaseZoom, zoomAt, zoomLabel, zoomTransform, type Zoom } from './zoom';

export type WorkspaceParts = {
  focusView: HTMLElement; wrap: HTMLElement; stage: HTMLElement; shot: HTMLImageElement; box: HTMLElement; pickBox: HTMLElement; marks: HTMLElement;
  scene: HTMLElement; insetMarks: HTMLElement; geometry: HTMLElement; panel: HTMLElement; zoomCtl: HTMLElement; header: HTMLElement[];
};

export function findWorkspaceParts(viewer: HTMLElement): WorkspaceParts {
  const $ = <T extends HTMLElement>(id: string) => viewer.querySelector<T>('#' + id)!;
  const stage = $('stage');
  return {
    focusView: $('focusView'), wrap: stage.closest<HTMLElement>('.wrap')!, stage, shot: $<HTMLImageElement>('shot'), box: $('box'), pickBox: $('pickBox'), marks: $('marks'),
    scene: $('resizeScene'), insetMarks: $('insetMarks'), geometry: $('resizeGeometry'), panel: $('panel'), zoomCtl: $('zoomCtl'), header: [$('back'), $('wsTitle')],
  };
}

export type Frame = { el: HTMLElement; rect: DOMRect; radius: Radii; shadow: string; url: string; ratio: number };
type Flight = { m: ReturnType<typeof frameMorph>; same: boolean; hidden: HTMLElement[]; entering?: boolean; ready?: boolean; landed?: boolean; lead?: number; giveUp?: number; raf?: number };

export type Workspace = ReturnType<typeof createWorkspace>;

export function createWorkspace({ focusView, wrap, stage, shot, box, pickBox, marks, scene, insetMarks, geometry, panel, zoomCtl, header }: WorkspaceParts, signal: AbortSignal) {
  let all: Hit[] = [], nodes: Hit[] = [], ready = false;
  const device = createDeviceInput({
    async touch(type, x, y) {
      const response = await post('/viewer/touch', { x, y, type });
      if (!response.ok) flash(phrase('input.touch.failed', { status: response.status }));
    },
    wheel: payload => post('/viewer/wheel', payload),
  });

  function renarrow() { if (ready) nodes = narrow(all); }

  function fitStage() {
    if (focusView.hidden) return;
    const css = getComputedStyle(document.documentElement);
    const below = parseFloat(getComputedStyle(document.body).getPropertyValue('--scene-below')) || 0;
    const floating = document.body.classList.contains('resizing-ui');
    const avail = window.innerHeight - wrap.getBoundingClientRect().top - (floating ? 0 : below);
    const min = parseInt(css.getPropertyValue('--stage-min-h')) || 260;
    const h = Math.max(min, Math.round(avail));
    document.documentElement.style.setProperty('--view-h', h + 'px');
    const pad = getComputedStyle(wrap), inner = h - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    document.documentElement.style.setProperty('--stage-max-h', inner + 'px');
    resizeUI.relayout();
    if (!wrap.classList.contains('resize-wrap')) sizeShot(inner - 2);
    showZoom();
    reportViewport();
  }

  let fullW = 0, fullH = 0;
  const streaming = () => isStream(shot.dataset.url);
  function noteFull() {
    if (wrap.classList.contains('resize-wrap') || streaming() || (shot.getAttribute('src') || '').startsWith('data:')) return;
    if (!shot.naturalWidth) return;
    fullW = shot.naturalWidth; fullH = shot.naturalHeight;
    shot.dataset.fullW = String(fullW); shot.dataset.fullH = String(fullH);
  }
  function sizeShot(maxH: number) {
    shot.style.width = fullW ? Math.min(fullW, maxH * fullW / fullH) + 'px' : '';
  }

  let sentW = 0, viewportTimer = 0;
  function reportViewport() {
    if (document.hidden || resizeUI.preparing() || !streaming() || focusView.hidden || !fullW) return;
    clearTimeout(viewportTimer);
    viewportTimer = window.setTimeout(() => {
      if (resizeUI.moving()) { reportViewport(); return; }
      const w = Math.round(shot.offsetWidth * devicePixelRatio * zoom.z);
      if (w && w !== sentW) { sentW = w; resizeUI.reportWidth(w); }
    }, 120);
  }

  const picks = createPickRequests();
  let treeRequest = 0;
  let treeUrl: string | null = null, shownTree: string | null = null, treeLoad: Promise<void> = Promise.resolve();
  function loadFocusTree(url: string) {
    if (url === treeUrl) return treeLoad;
    treeUrl = url;
    return (treeLoad = fetchTree(url, ++treeRequest));
  }
  async function fetchTree(url: string, request: number) {
    const valid = () => !signal.aborted && !!store.st?.focus && request === treeRequest;
    try {
      const d: { failure?: unknown; composeViewInfo?: TreeNode[] } = await get(url).then(r => { if (!r.ok) throw new Error(phrase('focus.tree.http', { status: r.status })); return r.json(); });
      if (!valid()) return;
      if (d.failure) { ready = false; return; }
      all = flatten(d.composeViewInfo || []).sort(byPick);
      nodes = narrow(all);
      setSummary(store.projectFiles.size ? '' : phrase('focus.noIndex', { n: all.length }));
      ready = true; hover(box, null, 1);
      shownTree = url;
      noteShown({ img: shot, picture: url });
    } catch (err) { if (valid()) setStatus(phrase('focus.tree.failed', { why: (err as Error).message }), 'error'); }
  }

  let stillImage: AbortController | undefined;
  function render(f: Focus | null) {
    const next = f && store.st ? focusTarget(store.st) : null;
    if (next !== zoomFor || f?.interactive || stillImage && shot.dataset.url !== f?.imageUrl) {
      stillImage?.abort();
      stillImage = undefined;
    }
    if (picks.change(f ? store.st : null)) {
      treeRequest++;
      treeUrl = shownTree = null;
      ready = false;
    }
    const interactive = !!(f && f.interactive);
    if (!interactive) { device.drop(); menus.close('device'); }
    stage.classList.toggle('live', interactive);
    ppd = f ? f.pxPerDp || null : null;
    if (!f || next !== zoomFor) {
      if (flight?.entering || fading) stopFlight();
      menus.closeAll();
      resizeUI.disable();
      zoomFor = next;
      fullW = fullH = sentW = 0;
      clearTimeout(viewportTimer);
      delete shot.dataset.fullW; delete shot.dataset.fullH;
      shot.style.width = '';
      setZoom(1, 0, 0, false);
    }
    if (!f) {
      stopStream(shot);
      shot.removeAttribute('src');
      shot.dataset.url = '';
      return;
    }
    const st = store.st!;
    stage.style.cursor = interactive ? 'pointer' : 'crosshair';
    if (f.treeUrl !== treeUrl) loadFocusTree(f.treeUrl);
    if (resizeUI.update(f, st.error, !!session.display.getState().resize)) return;
    setZoom(zoom.z, zoom.x, zoom.y, false);
    if (!stillImage) {
      stillImage = new AbortController();
      swapImage(shot, f.imageUrl, stillImage.signal);
    }
  }

  let flight: Flight | null = null;
  let fading: Flight | null = null;
  let skipDeparture: (() => void) | undefined;
  const sameRatio = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a / b - 1) < .01;
  const decorations = (on: boolean, ms: number) => {
    for (const el of [scene, panel, zoomCtl, ...header]) { el.style.setProperty('--deco-dur', ms + 'ms'); el.classList.toggle('deco-off', !on); }
  };
  function stopFlight() {
    skipDeparture?.();
    fading?.m.cancel();
    fading = null;
    if (!flight) return;
    const f = flight;
    flight = null;
    clearTimeout(f.lead); clearTimeout(f.giveUp);
    if (f.raf) cancelAnimationFrame(f.raf);
    f.m.cancel();
    for (const el of f.hidden) el.classList.remove('morph-target');
    focusView.classList.remove('morph-hold');
    decorations(true, 0);
  }
  function handOver(f: Flight) {
    if (flight !== f) return;
    flight = null;
    clearTimeout(f.lead); clearTimeout(f.giveUp);
    focusView.classList.remove('morph-hold');
    decorations(true, motionMs('--duration-short4'));
    const fade = f.m.finish(f.same ? 150 : 0);
    if (fade) {
      fading = f;
      fade.then(() => { if (fading === f) fading = null; });
    }
  }
  function onLanding(f: Flight, run: () => void) {
    f.m.landed.then(() => {
      if (flight !== f) return;
      f.raf = requestAnimationFrame(() => { if (flight === f) run(); });
    });
  }
  function morphIn(src: Frame | null) {
    stopFlight();
    if (!src || reduced.matches || document.hidden || focusView.hidden || !wrap.classList.contains('resize-wrap')) return;
    const to = stage.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const same = sameRatio(src.ratio, to.width / to.height), cs = getComputedStyle(stage);
    focusView.classList.add('morph-hold');
    decorations(false, 0);
    const m = frameMorph({ from: src.rect, to: () => stage.getBoundingClientRect(), radius: [src.radius, radiiOf(cs)],
      shadow: [src.shadow, cs.boxShadow], a: src.url, b: same ? null : '', swapAt: 0, swapMs: 250 });
    const f: Flight = flight = { m, same, hidden: [], entering: true, ready: !resizeUI.preparing(), landed: false };
    f.lead = window.setTimeout(() => { if (flight === f) decorations(true, motionMs('--duration-short4')); }, MORPH_LEAD);
    onLanding(f, () => {
      f.landed = true;
      if (!f.same || f.ready) { handOver(f); return; }
      f.giveUp = window.setTimeout(() => handOver(f), 5000);
    });
  }
  function prepareFailed() { if (flight?.entering) handOver(flight); }
  function firstFrame() {
    const f = flight;
    if (!f || !f.entering || !f.same) return false;
    f.ready = true;
    if (f.landed) handOver(f);
    return true;
  }
  function morphOut(lifetime: AbortSignal, update: () => void, done: () => void, target: () => HTMLElement | null, miss: () => void = () => {}, still: () => boolean = () => true) {
    stopFlight();
    const motion = AbortSignal.any([signal, lifetime]);
    const plain = () => transition(() => { update(); target(); miss(); }, done, { workspace: true, image: shot, signal: motion });
    if (reduced.matches || document.hidden || focusView.hidden || !stage.offsetWidth) { plain(); return; }
    resizeUI.suspend();
    decorations(false, motionMs('--duration-short2'));
    const frozen = streaming() && shot.naturalWidth ? freeze(shot) : null;
    let timer = 0;
    const delay = new Promise<void>(resolve => { timer = window.setTimeout(resolve, motionMs('--duration-short2')); });
    let skipped = false, started = false;
    const restore = () => {
      skipDeparture = undefined;
      motion.removeEventListener('abort', restore);
      clearTimeout(timer);
      decorations(true, 0);
    };
    skipDeparture = () => {
      skipped = true;
      restore();
      if (!started && !motion.aborted) { update(); done(); }
    };
    motion.addEventListener('abort', restore, { once: true });
    Promise.all([frozen, delay]).then(() => {
      if (motion.aborted || skipped) return;
      started = true;
      stage.style.setProperty('--z', '1');
      const src = frameOf(stage)!;
      stage.style.removeProperty('--z');
      if (!still()) { restore(); update(); done(); return; }
      transition(() => {
        update();
        restore();
        if (skipped || document.hidden) return;
        let t = target();
        const dst = t && frameOf(t);
        if (!t || !dst || !dst.rect.width || !src.url) { miss(); return; }
        const same = sameRatio(src.ratio, dst.ratio);
        t.classList.add('morph-target');
        let last = dst.rect;
        const to = () => {
          if (!t!.isConnected) { const n = target(); if (n) { n.classList.add('morph-target'); f.hidden = [n]; t = n; } }
          if (t!.isConnected) last = t!.getBoundingClientRect();
          return last;
        };
        const m = frameMorph({ from: src.rect, to, radius: [src.radius, dst.radius], shadow: [src.shadow, dst.shadow],
          a: src.url, b: dst.url, swapAt: same ? 400 : 0, swapMs: same ? 150 : 250, ceiling: () => stuckHead(t) });
        const f: Flight = flight = { m, same, hidden: [t] };
        onLanding(f, () => {
          flight = null;
          for (const el of f.hidden) el.classList.remove('morph-target');
          m.finish(0);
        });
      }, done, { workspace: true, signal: motion });
    });
  }

  let skipPop = false;
  const ours = () => !!(history.state && history.state.prevueWs);
  function syncHistory(s: ViewerState) {
    const inWs = !!(s && s.screen === 'focus' && s.focus);
    if (inWs && !ours()) {
      history.scrollRestoration = 'manual';
      history.pushState({ prevueWs: true }, '');
    }
    else if (!inWs && ours() && !skipPop) { skipPop = true; history.back(); }
  }
  addEventListener('popstate', () => {
    if (skipPop) { skipPop = false; return; }
    if (store.st && store.st.screen === 'focus' && store.st.focus) post('/viewer/exit');
  }, { signal });

  const pos = (e: MouseEvent) => posIn(e, shot);
  const interactiveNow = () => !!(store.st && store.st.focus && store.st.focus.interactive);
  const dropCard = () => { if (pointedImage() === shot) clearPick(); };
  const pointing = (e: MouseEvent) => !interactiveNow() || e.altKey;
  function hoverAt(e: MouseEvent | null) {
    if (!e) { leave(box, marks); return; }
    const on = ready && pointing(e);
    marks.classList.toggle('over', on);
    if (on) outline(marks, nodes, layoutScale());
    hover(box, on ? hitIn(nodes, ...pos(e)) ?? null : null, layoutScale());
  }

  async function pick(e: MouseEvent) {
    if (!ready || !store.st?.focus) return;
    const latest = picks.begin();
    const valid = () => !signal.aborted && latest() && !!store.st?.focus;
    if (interactiveNow()) {
      try {
        const r = await post('/viewer/catchup').then(r => r.json());
        if (!valid()) return;
        if (r.treeUrl) loadFocusTree(r.treeUrl);
      } catch (err) { if (valid()) flash(phrase('point.sync.failed', { why: (err as Error).message })); return; }
    }
    const loading = treeLoad;
    await loading;
    if (!valid() || loading !== treeLoad || !ready || shownTree !== treeUrl) return;
    const n = hitIn(nodes, ...pos(e));
    if (!n) { dropCard(); return; }
    const st = store.st, f = st.focus!, b = st.board;
    pointAt({
      list: nodes, img: shot, picture: shownTree, state: st, hover: box, pick: pickBox, marks, host: focusView, scale: layoutScale, previewId: f.previewId,
      dpPerPx: f.pxPerDp ? 1 / f.pxPerDp : null,
      seen: { file: b?.file ?? null, fn: b?.groups.find(g => g.cards.some(c => c.index === b.focus))?.name ?? null },
    }, n);
  }

  let zoom: Zoom = { z: 1, x: 0, y: 0 };
  let zoomFor: string | null = null, ppd: number | null = null;
  function layoutScale() { return containScale({ w: shot.offsetWidth, h: shot.offsetHeight }, imageSize(shot)) || 1; }
  function realZ() {
    const sceneScale = resizeUI.pxPerDp();
    const imageScale = !sceneScale && ppd && (fullW || shot.naturalWidth) ? layoutScale() : null;
    return realZoom(sceneScale, imageScale, ppd);
  }

  function zoomBounds() {
    return {
      stage: { w: stage.offsetWidth, h: stage.offsetHeight, x: stage.offsetLeft, y: stage.offsetTop },
      wrap: { w: wrap.clientWidth, h: wrap.clientHeight },
    };
  }
  function setZoom(z: number, x: number, y: number, animate: boolean) {
    if (resizeUI.preparing()) return;
    applyZoom(clampZoom({ z, x, y }, realZ(), zoomBounds()), animate);
  }
  function applyZoom(next: Zoom, animate: boolean) {
    zoom = next;
    stage.classList.toggle('zoom-anim', !!animate);
    stage.style.transform = resizeUI.zoom(animate) || zoom.z === 1 ? '' : zoomTransform(zoom);
    wrap.style.setProperty('--z', String(zoom.z));
    stage.classList.toggle('zoomed', zoom.z > 1);
    zoomView.set(drawPercent());
    reportViewport();
  }
  let animating = false;
  function drawPercent() {
    const label = zoomLabel(zoom, realZ());
    const button = zoomCtl.querySelector('#zoomPct');
    const text = label.pct + '%';
    if (button && button.textContent !== text) button.textContent = text;
    return label;
  }
  function showZoom() {
    const label = drawPercent();
    if (!animating) zoomView.set(label);
  }
  function zoomAround(z: number, cx: number, cy: number, animate: boolean) {
    if (resizeUI.preparing()) return;
    const { left, top } = stage.getBoundingClientRect();
    applyZoom(zoomAt(zoom, z, { x: cx, y: cy }, { x: left, y: top }, realZ(), zoomBounds()), animate);
  }
  function zoomTo(z: number) {
    const r = wrap.getBoundingClientRect();
    zoomAround(z, r.left + r.width / 2, r.top + r.height / 2, true);
  }
  const zoomCenter = (f: number) => zoomTo(zoom.z * f);
  const zoomIn = () => zoomCenter(1.25), zoomOut = () => zoomCenter(1 / 1.25), zoomFit = () => setZoom(1, 0, 0, true);

  const zoomReal = (times: number) => zoomTo((realZ() || 1) * times);
  addEventListener('resize', () => { fitStage(); setZoom(zoom.z, zoom.x, zoom.y, false); }, { signal });
  shot.addEventListener('load', () => { noteFull(); fitStage(); }, { signal });

  function wheelAt(e: WheelEvent) {
    const image = { w: fullW || shot.naturalWidth, h: fullH || shot.naturalHeight };
    const { x, y, dx, dy } = deviceWheel(e, pos(e), image, e.deltaMode === 2 ? wrap.clientHeight : 0, layoutScale() * zoom.z);
    device.wheel(x, y, dx, dy);
  }

  const resizeUI = createResizeController({
    root: scene, geometry, shot, stage, wrap, getZoom: () => zoom,
    preparation(on, failed) {
      if (failed) prepareFailed();
      zoomView.set({ disabled: on });
      if (on) { clearTimeout(viewportTimer); menus.close('zoom'); }
    },
    firstFrame,
    originalSize() { const c = findCard(store.st?.board, store.st?.board?.focus); return c ? { w: c.widthDp, h: c.heightDp } : null; },
    dimensions(w, h) {
      if (w && h) { fullW = w; fullH = h; shot.dataset.fullW = String(w); shot.dataset.fullH = String(h); sentW = 0; reportViewport(); }
      return { w: fullW, h: fullH };
    },
    motion(moving) {
      animating = moving;
      if (!moving) { showZoom(); reportViewport(); }
    },
    layout(r, previous) {
      zoom = rebaseZoom(zoom, previous, r);
      const { x, y } = frameOrigin(r);
      stage.style.left = x + 'px';
      stage.style.top = y + 'px';
      stage.style.width = r.w + 'px';
      stage.style.height = r.h + 'px';
      stage.style.borderRadius = r.radius.map(v => v + 'px').join(' ');
      Object.assign(insetMarks.style, { left: stage.style.left, top: stage.style.top, width: stage.style.width, height: stage.style.height });
      insetMarks.style.setProperty('--im-bezel', r.bezel + 'px');
      drawPercent();
    },
  });

  const unsubscribeDock = resizeUI.dock.view.subscribe(() => {
    const { posture, orientFixed } = resizeUI.dock.view.get();
    if (!posture || orientFixed) menus.close('orientation');
  });
  connectStageInput({ stage, wrap }, device, {
    shown: () => !focusView.hidden,
    interactive: interactiveNow,
    moving: resizeUI.moving,
    settle: resizeUI.settle,
    zoomed: () => zoom.z > 1,
    toDevice: pos,
    hover: hoverAt,
    pick,
    dismissPick: dropCard,
    startPan() {
      const { x, y } = zoom;
      return (dx, dy) => setZoom(zoom.z, x + dx, y + dy, false);
    },
    pan: (dx, dy) => setZoom(zoom.z, zoom.x + dx, zoom.y + dy, false),
    zoom: (factor, x, y) => zoomAround(zoom.z * factor, x, y, false),
    wheel: wheelAt,
  }, signal);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(viewportTimer);
      stopFlight();
      resizeUI.disable();
      if (!streaming()) return;
      stopStream(shot);
      const previous = shot.getAttribute('src');
      freeze(shot);
      if (shot.getAttribute('src') === previous) shot.removeAttribute('src');
      shot.dataset.url = '';
    } else if (store.st?.screen === 'focus') render(store.st.focus);
  }, { signal });

  function resetSession() {
    stopFlight();
    render(null);
  }

  signal.addEventListener('abort', () => {
    stillImage?.abort();
    unsubscribeDock();
    stopFlight();
    resizeUI.dispose();
    clearTimeout(viewportTimer);
  }, { once: true });

  return {
    render, resetSession, fitStage, renarrow, syncHistory, morphIn, morphOut,
    image: () => shot,
    zoomIn, zoomOut, zoomFit, zoomReal,
    dock: resizeUI.dock,
  };
}

const ratioOf = (img: HTMLImageElement | null | undefined) => img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0;
const stills = new Map<string, HTMLImageElement>();
function still(img: HTMLImageElement | null) {
  const u = img?.dataset.still;
  if (!u) return null;
  if (!stills.has(u)) { const i = new Image(); i.src = u; stills.set(u, i); if (stills.size > 8) stills.delete(stills.keys().next().value!); }
  return stills.get(u)!;
}
export function frameOf(el: HTMLElement | null): Frame | null {
  if (!el) return null;
  const img = el.querySelector('img'), cs = getComputedStyle(el), url = img ? img.getAttribute('src') || '' : '';
  return { el, rect: el.getBoundingClientRect(), radius: radiiOf(cs), shadow: cs.boxShadow,
    url: !img ? '' : isStream(url) ? img.dataset.still || '' : img.currentSrc || url, ratio: ratioOf(img) || ratioOf(still(img)) };
}

export function enterFocus(i: number) { post('/viewer/focus', { index: i }).catch(e => setStatus(phrase('focus.enter.failed', { why: (e as Error).message }), 'error')); }
export function exitFocus() { if (store.st && store.st.focus) post('/viewer/exit'); }
export function pickSystemUi(choice: SystemUiChoice) { post('/viewer/systemUi', { systemUi: choice }).catch(e => flash(phrase('request.failed', { why: (e as Error).message }))); }
