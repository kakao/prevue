import { picture, startStream, stopStream } from './pictures';

export const reduced = matchMedia("(prefers-reduced-motion: reduce)");

export const motionToken = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const motionMs = (name: string) => {
  const m = /^([\d.]+)(ms|s)$/.exec(motionToken(name));
  return m ? parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1) : 0;
};
const isStream = (u: string | null | undefined) => !!u && u.startsWith("/stream");

export function swapImage(img: HTMLImageElement, url: string) {
  if (isStream(url)) { startStream(img, url); return; }
  stopStream(img);
  img.dataset.url = url;
  picture(url).then(src => {
    if (img.dataset.url === url) replaceImage(img, url, src);
  }).catch(() => { if (img.dataset.url === url) img.removeAttribute('src'); });
}

function replaceImage(img: HTMLImageElement, url: string, src: string) {
  const old = img.getAttribute("src");
  if (!old || img.hidden || !img.naturalWidth || isStream(url) || isStream(old)) { img.src = src; return; }
  const pre = new Image();
  pre.src = src;
  pre.decode().catch(() => {}).then(() => {
    if (img.dataset.url !== url || img.hidden) return;
    const ghost = img.cloneNode() as HTMLImageElement;
    ghost.removeAttribute("id"); ghost.classList.add("ghost"); ghost.alt = "";
    Object.assign(ghost.style, { left: img.offsetLeft + "px", top: img.offsetTop + "px", width: img.offsetWidth + "px", height: img.offsetHeight + "px" });
    img.after(ghost);
    img.src = src;
    const drop = () => ghost.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => { ghost.style.opacity = "0"; }));
    ghost.addEventListener("transitionend", drop, { once: true });
    setTimeout(drop, 800);
  });
}

let active: ViewTransition | null = null;
export function transition(update: () => void, done: () => void, { signal, workspace = false, image = null }: { signal: AbortSignal; workspace?: boolean; image?: HTMLImageElement | null }) {
  const root = document.documentElement;
  if (workspace) root.classList.remove("vt-tab");
  if (!document.startViewTransition || document.hidden) {
    root.classList.toggle("vt-workspace", workspace);
    update();
    if (workspace) void root.offsetWidth;
    root.classList.remove("vt-workspace");
    done();
    return;
  }
  if (image && isStream(image.dataset.url) && image.naturalWidth) freeze(image).then(start);
  else start();
  function start() {
    if (signal.aborted) return;
    active?.skipTransition();
    root.classList.toggle("vt-workspace", workspace);
    const vt = document.startViewTransition(() => { if (!signal.aborted) update(); });
    active = vt;

    const skip = () => vt.skipTransition();
    signal.addEventListener('abort', skip, { once: true });
    vt.ready.catch(() => {});
    vt.updateCallbackDone.catch(() => {}).finally(() => { if (!signal.aborted) done(); });
    vt.finished.catch(() => {}).finally(() => {
      signal.removeEventListener('abort', skip);
      if (active !== vt) return;
      active = null;
      root.classList.remove("vt-workspace");
    });
  }
}

export function freeze(img: HTMLImageElement): Promise<unknown> {
  stopStream(img);
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d")!.drawImage(img, 0, 0);
    img.src = c.toDataURL("image/jpeg", 0.92);
  } catch { return Promise.resolve(); }
  return Promise.race([img.decode().catch(() => {}), new Promise(r => setTimeout(r, 150))]);
}

const MORPH_W0 = 2 * Math.PI / .55;
export const MORPH_LEAD = 385;

type Rect = { x: number; y: number; width: number; height: number };

export type Radii = [number, number, number, number];

export const radiiOf = (cs: CSSStyleDeclaration): Radii =>
  [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(v => parseFloat(v) || 0) as Radii;
export function frameMorph({ from, to, radius, shadow, a, b = null, swapAt = 0, swapMs = 150, ceiling = null }: {
  from: Rect; to(): Rect; radius: [Radii, Radii]; shadow: [string, string]; a: string; b?: string | null; swapAt?: number; swapMs?: number; ceiling?: (() => { top: number; bottom: number } | null) | null;
}) {
  const el = document.createElement("div"), ia = new Image(), ib = new Image();
  el.className = "morph"; ia.alt = ib.alt = ""; ib.style.opacity = "0";
  if (a) ia.src = a; else ia.style.opacity = "0";
  el.append(ia, ib);
  el.style.boxShadow = shadow[0];
  document.body.append(el);

  let t = 0, last = performance.now();
  let raf = 0, landed = false, land: () => void, timer: ReturnType<typeof setTimeout> | undefined, gone = false;
  const landedP = new Promise<void>(r => { land = r; });
  const put = (r: Rect, rad: number[]) => Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px", borderRadius: rad.map(v => v + "px").join(" ") });

  const cut = (y: number) => {
    const c = ceiling && ceiling(), b = c ? c.bottom - y : 0;
    el.style.maskImage = b > 0 ? `linear-gradient(transparent ${(c!.top - y).toFixed(1)}px, #000 ${b.toFixed(1)}px)` : "";
  };
  function frame(now: number) {
    raf = 0;
    if (gone) return;
    const T = to();
    t += Math.min(Math.max(0, now - last), 34) / 1000; last = now;
    let k = landed ? 0 : Math.exp(-MORPH_W0 * t) * (1 + MORPH_W0 * t);
    const off = Math.max(Math.abs(from.x - T.x), Math.abs(from.y - T.y), Math.abs(from.width - T.width), Math.abs(from.height - T.height)) * k;
    if (!landed && off < .5) { k = 0; landed = true; land(); }
    const y = T.y + (from.y - T.y) * k;
    put({ x: T.x + (from.x - T.x) * k, y, width: T.width + (from.width - T.width) * k, height: T.height + (from.height - T.height) * k },
      radius[1].map((v, i) => v + (radius[0][i] - v) * k));
    cut(y);
    raf = requestAnimationFrame(frame);
  }
  frame(last);

  requestAnimationFrame(() => { el.style.transition = "box-shadow var(--duration-long3) var(--easing-standard)"; el.style.boxShadow = shadow[1]; });
  if (b !== null) timer = setTimeout(() => {
    if (b) ib.src = b;
    for (const [img, op] of [[ia, 0], [ib, b ? 1 : 0]] as [HTMLImageElement, number][]) img.animate([{ opacity: img.style.opacity || 1 }, { opacity: op }], { duration: swapMs, easing: motionToken("--easing-standard"), fill: "forwards" });
  }, swapAt);

  let late: ReturnType<typeof setTimeout> | undefined;
  const check = () => { late = undefined; if (landed || gone) return; if (document.hidden) { landed = true; land(); } else late = setTimeout(check, 1200); };
  late = setTimeout(check, 1200);

  function remove() { gone = true; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(late); el.remove(); if (!landed) { landed = true; land(); } }
  return {
    el, landed: landedP,

    finish(ms = 0) {
      if (gone) return;
      if (!ms) { remove(); return; }
      const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: motionToken("--easing-decelerate"), fill: "forwards" });
      fade.finished.catch(() => {}).then(remove);
      setTimeout(remove, ms + 400);
    },
    cancel: remove,
  };
}
