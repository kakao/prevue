import { DEVICES } from "../runtime/devices";
import { reduced } from "../runtime/motion";
import { BELOW_H, FRAME_TOP, dpSel, LANE_H, LANE_W, NARROW, P, PLATE_EDGE, RIGHT_NEED, RULER_RAIL, RULER_SIDE, Val, WIDE, bezier, camBox, camsLook, clamp, cutEdgesOf, easeOut, edgeOf, endsOf, isOpen, layersOf, lerp, lined, padsOf, plateOf, rigCrease, shelled, smooth, springOf, swapAt, swapBlurAt, tallOf, turnOf, turnR } from "./calc";
import { dropDraft, paintBar } from "./dock";
import { still } from "./still";
import { draw, drawRig, drawRuler, paintShades } from "./draw";
import type { Scene } from "./state";
import type { Body, Dev, FoldDevice, Frame, Radii, SceneImage, Side, SizeTr, Spring, St } from "./types";

export function resolve(S: Scene, sel: string): St | null {
  let st: St;
  if (sel === "original") st = { ...S.ORIGINAL };
  else if (/^\d+x\d+$/.test(sel)) { const [w, h] = sel.split("x").map(Number); st = { sel, kind: "dp", w, h, img: null }; }
  else {
    const [dev, ...flags] = sel.split("-"), d = DEVICES[dev];
    if (!d || flags.some(f => f !== "folded" && f !== "land" && f !== "right")) return null;
    const folded = flags.includes("folded"), rot = flags.includes("land"), right = flags.includes("right"), s = d[folded ? "cover" : "open"];
    if (!s || (s.fixed && (rot || right))) return null;
    st = { sel, kind: "device", dev, folded, rot, right, ...turnOf(s, rot, right), name: d.name, short: d.short,
      w: rot ? s.h : s.w, h: rot ? s.w : s.h, hinge: s.hinge, img: null };
  }
  if (S.target?.sel === sel) { st.w = S.target.w; st.h = S.target.h; }
  st.img = S.images.get(sel) || S.cur?.img || S.ORIGINAL.img;
  return st;
}
const foldEase = (S: Scene) => {
  const k = `${P.foldLift},${P.foldLand}`;
  if (k !== S.foldEaseKey) { S.foldEaseKey = k; S.foldEaseFn = bezier(P.foldLift, 0, P.foldLand, 1); }
  return S.foldEaseFn!;
};
export const sceneBelow = (root: HTMLElement) => parseFloat(getComputedStyle(root).getPropertyValue("--scene-below")) || 0;
export function room(S: Scene, st?: St) {
  const W = S.root.clientWidth, k = clamp((W - NARROW) / (WIDE - NARROW), 0, 1);
  const side = Math.max(lerp(P.gap + RULER_RAIL + Math.ceil(S.badge.w / 2) + PLATE_EDGE, RULER_SIDE, k), st && shelled(st) && S.hooks.insetOn?.() ? RIGHT_NEED : 0);
  return { W, side, cx: W / 2, top: FRAME_TOP, maxW: Math.max(60, W - 2 * side), maxH: Math.max(60, S.root.clientHeight - FRAME_TOP - S.below) };
}
const belowOf = (S: Scene, st: St) => shelled(st) && S.hooks.insetOn?.() && S.hooks.insetBelow?.(st.sel) ? BELOW_H : 0;
const cutLaneOf = (S: Scene, st: St, side: number) => {
  if (!shelled(st) || !S.hooks.insetOn?.()) return { w: 0, h: 0 };
  const edges = cutEdgesOf(st);
  return { w: edges.includes("w") ? Math.max(0, LANE_W - side) : 0, h: edges.includes("h") ? LANE_H : 0 };
};
export function fit(S: Scene, st: St): Frame {
  const r = room(S, st), lane = cutLaneOf(S, st, r.side), each = (x: St, maxW: number, maxH: number) => { const [pw, ph] = padsOf(x); return Math.min(maxW / (x.w + pw), maxH / (x.h + ph), 2); };
  const both = (maxW: number, maxH: number) => Math.min(each(S.ORIGINAL, maxW, maxH), each(st, maxW, maxH));
  let maxW = r.maxW, maxH = r.maxH, up = 0, s = both(maxW, maxH);
  const freeH = (maxH - (st.h + padsOf(st)[1]) * s) / 2, below = belowOf(S, st), short = freeH < Math.max(lane.h, below);
  if (lane.w && (maxW - (st.w + padsOf(st)[0]) * s) / 2 < lane.w) maxW -= 2 * lane.w;
  if (lane.h && short) { maxH -= lane.h; up = lane.h; }
  if (below && short) maxH -= below;
  s = both(maxW, maxH);
  const h = st.h * s, ph = padsOf(st)[1] * s;
  return { s, w: st.w * s, h, cx: r.cx, y: r.top + up + ph / 2 + Math.max(0, (maxH - h - ph) / 2) };
}
export function setFrame(S: Scene, f: Frame, now = 0, sp?: Spring | null, spO = sp, delay = 0) {
  const g = P.gap;
  for (const [v, to] of [[S.V.w, f.w], [S.V.h, f.h], [S.V.s, f.s], [S.V.y, f.y]] as [Val, number][]) sp ? v.set(to, sp, now, delay) : v.snap(to);
  for (const [v, to] of [[S.O.w, f.w + 2 * g], [S.O.h, f.h + 2 * g]] as [Val, number][]) spO ? v.set(to, spO, now) : v.snap(to);
}
export function setLook(S: Scene, lk: Body, instant?: boolean) {
  const now = S.clock.t;
  S.look.a = instant || !S.look.b ? lk : lookAt(S, now); S.look.b = lk; S.look.t0 = instant ? -1e9 : now;
}
export function lookAt(S: Scene, now: number): Body {
  const A = S.look.a!, B = S.look.b;
  if (!B) return DEVICES.s26.look.open;
  const k = easeOut(clamp((now - S.look.t0) / S.look.dur, 0, 1)), m = (x: number, y: number) => lerp(x, y, k);
  return { tone: B.tone, bezel: m(A.bezel, B.bezel), ends: m(endsOf(A), endsOf(B)), home: m(Number(A.home) || 0, Number(B.home) || 0), radius: B.radius.map((r, i) => m(A.radius[i], r)) as Radii,
    cams: camsLook(A.cams, B.cams, k, m),
    btn: B.btn.map((b, i) => { const a = A.btn[i];
      return a.side === b.side ? { side: b.side, at: m(a.at, b.at), len: m(a.len, b.len) }
                               : k < .5 ? { side: a.side, at: a.at, len: a.len * (1 - 2 * k) } : { side: b.side, at: b.at, len: b.len * (2 * k - 1) }; }) };
}
export function snapTo(S: Scene, sel: string) {
  const st = resolve(S, sel)!, f = fit(S, st);
  S.cur = st; S.tr = null; S.queued = null; S.rig.on = false; S.spin.on = false; S.fadeB = null; S.UA.el.style.transform = ""; S.UA.el.style.removeProperty("--spin-s");
  setFrame(S, f);
  S.rulerOp.snap(1);
  settle(S, st.img);
  S.outlineOp.snap(lined(st) ? 1 : 0); S.shellOp.snap(shelled(st) ? 1 : 0); S.creaseOp.snap(isOpen(st) ? P.crease : 0);
  S.unitOp.a.snap(1); S.unitOp.b.snap(0);
  paintBar(S, st, true);
}
function settle(S: Scene, img: SceneImage | null) {
  const o = S.layer.old, n = S.layer.neu;
  o.r = img; o.held = false; o.grow.snap(0); o.blur.snap(0); o.veil.snap(0); o.op.snap(1);
  n.r = null; n.op.snap(0); n.blur.snap(0); S.layer.swap = null;
}
function freeze(S: Scene, now: number) {
  const n = S.layer.neu, o = S.layer.old, sw = S.layer.swap;
  const nb = sw ? swapBlurAt(swapAt(sw, now)) : n.blur.at(now), nop = sw ? smooth(0, 1, swapAt(sw, now)) : n.op.at(now);
  if (n.r && nop > .5) { o.r = n.r; o.grow.snap(0); o.blur.snap(nb); o.veil.snap(0); o.op.snap(1); }
  else if (sw) o.blur.snap(nb);
  o.held = true;
  n.r = null; n.op.snap(0); n.blur.snap(0); S.layer.swap = null;
}
function hold(S: Scene, now: number, light = false) {
  const o = S.layer.old;
  o.grow.to(1, P.holdRise, now); o.blur.to(Math.max(light ? P.holdLight : P.holdBlur, o.blur.at(now)), P.holdRise, now); o.veil.to(P.veil, P.holdRise, now);
}
function sharpen(S: Scene, now: number) {
  const o = S.layer.old;
  o.grow.to(0, 120, now); o.blur.to(0, 120, now); o.veil.to(0, 120, now);
}
const atRest = (S: Scene, now: number) => S.V.w.done(now) && S.V.h.done(now) && S.V.y.done(now) && S.V.s.done(now, .002);
const nearRest = (S: Scene, now: number) => { const f = fit(S, S.cur!); return Math.abs(S.V.w.at(now) - f.w) < 3 && Math.abs(S.V.h.at(now) - f.h) < 3 && Math.abs(S.V.y.at(now) - f.y) < 3; };
export function go(S: Scene, sel: string) {
  const now = performance.now(), to = resolve(S, sel);
  S.clock.t = now;
  if (!to || !S.cur) return;
  if (to.sel === S.cur.sel) { S.queued = null; return; }
  if (S.rig.on || S.spin.on) { S.queued = to.sel; return; }
  const from = S.cur, same = from.kind === "device" && to.kind === "device" && from.dev === to.dev;
  const folding = !reduced.matches && same && from.folded !== to.folded;
  const spinning = !reduced.matches && same && from.angle !== to.angle && from.folded === to.folded;
  if ((folding || spinning) && !atRest(S, now)) { S.queued = to.sel; return; }
  S.queued = null;

  const sameSize = !S.tr && !shelled(from) && !shelled(to) && Math.round(from.w) === Math.round(to.w) && Math.round(from.h) === Math.round(to.h);
  if (sameSize && from.img) {
    if (!S.images.has(to.sel)) S.images.set(to.sel, from.img);
    to.img = S.images.get(to.sel)!;
    S.cur = to; paintBar(S, to); wake(S);
    return;
  }
  const cached = S.images.has(to.sel);
  S.cur = to;
  paintBar(S, to);

  if (reduced.matches) startFade(S, from, to, now);
  else if (folding) startFold(S, from, to, now, cached);
  else if (spinning) startSpin(S, from, to, now, cached);
  else startSize(S, from, to, now, cached);
  if (cached && S.tr!.kind !== "size") S.tr!.arriveAt = now;
}
function startSize(S: Scene, from: St, to: St, now: number, cached: boolean) {
  if (S.tr && S.tr.kind === "fade") endFade(S, now);
  freeze(S, now);
  const f0 = { w: S.V.w.at(now), h: S.V.h.at(now) }, f = fit(S, to);
  setFrame(S, f, now, springOf(P.frameDur, P.frameBounce), springOf(P.frameDur, P.outlineBounce), P.outlineLead);
  S.outlineOp.to(shelled(to) ? 0 : lined(from) || lined(to) ? 1 : S.outlineOp.b, 140, now);
  S.shellOp.to(shelled(to) ? 1 : 0, 220, now);
  S.creaseOp.to(isOpen(to) ? P.crease : 0, 220, now);
  if (cached) sharpen(S, now); else hold(S, now, true);
  S.tr = { kind: "size", from, to, t0: now, arriveAt: Infinity, arrived: false, cached, swapped: false, deepAt: cached ? 0 : now + P.holdDeepAfter,
    grow: to.w >= from.w && to.h >= from.h, f0, f1: f };
}
function nearTarget(S: Scene, now: number) {
  const { f0, f1 } = S.tr as SizeTr, part = (v: number, a: number, b: number) => Math.abs(a - b) < 1 ? 0 : Math.abs(v - b) / Math.abs(a - b);
  return Math.max(part(S.V.w.at(now), f0.w, f1.w), part(S.V.h.at(now), f0.h, f1.h)) < P.swapNear;
}
function startSwap(S: Scene, now: number) {
  const n = S.layer.neu, t = S.tr as SizeTr;
  t.swapped = t.arrived = true;
  n.r = t.to.img; n.op.snap(0); n.blur.snap(0);
  S.layer.swap = { t0: now, dur: P.swapDur };
}
function startFade(S: Scene, from: St, to: St, now: number) {
  if (S.tr && S.tr.kind === "fade") endFade(S, now);
  if (S.rig.on) endRig(S, now);
  if (S.spin.on) endSpin(S, now);
  freeze(S, now);
  S.layer.old.grow.to(0, 120, now); S.layer.old.blur.to(0, 120, now); S.layer.old.veil.to(0, 120, now);
  for (const v of [S.V.w, S.V.h, S.V.s, S.V.y, S.O.w, S.O.h]) v.snap(v.at(now));
  S.roll.w.snap(from.w); S.roll.h.snap(from.h);
  S.layer.old.op.to(P.reducedDim, 160, now);
  S.tr = { kind: "fade", from, to, t0: now, arriveAt: Infinity, arrived: false };
}
function endFade(S: Scene, now: number) {
  const t = S.tr!;
  S.tr = null; S.fadeB = null;
  setFrame(S, fit(S, t.to));
  settle(S, t.to.img);
  S.outlineOp.snap(lined(t.to) ? 1 : 0); S.shellOp.snap(shelled(t.to) ? 1 : 0); S.creaseOp.snap(isOpen(t.to) ? P.crease : 0);
  S.unitOp.a.snap(1); S.unitOp.b.snap(0);
  S.rulerOp.to(1, 200, now);
}
function arrive(S: Scene) {
  if (!S.tr) return;
  const at = S.tr.arriveAt;
  S.tr.arrived = true;
  const cachedFold = (S.tr.kind === "fold" || S.tr.kind === "unfold") && S.rig.cached || S.tr.kind === "spin" && S.spin.cached;

  if (S.tr.kind === "spin" || cachedFold || S.tr.kind === "size" && S.tr.cached) return;
  if (S.tr.kind === "fade") {
    const f = fit(S, S.tr.to);
    S.fadeB = { f, st: S.tr.to, layers: layersOf(S.tr.to.img) };
    S.unitOp.b.snap(0); S.unitOp.b.to(1, P.reducedFade, at); S.unitOp.a.to(0, P.reducedFade, at);
    S.rulerOp.to(0, 120, at);
    return;
  }
  const n = S.layer.neu;
  if (S.tr.deepAt) {
    S.tr.deepAt = 0;
    n.r = S.tr.to.img; n.op.snap(0); n.op.to(1, P.fastReveal, at); n.blur.snap(S.layer.old.blur.at(at)); n.blur.to(0, P.fastReveal, at);
    return;
  }
  n.r = S.tr.to.img; n.op.snap(0); n.op.to(1, P.revealFade, at); n.blur.snap(Math.max(S.layer.old.blur.at(at), S.layer.old.blur.b));
  n.blur.to(S.tr.kind === "size" && !nearRest(S, at) ? P.moveBlur : 0, P.revealDur, at);
}
export function rigCamera(S: Scene, folded: boolean, scale: number) {
  const panel = S.rig.d[folded ? "cover" : "open"]!, tall = tallOf(S.rig.d);
  return S.rig.d.look[folded ? "cover" : "open"]!.cams.map(c => camBox(panel.w, panel.h, tall, c, scale, tall));
}
function startFold(S: Scene, from: Dev, to: Dev, now: number, cached: boolean) {
  const d = DEVICES[to.dev] as FoldDevice, dir = to.folded ? "fold" : "unfold", H = d.open.hinge!;
  const f0 = fit(S, from), f1 = fit(S, to);
  freeze(S, now);
  if (cached) { const o = S.layer.old; o.grow.snap(0); o.blur.snap(0); o.veil.snap(0); }
  const restBlur = S.layer.old.blur.at(now);
  const O = plateOf(d, "open"), C = plateOf(d, "cover");
  const openU = (f: Frame) => f.cx - O.w * f.s / 2 + H * f.s;
  const coverU = (f: Frame) => f.cx - C.w * f.s / 2;
  const frame = { w: to.w, h: to.h };
  const delta = ((to.angle - from.angle + 540) % 360) - 180, turn = Math.abs(delta) === 180 ? 0 : delta;
  Object.assign(S.rig, {
    on: true, turn, q: tallOf(d) ? 90 : 0, z: parseFloat(getComputedStyle(S.rigEl).getPropertyValue("--z")) || 1, t0: now, dur: P.foldDur, dir, d, restBlur, oldSpec: S.layer.old.r!, from, to, f0, f1, cached,
    s0: f0.s, s1: f1.s, sRef: Math.max(f0.s, f1.s),
    half: { u: H, v: O.h }, cover: { u: C.w, v: C.h },
    hx0: dir === "fold" ? openU(f0) : coverU(f0),
    hx1: dir === "fold" ? coverU(f1) : openU(f1),
    plan: dir === "fold"
      ? { inner: { role: "crisp", du: 0 }, base: { role: "crisp", du: H }, outer: { role: "hold", du: 0, neu: true, frame } }
      : { outer: { role: "crisp", du: 0 }, inner: { role: "hold", du: 0, neu: true, frame }, base: { role: "hold", du: H, neu: true, frame } },
  });
  S.rig.dip = rigDip(S);
  S.stretchOf.clear();
  paintShades(S);
  const openE = dir === "fold" ? 0 : 1, endOf = new Map<Side, number>([[S.RG.base.front, openE], [S.RG.leaf.front, openE], [S.RG.base.back, openE], [S.RG.leaf.back, 1 - openE]]);
  for (const [side, e] of endOf) side.gloss.style.setProperty("--turn", rigAngle(S, e) + "deg");
  const ends = [...endOf].filter(([, e]) => e === 1).map(([side]) => side);
  S.seeding = new Set(ends.flatMap(side => [side.gloss, ...side.fit]));
  drawRig(S, now + S.rig.dur * 1000);
  S.seeding = null;
  if (!cached) hold(S, now);
  S.creaseOp.snap(0);
  S.roll.w.snap(from.w); S.roll.h.snap(from.h);
  S.rulerOp.to(0, 120, now);
  S.tr = { kind: dir, from, to, t0: now, arriveAt: Infinity, arrived: false };
}
const rigAngle = (S: Scene, e: number) => S.rig.from.angle + S.rig.turn * e + S.rig.q;
export const rigEdges = (S: Scene, lk: Body): [number, number] => { const side = lk.bezel * P.shellK, end = endsOf(lk) * P.shellK; return tallOf(S.rig.d) ? [end, side] : [side, end]; };
function rigPose(S: Scene, e: number, [bu, bv]: [number, number]) {
  const th = (S.rig.dir === "fold" ? e : 1 - e) * 180;
  const baseS = lerp(S.rig.s0, S.rig.s1, e), cy = lerp(S.rig.f0.y + S.rig.f0.h / 2, S.rig.f1.y + S.rig.f1.h / 2, e);
  const angle = rigAngle(S, e), rad = th * Math.PI / 180, a = angle * Math.PI / 180, k = th / 180;
  const u = lerp(S.rig.half.u, S.rig.cover.u, k), v = lerp(S.rig.half.v, S.rig.cover.v, k);
  const hx = lerp(S.rig.hx0, S.rig.hx1, e), r = room(S), offset = (hx - r.cx) / baseS;
  const perspective = P.perspective / (P.perspective - (u + S.rig.d.plate.thickness) * Math.sin(rad) * baseS);
  const tip = -u * Math.cos(rad) * perspective;
  const baseU = lerp(S.rig.half.u, Math.min(S.rig.half.u, S.rig.cover.u), smooth(P.shrinkFrom, 180, th));
  const xs = [offset + Math.min(0, tip) - bu, offset + Math.max(baseU, tip) + bu];
  const ys = [-v * perspective / 2 - bv, v * perspective / 2 + bv];
  const corners = xs.flatMap(x => ys.map(y => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]));
  const extent = (axis: number) => Math.max(...corners.map(p => Math.abs(p[axis])));
  const need = Math.min(1, r.maxW / (2 * extent(0) * baseS), r.maxH / (2 * extent(1) * baseS));
  return { th, baseS, cy, angle, v, hx, r, need };
}
function rigDip(S: Scene) {
  const [ou, ov] = rigEdges(S, S.rig.d.look.open), [cu, cv] = rigEdges(S, S.rig.d.look.cover), bezel: [number, number] = [Math.max(ou, cu), Math.max(ov, cv)], n = 48, need: [number, number][] = [];
  for (let i = 1; i < n; i++) { const e = i / n, lack = 1 - rigPose(S, e, bezel).need; if (lack > 0) need.push([e, lack + .004]); }
  const hump = (e: number, c: number) => e <= c ? smooth(0, c, e) : 1 - smooth(c, 1, e);
  return (e: number) => need.reduce((m, [c, lack]) => Math.max(m, lack * hump(e, c)), 0);
}
export function rigAt(S: Scene, now: number) {
  const t = (now - S.rig.t0) / 1000, T = Math.max(.05, S.rig.dur);
  const e = foldEase(S)(clamp(t / T, 0, 1));
  const { th, baseS, cy, angle, v, hx, r } = rigPose(S, e, rigEdges(S, lookAt(S, now)));
  const s = baseS * (1 - S.rig.dip(e));
  return { t, th, p: e, s, hx: r.cx + (hx - r.cx) * s / baseS, cy,
    angle, top: cy - v * s / 2, settled: t >= T };
}
function endRig(S: Scene, now: number) {
  const shown = P.crease * rigCrease(rigAt(S, now).th);
  S.rig.on = false;
  if (S.rig.cached) settle(S, S.cur!.img);
  setFrame(S, fit(S, S.cur!));
  S.outlineOp.snap(lined(S.cur!) ? 1 : 0); S.shellOp.snap(shelled(S.cur!) ? 1 : 0);
  S.creaseOp.snap(isOpen(S.cur!) ? shown : 0); if (isOpen(S.cur!)) S.creaseOp.to(P.crease, 240, now);
  S.rulerOp.to(1, 200, now);
}
const spinEase = (S: Scene) => {
  const k = `${P.rotLift},${P.rotLand}`;
  if (k !== S.spinEaseKey) { S.spinEaseKey = k; S.spinEaseFn = bezier(P.rotLift, 0, P.rotLand, 1); }
  return S.spinEaseFn!;
};
function startSpin(S: Scene, from: Dev, to: Dev, now: number, cached: boolean) {
  freeze(S, now);
  if (cached) sharpen(S, now); else hold(S, now);
  const degrees = ((to.angle - from.angle + 540) % 360) - 180;
  Object.assign(S.spin, { on: true, t0: now, dur: P.rotDur, from, to, f0: fit(S, from), f1: fit(S, to), dir: degrees / 90, cached });
  S.roll.w.snap(from.w); S.roll.h.snap(from.h);
  S.rulerOp.to(0, 120, now);
  S.tr = { kind: "spin", from, to, t0: now, arriveAt: Infinity, arrived: false };
}
export function spinAt(S: Scene, now: number) {
  const t = (now - S.spin.t0) / 1000, T = Math.max(.05, S.spin.dur);
  return { p: spinEase(S)(clamp(t / T, 0, 1)), done: t >= T };
}
function endSpin(S: Scene, now: number) {
  const st = S.spin.to, cached = S.spin.cached;
  S.spin.on = false;
  S.UA.el.style.transform = "";
  S.UA.el.style.removeProperty("--spin-s");
  for (const img of [S.UA.l0, S.UA.l1]) img.style.transform = "";
  setFrame(S, fit(S, st));
  S.creaseOp.snap(isOpen(st) ? P.crease : 0);
  S.rulerOp.to(1, 200, now);
  if (cached) { settle(S, st.img); if (S.tr?.kind === "spin") S.tr = null; return; }
  if (S.tr?.kind === "spin") Object.assign(S.tr, { kind: "size", cached: false, arrived: false, arriveAt: S.tr.arrived || S.images.has(st.sel) ? now : Infinity });
}
export function tick(S: Scene) {
  const now = S.clock.t;
  if (S.tr && !S.tr.arrived && now >= S.tr.arriveAt) arrive(S);
  if (S.tr?.deepAt && now >= S.tr.deepAt) { S.tr.deepAt = 0; S.layer.old.blur.to(Math.max(P.holdBlur, S.layer.old.blur.at(now)), P.holdDeepen, now); }
  if (S.tr && S.tr.kind === "size" && S.tr.cached && !S.tr.swapped && (S.tr.grow || nearTarget(S, now) || now - S.tr.t0 > P.frameDur * 800)) startSwap(S, now);
  if (S.rig.on && rigAt(S, now).settled) endRig(S, now);
  if (S.spin.on && spinAt(S, now).done) endSpin(S, now);
  const n = S.layer.neu;
  const shown = S.layer.swap ? swapAt(S.layer.swap, now) >= 1 : n.op.done(now) && n.op.b === 1 && n.blur.done(now);
  if (!S.rig.on && n.r && shown) {
    const keep = S.layer.swap ? 0 : n.blur.b;
    settle(S, n.r);
    if (S.tr?.kind === "size" && keep) S.layer.old.blur.snap(keep);
  }
  if (S.tr?.kind === "size" && S.tr.arrived && !S.layer.neu.r && nearRest(S, now) && S.layer.old.blur.b > 0 && !(S.layer.old.grow.b > 0)) S.layer.old.blur.to(0, P.settleSharp, now);
  if (S.tr) {
    if (S.tr.kind === "fade") { if (S.tr.arrived && S.unitOp.b.done(now)) endFade(S, now); }
    else if (S.tr.kind !== "spin" && S.tr.arrived && !S.rig.on && !S.layer.neu.r && atRest(S, now) && S.O.w.done(now) && S.O.h.done(now) && S.layer.old.blur.b === 0 && S.layer.old.blur.done(now)) {
      S.tr = null;
      S.outlineOp.to(lined(S.cur!) ? 1 : 0, 220, now);

    }
  }
  if (S.queued && !S.rig.on && !S.spin.on) {
    const qs = S.queued, st = resolve(S, qs)!;
    const here = S.cur!, posing = here.kind === "device" && st.kind === "device" && here.dev === st.dev;
    if (!posing || atRest(S, now)) { S.queued = null; go(S, qs); }
  }
  if (S.draft && S.cur) {
    const st = { ...S.cur, w: S.draft.w, h: S.draft.h };
    setFrame(S, S.dragScale ? fitAt(S, st, S.dragScale) : fit(S, st)); S.roll.w.snap(S.draft.w); S.roll.h.snap(S.draft.h);
    sendLive(S);
  }
  draw(S, now);
  const transitioning = !!S.tr || !!S.queued || S.rig.on || S.spin.on;
  const liveDraft = !!S.draft && !!S.hooks.inPlace?.();
  S.root.classList.toggle("at-rest", !transitioning && !S.draft);
  S.root.classList.toggle("live-held", !transitioning && liveDraft);
  drawRuler(S, now);
  const moving = transitioning || !!S.draft || !atRest(S, now);
  const changed = S.motion !== moving;
  S.motion = moving;
  const look = lookAt(S, now), scale = S.V.s.at(now), shell = scale * S.shellOp.at(now);
  const turns = (S.cur?.rot ? 1 : 0) + (S.cur?.mirrored ? 2 : 0);
  S.hooks.layout({
    w: S.V.w.at(now), h: S.V.h.at(now), s: scale, y: S.V.y.at(now), cx: room(S).cx,
    radius: turnR(look.radius, turns).map(r => r * shell) as Radii,
    bezel: edgeOf(look) * shell,
  }, transitioning || (!!S.draft && !liveDraft));
  if (changed) S.hooks.motion?.(moving);
}
function animate(S: Scene, ts: number) {
  S.raf = 0;
  if (!S.enabled || !S.cur) return;
  S.clock.t = ts;
  tick(S);
  const tweens = [S.outlineOp, S.creaseOp, S.rulerOp, S.shellOp, S.hingeOp, S.unitOp.a, S.unitOp.b, S.layer.old.grow, S.layer.old.blur, S.layer.old.veil, S.layer.old.op, S.layer.neu.op, S.layer.neu.blur, S.roll.w, S.roll.h];
  const transitioning = S.tr && (S.tr.arrived || S.tr.arriveAt !== Infinity || S.tr.deepAt || S.layer.swap);
  if (transitioning || S.queued || S.rig.on || S.spin.on || !atRest(S, ts) || !S.O.w.done(ts) || !S.O.h.done(ts) || ts < S.look.t0 + S.look.dur || tweens.some(v => !v.done(ts))) wake(S);
}
export function wake(S: Scene) {
  if (!S.enabled || S.raf) return;
  const id = S.raf = requestAnimationFrame(ts => { if (S.raf === id) animate(S, ts); });
}
export function request(S: Scene, sel: string) { return Promise.resolve(S.hooks.request(sel)); }
function fitAt(S: Scene, st: St, s: number): Frame {
  const r = room(S, st), [, ph] = padsOf(st), h = st.h * s;
  return { s, w: st.w * s, h, cx: r.cx, y: r.top + ph * s / 2 + Math.max(0, (r.maxH - h - ph * s) / 2) };
}
export function sendDraft(S: Scene, to: { w: number; h: number } = S.draft!) {
  const sent = S.draft!, sel = dpSel(to.w, to.h);
  if (sel === S.liveSent?.sel) return;
  const attempt = S.liveSent = { sel };
  request(S, sel).then(result => {
    if (S.liveSent !== attempt || result === "superseded") return;
    const held = S.dragging || S.grip || S.draft !== sent;
    if (result === "sent") { if (!held && S.cur && Math.round(S.cur.w) === sent.w && Math.round(S.cur.h) === sent.h) dropDraft(S); return; }
    S.liveSent = null;
    if (!held) dropDraft(S);
  });
}
function sendLive(S: Scene) {
  if (S.draft && S.cur && S.cur.kind !== "device" && (S.dragging || S.grip) && S.hooks.inPlace?.() && still(S.movedAt, performance.now())) sendDraft(S);
}
export function follow(S: Scene, to: St) {
  const now = performance.now();
  S.cur = to;
  if (reduced.matches) setFrame(S, fit(S, to), now);
  else setFrame(S, fit(S, to), now, springOf(P.frameDur, P.frameBounce), springOf(P.frameDur, P.outlineBounce));
  paintBar(S, to);
  wake(S);
}
export function relayout(S: Scene, force = false) {
  S.below = sceneBelow(S.root);
  const size = `${S.root.clientWidth}:${S.root.clientHeight}:${S.badge.w}:${S.below}`;
  if (size === S.roomSize && !force) return;
  S.roomSize = size;
  if (S.cur && !S.rig.on && !S.spin.on) setFrame(S, fit(S, S.cur), performance.now(), S.tr?.kind === "size" ? springOf(P.frameDur, P.frameBounce) : null);
  wake(S);
  if (S.cur) { S.clock.t = performance.now(); tick(S); }
}
