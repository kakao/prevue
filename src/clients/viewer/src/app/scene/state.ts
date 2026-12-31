import { createStore } from "../../shared/lib/store";
import { BADGE_W, DOCK_START, FRAME_TOP, Tw, Val, layersOf } from "./calc";
import type { Axis, Body, DockView, Face, Frame, Layers, Panel, Plain, Rig, SceneHooks, SceneImage, SceneTarget, Shadow, Side, Spin, St, Tr } from "./types";

const faceOf = (el: HTMLElement): Face => ({ el, cams: camsIn(el), old: q<HTMLImageElement>(el, ".old"), veil: q(el, ".veil"), neu: q<HTMLImageElement>(el, ".neu"), cast: q(el, ".cast"), blurs: [], dark: null });
const sideOf = (body: HTMLElement): Side => ({
  body, gloss: q(body, ".gloss"), home: q(body, ".home"), clip: maybe(body, ".clip"), ring: maybe(body, ".ring"), lit: maybe(body, ".lit"), fit: [],
});
const panelOf = (el: HTMLElement): Panel => ({
  el, front: sideOf(q(el, ".front")), back: sideOf(q(el, ".rear")), strips: [...el.querySelectorAll<HTMLElement>(".strip")],
});
const unitOf = (el: HTMLElement) => ({ el, shell: q(el, ".shell"), btns: [...el.querySelectorAll<HTMLElement>(".btn")], cams: camsIn(el), home: q(el, ".home"), outline: q(el, ".outline"), stage: q(el, ".stage"), l0: q<HTMLImageElement>(el, ".l0"), l1: q<HTMLImageElement>(el, ".l1"), veil: q(el, ".veil"), crease: q(el, ".crease"), tTop: q(el, ".t-top"), tBot: q(el, ".t-bot") });
const camsIn = (el: ParentNode) => [...el.querySelectorAll<HTMLElement>(".cam")];
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, s: string) => root.querySelector<T>(s)!;
const maybe = (root: ParentNode, s: string) => root.querySelector<HTMLElement>(s);
export type Unit = ReturnType<typeof unitOf>;
export const JUMPS = [{ sel: "original", name: "@Preview" }, { sel: "360x800", name: "360×800" }, { sel: "673x841", name: "673×841" }] as const;

export function createState(root: HTMLElement, hooks: SceneHooks) {
  const $ = <T extends Element = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const ORIGINAL: Plain = { sel: "original", kind: "original", w: 411, h: 891, img: null };
  const images = new Map<string, SceneImage>();
  const clock = { t: 0 };
  const badge = { w: BADGE_W };
  const V = { w: new Val(), h: new Val(), s: new Val(), y: new Val(FRAME_TOP) };
  const O = { w: new Val(), h: new Val() };
  const outlineOp = new Tw(0);
  const creaseOp = new Tw(0);
  const rulerOp = new Tw(0);
  const shellOp = new Tw(0);
  const hingeOp = new Tw(1);
  const layer = layersOf(null);
  const unitOp = { a: new Tw(1), b: new Tw(0) };
  const look: { a: Body | null; b: Body | null; t0: number; dur: number } = { a: null, b: null, t0: 0, dur: 460 };
  const rig = { on: false } as Rig;
  const rigEl = $("rig");
  const rigSpace = q(rigEl, ".space");
  const rigBase = panelOf(q(rigEl, ".slab.base"));
  const rigLeaf = panelOf(q(rigEl, ".slab.leaf"));
  const RG = { lift: q(rigEl, ".lift"), space: rigSpace, plate: q(rigEl, ".plate"), spine: q(rigEl, ".spine"),
    crease: q(rigEl, ".crease"), tTop: q(rigEl, ".r-top"), tBot: q(rigEl, ".r-bot"), base: rigBase, leaf: rigLeaf,
    btns: [...rigSpace.querySelectorAll<HTMLElement>(":scope > .btn")],
    F: { inner: faceOf(rigLeaf.front.clip!), outer: faceOf(rigLeaf.back.clip!), base: faceOf(rigBase.front.clip!) } };
  for (const [side, f] of [[RG.leaf.front, RG.F.inner], [RG.leaf.back, RG.F.outer]] as [Side, Face][]) {
    const layers = [...f.el.querySelectorAll<HTMLElement>(".smear")];
    f.dark = layers.pop()!;
    f.blurs = layers.map(el => ({ el, inv: q(el, ".unstretch"), img: q<HTMLImageElement>(el, "img") }));
    side.fit.push(...f.blurs.map(b => b.el), f.dark);
  }
  RG.base.front.fit.push(RG.F.base.cast);
  const stretchOf = new Map<HTMLElement, { w0: number; h0: number; k: [number, number] }>();
  const spin = { on: false } as Spin;
  const UA = unitOf($("ua"));
  const UB = unitOf($("ub"));
  const roll = { w: new Tw(411), h: new Tw(891) };
  const RL = { el: $("ruler"), ext: $<SVGPathElement>("rlExt"), dim: $<SVGPathElement>("rlDim"), w: $<HTMLInputElement>("rlW"), h: $<HTMLInputElement>("rlH"), grip: $("rlGrip"), shown: { w: "", h: "" } };
  const dock = createStore<DockView>(DOCK_START);
  return {
    root,
    hooks,
    hingeLine: true,
    ORIGINAL,
    originalKnown: false,
    target: null as SceneTarget | null,
    images,
    foldEaseKey: "",
    foldEaseFn: null as ((x: number) => number) | null,
    clock,
    badge,
    cur: null as St | null,
    tr: null as Tr | null,
    queued: null as string | null,
    V,
    O,
    outlineOp,
    creaseOp,
    rulerOp,
    shellOp,
    hingeOp,
    layer,
    unitOp,
    fadeB: null as { f: Frame; st: St; layers: Layers } | null,
    look,
    rig,
    rigEl,
    RG,
    stretchOf,
    seeding: null as Set<HTMLElement> | null,
    spin,
    spinEaseKey: "",
    spinEaseFn: null as ((x: number) => number) | null,
    elevationOf: null as Shadow[] | null,
    UA,
    UB,
    roll,
    dock,
    focusW: false,
    RL,
    editing: false,
    draft: null as { w: number; h: number } | null,
    dragging: null as Axis | null,
    grip: null as { pointer: number; x: number; y: number; w: number; h: number; s: number; zoom: number } | null,
    dragScale: null as number | null,
    liveSent: null as { sel: string } | null,
    movedAt: 0,
    stillTimer: 0,
    enabled: false,
    layoutFrame: 0,
    motion: false,
    raf: 0,
    roomSize: "",
    below: 0,
  };
}

export type Scene = ReturnType<typeof createState>;

export function clearSceneImages(S: Scene) {
  S.images.clear();
  S.ORIGINAL.img = null;
  S.layer = layersOf(null);
  S.rig = { on: false } as Rig;
  S.spin = { on: false } as Spin;
  S.stretchOf.clear();
  for (const img of S.root.querySelectorAll<HTMLImageElement>("img.ly")) {
    img.removeAttribute("src");
    delete img.dataset.u;
  }
}
