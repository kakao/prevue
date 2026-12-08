import { phrase } from "../runtime/strings";
import { createStore } from "../runtime/store";
import { BADGE_W, CAM_MAX, DOCK_START, FRAME_TOP, Tw, Val, layersOf } from "./calc";
import type { Reach, Sample } from "./predict";
import type { Axis, Body, DockView, Face, Frame, Layers, Panel, Plain, Rig, SceneHooks, SceneImage, SceneTarget, Shadow, Side, Spin, St, Tr } from "./types";

const faceOf = (el: HTMLElement): Face => ({ el, cam: q(el, ".cam"), cams: camsIn(el), old: q<HTMLImageElement>(el, ".old"), veil: q(el, ".veil"), neu: q<HTMLImageElement>(el, ".neu"), cast: q(el, ".cast"), blurs: [], dark: null });
const sideOf = (el: HTMLElement): Side => {
  const gloss = document.createElement("div"), rim = document.createElement("div"), home = document.createElement("div");
  gloss.className = "gloss"; rim.className = "rim"; home.className = "home"; el.prepend(gloss, rim); el.append(home);
  return { body: el, gloss, home, clip: maybe(el, ".clip"), ring: maybe(el, ".ring"), lit: maybe(el, ".lit"), fit: [] };
};
const panelOf = (el: HTMLElement): Panel => ({ el, front: sideOf(q(el, ".front")), back: sideOf(q(el, ".rear")), strips: [] });
const unitOf = (el: HTMLElement) => ({ el, shell: q(el, ".shell"), btns: [...el.querySelectorAll<HTMLElement>(".btn")], cams: camsIn(el), home: q(el, ".home"), outline: q(el, ".outline"), stage: q(el, ".stage"), l0: q<HTMLImageElement>(el, ".l0"), l1: q<HTMLImageElement>(el, ".l1"), veil: q(el, ".veil"), crease: q(el, ".crease"), tTop: q(el, ".t-top"), tBot: q(el, ".t-bot") });
const camsIn = (el: ParentNode) => {
  const first = el.querySelector<HTMLElement>(".cam")!, list = [first];
  while (list.length < CAM_MAX) { const c = first.cloneNode() as HTMLElement; list[list.length - 1].after(c); list.push(c); }
  return list;
};
const q = <T extends HTMLElement = HTMLElement>(root: ParentNode, s: string) => root.querySelector<T>(s)!;
const maybe = (root: ParentNode, s: string) => root.querySelector<HTMLElement>(s);
export type Unit = ReturnType<typeof unitOf>;

export function createState(root: HTMLElement, hooks: SceneHooks) {
  const $ = <T extends Element = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const ORIGINAL: Plain = { sel: "original", kind: "original", name: "@Preview", w: 411, h: 891, img: null };
  const PRESETS = [{ sel: "narrow", name: phrase("size.narrow"), w: 320, h: 640 }, { sel: "foldable", name: phrase("size.foldable"), w: 673, h: 841 }];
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
    btns: Array.from({ length: 5 }, () => { const el = document.createElement("div"); el.className = "btn"; rigSpace.append(el); return el; }),
    F: { inner: faceOf(rigLeaf.front.clip!), outer: faceOf(rigLeaf.back.clip!), base: faceOf(rigBase.front.clip!) } };
  for (const [side, f] of [[RG.leaf.front, RG.F.inner], [RG.leaf.back, RG.F.outer]] as [Side, Face][]) {
    f.blurs = Array.from({ length: 4 }, () => {
      const el = document.createElement("div"); el.className = "smear"; el.innerHTML = '<div class="unstretch"><img class="ly" alt=""></div>'; f.el.insertBefore(el, f.cam);
      return { el, inv: q(el, ".unstretch"), img: q<HTMLImageElement>(el, "img") };
    });
    f.dark = document.createElement("div"); f.dark.className = "smear"; f.el.insertBefore(f.dark, f.cam);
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
    PRESETS,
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
    grip: null as { x: number; y: number; w: number; h: number; s: number; zoom: number } | null,
    dragScale: null as number | null,
    liveSent: null as string | null,
    trail: [] as Sample[],
    reach: null as Reach | null,
    stillTimer: 0,
    slFocus: false,
    slSent: null as string | null,
    enabled: false,
    raf: 0,
    roomSize: "",
    below: 0,
  };
}

export type Scene = ReturnType<typeof createState>;
