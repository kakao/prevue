import { DEVICES, DEVICE_MENU } from "../runtime/devices";
import { phrase } from "../runtime/strings";
import { DP_MAX, DP_MIN, P, clamp, devSel, dims, itemOf, lookOf, openDims, springOf, stepOf } from "./calc";
import { fit, relayout, request, resolve, room, sendDraft, setFrame, setLook, sizeSel, wake } from "./engine";
import { STILL_MS, track } from "./predict";
import type { Reach } from "./predict";
import type { Scene } from "./state";
import type { Axis, Dev, SceneDock, St } from "./types";

const ROW_SELS = ["original", "narrow", "foldable", "custom", ...DEVICE_MENU.flatMap(g => g.ids)];
const ROW_NAMES: Record<string, string> = { original: "@Preview", narrow: "320×640", foldable: "673×841" };
export const itemName = (sel: string) => DEVICES[sel] ? DEVICES[sel].short : sel === "custom" ? phrase("size.custom") : ROW_NAMES[sel] ?? sel;

export const orientationOpen = (S: Scene) => S.dock.get().orientMenu;
export function setOrientationOpen(S: Scene, on: boolean) {
  if (on) setOpen(S, false);
  S.dock.set({ orientMenu: on });
}
export const menuOpen = (S: Scene) => S.dock.get().menu;
export function setOpen(S: Scene, on: boolean) {
  if (on) setOrientationOpen(S, false);
  S.dock.set({ menu: on });
}
export const outside = (S: Scene, e: PointerEvent) => {
  const at = e.target instanceof Element ? e.target : null;
  if (menuOpen(S) && !at?.closest("#pnFold")) setOpen(S, false);
  if (orientationOpen(S) && !at?.closest("#dcOrientation")) setOrientationOpen(S, false);
};
function paintSum(S: Scene, key: string) {
  S.dock.set({ sumTitle: `${DEVICES[key] ? DEVICES[key].name : itemName(key)} · ${dims(S.cur!)}` });
}
function pick(S: Scene, sel: string, byKey?: boolean) {
  S.focusW = false;
  dropDraft(S);
  S.slFocus = false;
  dropRuler(S);
  if (sel === "custom") {
    const w = clamp(Math.round(S.cur!.w), DP_MIN, DP_MAX), h = clamp(Math.round(S.cur!.h), DP_MIN, DP_MAX);
    if (S.cur!.kind !== "custom") request(S, `custom:${w}x${h}`);
    if (!byKey) { S.focusW = true; wake(S); }
    return;
  }
  if (DEVICES[sel]) return request(S, `${sel}:open`);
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
    if (orientFixed) setOrientationOpen(S, false);
  }
  paintPick(S);
}
export function paintPick(S: Scene) {
  const here = S.cur!, custom = S.editing || !!S.grip || (S.slFocus && here.sel === S.slSent) || here.kind === "custom", key = custom ? "custom" : itemOf(here);
  const rows: Record<string, string> = {};
  for (const sel of ROW_SELS) {
    const preset = S.PRESETS.find(x => x.sel === sel);
    rows[sel] = sel === "custom" ? (custom ? dims(here) : `${DP_MIN}–${DP_MAX}`) : sel === "original" ? dims(S.ORIGINAL)
      : preset ? dims(preset) : sel === key ? dims(here) : openDims(DEVICES[sel]);
  }
  const before = S.dock.get().rows, same = ROW_SELS.every(sel => before[sel] === rows[sel]);
  const posture = !custom && here.kind === "device";
  S.RL.el.classList.toggle("custom", custom);
  S.RL.el.classList.toggle("device", posture);
  S.dock.set({ checked: key, rows: same ? before : rows, posture, sliders: custom });
  if (!posture) setOrientationOpen(S, false);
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
  request(S, sizeSel(S, w, h));
}
function toCustom(S: Scene, typing = false) {
  if (S.editing) return;
  if (S.cur!.kind !== "custom") {
    const w = clamp(Math.round(S.cur!.w), DP_MIN, DP_MAX), h = clamp(Math.round(S.cur!.h), DP_MIN, DP_MAX);
    request(S, `custom:${w}x${h}`);
    if (!typing) for (const [axis, el, v] of [["w", S.RL.w, w], ["h", S.RL.h, h]] as [Axis, HTMLInputElement, number][]) { el.value = String(v); S.RL.shown[axis] = String(v); }
  }
  S.editing = true; paintPick(S);
}
const SLIDER_REACH: Reach = { w: [DP_MIN, DP_MAX], h: [DP_MIN, DP_MAX] };
const slValue = (S: Scene, axis: Axis) => S.draft ? S.draft[axis] : clamp(Math.round(S.cur![axis]), DP_MIN, DP_MAX);
function paintSlider(S: Scene) { S.dock.set({ slW: slValue(S, "w"), slH: slValue(S, "h") }); }
function slide(S: Scene, axis: Axis, v: number) {
  const n = clamp(Math.round(v), DP_MIN, DP_MAX);
  S.draft = { w: slValue(S, "w"), h: slValue(S, "h"), [axis]: n };
  if (S.dragging) trace(S, SLIDER_REACH);
  paintSlider(S); wake(S);
}
function trace(S: Scene, reach: Reach) {
  S.reach = reach;
  S.trail = track(S.trail, { t: performance.now(), ...S.draft! });
  clearTimeout(S.stillTimer);
  S.stillTimer = window.setTimeout(() => wake(S), STILL_MS + 1);
}
function settle(S: Scene) { clearTimeout(S.stillTimer); S.stillTimer = 0; S.trail = []; S.reach = null; }
function commit(S: Scene) {
  if (!S.draft || S.dragging || S.grip) return;
  const { w, h } = S.draft;
  if (w === Math.round(S.cur!.w) && h === Math.round(S.cur!.h) && (!S.liveSent || S.liveSent === sizeSel(S, w, h))) { dropDraft(S); return; }
  sendDraft(S);
}
export function dropDraft(S: Scene) {
  S.dragging = null; S.grip = null; S.liveSent = null; settle(S);
  if (!S.draft) return;
  S.draft = null; S.dragScale = null;
  if (S.cur && !S.rig.on && !S.spin.on) setFrame(S, fit(S, S.cur), performance.now(), springOf(P.frameDur, P.frameBounce));
  if (S.cur) { S.roll.w.snap(S.cur.w); S.roll.h.snap(S.cur.h); paintSlider(S); }
  wake(S);
}

function installGrip(S: Scene, live: () => boolean) {
  const el = S.RL.grip;
  el.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !live()) return;
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    const w = clamp(Math.round(S.cur!.w), DP_MIN, DP_MAX), h = clamp(Math.round(S.cur!.h), DP_MIN, DP_MAX), s = S.V.s.at(performance.now());
    const zoom = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1;
    S.grip = { x: e.clientX, y: e.clientY, w, h, s, zoom };
    S.dragScale = s;
    S.draft = { w, h };
    if (S.cur!.kind !== "custom" && S.hooks.inPlace?.()) { S.liveSent = `custom:${w}x${h}`; request(S, S.liveSent); }
    paintPick(S); wake(S);
  });
  el.addEventListener("pointermove", e => {
    const g = S.grip;
    if (!g) return;
    const r = room(S, S.cur!), k = g.s * g.zoom;
    const maxW = Math.max(DP_MIN, Math.min(DP_MAX, Math.floor(r.maxW / g.s))), maxH = Math.max(DP_MIN, Math.min(DP_MAX, Math.floor(r.maxH / g.s)));
    const w = clamp(Math.round(g.w + 2 * (e.clientX - g.x) / k), DP_MIN, maxW);
    const h = clamp(Math.round(g.h + 2 * (e.clientY - g.y) / k), DP_MIN, maxH);
    if (S.draft?.w === w && S.draft.h === h) return;
    S.draft = { w, h };
    trace(S, { w: [DP_MIN, maxW], h: [DP_MIN, maxH] });
    paintSlider(S); wake(S);
  });
  const end = (e: PointerEvent) => {
    if (!S.grip) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    S.grip = null; settle(S);
    commit(S);
    paintPick(S); wake(S);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

export function installDock(S: Scene): SceneDock {
  for (const [axis, el] of [["w", S.RL.w], ["h", S.RL.h]] as [Axis, HTMLInputElement][]) {
    el.addEventListener("focus", () => { el.select(); if (S.cur!.kind !== "device") toCustom(S); });
    el.addEventListener("pointerdown", () => toCustom(S));
    el.addEventListener("input", () => toCustom(S, true));
    el.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); el.blur(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); el.dataset.cancel = "1"; el.blur(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault(); toCustom(S);
        const d = (e.key === "ArrowUp" ? 1 : -1) * stepOf(e);
        el.value = String(clamp((parseInt(el.value, 10) || 0) + d, DP_MIN, DP_MAX));
      }
    });
    el.addEventListener("blur", e => {
      if (el.dataset.cancel) delete el.dataset.cancel;
      else applyRuler(S, axis, el.value);
      S.RL.shown[axis] = "";
      if (e.relatedTarget === S.RL.w || e.relatedTarget === S.RL.h) return;
      S.editing = false;
      paintPick(S);
      wake(S);
    });
  }
  installGrip(S, () => !!S.cur && !S.dock.get().locked && S.cur.kind !== "device");
  new ResizeObserver(() => { const w = S.RL.h.offsetWidth; if (w && w !== S.badge.w) { S.badge.w = w; relayout(S); } }).observe(S.RL.h, { box: "border-box" });
  const live = () => !!S.cur && !S.dock.get().locked;
  return {
    view: S.dock,
    setMenu: on => setOpen(S, on),
    setOrientMenu: on => setOrientationOpen(S, on),
    pick: (sel, byKey) => { if (S.cur) pick(S, sel, byKey); },
    orient(orientation) {
      const here = S.cur;
      if (here?.kind === "device") request(S, devSel(here, here.folded, orientation));
      setOrientationOpen(S, false);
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
    sliderFocus(on) {
      if (on) { S.slFocus = true; return; }
      S.slFocus = false;
      if (S.cur) paintPick(S);
    },
    lock(on) { S.dock.set({ locked: on }); if (on) dropDraft(S); },
  };
}
