import { DEVICES, DEVICE_MENU } from "../runtime/devices";
import { reduced } from "../runtime/motion";
import { phrase } from "../runtime/strings";
import { DP_MAX, DP_MIN, P, clamp, devSel, dims, dpSel, lookOf, openDims, silhouette, springOf, stepOf } from "./calc";
import { fit, relayout, request, resolve, room, sendDraft, setFrame, setLook, wake } from "./engine";
import { STILL_MS } from "./still";
import { JUMPS, type Scene } from "./state";
import type { Axis, Dev, DeviceCatalog, SceneDock, St } from "./types";

const ROW_SELS = ["original", "size", ...DEVICE_MENU.flatMap(g => g.ids)];

export const catalog: DeviceCatalog = {
  groups: DEVICE_MENU, jumps: JUMPS, range: { min: DP_MIN, max: DP_MAX }, stepOf,
  device(sel) {
    const found = DEVICES[sel];
    return found ? { name: found.name, short: found.short, silhouette: silhouette(found) } : null;
  },
};

function paintSum(S: Scene, key: string) {
  S.dock.set({ sumTitle: `${DEVICES[key] ? DEVICES[key].name : key === "original" ? "@Preview" : phrase("panel.size")} · ${dims(S.cur!)}` });
}
function pick(S: Scene, sel: string, byKey?: boolean) {
  S.focusW = false;
  dropDraft(S);
  dropRuler(S);
  if (sel === "original") {
    if (atOriginal(S, S.cur!)) return;
    if (S.cur!.kind === "dp") {
      const dp = originalDp(S);
      if (dp) return request(S, dp);
    }
  }
  if (sel === "size") {
    if (S.cur!.kind !== "device") return;
    request(S, curDp(S));
    if (!byKey) { S.focusW = true; wake(S); }
    return;
  }
  request(S, sel);
}
function dropRuler(S: Scene) {
  for (const el of [S.RL.w, S.RL.h]) if (document.activeElement === el) { el.dataset.cancel = "1"; el.blur(); }
}
export function paintBar(S: Scene, st: St, instant?: boolean) {
  const now = S.clock.t;
  if (instant) { S.roll.w.snap(st.w); S.roll.h.snap(st.h); } else { S.roll.w.to(st.w, 420, now); S.roll.h.to(st.h, 420, now); }
  if (st.kind === "device") {
    setLook(S, lookOf(st), instant);
    const orientFixed = !!DEVICES[st.dev][st.folded ? "cover" : "open"]!.fixed;
    S.dock.set({ foldable: !!DEVICES[st.dev].fold, folded: st.folded, orientFixed, orientation: st.orientation });
  }
  paintPick(S);
}
export function paintPick(S: Scene) {
  const here = S.cur!, posture = here.kind === "device" && !S.editing && !S.grip, key = posture ? here.dev : atOriginal(S, here) ? "original" : "size";
  const rows: Record<string, string> = {};
  for (const sel of ROW_SELS) {
    if (sel === "original") rows[sel] = S.originalKnown ? dims(S.ORIGINAL) : "";
    else rows[sel] = sel === "size" || sel === key ? dims(here) : openDims(DEVICES[sel]);
  }
  const before = S.dock.get().rows, same = ROW_SELS.every(sel => before[sel] === rows[sel]);
  S.RL.el.classList.toggle("dp", here.kind === "dp" || S.editing || !!S.grip);
  S.RL.el.classList.toggle("device", posture);
  S.dock.set({ checked: key, rows: same ? before : rows, posture, sliders: !posture, atOriginal: atOriginal(S, here) });
  if (document.body.classList.contains("size-sliders") === posture) {
    document.body.classList.toggle("size-sliders", !posture);
    cancelAnimationFrame(S.layoutFrame);
    const id = S.layoutFrame = requestAnimationFrame(() => {
      if (S.layoutFrame !== id) return;
      S.layoutFrame = 0;
      relayout(S);
    });
  }
  paintSum(S, key);
  paintSlider(S);
}
function toggleHinge(S: Scene) {
  const here = S.cur!;
  if (here.kind !== "device" || !DEVICES[here.dev].fold) return;
  S.hingeLine = !S.hingeLine; S.dock.set({ hinge: S.hingeLine });
  S.hingeOp.to(S.hingeLine ? 1 : 0, 200, performance.now());
  wake(S);
}
const foldSel = (S: Scene, st: Dev) => ["portrait", "landscape-left", "landscape-right"].map(o => devSel(st, !st.folded, o))
  .find(sel => { const r = resolve(S, sel); return r?.kind === "device" && r.angle === st.angle; }) ?? devSel(st, !st.folded, "portrait");
function toggleFold(S: Scene) { const here = S.cur!; if (here.kind === "device" && DEVICES[here.dev].fold) request(S, foldSel(S, here)); }
function applyRuler(S: Scene, axis: Axis, raw: string) {
  const v = /^\d+$/.test(raw.trim()) ? Number(raw) : NaN;
  if (!(v > 0)) return;
  const n = clamp(v, DP_MIN, DP_MAX), w0 = Math.round(S.cur!.w), h0 = Math.round(S.cur!.h);
  const w = axis === "w" ? n : w0, h = axis === "h" ? n : h0;
  if (w === w0 && h === h0) return;
  S.roll[axis].snap(n);
  request(S, dpSel(w, h));
}
const originalDp = (S: Scene) => {
  const w = Math.round(S.ORIGINAL.w), h = Math.round(S.ORIGINAL.h);
  return S.originalKnown && w >= DP_MIN && w <= DP_MAX && h >= DP_MIN && h <= DP_MAX ? dpSel(w, h) : null;
};
const atOriginal = (S: Scene, st: St) => st.kind === "original" || (st.kind !== "device" && st.sel === originalDp(S));
const curDp = (S: Scene) => dpSel(clamp(Math.round(S.cur!.w), DP_MIN, DP_MAX), clamp(Math.round(S.cur!.h), DP_MIN, DP_MAX));
function editSize(S: Scene, typing = false) {
  if (S.editing) return;
  if (S.cur!.kind === "device") {
    const sel = curDp(S), [w, h] = sel.split("x");
    request(S, sel);
    if (!typing) for (const [axis, el, v] of [["w", S.RL.w, w], ["h", S.RL.h, h]] as [Axis, HTMLInputElement, string][]) { el.value = v; S.RL.shown[axis] = v; }
  }
  S.editing = true; paintPick(S);
}
const slValue = (S: Scene, axis: Axis) => S.draft ? S.draft[axis] : clamp(Math.round(S.cur![axis]), DP_MIN, DP_MAX);
function paintSlider(S: Scene) { S.dock.set({ slW: slValue(S, "w"), slH: slValue(S, "h") }); }
function slide(S: Scene, axis: Axis, v: number) {
  const n = clamp(Math.round(v), DP_MIN, DP_MAX);
  S.draft = { w: slValue(S, "w"), h: slValue(S, "h"), [axis]: n };
  if (S.dragging) trace(S);
  paintSlider(S); wake(S);
}
function trace(S: Scene) {
  S.movedAt = performance.now();
  clearTimeout(S.stillTimer);
  S.stillTimer = window.setTimeout(() => wake(S), STILL_MS + 1);
}
function settle(S: Scene) { clearTimeout(S.stillTimer); S.stillTimer = 0; S.movedAt = 0; }
function commit(S: Scene) {
  if (!S.draft || S.dragging || S.grip) return;
  const { w, h } = S.draft;
  if (w === Math.round(S.cur!.w) && h === Math.round(S.cur!.h) && (!S.liveSent || S.liveSent.sel === dpSel(w, h))) { dropDraft(S); return; }
  sendDraft(S);
}
export function dropDraft(S: Scene) {
  if (S.grip && S.RL.grip.hasPointerCapture(S.grip.pointer)) S.RL.grip.releasePointerCapture(S.grip.pointer);
  S.dragging = null; S.grip = null; S.liveSent = null; settle(S);
  if (!S.draft) return;
  S.draft = null; S.dragScale = null;
  if (S.cur && !S.rig.on && !S.spin.on) setFrame(S, fit(S, S.cur), performance.now(), reduced.matches ? null : springOf(P.frameDur, P.frameBounce));
  if (S.cur) { S.roll.w.snap(S.cur.w); S.roll.h.snap(S.cur.h); paintSlider(S); }
  wake(S);
}

function installGrip(S: Scene, live: () => boolean, signal: AbortSignal) {
  const el = S.RL.grip;
  el.addEventListener("pointerdown", e => {
    if (e.button !== 0 || S.grip || !live()) return;
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const w = clamp(Math.round(S.cur!.w), DP_MIN, DP_MAX), h = clamp(Math.round(S.cur!.h), DP_MIN, DP_MAX), s = S.V.s.at(performance.now());
    const zoom = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;
    S.grip = { pointer: e.pointerId, x: e.clientX, y: e.clientY, w, h, s, zoom };
    S.dragScale = s;
    S.draft = { w, h };
    paintPick(S); wake(S);
  }, { signal });
  el.addEventListener("pointermove", e => {
    const g = S.grip;
    if (!g || g.pointer !== e.pointerId) return;
    const r = room(S, S.cur!), k = g.s * g.zoom;
    const maxW = Math.max(DP_MIN, Math.min(DP_MAX, Math.floor(r.maxW / g.s))), maxH = Math.max(DP_MIN, Math.min(DP_MAX, Math.floor(r.maxH / g.s)));
    const w = clamp(Math.round(g.w + 2 * (e.clientX - g.x) / k), DP_MIN, maxW);
    const h = clamp(Math.round(g.h + 2 * (e.clientY - g.y) / k), DP_MIN, maxH);
    if (S.draft?.w === w && S.draft.h === h) return;
    S.draft = { w, h };
    trace(S);
    paintSlider(S); wake(S);
  }, { signal });
  const end = (e: PointerEvent) => {
    if (S.grip?.pointer !== e.pointerId) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    S.grip = null; settle(S);
    commit(S);
    paintPick(S); wake(S);
  };
  el.addEventListener("pointerup", end, { signal });
  el.addEventListener("pointercancel", end, { signal });
}

export function bindDock(S: Scene) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  for (const [axis, el] of [["w", S.RL.w], ["h", S.RL.h]] as [Axis, HTMLInputElement][]) {
    el.addEventListener("focus", () => { el.select(); if (S.cur!.kind !== "device") editSize(S); }, { signal });
    el.addEventListener("pointerdown", () => editSize(S), { signal });
    el.addEventListener("input", () => editSize(S, true), { signal });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); el.blur(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); el.dataset.cancel = "1"; el.blur(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault(); editSize(S);
        const d = (e.key === "ArrowUp" ? 1 : -1) * stepOf(e);
        el.value = String(clamp((parseInt(el.value, 10) || 0) + d, DP_MIN, DP_MAX));
      }
    }, { signal });
    el.addEventListener("blur", e => {
      if (el.dataset.cancel) delete el.dataset.cancel;
      else applyRuler(S, axis, el.value);
      S.RL.shown[axis] = "";
      if (e.relatedTarget === S.RL.w || e.relatedTarget === S.RL.h) return;
      S.editing = false;
      paintPick(S);
      wake(S);
    }, { signal });
  }
  installGrip(S, () => !!S.cur && !S.dock.get().locked && S.cur.kind !== "device", signal);
  const observer = new ResizeObserver(() => {
    if (signal.aborted) return;
    const w = S.RL.h.offsetWidth; if (w && w !== S.badge.w) { S.badge.w = w; relayout(S); }
  });
  observer.observe(S.RL.h, { box: "border-box" });
  return () => {
    lifetime.abort();
    observer.disconnect();
    S.editing = S.focusW = false;
    for (const input of [S.RL.w, S.RL.h]) {
      delete input.dataset.cancel;
      input.blur();
    }
    S.RL.shown = { w: "", h: "" };
  };
}

export function installDock(S: Scene): SceneDock {
  const live = () => !!S.cur && !S.dock.get().locked;
  return {
    catalog,
    view: S.dock,
    pick: (sel, byKey) => { if (S.cur) pick(S, sel, byKey); },
    orient(orientation) {
      const here = S.cur;
      if (here?.kind === "device") request(S, devSel(here, here.folded, orientation));
    },
    fold: () => { if (S.cur) toggleFold(S); },
    hinge: () => { if (S.cur) toggleHinge(S); },
    cancelRuler() { for (const el of [S.RL.w, S.RL.h]) if (document.activeElement === el) el.dataset.cancel = "1"; },
    grab(axis, v) { if (!live()) return; S.dragging = axis; slide(S, axis, v); },
    drag(axis, v) { if (S.dragging === axis) slide(S, axis, v); },
    release(axis) { if (S.dragging !== axis) return; S.dragging = null; settle(S); commit(S); },
    step(axis, v) {
      if (!live()) return;
      slide(S, axis, v);
      commit(S);
    },
    lock(on) { S.dock.set({ locked: on }); if (on) dropDraft(S); },
  };
}
