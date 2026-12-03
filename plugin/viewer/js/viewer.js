import { i as e, n as t, r as n, t as r } from "./react.js";
import { createScene as i, handoffMs as a, i as o, n as s, r as c, t as l } from "./preparation-scene.js";
import { applyReveal as u, boardMarks as d, cancelReveal as f, cardAt as p, cardStage as m, clearTrees as h, moveCursor as g, onRelayout as _, returnCard as v, reveal as y, ringCard as b, setCursor as x, stuckHead as S, subscribeBoard as C, syncBoard as w, trees as T } from "./board.js";
import { daemonText as E, phrase as D } from "./strings.js";
import { connect as O, fetchGalleryCard as k, fetchPreviewFiles as A, fetchProjectFiles as j, get as ee, post as M, reportStreamWidth as te, viewerStream as ne } from "./api.js";
import { capsuleContent as N, dismissOnce as re, flash as P, hideOnce as F, renderError as ie, setStatus as ae, setSummary as oe, showOnce as se, subscribeCapsule as ce } from "./capsule.js";
import { MORPH_LEAD as le, frameMorph as ue, freeze as de, hold as fe, motionMs as I, motionToken as pe, radiiOf as me, reduced as he, swapImage as ge, transition as _e, transitioning as ve } from "./motion.js";
import { createStore as ye, store as L } from "./store.js";
import { DP_MAX as be, DP_MIN as xe, createResizeScene as Se, itemName as Ce, silhouette as we, slAt as Te, stepOf as Ee } from "./resize-scene.js";
import { DEVICES as R, DEVICE_MENU as De } from "./devices.js";
// src/match.ts
var z = e(), B = -1e9, Oe = /[/._\-\s]/, ke = (e) => e !== e.toLowerCase();
function Ae(e, t) {
	if (t === 0) return !0;
	let n = e[t - 1], r = e[t];
	return Oe.test(n) || ke(r) && !ke(n) || /\d/.test(r) && !/\d/.test(n);
}
function je(e, t) {
	let n = e.length, r = t.length;
	if (!n) return {
		score: 0,
		idx: []
	};
	if (n > r) return null;
	let i = e.toLowerCase(), a = t.toLowerCase();
	for (let e = 0, t = 0; e < n; t++) {
		if (t >= r) return null;
		a[t] === i[e] && e++;
	}
	let o = Array.from({ length: n }, () => new Float64Array(r).fill(B)), s = Array.from({ length: n }, () => new Int32Array(r).fill(-1));
	for (let e = 0; e < r; e++) a[e] === i[0] && (o[0][e] = 1 + (Ae(t, e) ? 8 : 0) + (e === 0 ? 4 : 0) - e * .02);
	for (let e = 1; e < n; e++) {
		let n = B, c = -1;
		for (let l = e; l < r; l++) {
			if (l >= 2 && o[e - 1][l - 2] > n && (n = o[e - 1][l - 2], c = l - 2), a[l] !== i[e]) continue;
			let r = Ae(t, l) ? 8 : 0, u = o[e - 1][l - 1] > B ? o[e - 1][l - 1] + 1 + 5 + r : B, d = n > B ? n + 1 + r - 3 : B;
			u >= d && u > B ? (o[e][l] = u, s[e][l] = l - 1) : d > B && (o[e][l] = d, s[e][l] = c);
		}
	}
	let c = B, l = -1;
	for (let e = 0; e < r; e++) o[n - 1][e] > c && (c = o[n - 1][e], l = e);
	if (l < 0) return null;
	let u = Array(n);
	for (let e = n - 1; e >= 0; e--) u[e] = l, l = s[e][l];
	return {
		score: c,
		idx: u
	};
}
var Me = (e) => e.dir ??= e.rel.slice(0, e.rel.length - e.name.length).toLowerCase(), Ne = {
	name: 30,
	fn: 15,
	path: 0
};
function Pe(e, t) {
	let n = 0, r = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Map();
	for (let a of e) {
		let e = null, o = je(a, t.name);
		o && (e = {
			s: o.score + Ne.name,
			kind: "name",
			idx: o.idx
		});
		for (let n of t.functions) {
			let t = je(a, n);
			t && (!e || t.score + Ne.fn > e.s) && (e = {
				s: t.score + Ne.fn,
				kind: "fn",
				fn: n,
				idx: t.idx
			});
		}
		if (!e && Me(t).includes(a.toLowerCase()) && (e = {
			s: 10 + Ne.path,
			kind: "path"
		}), !e) return null;
		if (n += e.s, e.kind === "name") e.idx.forEach((e) => r.add(e));
		else if (e.kind === "fn") {
			let t = i.get(e.fn) || /* @__PURE__ */ new Set();
			e.idx.forEach((e) => t.add(e)), i.set(e.fn, t);
		}
	}
	return {
		score: n,
		name: r,
		fns: i
	};
}
// src/module-name.ts
function Fe(e) {
	let t = (e || "").split(":").filter(Boolean);
	for (; t.length > 1 && (t.at(-1) === "impl" || t.at(-1) === "api");) t.pop();
	return t.join("/");
}
// src/state.ts
var V = (e) => {
	let t = (e?.tabs || []).find((e) => e.active);
	return t ? t.key : e?.board?.file ?? null;
};
function Ie(e, t) {
	if (!e || t == null) return null;
	for (let n of e.groups) for (let e of n.cards) if (e.index === t) return e;
	return null;
}
// src/gallery/layer.ts
var H = {
	open: !1,
	openedOver: null,
	files: null,
	ready: !1,
	sheet: null
}, Le = /* @__PURE__ */ new Set();
function Re(e) {
	if (!Object.keys(e).every((t) => H[t] === e[t])) {
		H = {
			...H,
			...e
		};
		for (let e of Le) e();
	}
}
var ze = (e) => (Le.add(e), () => {
	Le.delete(e);
}), Be = () => H, Ve = () => (0, z.useSyncExternalStore)(ze, Be), He = () => H, Ue = !1, We = 0, Ge = () => Ue;
function Ke(e) {
	Ue = e;
}
function U() {
	Re({
		open: !0,
		openedOver: V(L.st)
	});
}
function qe() {
	Re({
		open: !1,
		sheet: null
	});
}
function Je(e, t) {
	Re({ sheet: {
		path: e,
		closing: !1,
		byKey: t
	} });
}
function Ye() {
	let e = H.sheet;
	return !e || !Ue ? !1 : (e.closing || Re({ sheet: {
		...e,
		closing: !0
	} }), !0);
}
function Xe() {
	Re({ sheet: null });
}
var Ze = () => Ue && !!H.sheet;
async function Qe() {
	let e = ++We, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === We && Re(t);
}
function $e() {
	Ue && Qe();
}
addEventListener("visibilitychange", () => {
	Ue && document.visibilityState === "visible" && Qe();
});
function et(e, t) {
	let n = Ve();
	return t === "lost" || !e?.header.repo ? !1 : e.screen === "empty" || n.open && e.screen !== "focus" && V(e) === n.openedOver;
}
// src/components/QuickOpen.tsx
var W = t(), tt = 8, nt = 5, rt = [], it = (e) => e.map((e) => ({
	...e,
	name: e.rel.split("/").pop()
}));
function at(e) {
	if (!e || !e.fns.size) return null;
	let t = null;
	for (let [n, r] of e.fns) (!t || r.size > t[1].size) && (t = [n, r]);
	return {
		fn: t[0],
		idx: t[1],
		more: e.fns.size - 1
	};
}
function ot(e, t, n) {
	let r = t.trim().split(/\s+/).filter(Boolean);
	if (!e) return {
		sections: [],
		more: 0,
		empty: !r.length,
		loading: !0
	};
	if (!r.length) {
		let t = new Map(e.map((e) => [e.path, e])), r = e.slice(0, nt), i = new Set(r.map((e) => e.path)), a = n.map((e) => t.get(e)).filter((e) => !!e && !i.has(e.path)), o = tt - r.length, s = a.length < o ? e.slice(nt).filter((e) => !a.includes(e)).slice(0, o - a.length) : [], c = [{
			title: "quickopen.changed",
			rows: [...r, ...s].map((e) => ({
				f: e,
				fn: null
			}))
		}];
		return a.length && c.push({
			title: "quickopen.opened",
			rows: a.slice(0, o).map((e) => ({
				f: e,
				fn: null
			}))
		}), {
			sections: c,
			more: 0,
			empty: !0,
			loading: !1
		};
	}
	let i = [];
	for (let t of e) {
		let e = Pe(r, t);
		e && i.push({
			f: t,
			m: e
		});
	}
	i.sort((e, t) => t.m.score - e.m.score || t.f.mtime - e.f.mtime);
	let a = i.slice(0, tt).map((e) => ({
		...e,
		fn: at(e.m)
	}));
	return {
		sections: a.length ? [{ rows: a }] : [],
		more: Math.max(0, i.length - tt),
		empty: !1,
		loading: !1
	};
}
function st({ text: e, idx: t }) {
	if (!t?.size) return e;
	let n = [];
	return [...e].forEach((e, r) => {
		let i = t.has(r), a = n[n.length - 1];
		a && a[1] === i ? a[0] += e : n.push([e, i]);
	}), n.map(([e, t], n) => t ? /* @__PURE__ */ (0, W.jsx)("b", { children: e }, n) : e);
}
var ct = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.4",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M3 8h10M9 4l4 4-4 4" })
}), lt = -1, ut = -1, dt = !1;
addEventListener("mousemove", (e) => {
	dt = e.screenX !== lt || e.screenY !== ut, lt = e.screenX, ut = e.screenY;
}, !0);
var ft = (0, z.memo)(function({ files: e, ready: t, query: n, sel: r, recent: i = rt, fieldRef: a, onQuery: o, onSelect: l, onPick: u, onEscape: d, onLeave: f }) {
	let { phrase: p } = s(), m = (0, z.useRef)(null), h = (0, z.useRef)(null), [g, _] = (0, z.useState)(null), v = (0, z.useRef)({
		fieldRef: a,
		onQuery: o
	});
	v.current = {
		fieldRef: a,
		onQuery: o
	};
	let y = (0, z.useCallback)((e) => {
		_(e), v.current.fieldRef?.(e);
	}, []), b = (0, z.useMemo)(() => e && it(e), [e]), { sections: x, more: S, empty: C, loading: w } = (0, z.useMemo)(() => ot(b, n, i), [
		b,
		n,
		i
	]), T = (0, z.useMemo)(() => x.flatMap((e) => e.rows), [x]), E = Math.min(r, T.length - 1);
	(0, z.useLayoutEffect)(() => {
		r > E && l(E);
	}, [r, E]), (0, z.useLayoutEffect)(() => {
		if (!g) return;
		let e = () => v.current.onQuery(g.value, g.value.trim() ? 0 : -1);
		return g.addEventListener("input", e), () => g.removeEventListener("input", e);
	}, [g]), (0, z.useLayoutEffect)(() => {
		c(m.current), m.current.querySelectorAll("*").forEach(c), E >= 0 && h.current.querySelector(`.qo-row[data-i="${E}"]`)?.scrollIntoView({ block: "nearest" });
	});
	let D = (e) => {
		if (!e.nativeEvent.isComposing) {
			if (e.key === "ArrowDown" || e.key === "ArrowUp") {
				if (e.preventDefault(), !T.length) return;
				let t = e.key === "ArrowDown" ? 1 : -1;
				l(E < 0 ? t > 0 ? 0 : T.length - 1 : (E + t + T.length) % T.length);
			} else if (e.key === "Enter") {
				e.preventDefault();
				let t = T[Math.max(0, E)];
				t && u?.(t);
			} else e.key === "Escape" && (e.preventDefault(), e.currentTarget.value ? (e.currentTarget.value = "", o("", -1)) : d?.());
		}
	}, O = (e, t) => /* @__PURE__ */ (0, W.jsxs)("div", {
		className: t === E ? "qo-row sel" : "qo-row",
		role: "option",
		"aria-selected": t === E,
		"data-i": t,
		style: { "--i": t },
		"data-tip": e.f.rel,
		onMouseDown: (e) => e.preventDefault(),
		onMouseMove: () => {
			dt && E !== t && l(t);
		},
		onClick: () => u?.(e),
		children: [
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "qo-arrow",
				children: ct
			}),
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "qo-name",
				children: /* @__PURE__ */ (0, W.jsx)(st, {
					text: e.f.name,
					idx: e.m?.name
				})
			}),
			e.fn && /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "qo-fn",
				children: [
					"› ",
					/* @__PURE__ */ (0, W.jsx)(st, {
						text: e.fn.fn,
						idx: e.fn.idx
					}),
					e.fn.more ? /* @__PURE__ */ (0, W.jsx)("span", {
						className: "qo-fn-more",
						children: ` +${e.fn.more}`
					}) : null
				]
			}),
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "qo-mod",
				children: Fe(e.f.module)
			})
		]
	}, e.f.path), k = null;
	w || !t && !T.length ? k = /* @__PURE__ */ (0, W.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.loading")
	}) : T.length || (k = C ? /* @__PURE__ */ (0, W.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.none")
	}) : /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "qo-none",
		children: [p("quickopen.noMatch", { q: n.trim() }), /* @__PURE__ */ (0, W.jsx)("div", {
			className: "qo-why",
			children: p("quickopen.noMatch.why")
		})]
	}));
	let A = 0;
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "qo-col",
		ref: m,
		onMouseDown: (e) => {
			e.target !== g && e.preventDefault();
		},
		children: [
			/* @__PURE__ */ (0, W.jsxs)("label", {
				className: "qo-field",
				children: [
					/* @__PURE__ */ (0, W.jsxs)("svg", {
						viewBox: "0 0 16 16",
						fill: "none",
						stroke: "currentColor",
						strokeWidth: "1.6",
						strokeLinecap: "round",
						"aria-hidden": "true",
						children: [/* @__PURE__ */ (0, W.jsx)("circle", {
							cx: "7",
							cy: "7",
							r: "4.5"
						}), /* @__PURE__ */ (0, W.jsx)("path", { d: "m10.5 10.5 3 3" })]
					}),
					/* @__PURE__ */ (0, W.jsx)("input", {
						id: "q",
						type: "search",
						ref: y,
						placeholder: p("quickopen.placeholder"),
						autoComplete: "off",
						spellCheck: !1,
						"aria-label": p("quickopen.field"),
						"aria-controls": "qoIn",
						onKeyDown: D,
						onBlur: (e) => f?.(e.relatedTarget)
					}),
					/* @__PURE__ */ (0, W.jsx)("kbd", {
						className: "qo-esc",
						"aria-hidden": "true",
						children: "esc"
					})
				]
			}),
			/* @__PURE__ */ (0, W.jsxs)("div", {
				className: "qo-in",
				id: "qoIn",
				role: "listbox",
				"aria-label": p("quickopen.list"),
				ref: h,
				children: [
					k,
					x.map((e, t) => [e.title ? /* @__PURE__ */ (0, W.jsx)("div", {
						className: "qo-h",
						children: p(e.title)
					}, `h${t}`) : null, ...e.rows.map((e) => O(e, A++))]),
					S ? /* @__PURE__ */ (0, W.jsx)("div", {
						className: "qo-foot",
						children: p("quickopen.more", { n: S })
					}) : null
				]
			}),
			/* @__PURE__ */ (0, W.jsx)("div", {
				className: "qo-hint",
				children: /* @__PURE__ */ (0, W.jsxs)("span", {
					className: "qo-keys",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, W.jsx)("span", { children: p("quickopen.keys.move") }),
						/* @__PURE__ */ (0, W.jsx)("span", { children: p("quickopen.keys.open") }),
						/* @__PURE__ */ (0, W.jsx)("span", { children: p("quickopen.keys.close") })
					]
				})
			})
		]
	});
});
function pt({ hosts: e, children: t }) {
	let { place: n } = o(e?.sheet);
	return n(t, (e, t) => /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("div", {
		className: "qo-curtain on",
		id: "qoCurtain"
	}), /* @__PURE__ */ (0, W.jsx)("div", {
		className: "qo-sheet on",
		id: "qoSheet",
		ref: e,
		children: t
	})] }));
}
var G = {
	open: !1,
	files: null,
	ready: !1,
	query: "",
	sel: -1,
	recent: []
}, mt = /* @__PURE__ */ new Set();
function ht(e, t = !1) {
	if (!Object.keys(e).every((t) => G[t] === e[t]) && (G = {
		...G,
		...e
	}, !t)) for (let e of mt) e();
}
var gt = (e) => (mt.add(e), () => {
	mt.delete(e);
}), _t = () => G, vt = null, K = null, yt = null, bt = null, xt = 0, St = !1, Ct = !1, wt = null, Tt = 0, Et = () => "prevue.recent:" + (L.st?.header.repo || "");
function Dt() {
	try {
		return JSON.parse(localStorage.getItem(Et()) || "[]");
	} catch {
		return [];
	}
}
function Ot(e, t = !1) {
	if (!e) return;
	let n = [e, ...Dt().filter((t) => t !== e)].slice(0, 20);
	try {
		localStorage.setItem(Et(), JSON.stringify(n));
	} catch {}
	ht({ recent: n }, t);
}
async function kt() {
	let e = ++Tt, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Tt && ht(t);
}
function At(e = null) {
	if (vt) {
		if (!G.open) {
			let { sheet: t, curtain: n } = vt;
			St = !0, bt = e && e !== document.body ? e : null, yt?.setAttribute("aria-expanded", "true"), t.hidden = !1, n.hidden = !1, t.classList.remove("closing"), ht({
				open: !0,
				query: "",
				sel: -1,
				recent: Dt()
			}), requestAnimationFrame(() => {
				G.open && (n.classList.add("on"), t.classList.add("on"));
			}), kt();
		}
		K?.focus({ preventScroll: !0 }), K?.select();
	}
}
function q(e = !1, t = !1) {
	if (xt = 0, !G.open || !vt) return;
	let { sheet: n, curtain: r } = vt;
	K && (K.value = "", K.blur()), t && bt?.isConnected && bt.focus({ preventScroll: !0 }), bt = null, ht({ open: !1 }), yt?.setAttribute("aria-expanded", "false"), r.classList.remove("on"), n.classList.remove("on"), e ? (n.hidden = !0, r.hidden = !0) : (n.classList.add("closing"), setTimeout(() => {
		G.open || (n.hidden = !0, r.hidden = !0, n.classList.remove("closing"));
	}, I("--duration-short4")));
}
function jt() {
	G.open && kt();
}
function Mt() {
	let e = xt = performance.now();
	setTimeout(() => {
		xt === e && q();
	}, 1500);
}
async function Nt(e, { phrase: t, daemonText: n }) {
	let r = e.f, i = L.st, a = e.fn ? e.fn.fn : null;
	if (Ot(r.path, !0), r.path === V(i)) {
		qe(), y(r.path, a), i?.screen === "focus" && i.focus ? (Mt(), M("/viewer/exit")) : (q(), u());
		return;
	}
	y(r.path, a), Mt();
	let o = await M("/viewer/open", { file: r.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	o.ok || (xt = 0, f(), P(n(o.message) || t("open.cannot")));
}
var Pt = (e) => {
	e ? K = e : K && !K.isConnected && (K = null);
}, Ft = (e, t) => ht({
	query: e,
	sel: t
}), It = (e) => ht({ sel: e }), Lt = () => q(!1, !0), Rt = (e) => {
	G.open && vt && e && !vt.sheet.contains(e) && e !== yt && q();
}, zt = (0, z.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, z.useLayoutEffect)(() => {
		if (!n) return;
		yt = n, n.dataset.tip = t("rail.open.tip"), n.setAttribute("aria-label", t("rail.open.label"));
		let e = (e) => G.open ? q(!1, !0) : At(e.detail === 0 ? n : null);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), yt = null;
		};
	}, [n, t]), r(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("span", {
		className: "rail-open-t",
		children: t("rail.open")
	}), /* @__PURE__ */ (0, W.jsx)("kbd", { children: "⌘K" })] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("button", {
		className: "rail-open",
		id: "railOpen",
		ref: e,
		type: "button",
		"aria-haspopup": "listbox",
		"aria-expanded": "false",
		"aria-controls": "qoSheet",
		children: t
	}));
});
function Bt({ state: e, draw: t, connection: n, hosts: r }) {
	let i = s(), a = (0, z.useSyncExternalStore)(gt, _t);
	(0, z.useLayoutEffect)(() => {
		vt = r;
		let e = (e) => {
			let t = e.target;
			G.open && !r.sheet.contains(t) && !r.curtain.contains(t) && !yt?.contains(t) && q();
		}, t = () => q(!1, !0);
		return document.addEventListener("pointerdown", e, !0), r.curtain.addEventListener("click", t), () => {
			document.removeEventListener("pointerdown", e, !0), r.curtain.removeEventListener("click", t), vt = null;
		};
	}, [r]), (0, z.useLayoutEffect)(() => {
		if (!e) return;
		let t = V(e);
		t && t !== wt && (wt = t, Ot(t)), xt && e.screen !== "empty" && q(!0);
	}, [t]), (0, z.useLayoutEffect)(() => {
		n === "lost" && q(!0);
	}, [n]), (0, z.useLayoutEffect)(() => {
		St ? (r.sheet.classList.add("enter"), St = !1, Ct = !0, requestAnimationFrame(() => {
			Ct = !1;
		})) : Ct || r.sheet.classList.remove("enter");
	});
	let o = (0, z.useCallback)((e) => Nt(e, i), [i]), c = /* @__PURE__ */ (0, W.jsx)(ft, {
		files: a.files,
		ready: a.ready,
		query: a.query,
		sel: a.sel,
		recent: a.recent,
		fieldRef: Pt,
		onQuery: Ft,
		onSelect: It,
		onPick: o,
		onEscape: Lt,
		onLeave: Rt
	});
	return /* @__PURE__ */ (0, W.jsx)(pt, {
		hosts: r,
		children: c
	});
}
// src/components/fit.ts
var Vt = /[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])|./g;
function Ht(e) {
	let t = e.match(Vt) || [e], n = "";
	for (let e = t.length - 1; e > 0 && !(n && (t[e] + n).length > 12); e--) n = t[e] + n;
	return n.length >= e.length - 2 ? "" : n;
}
var Ut = null, Wt = (e, t) => (Ut ??= document.createElement("canvas").getContext("2d"), Ut.font = t, Ut.measureText(e).width), Gt = (e) => {
	let t = getComputedStyle(e);
	return `${t.fontWeight} ${t.fontSize} ${t.fontFamily}`;
};
function Kt(e, t, n) {
	if (Wt(e, n) <= t) return e;
	let r = Ht(e), i = r.match(Vt) || [], a = i.map((e, t) => i.slice(t).join(""));
	for (let [r, i] of [...a.map((e) => [e, 3]), [a[a.length - 1] || "", 1]]) for (let a = e.length - r.length - 1; a >= i; a--) {
		let i = e.slice(0, a) + "…" + r;
		if (Wt(i, n) <= t) return i;
	}
	for (let i = 1; i < r.length; i++) {
		let a = e[0] + "…" + r.slice(i);
		if (Wt(a, n) <= t) return a;
	}
	return e[0] + "…";
}
// src/components/FileRail.tsx
var qt = "prevue.sharedOnce", Jt = (e) => !(!e || e.startsWith("android")), Yt = [], Xt = matchMedia("(max-width: 640px)"), Zt = (e) => {}, Qt = () => document.body.classList.contains("rail-drawer"), $t = () => Qt() ? (Zt(!1), !0) : !1, en = [];
function tn(e) {
	let t = en.findIndex((e) => e.active), n = en[Math.max(0, Math.min(en.length - 1, t + e))];
	n && (n.active ? qe() : M("/viewer/tab", { key: n.key }));
}
function nn(e) {
	let t = en[e - 1];
	t && (t.active ? qe() : M("/viewer/tab", { key: t.key }));
}
var rn = () => en.length, an = 56;
function on(e, t, n = !1) {
	let r = [...t.querySelectorAll(".rt:not(.leaving)")];
	if (!r.length || e.hidden) return;
	let i = (e, t) => e.querySelector(t), a = Gt(i(r[0], ".rt-name")), o = Gt(i(r[0], ".rt-mod")), s = parseFloat(getComputedStyle(r[0]).columnGap) || 0, c = (t) => t.dataset.name + "|" + i(t, ".rt-mod").textContent + "|" + e.clientWidth, l = r.filter((e) => n || e.dataset.fitted !== c(e));
	if (!l.length) return;
	for (let e of l) i(e, ".rt-mod").style.maxWidth = "0px";
	let u = l.map((e) => i(e, ".rt-name").clientWidth + (i(e, ".rt-mod").textContent ? s : 0));
	l.forEach((e, t) => {
		let n = i(e, ".rt-name"), r = i(e, ".rt-mod"), l = u[t], d = l;
		if (r.textContent) {
			let t = Math.min(Math.ceil(Wt(r.textContent, o)), Math.max(l - s - Math.ceil(Wt(e.dataset.name, a)), an));
			r.style.maxWidth = t + "px", d = l - s - t;
		} else r.style.maxWidth = "";
		n.textContent = Kt(e.dataset.name, d, a), e.dataset.fitted = c(e);
	});
}
function sn({ tab: e, leaving: t, enter: n, onGone: r, observe: i }) {
	let { phrase: a } = s(), o = (0, z.useRef)(null), [l, u] = (0, z.useState)(n);
	(0, z.useLayoutEffect)(() => {
		let e = o.current;
		c(e), i(e, !0);
		let t = 0;
		return l && (t = requestAnimationFrame(() => {
			t = requestAnimationFrame(() => u(!1));
		})), () => {
			cancelAnimationFrame(t), i(e, !1);
		};
	}, []), (0, z.useLayoutEffect)(() => {
		if (!t) return;
		let n = o.current;
		if (he.matches || document.hidden) {
			r(e.key);
			return;
		}
		let i = (t) => {
			t && t.target !== n || r(e.key);
		};
		n.addEventListener("transitionend", i);
		let a = setTimeout(i, 500);
		return () => {
			n.removeEventListener("transitionend", i), clearTimeout(a);
		};
	}, [t]);
	let d = Jt(e.sourceSet), f = () => M("/viewer/close", { key: e.key });
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		ref: o,
		role: "tab",
		"data-key": e.key,
		"data-name": e.name,
		"aria-selected": e.active,
		className: [
			"rt",
			e.active && "active",
			e.stale && "stale",
			l && "entering",
			t && "leaving"
		].filter(Boolean).join(" "),
		"data-tip": d ? e.title + "\n" + a("tabs.sharedTip") : e.title,
		onClick: () => {
			e.active ? ($t(), qe()) : M("/viewer/tab", { key: e.key });
		},
		onAuxClick: (e) => {
			e.button === 1 && (e.preventDefault(), f());
		},
		children: [
			/* @__PURE__ */ (0, W.jsx)("span", { className: "rt-name" }),
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "rt-mod",
				children: ((e.dim || "") + (e.module ? " · " + e.module : "")).replace(/^\s*·\s*/, "")
			}),
			/* @__PURE__ */ (0, W.jsx)("button", {
				type: "button",
				className: "rt-x",
				tabIndex: -1,
				"aria-label": a("tabs.close"),
				onClick: (e) => {
					e.stopPropagation(), f();
				},
				children: /* @__PURE__ */ (0, W.jsx)("svg", {
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.6",
					strokeLinecap: "round",
					children: /* @__PURE__ */ (0, W.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
				})
			})
		]
	});
}
function cn({ tabs: e, screen: t, gallery: n = !1, hosts: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(r?.list), [l, u] = (0, z.useState)(null), [d, f] = (0, z.useState)(null), p = r?.rail ?? l, m = r?.empty ?? d, h = (0, z.useRef)(null), g = e ?? Yt, _ = t !== "focus", v = (0, z.useRef)(g), [y, b] = (0, z.useState)([]);
	if (v.current !== g) {
		let e = new Set(g.map((e) => e.key)), t = v.current.filter((t) => !e.has(t.key) && !y.some((e) => e.key === t.key));
		(t.length || y.some((t) => e.has(t.key))) && b([...y.filter((t) => !e.has(t.key)), ...t]), v.current = g;
	}
	let x = (e) => b((t) => t.filter((t) => t.key !== e)), S = (0, z.useRef)(!1), C = (0, z.useRef)(null), w = S.current && _ && !he.matches && !document.hidden, T = (0, z.useRef)({
		y: 0,
		stretch: null,
		sliding: !1
	}), E = (e) => {
		let t = h.current, n = T.current;
		if (!t || !a) return;
		let r = D.current ? null : a.querySelector(".rt.active:not(.leaving)");
		if (t.hidden = !r, !r) return;
		let i = r.offsetTop;
		e && !he.matches && i !== n.y ? (n.stretch?.cancel(), n.sliding = !0, (n.stretch = t.animate([{ transform: `translateY(${n.y}px)` }, { transform: `translateY(${i}px)` }], {
			duration: I("--duration-medium2"),
			easing: pe("--easing-standard")
		})).finished.then(() => {
			n.stretch = null, n.sliding = !1;
		}, () => {})) : n.stretch && !e && (n.stretch.cancel(), n.stretch = null, n.sliding = !1), n.y = i, t.style.transform = `translateY(${i}px)`;
	}, D = (0, z.useRef)(n);
	D.current = n;
	let O = (0, z.useRef)(E);
	O.current = E;
	let [k] = (0, z.useState)(() => new ResizeObserver(() => O.current(T.current.sliding))), A = (e, t) => {
		e && (t ? k.observe(e) : k.unobserve(e));
	};
	(0, z.useEffect)(() => () => k.disconnect(), [k]), (0, z.useEffect)(() => {
		if (!p || !a || !document.fonts) return;
		let e = () => on(p, a, !0);
		return document.fonts.ready.then(e), document.fonts.addEventListener("loadingdone", e), () => document.fonts.removeEventListener("loadingdone", e);
	}, [p, a]), (0, z.useEffect)(() => {
		if (!r) return;
		let { toggle: e, scrim: t, open: n, all: i } = r;
		Zt = (t) => {
			document.body.classList.toggle("rail-drawer", t), e.setAttribute("aria-expanded", String(t));
		};
		let a = () => Zt(!Qt()), o = () => Zt(!1);
		return e.addEventListener("click", a), t.addEventListener("click", o), n.addEventListener("click", o), i.addEventListener("click", o), Xt.addEventListener("change", o), () => {
			e.removeEventListener("click", a), t.removeEventListener("click", o), n.removeEventListener("click", o), i.removeEventListener("click", o), Xt.removeEventListener("change", o);
		};
	}, [r]), (0, z.useLayoutEffect)(() => {
		if (!e || !p || !a) return;
		p.hidden = !_, _ || $t(), r && document.body.classList.toggle("rail-on", _), m && (m.hidden = e.length > 0), on(p, a), en = e;
		let t = e.find((e) => e.active);
		t && Jt(t.sourceSet) ? se(qt, () => i("capsule.sharedOnce", { sourceSet: t.sourceSet })) : F(qt);
		let n = t?.key ?? null, o = S.current && _ && n !== C.current && C.current !== null;
		o && $t(), C.current = n, S.current = _, E(o);
	}, [
		e,
		t,
		n,
		p,
		a,
		m
	]);
	let j = [...g.map((e) => ({
		tab: e,
		leaving: !1
	})), ...y.map((e) => ({
		tab: e,
		leaving: !0
	}))], ee = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("div", {
		className: "rail-glider instant",
		id: "railGlider",
		ref: h,
		hidden: !0
	}), j.map(({ tab: e, leaving: t }) => /* @__PURE__ */ (0, W.jsx)(sn, {
		tab: e,
		leaving: t,
		enter: w,
		onGone: x,
		observe: A
	}, e.key))] });
	return r ? /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [c(ee, () => null), /* @__PURE__ */ (0, W.jsx)(zt, { host: r.open })] }) : /* @__PURE__ */ (0, W.jsxs)("nav", {
		className: "rail",
		id: "rail",
		ref: u,
		"aria-label": i("rail.title"),
		children: [
			/* @__PURE__ */ (0, W.jsx)("h4", {
				className: "rail-h",
				children: i("rail.title")
			}),
			c(ee, (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
				className: "rail-list",
				id: "railList",
				ref: e,
				role: "tablist",
				"aria-orientation": "vertical",
				children: t
			})),
			/* @__PURE__ */ (0, W.jsx)("p", {
				className: "rail-empty",
				id: "railEmpty",
				ref: f,
				hidden: !0,
				children: i("rail.empty")
			}),
			/* @__PURE__ */ (0, W.jsx)(zt, {})
		]
	});
}
// src/components/ProjectHeader.tsx
var ln = 8, un = (e) => [...e].reduce((e, t) => e * 31 + t.codePointAt(0) >>> 0, 7) % ln + 1, dn = () => !1, fn = () => dn();
function pn({ header: e, tabs: t, app: n, iconUrl: r = "/app-icon.png", host: i, brand: a }) {
	let { phrase: c } = s(), { element: l, place: u } = o(i), [d, f] = (0, z.useState)(!1), [p, m] = (0, z.useState)(null), h = (0, z.useRef)({
		open: !1,
		byKey: !1
	}), g = (0, z.useRef)(null), _ = (0, z.useRef)(null), v = (0, z.useRef)(null), y = e ? n?.name || e.repoLeaf : "";
	(0, z.useLayoutEffect)(() => {
		a && n?.prevue && (a.dataset.tip = `Prevue ${n.prevue}`);
	}, [a, n]), (0, z.useLayoutEffect)(() => {
		v.current?.style.setProperty("background", e ? `var(--avatar-${un(y)})` : "");
	}, [e, y]), (0, z.useLayoutEffect)(() => {
		if (!e || !i) return;
		let n = t.find((e) => e.active);
		document.title = n ? `${n.name} — ${y}` : y;
	}, [
		e,
		i,
		t,
		y
	]), (0, z.useEffect)(() => {
		dn = () => {
			if (!h.current.open) return !1;
			h.current.open = !1;
			let e = document.activeElement;
			return e && _.current?.contains(e) && (h.current.byKey ? g.current?.focus({ preventScroll: !0 }) : e.blur()), m(null), !0;
		};
		let e = (e) => {
			!_.current?.contains(e.target) && e.target !== g.current && dn();
		};
		return addEventListener("pointerdown", e), () => {
			removeEventListener("pointerdown", e), dn = () => !1;
		};
	}, []);
	let b = (e, t) => {
		navigator.clipboard.writeText(e).then(() => P(c("header.copied", {
			what: t,
			text: e
		})), () => P(e));
	}, x = (e) => {
		dn() || (h.current = {
			open: !0,
			byKey: e.detail === 0
		}, m({ left: Math.round(e.currentTarget.getBoundingClientRect().left - (l?.getBoundingClientRect().left ?? 0) - 6) }));
	}, S = e ? [
		e.module,
		e.sourceSet && /* @__PURE__ */ (0, W.jsx)("span", {
			"data-tip": c("header.sourceSet", { variant: e.variant }),
			children: e.sourceSet
		}, "ss"),
		e.variant
	].filter(Boolean).flatMap((e, t) => [" · ", /* @__PURE__ */ (0, W.jsx)(z.Fragment, { children: e }, t)]) : [];
	return u(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsx)("span", {
			className: "app-tile",
			id: "appTile",
			ref: v,
			"aria-hidden": "true",
			hidden: d,
			children: [...y][0] || ""
		}),
		/* @__PURE__ */ (0, W.jsx)("img", {
			className: "app-icon",
			id: "appIcon",
			alt: "",
			hidden: !d,
			src: n?.icon ? r : void 0,
			onLoad: () => f(!0)
		}),
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "app-t",
			children: [/* @__PURE__ */ (0, W.jsx)("div", {
				className: "app-name",
				id: "appName",
				children: y
			}), /* @__PURE__ */ (0, W.jsxs)("div", {
				className: "proj",
				id: "proj",
				children: [
					/* @__PURE__ */ (0, W.jsx)("button", {
						className: "pj",
						id: "pjDir",
						ref: g,
						type: "button",
						"aria-haspopup": "dialog",
						"aria-expanded": p ? "true" : "false",
						"aria-controls": "dirPop",
						onClick: x,
						children: e?.repoLeaf
					}),
					/* @__PURE__ */ (0, W.jsxs)("button", {
						className: "pj pj-br",
						id: "pjBr",
						type: "button",
						"data-tip": c("brand.copyBranch"),
						hidden: !e?.branch,
						onClick: () => b(e?.branch || "", c("header.copy.branch")),
						children: [/* @__PURE__ */ (0, W.jsxs)("svg", {
							viewBox: "0 0 16 16",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.5",
							strokeLinecap: "round",
							"aria-hidden": "true",
							children: [
								/* @__PURE__ */ (0, W.jsx)("circle", {
									cx: "5",
									cy: "3.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, W.jsx)("circle", {
									cx: "5",
									cy: "12.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, W.jsx)("circle", {
									cx: "11",
									cy: "5.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, W.jsx)("path", { d: "M5 5v6M11 7c0 2.5-6 2-6 4" })
							]
						}), /* @__PURE__ */ (0, W.jsx)("span", {
							id: "pjBrName",
							children: e?.branch || ""
						})]
					}),
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "pj-rest",
						id: "pjRest",
						children: S
					})
				]
			})]
		}),
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: `pop dir-pop${p ? " on" : ""}`,
			id: "dirPop",
			ref: _,
			role: "dialog",
			"aria-label": c("header.dir"),
			style: p ? { left: `${p.left}px` } : void 0,
			children: [/* @__PURE__ */ (0, W.jsx)("div", {
				className: "dir-path",
				id: "dirPath",
				children: (e?.repo || "").split(/(?<=\/)/).flatMap((e, t) => [e, /* @__PURE__ */ (0, W.jsx)("wbr", {}, t)])
			}), /* @__PURE__ */ (0, W.jsxs)("div", {
				className: "dir-act",
				children: [/* @__PURE__ */ (0, W.jsx)("button", {
					type: "button",
					id: "dirCopy",
					onClick: () => {
						b(e?.repo || "", c("header.copy.path")), dn();
					},
					children: c("header.dir.copy")
				}), /* @__PURE__ */ (0, W.jsx)("button", {
					type: "button",
					id: "dirReveal",
					hidden: n ? !n.reveal : !1,
					onClick: () => {
						M("/viewer/reveal"), dn();
					},
					children: c("header.dir.reveal")
				})]
			})]
		})
	] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "app",
		id: "app",
		ref: e,
		children: t
	}));
}
// src/preparation/PreparationScreen.ts
function mn() {
	let e = new URL(location.href).searchParams;
	if (!e.has("prepare")) return null;
	let t = Object.fromEntries(e), n = i(t), r = [...document.querySelectorAll("body > header, #rail, body > main, #staleBar")], o = !0, s = !1, c = null, l = null, u = null, d = !1, f = [], p = 0, m = !1, h = 0, g = new AbortController(), _ = /* @__PURE__ */ new Set(), v = () => new Promise((e) => {
		_.add(e), requestAnimationFrame(() => {
			_.delete(e), e();
		});
	}), y = (e) => e?.board ? JSON.stringify([
		e.board.file,
		e.board.gen,
		e.board.groups.flatMap((e) => e.cards.map((e) => [e.previewId, e.imageUrl]))
	]) : null, b = (e, t) => {
		f.push(window.setTimeout(e, t));
	};
	function x(e) {
		document.body.classList.toggle("preparing", e), r.forEach((t) => {
			t.inert = e, e ? t.setAttribute("aria-hidden", "true") : t.removeAttribute("aria-hidden");
		});
	}
	function S() {
		if (!o) return;
		o = !1, p++, g.abort(), f.forEach(clearTimeout), _.forEach((e) => e()), _.clear(), n.destroy(), x(!1), document.documentElement.classList.remove("preparation-cover"), document.removeEventListener("keydown", w, !0), document.removeEventListener("pointerdown", T, !0), document.removeEventListener("wheel", T, !0), removeEventListener("resize", O);
		let e = new URL(location.href);
		[
			"prepare",
			"started",
			"id",
			"file",
			"phase",
			"phaseStarted",
			"preparationStatus"
		].forEach((t) => e.searchParams.delete(t)), history.replaceState(null, "", e);
	}
	function C(e = !1) {
		if (!o || !s) return;
		if (e || !u) {
			S();
			return;
		}
		if (d) return;
		d = !0, f.forEach(clearTimeout), f = [], document.documentElement.classList.remove("preparation-cover"), u.stage.scrollIntoView({
			block: "center",
			behavior: "instant"
		});
		let t = I("--duration-extra-long2"), r = I("--motion-stagger"), i = getComputedStyle(document.documentElement).getPropertyValue("--motion-enter-shift").trim() || "0px";
		[...document.querySelectorAll(".card")].filter((e) => {
			let t = e.getBoundingClientRect();
			return t.bottom > 0 && t.top < innerHeight && t.right > 0 && t.left < innerWidth;
		}).forEach((e, n) => e.animate([{
			opacity: 0,
			transform: `translateY(${i})`
		}, {
			opacity: 1,
			transform: "none"
		}], {
			duration: t,
			delay: r * n,
			easing: pe("--easing-decelerate") || "ease",
			fill: "backwards"
		})), n.host.style.pointerEvents = "none", n.animate(n.host, [{ opacity: 1 }, { opacity: 0 }], {
			duration: t,
			easing: pe("--easing-standard") || "ease",
			fill: "forwards"
		}).finished.then(S, S);
	}
	function w(e) {
		s && !d && ["Enter", " "].includes(e.key) && (e.preventDefault(), e.stopImmediatePropagation(), C(!0));
	}
	function T() {
		s && !d && C(!0);
	}
	function O() {
		u && !d && n.fit(u.card.widthDp || n.image.naturalWidth, u.card.heightDp || n.image.naturalHeight);
	}
	function k(e) {
		o && !s && (m = !0, h = l?.board?.gen ?? 0, p++, c = null, n.fail(e));
	}
	async function A() {
		if (o && !s && /^http:\/\/127\.0\.0\.1:\d+\/preparation\/[a-f0-9]{32}$/.test(t.preparationStatus || "")) {
			try {
				let e = await (await fetch(t.preparationStatus, { signal: g.signal })).json();
				if (e.id !== t.id) return;
				if (e.phase === "failure") {
					k(e.errorKey ? D(e.errorKey) : e.error);
					return;
				}
				if (e.finished) return;
			} catch {
				if (!o || s) return;
			}
			b(A, 300);
		}
	}
	function j(e, t) {
		let n = (e.board?.groups.flatMap((e) => e.cards) || []).map((e) => ({
			card: e,
			stage: document.querySelector(`.card[data-i="${e.index}"] .cstage`)
		})).filter((e) => !!e.stage?.offsetWidth && (!t || !!(e.card.ok && e.card.imageUrl)));
		if (!n.length) return null;
		let r = n.map((e) => e.stage.getBoundingClientRect()), i = (Math.min(...r.map((e) => e.left)) + Math.max(...r.map((e) => e.right))) / 2, a = (Math.min(...r.map((e) => e.top)) + Math.max(...r.map((e) => e.bottom))) / 2;
		return n.reduce((e, t, n) => {
			let o = r[n], s = Math.hypot(o.x + o.width / 2 - i, o.y + o.height / 2 - a);
			return !e || s < e.distance ? {
				...t,
				distance: s
			} : e;
		}, null);
	}
	async function ee(e, r) {
		if (await v(), await v(), !o || r !== p) return;
		let i = j(e, !0);
		if (!i) {
			k(D("prep.image.missing"));
			return;
		}
		let c = new Image();
		c.src = i.card.imageUrl;
		try {
			await c.decode();
		} catch {
			o && r === p && k(D("prep.image.unreadable"));
			return;
		}
		if (!o || r !== p || y(l) !== y(e)) return;
		u = i, n.image.src = c.src, n.image.dataset.index = String(i.card.index), n.image.alt = i.card.title, n.fit(i.card.widthDp || c.naturalWidth, i.card.heightDp || c.naturalHeight);
		let d = Date.now() - Number(t.started) < 1500;
		n.host.dataset.tempo = d ? "fast" : "normal", n.reveal(d), s = !0, x(!1), b(() => {
			o && (n.host.dataset.boardArrival = "presenting", b(() => C(), d ? 800 : 2500));
		}, n.reduced.matches ? 0 : a(d));
	}
	return x(!0), document.documentElement.classList.add("preparation-cover"), document.addEventListener("keydown", w, !0), document.addEventListener("pointerdown", T, !0), document.addEventListener("wheel", T, {
		capture: !0,
		passive: !0
	}), addEventListener("resize", O), A(), {
		update(e) {
			if (!o) return;
			if (l = e, t.file && e.board && e.board.file !== t.file || m && e.board && e.board.gen !== h) {
				S();
				return;
			}
			if (m) return;
			let r = y(e);
			if (s && (r !== c || e.screen !== "board")) {
				S();
				return;
			}
			if (s) return;
			if (e.error) {
				k(E(e.error));
				return;
			}
			if (!t.file && e.header.repo && e.screen === "empty" || e.screen === "focus" && e.focus?.imageUrl && !e.busy) {
				S();
				return;
			}
			if (!e.board) return;
			n.setPhase("render");
			let i = j(e, !1);
			i?.card.widthDp && i.card.heightDp && !s && n.fit(i.card.widthDp, i.card.heightDp);
			let a = e.board.groups.flatMap((e) => e.cards);
			if (e.busy || !a.length || a.some((e) => !e.rendered || e.stale)) return;
			let u = a.find((e) => e.ok === !1);
			if (u) {
				k(E(u.failure) || D("prep.render.failed"));
				return;
			}
			if (r === c) return;
			c = r;
			let d = ++p;
			ee(e, d).catch((e) => {
				o && d === p && k(e.message);
			});
		},
		fail: k
	};
}
// src/components/ShortcutHelp.tsx
var hn = !1, gn = null, _n = null, vn = null, yn = () => hn;
function bn(e = !hn, t = !1) {
	if (!_n) return;
	let { scrim: n, sheet: r } = _n;
	if (e && !hn && (gn = t && document.activeElement !== document.body ? document.activeElement : null), hn = e, e) n.open || n.showModal(), requestAnimationFrame(() => {
		hn && (n.classList.add("on"), r.focus({ preventScroll: !0 }));
	});
	else {
		n.classList.remove("on");
		let e = gn;
		n.contains(document.activeElement) && document.activeElement.blur(), e && e.isConnected && e.focus({ preventScroll: !0 }), gn = null, setTimeout(() => {
			if (hn || !n.open) return;
			let t = document.activeElement;
			n.close(), !e && document.activeElement !== t && document.activeElement instanceof HTMLElement && document.activeElement.blur();
		}, I("--duration-medium2"));
	}
	vn?.setAttribute("aria-expanded", String(e));
}
var xn = (0, z.memo)(function({ table: e, logo: t = "prevue.svg", host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = (0, z.useRef)(null);
	return (0, z.useLayoutEffect)(() => {
		if (!(i instanceof HTMLDialogElement) || !c.current) return;
		i.setAttribute("aria-labelledby", "helpTitle"), _n = {
			scrim: i,
			sheet: c.current
		};
		let e = (e) => {
			e.target === i && bn(!1);
		}, t = (e) => {
			e.preventDefault(), bn(!1);
		};
		return i.addEventListener("click", e), i.addEventListener("cancel", t), () => {
			i.removeEventListener("click", e), i.removeEventListener("cancel", t), _n = null;
		};
	}, [i]), a(/* @__PURE__ */ (0, W.jsxs)("div", {
		className: "sheet",
		ref: c,
		tabIndex: -1,
		children: [
			/* @__PURE__ */ (0, W.jsxs)("div", {
				className: "sheet-brand",
				children: [/* @__PURE__ */ (0, W.jsx)("img", {
					src: t,
					alt: ""
				}), "Prevue"]
			}),
			/* @__PURE__ */ (0, W.jsx)("h2", {
				id: "helpTitle",
				children: r("help.title")
			}),
			/* @__PURE__ */ (0, W.jsx)("div", {
				className: "sheet-body",
				children: e.map((e) => [/* @__PURE__ */ (0, W.jsx)("h3", { children: e.group }, `h${e.group}`), /* @__PURE__ */ (0, W.jsx)("dl", { children: e.rows.map((e, t) => [/* @__PURE__ */ (0, W.jsx)("dt", { children: e.cap.map((t, n) => [n && e.combo ? /* @__PURE__ */ (0, W.jsx)("span", {
					className: "plus",
					children: "+"
				}, `p${n}`) : null, /* @__PURE__ */ (0, W.jsx)("kbd", { children: t }, `k${n}`)]) }, `t${t}`), /* @__PURE__ */ (0, W.jsx)("dd", { children: e.label }, `d${t}`)]) }, `l${e.group}`)])
			})
		]
	}), (e, t) => /* @__PURE__ */ (0, W.jsx)("dialog", {
		className: "scrim",
		id: "help",
		ref: e,
		children: t
	}));
}), Sn = (0, z.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, z.useLayoutEffect)(() => {
		if (!n) return;
		vn = n, n.dataset.tip = t("header.help.tip"), n.setAttribute("aria-label", t("header.help"));
		let e = (e) => bn(!hn, e.detail === 0);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), vn = null;
		};
	}, [n, t]), r("?", (e, t) => /* @__PURE__ */ (0, W.jsx)("button", {
		className: "icon-btn",
		id: "helpBtn",
		ref: e,
		type: "button",
		"aria-haspopup": "dialog",
		"aria-expanded": "false",
		children: t
	}));
}), Cn = (e) => (e.tabs || []).find((e) => e.active)?.key ?? null;
function wn(e, t) {
	if (!e) return { kind: "draw" };
	let n = Cn(e), r = Cn(t);
	if (n && r && n !== r) {
		let t = e.tabs.findIndex((e) => e.key === r), i = e.tabs.findIndex((e) => e.key === n), a = t < 0 ? e.tabs.length : t;
		return {
			kind: "tab",
			direction: Math.sign(a - i)
		};
	}
	return e.screen === "board" && t.screen === "focus" ? { kind: "morph-in" } : e.screen === "focus" && t.screen === "board" ? { kind: "morph-out" } : e.screen === "focus" && t.screen === "focus" && e.board && t.board && e.board.focus !== t.board.focus ? { kind: "crossfade" } : { kind: "draw" };
}
function Tn(e, t) {
	let n = wn(e, t);
	return {
		transition: n,
		clearPick: e !== null && (e.screen !== t.screen || n.kind === "tab" || n.kind === "crossfade")
	};
}
var En = (e) => e?.screen === "focus" && e.focus?.interactive ? `${Cn(e)} ${e.board?.focus ?? ""} ${e.focus.previewId}` : null;
function Dn(e, t) {
	return En(e) !== En(t);
}
function On(e, t) {
	return !e?.interactive || !t?.interactive || e.previewId !== t.previewId || JSON.stringify(e.size) === JSON.stringify(t.size) ? null : {
		id: t.previewId,
		stream: e.streamUrl,
		image: e.imageUrl
	};
}
function kn(e, t) {
	return !t || e.error || e.screen !== "focus" || e.focus?.previewId !== t.id ? !1 : e.busy || !e.focus.streamUrl || e.focus.streamUrl === t.stream && e.focus.imageUrl === t.image;
}
function An(e, t, n) {
	return n ? e.boot === t ? "ignore" : !e.busy && !(e.board?.groups || []).some((e) => e.cards.some((e) => !e.rendered)) ? "reattach-reload" : "reattach-wait" : t && e.boot !== t ? "reload" : "apply";
}
// src/workspace/wheel-queue.ts
function jn(e) {
	let t = [], n = !1;
	function r(r, i, a, o) {
		let s = Math.round(r), c = Math.round(i), l = t[t.length - 1];
		!n && l && l.x === s && l.y === c ? (l.dx += a, l.dy += o) : (n = !1, t.push({
			x: s,
			y: c,
			dx: a,
			dy: o
		}), e(() => t.shift()));
	}
	function i() {
		n = !0;
	}
	return {
		push: r,
		seal: i
	};
}
// src/workspace/input.ts
var Mn = Promise.resolve();
async function Nn(e, t, n) {
	let r = await M("/viewer/touch", {
		x: t,
		y: n,
		type: e
	});
	r.ok || P(D("input.touch.failed", { status: r.status }));
}
function Pn(e, t, n) {
	Wn.seal(), Mn = Mn.then(() => Nn(e, t, n)).catch(() => {});
}
var J = null, Fn = () => !!J;
function In(e, t) {
	zn(), J = [e, t], Pn("press", e, t);
}
function Ln(e, t) {
	J && Math.abs(e - J[0]) + Math.abs(t - J[1]) > 6 && (J = [e, t], Un(e, t));
}
function Rn(e, t) {
	J && (J = null, Pn("release", e, t));
}
function zn() {
	J && Rn(...J);
}
function Bn() {
	J = null, Vn = null;
}
var Vn = null, Hn = !1;
function Un(e, t) {
	Vn = [e, t], Hn || (Hn = !0, Wn.seal(), Mn = Mn.then(() => {
		Hn = !1;
		let e = Vn;
		return Vn = null, e ? Nn("drag", e[0], e[1]) : null;
	}).catch(() => {}));
}
var Wn = jn((e) => {
	Mn = Mn.then(() => {
		let t = e();
		return t ? M("/viewer/wheel", t) : null;
	}).catch(() => {});
});
function Gn(e, t, n, r) {
	Wn.push(e, t, n, r);
}
// src/workspace/card.ts
var Kn = (e) => ({
	id: String(e.id),
	name: e.name || `${e.fileName}:${e.lineNumber}`
});
function qn(e, t) {
	let n = new Map(e.map((e) => [e.id, e])), r = (e) => {
		for (let t = e.ups.length - 1; t >= 0; t--) if (n.has(e.ups[t])) return e.ups[t];
		return null;
	}, i = r(t), a = e.filter((e) => r(e) === i).sort((e, t) => e.id - t.id);
	return {
		ups: t.ups.filter((e) => n.has(e)).map((e) => Kn(n.get(e))),
		here: Kn(t),
		before: a.filter((e) => e.id < t.id).map(Kn),
		after: a.filter((e) => e.id > t.id).map(Kn),
		downs: e.filter((e) => r(e) === t.id).sort((e, t) => e.id - t.id).map(Kn)
	};
}
function Jn(e, t) {
	let [n, r, i, a] = e.bounds, o = t ?? 1;
	return {
		width: (i - n) * o,
		height: (a - r) * o,
		unit: t ? "dp" : "px",
		padded: !!e.mods?.some((e) => e.name === "padding")
	};
}
function Yn(e) {
	let t = new Map((e.composables || []).map((e) => [e.name, e.module])), n = /* @__PURE__ */ new Map();
	for (let t of e.files || []) for (let e of t.previews || []) for (let r of new Set(e.calls)) {
		let i = n.get(r) ?? [];
		i.push({
			file: t.path,
			rel: t.rel,
			fn: e.fn
		}), n.set(r, i);
	}
	return {
		modules: t,
		callers: n
	};
}
function Xn(e, t) {
	if (e.origin === "compose" || e.origin === "library") return e.origin;
	if (e.origin !== "project" || !t || !e.name) return null;
	let n = t.modules.get(e.name);
	return n ? { module: n } : null;
}
function Zn(e, t, n) {
	return !t || !e ? [] : (t.callers.get(e) || []).filter((e) => e.file !== n.file || e.fn !== n.fn);
}
// src/workspace/view.ts
var Qn = ye({
	pct: 100,
	real: !1,
	atFit: !0,
	menu: !1,
	disabled: !1
}), $n = ye({
	on: !1,
	failed: !1
}), er = ye({
	host: null,
	shot: null,
	card: null
}), tr = ye({ on: !1 }), nr = (e, t) => e.every((e, n) => e === t[n]);
function rr(e) {
	if (e.modifiers) return e.modifiers;
	for (let t of e.children || []) if (nr(t.bounds, e.bounds)) {
		let e = rr(t);
		if (e) return e;
	}
	return null;
}
function ir(e) {
	let t = L.projectFiles.size ? (e) => L.projectFiles.has(e.fileName) : () => !0, n = [], r = (e, i, a, o) => {
		for (let s of e) {
			let { children: e, modifiers: c, ...l } = s, [u, d, f, p] = s.bounds, m = i.concat(s.name ? [s.name] : []), h = s.name && t(s) ? a.concat([s.name]) : a, g = o;
			if (f > u && p > d && s.lineNumber > 0) {
				let e = n.length;
				n.push({
					...l,
					id: e,
					ups: o,
					mods: rr(s),
					area: (f - u) * (p - d),
					chain: m,
					uchain: h
				}), g = o.concat([e]);
			}
			r(e || [], m, h, g);
		}
	};
	return r(e, [], [], []), n;
}
var ar = (e, t) => e.area - t.area || t.chain.length - e.chain.length;
function or(e) {
	return L.projectFiles.size ? e.filter((e) => L.projectFiles.has(e.fileName)) : e;
}
function sr(e, t, n) {
	return e.find((e) => {
		let [r, i, a, o] = e.bounds;
		return t >= r && t < a && n >= i && n < o;
	});
}
var cr = (e) => +(e.dataset.fullW ?? 0) || e.naturalWidth, lr = (e) => +(e.dataset.fullH ?? 0) || e.naturalHeight;
function ur(e, t, n) {
	let r = cr(n), i = lr(n);
	return !r || !i ? 0 : Math.min(e / r, t / i);
}
function dr(e) {
	let t = e.getBoundingClientRect();
	return ur(t.width, t.height, e) || 1;
}
function fr(e, t) {
	let n = t.getBoundingClientRect(), r = dr(t) || 1;
	return [Math.round((e.clientX - n.left) / r), Math.round((e.clientY - n.top) / r)];
}
function pr(e, t, n) {
	let [r, i, a, o] = t.bounds;
	e.style.left = r * n + "px", e.style.top = i * n + "px", e.style.width = (a - r) * n + "px", e.style.height = (o - i) * n + "px";
}
function mr(e, t, n) {
	e.hidden = !1, pr(e, t, n);
}
function hr(e, t, n) {
	t ? (pr(e, t, n), e.classList.add("on")) : e.classList.remove("on");
}
function gr(e, t) {
	t.classList.remove("over"), t.classList.contains("peek") || hr(e, null, 1);
}
var _r = /* @__PURE__ */ new WeakMap();
function vr(e, t, n) {
	let r = _r.get(e);
	r && r.list === t && r.s === n || (_r.set(e, {
		list: t,
		s: n
	}), L.projectFiles.size ? e.replaceChildren(...t.map((e) => {
		let t = document.createElement("div");
		return t.className = "ol", pr(t, e, n), t;
	})) : e.replaceChildren());
}
async function yr(e, t, n) {
	let r = ++br;
	try {
		let i = await M("/viewer/point", {
			fileName: e.fileName,
			line: e.lineNumber,
			node: e.name || null,
			chain: e.chain || [],
			userChain: e.uchain || e.chain || [],
			bounds: e.bounds,
			previewId: t
		}).then((e) => e.json());
		if (r !== br) return;
		i.ref ? Sr(i.ref, n, i.file) : i.needChoice || n(E(i.message ?? null) || `${e.fileName}:${e.lineNumber}`);
	} catch (e) {
		if (r === br) {
			let t = e.message;
			n(D("point.failed", { why: t })), P(D("point.failed", { why: t }));
		}
	}
}
var br = 0, xr = (e) => navigator.clipboard ? navigator.clipboard.writeText(e) : Promise.reject(Error(D("point.noClipboard")));
function Sr(e, t, n) {
	let r = ++br, i = () => {
		r === br && t(D("point.copied", { ref: e }), e, !0, n);
	}, a = () => {
		xr(e).then(i, () => {
			r === br && t(D("point.copyBlocked", { ref: e }), e, !1, n);
		});
	};
	xr(e).then(i, () => {
		r === br && t(D("point.copyRetry", { ref: e }), e, !1, n, a);
	});
}
var Cr = (e) => {
	e && P(e);
}, wr = Cr, Tr = null, Er = null, Dr = 0;
function Or() {
	Tr = null, Er = null, Dr++;
}
function kr() {
	if (Tr) return Promise.resolve(Tr);
	let e = Dr;
	return Er ??= A().then((t) => e === Dr ? (Er = null, t.ready ? Tr = Yn(t) : null) : null, () => (e === Dr && (Er = null), null));
}
var Y = null, Ar = /* @__PURE__ */ new WeakMap();
function jr(e) {
	let t = Ar.get(e);
	return t || Ar.set(e, t = () => e.isConnected ? e.getBoundingClientRect() : null), t;
}
var Mr = () => Y?.img ?? null;
function Nr(e, t) {
	for (let t of document.querySelectorAll(".box.pick")) t !== e.pick && (t.hidden = !0);
	Y && Y.hover !== e.hover && hr(Y.hover, null, 1), mr(e.pick, t, e.scale()), e.pick.style.animation = "none", e.pick.offsetWidth, e.pick.style.animation = "", Y = {
		...e,
		hit: t,
		shot: jr(e.img)
	};
	let n = Pr(t);
	wr = n, yr(t, e.previewId, n);
}
function Pr(e) {
	let t = Y, n = L.projectFiles.size ? qn(t.list, e) : null, r = {
		msg: null,
		ref: `${e.fileName}:${e.lineNumber}`
	}, i = () => ({
		node: e,
		say: r,
		box: Jn(e, t.dpPerPx),
		tree: n,
		modifiers: e.mods,
		previews: Zn(e.name, Tr, t.seen),
		origin: Xn(e, Tr)
	}), a = () => {
		Y?.hit === e && er.set({
			host: t.host,
			shot: t.shot,
			card: i()
		});
	};
	return a(), Tr || kr().then((e) => {
		e && a();
	}), (e, t, n, i, o) => {
		r = {
			msg: e,
			ref: t,
			copied: n,
			file: i,
			again: o
		}, a();
	};
}
function Fr(e) {
	let t = Y?.list.find((t) => String(t.id) === e.id);
	Y && t && Nr(Y, t);
}
function Ir(e) {
	if (!Y) return;
	let t = e ? Y.list.find((t) => String(t.id) === e.id) ?? null : null;
	hr(Y.hover, t, Y.scale()), t && vr(Y.marks, Y.list, Y.scale()), Y.marks.classList.toggle("peek", !!t);
}
async function Lr(e) {
	X();
	let t = L.st;
	if (y(e.file, e.fn), e.file === V(t)) {
		t?.screen === "focus" && t.focus ? M("/viewer/exit") : u();
		return;
	}
	let n = await M("/viewer/open", {
		file: e.file,
		fn: e.fn
	}).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: D("open.failed", { why: e.message })
	}));
	n.ok || (f(), P(E(n.message ?? null) || D("open.cannot")));
}
function X() {
	for (let e of document.querySelectorAll(".box.pick")) e.hidden = !0;
	Y && (hr(Y.hover, null, 1), Y.marks.classList.remove("peek")), Y = null, er.set({
		host: null,
		shot: null,
		card: null
	}), wr = Cr, br++;
}
function Rr() {
	return Y ? (X(), !0) : !1;
}
function zr() {
	addEventListener("pointerdown", (e) => {
		if (!Y || e.button !== 0) return;
		let t = e.target;
		t?.closest && t.closest("main") && !t.closest(".point-card, .cstage, #stage") && X();
	}, !0);
}
async function Br(e) {
	let t = await M("/viewer/choose", { path: e }).then((e) => e.json()).catch(() => ({}));
	t.ref && Sr(t.ref, wr, t.file);
}
function Vr() {
	M("/viewer/cancel");
}
var Hr = 8, Ur = 16;
function Wr(e) {
	let t = document.documentElement, n = t.clientWidth, r = t.clientHeight, i = e.offsetWidth, a = e.offsetHeight, o = document.querySelector(".pc-float:not([data-leaving]) .pc-head"), s = o && o.getClientRects().length && getComputedStyle(o).visibility !== "hidden" ? o.getBoundingClientRect() : null, c, l, u = !1;
	s ? (c = s.left, l = s.bottom + Hr, l + a > r - Ur && s.top - Hr - a >= Ur && (l = s.top - Hr - a, u = !0)) : (c = (n - i) / 2, l = document.getElementById("bar").getBoundingClientRect().bottom + Ur), c = Math.max(Ur, Math.min(c, n - i - Ur)), l = Math.max(Ur, Math.min(l, r - a - Ur));
	let d = Math.round(c) + "px", f = Math.round(l) + "px";
	e.style.left !== d && (e.style.left = d), e.style.top !== f && (e.style.top = f), e.classList.toggle("up", u);
}
var Gr = !1;
function Kr(e) {
	if (Wr(e), Gr) return;
	Gr = !0;
	let t = () => {
		e.classList.contains("on") ? (Wr(e), requestAnimationFrame(t)) : Gr = !1;
	};
	requestAnimationFrame(t);
}
function qr(e, { stage: t, img: n, box: r, pick: i, marks: a }, o) {
	let s = null, c = !1, l = async () => {
		let t = Ie(L.st?.board, e);
		if (!t || !t.ok || !t.treeUrl) return null;
		let n = T.get(t.treeUrl);
		if (n) return s = n, s;
		try {
			s = or(ir((await ee(t.treeUrl).then((e) => e.json())).composeViewInfo || []).sort(ar)), T.set(t.treeUrl, s);
		} catch {
			s = null;
		}
		return s;
	};
	t.addEventListener("mouseenter", () => {
		s = null, c = !0, a.classList.add("over"), l().then((e) => {
			e && c && vr(a, e, dr(n));
		});
	}, { signal: o }), t.addEventListener("mouseleave", () => {
		c = !1, gr(r, a);
	}, { signal: o }), n.addEventListener("mousemove", (e) => {
		s && hr(r, sr(s, ...fr(e, n)) ?? null, dr(n));
	}, { signal: o }), n.addEventListener("load", () => {
		s = null, Y?.img === n && X();
	}, { signal: o }), o.addEventListener("abort", () => {
		Y?.img === n && X();
	}), n.addEventListener("click", async (o) => {
		x(e);
		let c = s || await l();
		if (!c) return;
		let u = sr(c, ...fr(o, n));
		if (!u) {
			Y?.img === n && X();
			return;
		}
		let d = Ie(L.st?.board, e), f = cr(n);
		Nr({
			list: c,
			img: n,
			hover: r,
			pick: i,
			marks: a,
			host: document.getElementById("boardView"),
			scale: () => dr(n),
			previewId: d.previewId,
			dpPerPx: d.widthDp && f ? d.widthDp / f : null,
			seen: {
				file: L.st?.board?.file ?? null,
				fn: t.closest(".card")?.dataset.fn ?? null
			}
		}, u);
	}, { signal: o });
}
// src/workspace/insets.ts
var Jr = [
	"statusBars",
	"navigationBars",
	"captionBar",
	"displayCutout",
	"systemOverlays"
], Yr = [
	"top",
	"right",
	"bottom",
	"left"
];
function Xr(e, t) {
	let n = t === "top" || t === "bottom";
	return e === "displayCutout" ? n ? "left" : "top" : n ? "right" : "bottom";
}
var Zr = (e) => !!e && Jr.some((t) => Yr.some((n) => Xr(t, n) === "bottom" && e.values[t][n] > 0));
// src/workspace/resize-request.ts
function Qr(e) {
	let { sel: t } = e;
	if (e.kind === "size") return { size: t.startsWith("custom:") ? t.slice(7) : t };
	let [n, r] = t.split(":"), i = e.kind === "device-right" ? "landscape-right" : e.dimensions.w > e.dimensions.h ? "landscape-left" : "portrait";
	return {
		device: n,
		folded: r === "cover",
		orientation: i
	};
}
function $r(e) {
	let t = !1, n = null;
	async function r({ body: i, settle: a }) {
		t = !0;
		try {
			await e(i), a("sent");
		} catch {
			a("failed");
		}
		let o = n;
		n = null, t = !1, o && r(o);
	}
	return (e) => new Promise((i) => {
		t ? (n?.settle("superseded"), n = {
			body: e,
			settle: i
		}) : r({
			body: e,
			settle: i
		});
	});
}
// src/workspace/zoom.ts
function ei(e, t, n) {
	return e ? 1 / e : t && n ? 1 / (t * n) : null;
}
function ti({ z: e }, t) {
	return {
		pct: Math.round((t ? e / t : e) * 100),
		real: !!t,
		atFit: e === 1
	};
}
function ni(e, t) {
	let n = t || 1;
	return Math.min(Math.max(8, n * 4), Math.max(Math.min(1, n), e));
}
function ri({ z: e, x: t, y: n }, { stage: r, wrap: i }) {
	if (e <= 1) return {
		z: e,
		x: r.w * (1 - e) / 2,
		y: r.h * (1 - e) / 2
	};
	let a = i.w / 2 - r.x, o = i.h / 2 - r.y;
	return {
		z: e,
		x: Math.min(a, Math.max(a - r.w * e, t)),
		y: Math.min(o, Math.max(o - r.h * e, n))
	};
}
function ii(e, t, n) {
	return ri({
		...e,
		z: ni(e.z, t)
	}, n);
}
function ai(e, t, n, r, i, a) {
	let o = ni(t, i), s = r.x - e.x, c = r.y - e.y, l = (n.x - r.x) / e.z, u = (n.y - r.y) / e.z;
	return ri({
		z: o,
		x: n.x - s - l * o,
		y: n.y - c - u * o
	}, a);
}
function oi({ cx: e, w: t, y: n }) {
	return {
		x: e - t / 2,
		y: n
	};
}
function si(e, t, n) {
	if (!t || e.z === 1) return e;
	let r = oi(t), i = oi(n);
	return {
		z: e.z,
		x: e.x + (1 - e.z) * (r.x - i.x),
		y: e.y + (1 - e.z) * (r.y - i.y)
	};
}
function ci(e, t) {
	return `translate(${t ? e.x + (1 - e.z) * t.x : e.x}px, ${t ? e.y + (1 - e.z) * t.y : e.y}px) scale(${e.z})`;
}
function li({ deltaMode: e, deltaX: t, deltaY: n }, [r, i], a, o, s, c) {
	let l = e === 1 ? 16 : e === 2 ? o : 1, u = s * c || 1;
	return {
		x: Math.max(0, Math.min(a.w, r)),
		y: Math.max(0, Math.min(a.h, i)),
		dx: t * l / u,
		dy: n * l / u
	};
}
// src/workspace/resize.ts
var ui = (e) => e ? e.kind === "device" ? `${e.device}:${e.folded ? "cover" : "open"}${e.landscape ? ":rot" : ""}${e.orientation === "landscape-right" ? ":right" : ""}` : e.preset || `custom:${e.widthDp}x${e.heightDp}` : "original";
function di(e, t, n) {
	try {
		let r = document.createElement("canvas");
		r.width = 132, r.height = 132;
		let i = r.getContext("2d", { willReadFrequently: !0 });
		i.drawImage(e, t - 3, 0, 3, n, 0, 0, 4, 128), i.drawImage(e, 0, n - 3, t, 3, 4, 128, 128, 4);
		let a = /* @__PURE__ */ new Map(), o = (e) => {
			for (let t = 0; t < e.length; t += 4) {
				let n = `${e[t] >> 2},${e[t + 1] >> 2},${e[t + 2] >> 2}`, r = a.get(n) || [
					0,
					0,
					0,
					0
				];
				r[0]++, r[1] += e[t], r[2] += e[t + 1], r[3] += e[t + 2], a.set(n, r);
			}
		};
		o(i.getImageData(0, 0, 4, 128).data), o(i.getImageData(4, 128, 128, 4).data);
		let [s, c, l, u] = [...a.values()].sort((e, t) => t[0] - e[0])[0];
		return `rgb(${Math.round(c / s)},${Math.round(l / s)},${Math.round(u / s)})`;
	} catch {
		return "var(--surface-container)";
	}
}
function fi({ root: e, geometry: t, shot: n, stage: r, wrap: i, layout: a, dimensions: o, originalSize: s, getZoom: c, preparation: l, firstFrame: u }) {
	let d = null, f = !1, p = null, m = null, h = null, g = null, _ = null, v = 0, y = null, b = !1, x = !1, S = !1, C = null, w = /* @__PURE__ */ new Map(), T = /* @__PURE__ */ new Map(), E = $r(async (e) => {
		try {
			let t = await M("/viewer/resize", e);
			if (!t.ok) throw Error(`HTTP ${t.status}`);
		} catch (e) {
			throw P(D("resize.failed", { why: e.message })), e;
		}
	}), O = (e) => (T.has(e.src) || T.set(e.src, di(e, e.naturalWidth, e.naturalHeight)), T.get(e.src)), k = Se(e, {
		request: (e) => {
			if (S) return Promise.resolve(!1);
			let [t, , ...n] = e.split(":"), r;
			if (!k.devices.has(t)) r = {
				kind: "size",
				sel: e
			};
			else if (n.includes("right")) r = {
				kind: "device-right",
				sel: e
			};
			else {
				let t = k.sizeOf(e);
				if (!t) throw Error(`Invalid device selection: ${e}`);
				r = {
					kind: "device",
					sel: e,
					dimensions: t
				};
			}
			return E(Qr(r)).then((e) => e !== "failed");
		},
		insetOn: () => tr.get().on,
		insetBelow: () => Zr(m?.deviceInsets),
		layout: (t, n) => {
			if (!f) return;
			let i = d;
			d = t, a(t, i), se(), r.classList.toggle("resize-hidden", n || !b && !S), e.classList.toggle("await-live", !b);
		}
	});
	tr.subscribe(() => {
		f && k.relayout(!0);
	});
	function A(t, r = !1) {
		S = t, e.classList.toggle("preparing", t), n.setAttribute("aria-busy", String(t && !r)), $n.set({
			on: t,
			failed: r
		});
		for (let n of e.querySelectorAll("input")) n.disabled = t;
		k.dock.lock(t), l(t, r);
	}
	function j(e, t) {
		let n = m?.pxPerDp || 2.625;
		return {
			url: e.src,
			dpW: t?.widthDp || e.naturalWidth / n,
			dpH: t?.heightDp || e.naturalHeight / n,
			edge: O(e)
		};
	}
	function ee() {
		if (n.naturalWidth && m && b) try {
			let e = document.createElement("canvas");
			e.width = n.naturalWidth, e.height = n.naturalHeight, e.getContext("2d").drawImage(n, 0, 0);
			let t = o(), r = m.pxPerDp || 2.625;
			k.image(h, {
				url: e.toDataURL("image/jpeg", .92),
				dpW: m.size?.widthDp || t.w / r,
				dpH: m.size?.heightDp || t.h / r,
				edge: di(e, e.width, e.height)
			});
		} catch {}
	}
	function te(e) {
		if (!w.has(e)) {
			let t = new Image();
			t.src = e, w.set(e, t.decode().then(() => t).catch((t) => {
				throw w.delete(e), t;
			}));
		}
		return w.get(e);
	}
	function N(e) {
		let t = /* @__PURE__ */ new Set([e.imageUrl, ...(e.postures || []).map((e) => e.imageUrl)]);
		for (let e of w.keys()) t.has(e) || w.delete(e);
		let n = new Set([...t].map((e) => new URL(e, location.href).href));
		for (let e of T.keys()) n.has(e) || T.delete(e);
	}
	function re(e, t) {
		let n = t.pxPerDp || 2.625, r = {
			w: e.naturalWidth / n,
			h: e.naturalHeight / n,
			img: j(e, null)
		}, i = y?.w !== r.w || y.h !== r.h;
		return y = r, k.setOriginal(y.w, y.h, y.img), i;
	}
	function F(e, t, n, r) {
		!t.size && (re(e, t) || r) && k.update(ie(t), r), k.image(n, j(e, t.size)), o(e.naturalWidth, e.naturalHeight);
	}
	function ie(e) {
		let t = e.size;
		return {
			sel: ui(t),
			w: t?.widthDp || y?.w || 411,
			h: t?.heightDp || y?.h || 891
		};
	}
	function ae(a, c) {
		if (!a?.interactive) return oe(), !1;
		let l = p !== a.previewId;
		if (l && oe(), f = !0, r.parentElement !== t && t.append(r), document.body.classList.add("resizing-ui"), i.classList.add("resize-wrap"), l || !p) {
			p = a.previewId, A(!0), n.removeAttribute("src"), n.dataset.url = "";
			let t = s(), r = o(), i = a.pxPerDp || 2.625, c = !!(t?.w && t?.h || r.w && r.h);
			y = {
				w: t?.w || r.w / i || 411,
				h: t?.h || r.h / i || 891,
				img: null
			}, e.classList.toggle("measuring", !a.size && !c), k.setOriginal(y.w, y.h, null), k.enable(!0);
		}
		let d = ui(a.size), w = !!m && d !== h;
		w && (ee(), x = !0, b = !1, r.classList.add("resize-hidden"));
		let T = m;
		m = a, h = d;
		let E = !w && !!T && Zr(T.deviceInsets) !== Zr(a.deviceInsets);
		if (T && !w && a.imageUrl !== T.imageUrl) {
			k.clearImages();
			let e = v, t = a.imageUrl;
			te(t).then((n) => {
				f && e === v && h === d && m?.imageUrl === t && F(n, a, d, !1);
			}).catch(() => {});
		}
		for (let e of a.postures || []) {
			let t = v;
			te(e.imageUrl).then((n) => {
				f && t === v && m?.postures?.some((t) => t.imageUrl === e.imageUrl) && k.image(ui(e.size), j(n, e.size));
			}).catch(() => {});
		}
		if (y && k.update(ie(a), !T), E && tr.get().on && k.relayout(!0), c) return b = !1, _ = g = null, n.onload = null, n.removeAttribute("src"), A(!0, !0), r.classList.remove("resize-hidden"), !0;
		if (S && A(!0, !!c), !c && !document.hidden && a.streamUrl && (!x || a.streamUrl !== g || a.imageUrl !== T?.imageUrl) && (a.streamUrl !== g || !b || w)) {
			let t = `${v}:${d}:${a.streamUrl}:${a.imageUrl}`;
			if (_ !== t) {
				_ = t;
				let i = v;
				te(a.imageUrl).then((o) => {
					f && !document.hidden && i === v && _ === t && h === d && (F(o, a, d, S), g = a.streamUrl, x = !1, n.onload = () => {
						if (n.onload = null, !f || document.hidden || i !== v || h !== d || g !== a.streamUrl) return;
						b = !0;
						let t = S;
						A(!1), e.classList.remove("await-live", "measuring"), r.classList.toggle("resize-hidden", k.moving()), n.dataset.still = a.imageUrl, n.src = n.dataset.url = ne(a.streamUrl), t && !u() && !he.matches && (C = n.animate([{ opacity: 0 }, { opacity: 1 }], {
							duration: I("--duration-short3"),
							easing: pe("--easing-decelerate")
						}));
					}, n.src = a.imageUrl, n.dataset.url = a.imageUrl);
				}).catch((e) => {
					i === v && (_ = null, S && A(!0, !0), P(D("resize.image.failed", { why: e.message })));
				});
			}
		}
		return N(a), !0;
	}
	function oe() {
		if (f || p) {
			v++, f = !1, p = h = g = _ = null, m = null, y = null, b = x = !1, C?.cancel(), C = null, A(!1), i.append(r), k.enable(!1), w.clear(), T.clear(), e.classList.remove("measuring"), t.style.transform = "", document.body.classList.remove("resizing-ui"), i.classList.remove("resize-wrap"), r.classList.remove("resize-hidden"), n.onload = null;
			for (let e of [
				"left",
				"top",
				"width",
				"height",
				"border-radius"
			]) r.style.removeProperty(e);
		}
	}
	function se() {
		d && (t.style.transform = ci(c(), oi(d)));
	}
	return {
		update: ae,
		disable: oe,
		dock: k.dock,
		preparing: () => S,
		suspend() {
			v++, g = _ = null, n.onload = null;
		},
		zoom(e) {
			return f ? (t.classList.toggle("zoom-anim", !!e), se(), !0) : !1;
		},
		relayout: () => {
			f && k.relayout();
		},
		closeMenu: () => k.closeMenu(),
		pxPerDp: () => f && d ? d.s : null,
		moving: () => f && (!b || k.moving())
	};
}
// src/workspace/focus.ts
function pi() {
	let e = (e) => document.getElementById(e), t = e("stage");
	return {
		focusView: e("focusView"),
		wrap: t.parentElement,
		stage: t,
		shot: e("shot"),
		box: e("box"),
		pickBox: e("pickBox"),
		marks: e("marks"),
		scene: e("resizeScene"),
		insetMarks: e("insetMarks"),
		geometry: e("resizeGeometry"),
		panel: e("panel"),
		header: [e("back"), e("wsTitle")]
	};
}
function mi({ focusView: e, wrap: t, stage: n, shot: r, box: i, pickBox: a, marks: o, scene: s, insetMarks: c, geometry: l, panel: u, header: d }) {
	let f = [], p = [], m = !1;
	function h() {
		m && (p = or(f));
	}
	function g() {
		if (e.hidden) return;
		let n = getComputedStyle(document.documentElement), r = parseInt(n.getPropertyValue("--cap-room")) || 76, i = document.body.classList.contains("resizing-ui"), a = window.innerHeight - t.getBoundingClientRect().top - (i ? 0 : r + 16), o = parseInt(n.getPropertyValue("--stage-min-h")) || 260, s = Math.max(o, Math.round(a));
		document.documentElement.style.setProperty("--view-h", s + "px");
		let c = getComputedStyle(t), l = s - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom);
		document.documentElement.style.setProperty("--stage-max-h", l + "px"), U.relayout(), t.classList.contains("resize-wrap") || x(l - 2), Pe(), T();
	}
	let _ = 0, v = 0, y = () => (r.getAttribute("src") || "").startsWith("/stream");
	function b() {
		t.classList.contains("resize-wrap") || y() || (r.getAttribute("src") || "").startsWith("data:") || r.naturalWidth && (_ = r.naturalWidth, v = r.naturalHeight, r.dataset.fullW = String(_), r.dataset.fullH = String(v));
	}
	function x(e) {
		r.style.width = _ ? Math.min(_, e * _ / v) + "px" : "";
	}
	let C = 0, w = 0;
	function T() {
		!document.hidden && y() && !e.hidden && _ && (clearTimeout(w), w = window.setTimeout(() => {
			if (U.moving()) {
				T();
				return;
			}
			let e = Math.round(r.offsetWidth * devicePixelRatio * R.z);
			e && e !== C && (C = e, te(e).catch(() => {}));
		}, 120));
	}
	let E = null, O = Promise.resolve();
	function k(e) {
		return e === E ? O : (E = e, O = A(e));
	}
	async function A(e) {
		try {
			let t = await ee(e).then((e) => {
				if (!e.ok) throw Error(D("focus.tree.http", { status: e.status }));
				return e.json();
			});
			if (e !== E) return;
			if (t.failure) {
				m = !1;
				return;
			}
			f = ir(t.composeViewInfo || []).sort(ar), p = or(f), oe(L.projectFiles.size ? "" : D("focus.noIndex", { n: f.length })), m = !0, hr(i, null, 1), a.hidden = !0, Mr() === r && X();
		} catch (e) {
			ae(D("focus.tree.failed", { why: e.message }), "error");
		}
	}
	function j(e) {
		let t = !!(e && e.interactive);
		if (t || Bn(), u.hidden = !e, e || Ve(), n.classList.toggle("live", t), Oe = e && e.pxPerDp || null, e && e.previewId === De || (U.disable(), De = e ? e.previewId : null, _ = v = 0, delete r.dataset.fullW, delete r.dataset.fullH, r.style.width = "", Me(1, 0, 0, !1)), !e) {
			N?.entering && ie(), U.disable(), r.hasAttribute("src") && (r.removeAttribute("src"), r.dataset.url = "");
			for (let e of n.querySelectorAll("img.ghost")) e.remove();
			return;
		}
		let i = L.st;
		if (n.style.cursor = t ? "pointer" : "crosshair", e.treeUrl !== E && k(e.treeUrl), U.update(e, i.error)) return;
		Me(R.z, R.x, R.y, !1);
		let a = t ? e.streamUrl ? ne(e.streamUrl) : Ie(i.board, i.board?.focus)?.imageUrl || "" : e.imageUrl;
		r.dataset.url !== a && (a.startsWith("/stream") && (C = 0), ge(r, a));
	}
	let N = null, re = (e, t) => e > 0 && t > 0 && Math.abs(e / t - 1) < .01, F = (e, t) => {
		for (let n of [
			s,
			u,
			...d
		]) n.style.setProperty("--deco-dur", t + "ms"), n.classList.toggle("deco-off", !e);
	};
	function ie() {
		if (!N) return;
		let t = N;
		N = null, clearTimeout(t.lead), clearTimeout(t.giveUp), t.m.cancel();
		for (let e of t.hidden) e.classList.remove("morph-target");
		e.classList.remove("morph-hold"), F(!0, 0);
	}
	function se(t) {
		N === t && (N = null, clearTimeout(t.lead), clearTimeout(t.giveUp), e.classList.remove("morph-hold"), F(!0, I("--duration-short4")), t.m.finish(t.same ? 150 : 0));
	}
	function ce(r) {
		if (ie(), !r || he.matches || document.hidden || e.hidden || !t.classList.contains("resize-wrap")) return;
		let i = n.getBoundingClientRect();
		if (!i.width || !i.height) return;
		let a = re(r.ratio, i.width / i.height), o = getComputedStyle(n);
		e.classList.add("morph-hold"), F(!1, 0);
		let s = ue({
			from: r.rect,
			to: () => n.getBoundingClientRect(),
			radius: [r.radius, me(o)],
			shadow: [r.shadow, o.boxShadow],
			a: r.url,
			b: a ? null : "",
			swapAt: 0,
			swapMs: 250
		}), c = N = {
			m: s,
			same: a,
			hidden: [],
			entering: !0,
			ready: !U.preparing(),
			landed: !1
		};
		c.lead = window.setTimeout(() => {
			N === c && F(!0, I("--duration-short4"));
		}, le), s.landed.then(() => requestAnimationFrame(() => {
			N === c && (c.landed = !0, !c.same || c.ready ? se(c) : c.giveUp = window.setTimeout(() => se(c), 5e3));
		}));
	}
	function pe() {
		N?.entering && se(N);
	}
	function ve() {
		let e = N;
		return !e || !e.entering || !e.same ? !1 : (e.ready = !0, e.landed && se(e), !0);
	}
	function ye(t, i, a, o = () => {}, s = () => !0) {
		ie();
		let c = () => _e(() => {
			t(), a(), o();
		}, i, {
			workspace: !0,
			image: r
		});
		if (he.matches || document.hidden || e.hidden || !n.offsetWidth) {
			c();
			return;
		}
		let l = fe();
		U.suspend(), F(!1, I("--duration-short2"));
		let u = y() && r.naturalWidth ? de(r) : null;
		Promise.all([u, new Promise((e) => setTimeout(e, I("--duration-short2")))]).then(() => {
			n.style.setProperty("--z", "1");
			let e = vi(n);
			n.style.removeProperty("--z"), l(), s() ? _e(() => {
				t(), F(!0, 0);
				let n = a(), r = n && vi(n);
				if (!n || !r || !r.rect.width || !e.url) {
					o();
					return;
				}
				let i = re(e.ratio, r.ratio);
				n.classList.add("morph-target");
				let s = r.rect, c = ue({
					from: e.rect,
					to: () => {
						if (!n.isConnected) {
							let e = a();
							e && (e.classList.add("morph-target"), l.hidden = [e], n = e);
						}
						return n.isConnected && (s = n.getBoundingClientRect()), s;
					},
					radius: [e.radius, r.radius],
					shadow: [e.shadow, r.shadow],
					a: e.url,
					b: r.url,
					swapAt: i ? 400 : 0,
					swapMs: i ? 150 : 250,
					ceiling: () => S(n)
				}), l = N = {
					m: c,
					same: i,
					hidden: [n]
				};
				c.landed.then(() => requestAnimationFrame(() => {
					if (N === l) {
						N = null;
						for (let e of l.hidden) e.classList.remove("morph-target");
						c.finish(0);
					}
				}));
			}, i, { workspace: !0 }) : (F(!0, 0), t(), i());
		});
	}
	let be = !1, xe = () => !!(history.state && history.state.prevueWs);
	function Se(e) {
		let t = !!(e && e.screen === "focus" && e.focus);
		t && !xe() ? (history.scrollRestoration = "manual", history.pushState({ prevueWs: !0 }, "")) : !t && xe() && !be && (be = !0, history.back());
	}
	addEventListener("popstate", () => {
		be ? be = !1 : L.st && L.st.screen === "focus" && L.st.focus && M("/viewer/exit");
	});
	let Ce = (e) => fr(e, r), we = () => !!(L.st && L.st.focus && L.st.focus.interactive), Te = () => {
		Mr() === r && X();
	}, Ee = (e) => !we() || e.altKey;
	n.addEventListener("mousemove", (e) => {
		let t = m && Ee(e);
		o.classList.toggle("over", t), t && vr(o, p, ke()), hr(i, t ? sr(p, ...Ce(e)) ?? null : null, ke());
	}), n.addEventListener("mouseleave", () => gr(i, o)), n.addEventListener("mousedown", (e) => {
		e.button !== 0 || U.moving() || (z || !we() && R.z > 1 && !e.altKey ? Ge(e) : we() && !e.altKey && (e.preventDefault(), Te(), In(...Ce(e))));
	}), window.addEventListener("mousemove", (e) => {
		Fn() && Ln(...Ce(e));
	}), window.addEventListener("mouseup", (e) => {
		Fn() && Rn(...Ce(e));
	}), n.addEventListener("click", async (t) => {
		if (U.moving()) return;
		if (B) {
			B = !1;
			return;
		}
		if (we() && !t.altKey || !m || !L.st || !L.st.focus) return;
		if (we()) try {
			await k((await M("/viewer/catchup").then((e) => e.json())).treeUrl || E);
		} catch (e) {
			P(D("point.sync.failed", { why: e.message }));
			return;
		}
		await O;
		let n = sr(p, ...Ce(t));
		if (!n) {
			Mr() === r && X();
			return;
		}
		let s = L.st, c = s.focus, l = s.board;
		Nr({
			list: p,
			img: r,
			hover: i,
			pick: a,
			marks: o,
			host: e,
			scale: ke,
			previewId: c.previewId,
			dpPerPx: c.pxPerDp ? 1 / c.pxPerDp : null,
			seen: {
				file: l?.file ?? null,
				fn: l?.groups.find((e) => e.cards.some((e) => e.index === l.focus))?.name ?? null
			}
		}, n);
	});
	let R = {
		z: 1,
		x: 0,
		y: 0
	}, De = null, z = !1, B = !1, Oe = null;
	function ke() {
		return ur(r.offsetWidth, r.offsetHeight, r) || 1;
	}
	function Ae() {
		let e = U.pxPerDp();
		return ei(e, !e && Oe && (_ || r.naturalWidth) ? ke() : null, Oe);
	}
	function je() {
		return {
			stage: {
				w: n.offsetWidth,
				h: n.offsetHeight,
				x: n.offsetLeft,
				y: n.offsetTop
			},
			wrap: {
				w: t.clientWidth,
				h: t.clientHeight
			}
		};
	}
	function Me(e, t, n, r) {
		U.preparing() || Ne(ii({
			z: e,
			x: t,
			y: n
		}, Ae(), je()), r);
	}
	function Ne(e, r) {
		R = e, n.classList.toggle("zoom-anim", !!r), n.style.transform = U.zoom(r) || R.z === 1 ? "" : ci(R), t.style.setProperty("--z", String(R.z)), n.classList.toggle("zoomed", R.z > 1), Pe(), T();
	}
	function Pe() {
		Qn.set(ti(R, Ae()));
	}
	function Fe(e, t, r, i) {
		if (U.preparing()) return;
		let { left: a, top: o } = n.getBoundingClientRect();
		Ne(ai(R, e, {
			x: t,
			y: r
		}, {
			x: a,
			y: o
		}, Ae(), je()), i);
	}
	function V(e) {
		let n = t.getBoundingClientRect();
		Fe(e, n.left + n.width / 2, n.top + n.height / 2, !0);
	}
	let H = (e) => V(R.z * e), Le = () => H(1.25), Re = () => H(1 / 1.25), ze = () => Me(1, 0, 0, !0), Be = !1;
	function Ve() {
		if (!Qn.get().menu) return !1;
		Qn.set({ menu: !1 });
		let e = document.getElementById("zoomMenu"), t = document.activeElement;
		return e && t && e.contains(t) && (Be ? document.getElementById("zoomPct")?.focus({ preventScroll: !0 }) : t.blur()), !0;
	}
	function He(e) {
		let t = !Qn.get().menu;
		t && (Be = e), Qn.set({ menu: t });
	}
	function Ue(e) {
		Ve(), e === "fit" ? ze() : V((Ae() || 1) * Number(e));
	}
	addEventListener("pointerdown", (e) => {
		let t = document.getElementById("zoomCtl");
		t && t.contains(e.target) || Ve();
	}), addEventListener("resize", () => {
		g(), Me(R.z, R.x, R.y, !1);
	}), r.addEventListener("load", () => {
		b(), g();
	}), t.addEventListener("wheel", (t) => {
		e.hidden || (t.ctrlKey || t.metaKey ? (t.preventDefault(), Fe(R.z * Math.exp(-t.deltaY * .01), t.clientX, t.clientY, !1)) : we() ? (t.preventDefault(), U.moving() || (Te(), We(t))) : R.z > 1 && (t.preventDefault(), Me(R.z, R.x - t.deltaX, R.y - t.deltaY, !1)));
	}, { passive: !1 });
	function We(e) {
		let n = ke(), { x: i, y: a, dx: o, dy: s } = li(e, Ce(e), {
			w: _ || r.naturalWidth,
			h: v || r.naturalHeight
		}, e.deltaMode === 2 ? t.clientHeight : 0, n, R.z);
		Gn(i, a, o, s);
	}
	function Ge(e) {
		e.preventDefault();
		let t = e.clientX, r = e.clientY, i = R.x, a = R.y;
		n.classList.add("panning");
		let o = (e) => {
			Math.abs(e.clientX - t) + Math.abs(e.clientY - r) > 3 && (B = !0), Me(R.z, i + e.clientX - t, a + e.clientY - r, !1);
		}, s = () => {
			n.classList.remove("panning"), removeEventListener("mousemove", o), removeEventListener("mouseup", s);
		};
		addEventListener("mousemove", o), addEventListener("mouseup", s);
	}
	let Ke = (e) => !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
	addEventListener("keydown", (t) => {
		let r = t.target;
		t.code !== "Space" || e.hidden || Ke(r) || r?.closest && r.closest("button, [role=button]") || (t.preventDefault(), z || (z = !0, n.classList.add("grab")));
	}), addEventListener("keyup", (e) => {
		e.code === "Space" && (z = !1, n.classList.remove("grab"));
	}), addEventListener("blur", () => {
		z = !1, n.classList.remove("grab"), zn();
	});
	let U = fi({
		root: s,
		geometry: l,
		shot: r,
		stage: n,
		wrap: t,
		getZoom: () => R,
		preparation(e, t) {
			t && pe(), Qn.set({ disabled: e }), e && Ve();
		},
		firstFrame: ve,
		originalSize() {
			let e = Ie(L.st?.board, L.st?.board?.focus);
			return e ? {
				w: e.widthDp,
				h: e.heightDp
			} : null;
		},
		dimensions(e, t) {
			return e && t && (_ = e, v = t, r.dataset.fullW = String(e), r.dataset.fullH = String(t), C = 0, T()), {
				w: _,
				h: v
			};
		},
		layout(e, t) {
			R = si(R, t, e);
			let { x: r, y: i } = oi(e);
			n.style.left = r + "px", n.style.top = i + "px", n.style.width = e.w + "px", n.style.height = e.h + "px", n.style.borderRadius = e.radius.map((e) => e + "px").join(" "), Object.assign(c.style, {
				left: n.style.left,
				top: n.style.top,
				width: n.style.width,
				height: n.style.height
			}), c.style.setProperty("--im-bezel", e.bezel + "px"), Pe(), T();
		}
	});
	return document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			if (clearTimeout(w), U.suspend(), !y()) return;
			let e = r.getAttribute("src");
			de(r), r.getAttribute("src") === e && r.removeAttribute("src"), r.dataset.url = "";
		} else L.st?.screen === "focus" && j(L.st.focus);
	}), {
		render: j,
		fitStage: g,
		renarrow: h,
		syncHistory: Se,
		morphIn: ce,
		morphOut: ye,
		image: () => r,
		zoomIn: Le,
		zoomOut: Re,
		zoomFit: ze,
		zoomMenuPick: Ue,
		toggleZoomMenu: He,
		closeZoomMenu: Ve,
		closeDeviceMenu: () => U.closeMenu(),
		dock: U.dock
	};
}
var hi = (e) => e && e.naturalWidth ? e.naturalWidth / e.naturalHeight : 0, gi = /* @__PURE__ */ new Map();
function _i(e) {
	let t = e?.dataset.still;
	if (!t) return null;
	if (!gi.has(t)) {
		let e = new Image();
		e.src = t, gi.set(t, e), gi.size > 8 && gi.delete(gi.keys().next().value);
	}
	return gi.get(t);
}
function vi(e) {
	if (!e) return null;
	let t = e.querySelector("img"), n = getComputedStyle(e), r = t && t.getAttribute("src") || "";
	return {
		el: e,
		rect: e.getBoundingClientRect(),
		radius: me(n),
		shadow: n.boxShadow,
		url: t ? r.startsWith("/stream") ? t.dataset.still || "" : t.currentSrc || r : "",
		ratio: hi(t) || hi(_i(t))
	};
}
function yi(e) {
	M("/viewer/focus", { index: e }).catch((e) => ae(D("focus.enter.failed", { why: e.message }), "error"));
}
function bi() {
	L.st && L.st.focus && M("/viewer/exit");
}
function xi(e) {
	M("/viewer/systemUi", { systemUi: e }).catch((e) => P(D("request.failed", { why: e.message })));
}
// src/session.ts
var Si = () => document.getElementById("boardView"), Ci, wi = null, Ti = /* @__PURE__ */ new Map(), Ei = null, Di = {
	wasBoard: !1,
	arrive: !1,
	file: null
};
function Oi(e) {
	let t = !Si().hidden, n = e.board ? e.board.file : null;
	t && Ei && (e.screen !== "board" || n !== Ei) && Ti.set(Ei, scrollY), Di = {
		wasBoard: t,
		arrive: e.screen === "board" && (!t || n !== Ei),
		file: n
	}, Ei = n;
}
function ki(e) {
	let { wasBoard: t, arrive: n, file: r } = Di;
	Ci.render(e.screen === "focus" ? e.focus : null), Ci.syncHistory(e), ie(E(e.error)), Ci.fitStage(), n ? scrollTo(0, Ti.get(r) || 0) : t && e.screen !== "board" && scrollTo(0, 0), u();
}
var Ai = (e) => {}, ji = !1;
function Mi(e) {
	if (L.st && e.version <= L.st.version) return;
	let t = L.st;
	if (wi = On(t?.focus, e.focus) ?? wi, L.st = e, Dn(t, e) && tr.set({ on: !1 }), ve()) {
		ji = !0;
		return;
	}
	let { transition: n, clearPick: r } = Tn(t, e);
	r && X();
	let i = () => {
		ji && (ji = !1, Ai(L.st));
	}, a = () => L.st;
	if (n.kind === "tab") {
		let e = document.documentElement;
		e.style.setProperty("--tab-dir", String(n.direction)), e.classList.add("vt-tab"), _e(() => Ai(a()), i), setTimeout(() => e.classList.remove("vt-tab"), 500);
	} else if (n.kind === "morph-in") {
		let t = e.board ? vi(m(p(e.board.focus))) : null;
		_e(() => {
			Ai(a()), Ci.morphIn(t);
		}, i, { workspace: !0 });
	} else if (n.kind === "morph-out") {
		let e = null;
		Ci.morphOut(() => Ai(a()), i, () => m(e = a().screen === "board" ? v(a().board.focus) : null), () => b(e), () => a().screen === "board");
	} else n.kind === "crossfade" ? _e(() => Ai(a()), i, { workspace: !0 }) : Ai(e);
}
var Ni = 0, Pi = () => {
	let e = ++Ni;
	j().then((t) => {
		e === Ni && (L.projectFiles = new Map(Object.entries(t.files || {})), h(), Ci.renarrow());
	}).catch(() => {});
}, Fi = !1, Ii = () => {}, Li = null, Ri = () => {
	Li?.fail(D("prep.lost")), ae(D("status.lost"), "error"), Ii("lost"), L.st = null;
}, zi = 6e4, Bi = !1, Vi = 0, Hi = 0, Ui = null;
function Wi() {
	Bi = !0, Ii("restarting"), clearTimeout(Vi), Vi = window.setTimeout(Ri, zi);
}
function Gi(e) {
	let t = An(e, Ui, Bi);
	t !== "ignore" && (t === "reattach-wait" || t === "reattach-reload" ? (Hi ||= (clearTimeout(Vi), window.setTimeout(() => location.reload(), zi)), t === "reattach-reload" && location.reload()) : t === "reload" ? location.reload() : (Ui = e.boot, Mi(e)));
}
function Ki({ workspace: e, render: t, onConnection: n, onPreviewFiles: r, onGalleryShots: i, onStreamOpen: a, prepared: o = null }) {
	Ci = e, Ai = (e) => {
		Oi(e);
		let n = kn(e, wi);
		n || (wi = null), t(e, n);
	}, Ii = n, Li = o, O({
		open: () => {
			Fi && !Bi ? location.reload() : (Fi || Pi(), a());
		},
		state: Gi,
		ui: (e) => {
			e.kind === "flash" ? P(E(e.text ?? null)) : e.kind === "previewFiles" ? r() : e.kind === "galleryShots" ? i() : e.kind === "projectFiles" ? Pi() : e.kind === "restart" && !Li && Wi();
		},
		error: () => {
			Fi = !0, Bi || Ri();
		}
	});
}
// src/shortcuts.ts
function qi(e, t) {
	return [
		{
			group: e("keys.group.board"),
			rows: [
				{
					keys: ["ArrowLeft", "ArrowRight"],
					cap: ["←", "→"],
					label: e("keys.card.pick"),
					when: () => t.screen() === "board",
					run: (e) => t.moveCursor(e.key === "ArrowLeft" ? -1 : 1)
				},
				{
					keys: ["Enter", "i"],
					cap: ["↩", "I"],
					label: e("keys.card.open"),
					when: () => t.screen() === "board",
					run: () => t.openCursor()
				},
				{
					keys: ["Escape"],
					cap: ["esc"],
					label: e("keys.board.gallery"),
					when: () => t.screen() === "board",
					run: () => t.openGallery()
				}
			]
		},
		{
			group: e("keys.group.single"),
			rows: [
				{
					keys: ["Escape", "i"],
					cap: ["esc", "I"],
					label: e("keys.single.back"),
					when: () => t.screen() === "focus",
					run: () => t.exitFocus()
				},
				{
					keys: ["+", "-"],
					cap: ["+", "−"],
					label: e("keys.single.zoom"),
					when: () => t.screen() === "focus",
					run: (e) => (Yi(e) === "+" ? t.zoomIn : t.zoomOut)()
				},
				{
					keys: ["0"],
					cap: ["0"],
					label: e("keys.single.fit"),
					when: () => t.screen() === "focus",
					run: () => t.zoomFit()
				},
				{
					cap: [e("keys.cap.twoFingers"), e("keys.cap.scroll")],
					label: e("keys.single.scroll")
				},
				{
					cap: ["Space", e("keys.cap.drag")],
					combo: !0,
					label: e("keys.single.pan")
				},
				{
					cap: ["⌥", e("keys.cap.click")],
					combo: !0,
					label: e("keys.single.point")
				}
			]
		},
		{
			group: e("keys.group.tabs"),
			rows: [
				{
					keys: ["⇧ArrowLeft", "⇧ArrowRight"],
					cap: ["⇧←", "⇧→"],
					label: e("keys.tabs.step"),
					when: () => t.tabCount() > 1,
					run: (e) => t.stepTab(e.key === "ArrowLeft" ? -1 : 1)
				},
				{
					keys: [
						"1",
						"2",
						"3",
						"4",
						"5",
						"6",
						"7",
						"8",
						"9"
					],
					cap: [
						"1",
						"…",
						"9"
					],
					label: e("keys.tabs.jump"),
					when: () => t.tabCount() > 1,
					run: (e) => t.jumpTab(Number(Yi(e)))
				},
				{
					cap: ["×"],
					label: e("keys.tabs.close")
				}
			]
		},
		{
			group: e("keys.group.anywhere"),
			rows: [
				{
					keys: ["/"],
					cap: ["/", "⌘K"],
					label: e("keys.any.open"),
					when: () => t.screen() !== "offline",
					run: () => t.openQuickOpen(document.activeElement)
				},
				{
					cap: [e("keys.cap.click")],
					label: e("keys.any.point")
				},
				{
					keys: ["?"],
					cap: ["?"],
					label: e("keys.any.help"),
					when: () => !0,
					run: () => t.toggleHelp(!t.helpOpen(), !0)
				}
			]
		}
	];
}
function Ji(e) {
	return e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
}
function Yi(e) {
	return e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? "⇧" + e.key : /^Digit[1-9]$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.code === "KeyI" ? "i" : e.code === "Slash" && e.shiftKey ? "?" : e.code === "Equal" ? "+" : e.code === "Minus" ? "-" : e.code === "Digit0" ? "0" : e.key;
}
function Xi(e, t, n) {
	let r = (r) => {
		if ((r.metaKey || r.ctrlKey) && !r.altKey && !r.shiftKey && r.code === "KeyK" && t.screen() !== "offline") {
			r.preventDefault(), !n.sheetOpen() && !t.helpOpen() && t.openQuickOpen(document.activeElement);
			return;
		}
		if (r.metaKey || r.ctrlKey || r.altKey || Ji(r.target)) return;
		let i = Yi(r), a = i === "Enter" && r.target instanceof Element && r.target.closest("button, [role=button]");
		if (!(a && a.matches(":focus-visible"))) {
			if (i === "Escape" && t.helpOpen()) r.preventDefault(), t.toggleHelp(!1);
			else if (i === "Escape" && n.chooserOpen()) r.preventDefault(), n.cancelChoice();
			else if (i === "Escape" && n.closeZoomMenu()) r.preventDefault();
			else if (i === "Escape" && n.closeDeviceMenu()) r.preventDefault();
			else if (i === "Escape" && n.closeDirPop()) r.preventDefault();
			else if (i === "Escape" && n.closeRailDrawer()) r.preventDefault();
			else if (i === "Escape" && n.closeCard()) r.preventDefault();
			else if (i === "Escape" && n.closeSheet()) r.preventDefault();
			else if (n.sheetOpen() && !t.helpOpen()) i === "Enter" && (r.preventDefault(), n.openSheetFile());
			else if (!(t.helpOpen() && i !== "?")) {
				for (let t of e) for (let e of t.rows) if (e.run && e.keys.includes(i) && e.when()) {
					r.preventDefault(), e.run(r);
					return;
				}
			}
		}
	};
	return addEventListener("keydown", r), () => removeEventListener("keydown", r);
}
// src/components/BuildNotice.tsx
var Zi = n(), Qi = r();
function $i({ pending: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t);
	return (0, z.useLayoutEffect)(() => {
		r && (r.hidden = !e);
	}, [r, e]), i(n("build.notice"), (e, t) => /* @__PURE__ */ (0, W.jsx)("aside", {
		className: "build-notice",
		id: "buildNotice",
		role: "status",
		ref: e,
		hidden: !0,
		children: t
	}));
}
// src/gallery/queue.ts
var ea = { status: "idle" };
function ta(e) {
	let t = e?.front[0];
	return e && t ? {
		status: "done",
		sheets: e.sheets,
		front: e.front,
		image: t.image
	} : {
		status: "error",
		sheets: e?.sheets ?? 0,
		failure: e?.failure ?? null
	};
}
function na(e, t = 1) {
	let n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set(), o = 0, s = !1, c = (e, t) => {
		n.set(e, t);
		for (let e of i) e();
	};
	function l() {
		for (; o < t && r.size;) {
			let t = null;
			for (let e of r) (!s || e[1].urgent) && (!t || e[1].order < t[1].order) && (t = e);
			if (!t) return;
			let [n, { path: i }] = t;
			r.delete(n), o++, c(n, { status: "loading" }), e(i).then((e) => c(n, ta(e)), () => c(n, ta(null))).finally(() => {
				o--, l();
			});
		}
	}
	function u(e, t, i) {
		let a = n.get(e)?.status ?? "idle";
		if (a !== "idle" && a !== "wait") return;
		let o = r.get(e)?.urgent;
		r.set(e, o ? {
			path: t,
			order: -1,
			urgent: o
		} : {
			path: t,
			order: i
		}), a === "idle" && c(e, { status: "wait" }), l();
	}
	return {
		want: u,
		urgent(e, t) {
			let i = n.get(e)?.status ?? "idle";
			(i === "idle" || i === "wait") && (r.set(e, {
				path: t,
				order: -1,
				urgent: !0
			}), i === "idle" && c(e, { status: "wait" }), l());
		},
		drop(e) {
			!r.get(e)?.urgent && r.delete(e) && c(e, ea);
		},
		lost(e, t, r) {
			a.has(e) || n.get(e)?.status !== "done" || (a.add(e), c(e, ea), u(e, t, r));
		},
		pause(e) {
			s = e, e || l();
		},
		get: (e) => n.get(e) ?? ea,
		subscribe(e) {
			return i.add(e), () => {
				i.delete(e);
			};
		}
	};
}
// src/gallery/cards.ts
var ra = (e) => e.rel.slice(e.rel.lastIndexOf("/") + 1).replace(/\.kts?$/, ""), ia = (e) => e.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split("/") ?? [];
function aa(e) {
	let t = e.map(ia).filter((e) => e.length);
	return t.length ? t.reduce((e, t) => {
		let n = 0;
		for (; n < e.length && n < t.length && e[n] === t[n];) n++;
		return e.slice(0, n);
	}) : [];
}
function oa(e, t) {
	let n = ia(e);
	return n.length ? n.slice(t.length).join(".") || n.join(".") : e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
}
var sa = (e) => [...e].sort((e, t) => t.mtime - e.mtime || e.rel.localeCompare(t.rel)), ca = (e) => `${e.mtime} ${e.path}`, la = (e) => e.shots ? ta(e.shots) : null, ua = (e, t) => t?.at != null && e.mtime > t.at, da = (e) => e.replace(/(?<=.)Previews?$/, "");
function fa(e, t) {
	let n = e.replace(/Preview$/, ""), r = [t, da(t)].find((e) => n.startsWith(e) && (n.length === e.length || /^[A-Z0-9]/.test(n[e.length])));
	return (r ? n.slice(r.length) : n) || n || e;
}
function pa(e, t) {
	let n = da(t);
	return [...new Set(e.map((e) => fa(e, t)))].filter((e) => e !== n && e !== t);
}
function ma(e, t, n) {
	let r = 1, i = 0;
	for (let a of e.split(" ")) {
		let e = n(a), o = i ? n(" ") : 0;
		i && i + o + e <= t ? i += o + e : (i && r++, r += Math.max(0, Math.ceil(e / t) - 1), i = e > t ? e % t || t : e);
	}
	return r;
}
function ha(e, t, n, r) {
	for (let i = e.length; i >= 1; i--) {
		let a = e.slice(0, i).join(", ") + (i < e.length ? ` +${e.length - i}` : "");
		if (ma(a, n, r) <= t) return a;
	}
	return e[0] + (e.length > 1 ? ` +${e.length - 1}` : "");
}
function ga(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n, (t.get(n) ?? 0) + 1);
	for (let [n, r] of t) if (r > e.length / 2) return n;
	return null;
}
function _a(e, t, n, r) {
	if (!e || t === r) return "";
	let i = n.replace(/\./g, "/");
	return i === e || i.startsWith(`${e}/`) ? "" : e;
}
function va(e) {
	let t = (e, t) => e.pkg.split(".").slice(0, t).join("."), n = /* @__PURE__ */ new Map();
	for (let r of e) n.set(t(r, 1), (n.get(t(r, 1)) ?? 0) + 1);
	let r = new Set([...n].filter(([n, r]) => r > e.length / 2 && e.some((e) => t(e, 1) === n && e.pkg.split(".").length > 1)).map(([e]) => e)), i = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = r.has(t(n, 1)) ? t(n, 2) : t(n, 1);
		i.set(e, [...i.get(e) ?? [], n]);
	}
	let a = [], o = [];
	for (let [e, t] of i) e && t.length > 1 ? a.push({
		name: e,
		items: t
	}) : o.push(...t);
	let s = new Set(o);
	return s.size && a.push({
		name: null,
		items: e.filter((e) => s.has(e))
	}), a;
}
// src/components/GalleryParts.tsx
var ya = () => /* @__PURE__ */ (0, W.jsxs)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, W.jsx)("path", {
		d: "M8 2.5l6 10.5H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	}), /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M8 6.5v3M8 11.2v.1",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})]
});
function ba(e, t, n) {
	(0, z.useLayoutEffect)(() => {
		let n = e.current, r = () => {
			n.clientWidth && t(n);
		};
		r();
		let i = new ResizeObserver(r);
		return i.observe(n), document.fonts?.addEventListener("loadingdone", r), () => {
			i.disconnect(), document.fonts?.removeEventListener("loadingdone", r);
		};
	}, n);
}
function xa({ title: e, file: t, className: n }) {
	let r = (0, z.useRef)(null), [i, a] = (0, z.useState)(!1);
	return ba(r, (e) => a(e.scrollWidth > e.clientWidth), [e]), /* @__PURE__ */ (0, W.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": i || e !== t ? t : void 0,
		children: e
	});
}
function Sa({ names: e, lines: t = 1, className: n }) {
	let r = (0, z.useRef)(null), i = e.join(", "), [a, o] = (0, z.useState)(i);
	return ba(r, (n) => {
		let r = n.clientWidth, i = Gt(n);
		if (t > 1) {
			o(ha(e, t, r, (e) => Wt(e, i)));
			return;
		}
		for (let t = e.length; t >= 1; t--) {
			let n = e.slice(0, t).join(", ") + (t < e.length ? ` +${e.length - t}` : "");
			if (Wt(n, i) <= r) {
				o(n);
				return;
			}
		}
		let a = e.length > 1 ? ` +${e.length - 1}` : "";
		o(Kt(e[0], r - Wt(a, i), i) + a);
	}, [i, t]), /* @__PURE__ */ (0, W.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": a === i ? void 0 : i,
		children: a
	});
}
// src/components/Veil.tsx
function Ca(e, t) {
	let [n, r] = (0, z.useState)(!1);
	return e && !t && !n && r(!0), !e && n && r(!1), [n ? t ? "clear" : "wait" : void 0, (e) => {
		t && e.animationName === "gveil-in" && r(!1);
	}];
}
// src/components/GallerySheet.tsx
var wa = 1.5, Ta = 420, Ea = 16, Da = 10 / 16, Oa = 40, ka = .6, Aa = 1.2, ja = 3;
function Ma(e) {
	let t = Math.min(innerWidth - 32, (innerHeight * ka + Oa) / Da);
	return Math.max(Math.min(Ta, t), Math.min(t, e * wa));
}
function Na(e, t) {
	return (e.startsWith(t) ? e.slice(t.length) : e).replace(/^Preview/, "").replace(/Preview$/, "").replace(/^_+|_+$/g, "");
}
function Pa(e, t) {
	let n = ra(t);
	return e.status === "done" ? e.front.map((e) => ({
		shot: e.image,
		label: e.variant ?? Na(e.name, n)
	})) : [];
}
var Fa = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M3 8h10M9 4l4 4-4 4",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})
}), Ia = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M4 4l8 8M12 4l-8 8",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})
}), La = (e) => e.bottom > 0 && e.top < innerHeight && e.right > 0 && e.left < innerWidth && e.width > 0, Z = (e) => e?.getBoundingClientRect() ?? null, Ra = (e, t) => [{
	transformOrigin: "top left",
	transform: `translate(${e.left - t.left}px, ${e.top - t.top}px) scale(${e.width / t.width}, ${e.height / t.height})`
}, {
	transformOrigin: "top left",
	transform: "none"
}], za = (e, t) => [{ transform: `translate(${e}px, ${t}px)` }, { transform: "none" }];
function Ba(e, t) {
	let n = e.width / t.width;
	return Array.from({ length: 17 }, (r, i) => {
		let a = i / 16, o = n + (1 - n) * a, s = e.height + (t.height - e.height) * a;
		return {
			offset: a,
			transformOrigin: "top left",
			clipPath: `inset(0 0 ${Math.max(0, Math.min(100, (1 - s / (t.height * o)) * 100))}% 0)`,
			transform: `translate(${(e.left - t.left) * (1 - a)}px, ${(e.top - t.top) * (1 - a)}px) scale(${o})`
		};
	});
}
function Va(e, t) {
	let n = (e) => t.querySelector(e), r = Z(e.querySelector(".gcard-hit")), i = Z(e.querySelector(".gcard-cover")), a = Z(n(".gsheet-shell")), o = Z(n(".gsheet-mediabg")), s = [{
		el: n(".gsheet-shell"),
		kf: Ra(r, a)
	}, {
		el: n(".gsheet-mediabg"),
		kf: Ra(i, o)
	}];
	t.querySelectorAll(".gsheet-failed").forEach((e) => s.push({
		el: e,
		kf: Ra(i, Z(e))
	}));
	let c = (e) => {
		let t = Z(e), n = Math.max(0, t.width - r.width), i = Math.max(0, t.height - r.height);
		return {
			el: e,
			kf: [{
				transform: `translate(${r.left - t.left}px, ${r.top - t.top}px)`,
				clipPath: `inset(0 ${n}px ${i}px 0)`
			}, {
				transform: "none",
				clipPath: "inset(0 0 0 0)"
			}],
			fade: !0
		};
	}, l = (e, t, n) => {
		e && (t ? n(e, t) : s.push(c(e)));
	}, u = (e, n) => {
		let r = Z(n), i = Z(e), a = n.cloneNode(!0);
		a.classList.add("gsheet-ghost"), Object.assign(a.style, {
			position: "fixed",
			left: `${r.left}px`,
			top: `${r.top}px`,
			width: `${r.width}px`,
			height: `${r.height}px`,
			margin: "0",
			pointerEvents: "none"
		}), t.parentElement.appendChild(a);
		let o = Math.max(0, i.width - r.width), c = Math.max(0, i.height - r.height);
		s.push({
			el: e,
			kf: [{
				transform: `translate(${r.left - i.left}px, ${r.top - i.top}px)`,
				clipPath: `inset(0 ${o}px ${c}px 0)`
			}, {
				transform: "none",
				clipPath: "inset(0 0 0 0)"
			}],
			op: [
				0,
				1,
				.3,
				.8
			]
		}), s.push({
			el: a,
			kf: [{ transform: "none" }, { transform: `translate(${i.left - r.left}px, ${i.top - r.top}px)` }],
			op: [
				1,
				0,
				0,
				.5
			]
		});
	}, d = (e, t) => {
		let n = Z(t), r = Z(e);
		s.push({
			el: e,
			kf: za(n.left - r.left, n.top - r.top)
		});
	};
	Ua(t);
	let f = e.querySelector(".gcard-shot");
	return t.querySelectorAll(".gsheet-shot").forEach((e) => l(e, f, (e, t) => s.push({
		el: e,
		kf: Ba(Z(t), Z(e))
	}))), l(n(".gsheet-file"), e.querySelector(".gcard-file"), u), l(t.querySelector(".gsheet-n"), e.querySelector(".gcard-n"), d), t.querySelectorAll(".gsheet-cap, .gsheet-fns, .gsheet-loc, .gsheet-x").forEach((e) => s.push(c(e))), s.push({
		el: n(".gsheet-go"),
		kf: za(r.right - a.right, r.bottom - a.bottom),
		fade: !0
	}), s;
}
var Ha = (e) => e.getAnimations({ subtree: !0 }).filter((e) => !(e instanceof CSSAnimation || e instanceof CSSTransition)), Ua = (e) => e.parentElement?.querySelectorAll(".gsheet-ghost").forEach((e) => e.remove()), Wa = (e) => e.slice().reverse().map((e, t, n) => ({
	...e,
	offset: e.offset == null ? n.length === 1 ? 1 : t / (n.length - 1) : 1 - e.offset
}));
function Ga(e) {
	if (e.key !== "Tab") return;
	let t = [...e.currentTarget.querySelectorAll("button")], n = t[(t.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + t.length) % t.length];
	n && (e.preventDefault(), n.focus());
}
var Ka = (e) => document.querySelector(`#galleryView .gcard-slot[data-path="${CSS.escape(e)}"] .gcard`);
function qa({ file: e, text: t, view: n, closing: r, byKey: i = !1, onClose: a, onClosed: o, onOpen: c }) {
	let { phrase: l, daemonText: u } = s(), d = (0, z.useRef)(null), f = (0, z.useRef)(null), [p, m] = (0, z.useState)(null), h = Pa(n, e), g = h.length && h.every((e) => e.shot.w > e.shot.h * Aa) ? "col" : "row", [_, v] = (0, z.useState)(n.status === "done"), y = n.status === "error" || n.status === "done" && _, b = n.status === "done" ? n.sheets : 0, [x, S] = Ca(!0, y), [C, w] = (0, z.useState)(!i);
	(0, z.useLayoutEffect)(() => {
		let t = document.documentElement, n = document.body, r = [
			t.style.overflow,
			n.style.overflow,
			t.style.scrollbarGutter
		];
		t.style.scrollbarGutter = "stable", t.style.overflow = n.style.overflow = "hidden", d.current.open || d.current.showModal();
		let i = Ka(e.path)?.getBoundingClientRect(), a = f.current, o = Ma(i?.width ?? 0), s = `${Math.round(o * Da - Oa)}px`;
		a.style.width = `${o}px`, a.style.setProperty("--stage-h", s);
		let c = a.offsetHeight, l = i ? i.left + i.width / 2 : innerWidth / 2, u = i ? i.top + i.height / 2 : innerHeight / 2;
		return m({
			width: o,
			left: Math.min(Math.max(Ea, l - o / 2), innerWidth - o - Ea),
			top: Math.max(Ea, Math.min(u - c / 2, innerHeight - c - Ea)),
			"--stage-h": s
		}), () => {
			t.style.overflow = r[0], n.style.overflow = r[1], t.style.scrollbarGutter = r[2];
			let i = Ka(e.path);
			i && (i.style.visibility = ""), f.current && Ua(f.current);
		};
	}, []), (0, z.useLayoutEffect)(() => {
		if (!p) return;
		let t = Ka(e.path), n = f.current, r = I("--duration-long3"), i = pe("--easing-spring"), a = I("--duration-medium2");
		if (n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 0 }, { opacity: 1 }], { duration: a }), n.querySelector(".gsheet-go")?.focus({ preventScroll: !0 }), !t || he.matches || !La(t.getBoundingClientRect())) {
			n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: a });
			return;
		}
		let o = [];
		for (let e of Va(t, n)) o.push(e.el.animate(e.kf, {
			duration: r,
			easing: i
		})), e.fade && e.el.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: a,
			delay: r * .35,
			fill: "backwards"
		}), e.op && o.push(e.el.animate([{ opacity: e.op[0] }, { opacity: e.op[1] }], {
			delay: r * e.op[2],
			duration: r * (e.op[3] - e.op[2]),
			fill: "both"
		}));
		t.style.visibility = "hidden", Promise.all(o.map((e) => e.finished)).then(() => {
			Ua(n), Ha(n).forEach((e) => {
				e.effect?.getKeyframes().some((e) => "opacity" in e) && e.cancel();
			});
		}).catch(() => void 0);
	}, [p]), (0, z.useLayoutEffect)(() => {
		if (!r) return;
		let t = Ka(e.path), n = f.current, i = !0, a = () => {
			i && (n.parentElement.style.visibility = "hidden", d.current?.open && d.current.close(), t && (t.style.visibility = "", t.querySelector(".gcard-hit")?.focus({ preventScroll: !0 })), o());
		}, s = I("--duration-long1"), c = pe("--easing-standard"), l = I("--duration-short2");
		Ha(n.parentElement).forEach((e) => e.cancel()), n.contains(document.activeElement) && document.activeElement.blur(), Ua(n), n.classList.add("closing");
		let u = [n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: s,
			easing: c,
			fill: "forwards"
		})];
		if (t && !he.matches && La(t.getBoundingClientRect())) for (let e of Va(t, n)) u.push(e.el.animate(Wa(e.kf), {
			duration: s,
			easing: c,
			fill: "forwards"
		})), e.fade && u.push(e.el.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: l,
			fill: "forwards"
		})), e.op && u.push(e.el.animate([{ opacity: e.op[1] }, { opacity: e.op[0] }], {
			delay: s * (1 - e.op[3]),
			duration: s * (e.op[3] - e.op[2]),
			fill: "both"
		}));
		else u.push(n.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: I("--duration-short4"),
			easing: c,
			fill: "forwards"
		}));
		return Promise.all(u.map((e) => e.finished)).then(a).catch(() => void 0), () => {
			i = !1;
		};
	}, [r]);
	let T = n.status === "error" ? u(n.failure) : "";
	return (0, Zi.createPortal)(/* @__PURE__ */ (0, W.jsxs)("dialog", {
		ref: d,
		className: "gsheet-layer",
		"aria-label": t.file,
		onCancel: (e) => {
			e.preventDefault(), a();
		},
		children: [/* @__PURE__ */ (0, W.jsx)("div", {
			className: "gsheet-scrim",
			onClick: a
		}), /* @__PURE__ */ (0, W.jsxs)("section", {
			ref: f,
			className: "gsheet",
			"data-cap": h.some((e) => e.label) || void 0,
			"data-veil": x,
			"data-pointer": C || void 0,
			onAnimationEnd: S,
			style: p ?? { visibility: "hidden" },
			onKeyDown: (e) => {
				w(!1), Ga(e);
			},
			children: [
				/* @__PURE__ */ (0, W.jsx)("span", { className: "gsheet-shell" }),
				/* @__PURE__ */ (0, W.jsx)("span", { className: "gsheet-mediabg" }),
				n.status === "error" && /* @__PURE__ */ (0, W.jsxs)("span", {
					className: "gsheet-failed",
					children: [
						/* @__PURE__ */ (0, W.jsx)(ya, {}),
						/* @__PURE__ */ (0, W.jsx)("span", {
							className: "gsheet-failed-t",
							children: l("gallery.failed")
						}),
						T && /* @__PURE__ */ (0, W.jsx)("span", {
							className: "gsheet-failed-why",
							children: T
						})
					]
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "gsheet-stage",
					"data-flow": g,
					style: { "--k": h.length },
					children: h.map((t, n) => {
						let r = ua(e, t.shot);
						return /* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-fig",
							"data-stale": r || void 0,
							style: { zIndex: h.length - n },
							children: [/* @__PURE__ */ (0, W.jsxs)("span", {
								className: "gsheet-shot",
								children: [r && /* @__PURE__ */ (0, W.jsx)("span", {
									className: "gsheet-old",
									"data-tip": l("gallery.stale.why"),
									children: l("gallery.stale")
								}), /* @__PURE__ */ (0, W.jsx)("img", {
									src: t.shot.url,
									width: t.shot.w,
									height: t.shot.h,
									alt: "",
									onLoad: n ? void 0 : () => v(!0),
									onError: n ? void 0 : () => v(!0)
								})]
							}), t.label && /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gsheet-cap",
								children: t.label
							})]
						}, n);
					})
				}),
				/* @__PURE__ */ (0, W.jsxs)("div", {
					className: "gsheet-body",
					children: [
						/* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-head",
							children: [/* @__PURE__ */ (0, W.jsx)(xa, {
								className: "gsheet-file",
								title: t.title,
								file: t.file
							}), b > 1 && /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gsheet-n",
								children: l("board.count", { n: b })
							})]
						}),
						t.names.length > 0 && /* @__PURE__ */ (0, W.jsx)(Sa, {
							className: "gsheet-fns",
							names: t.names,
							lines: ja
						}),
						t.pkg && /* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-loc",
							children: [t.mod && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("b", {
								className: "gsheet-mod",
								children: t.mod
							}), " "] }), t.pkg]
						}),
						/* @__PURE__ */ (0, W.jsx)("span", {
							className: "gsheet-foot",
							children: /* @__PURE__ */ (0, W.jsxs)("button", {
								className: "gsheet-go",
								type: "button",
								onClick: c,
								children: [/* @__PURE__ */ (0, W.jsx)("span", { children: l("gallery.sheet.open") }), /* @__PURE__ */ (0, W.jsx)(Fa, {})]
							})
						})
					]
				}),
				/* @__PURE__ */ (0, W.jsx)("button", {
					className: "icon-btn gsheet-x",
					type: "button",
					onClick: a,
					"aria-label": l("gallery.sheet.close"),
					"data-tip": l("gallery.sheet.close"),
					children: /* @__PURE__ */ (0, W.jsx)(Ia, {})
				})
			]
		})]
	}), document.body);
}
// src/components/Gallery.tsx
var Ja = na(k);
function Ya(e) {
	let t = null;
	return () => t ??= (() => {
		let t = /* @__PURE__ */ new Map(), n = new IntersectionObserver((e) => {
			for (let n of e) t.get(n.target)?.(n.isIntersecting);
		}, { rootMargin: e });
		return { add(e, r) {
			return t.set(e, r), n.observe(e), () => {
				t.delete(e), n.unobserve(e);
			};
		} };
	})();
}
var Xa = Ya("0px"), Za = Ya("200% 0px"), Qa = [], $a = (0, z.memo)(function({ text: e, view: t, stale: n = !1, near: r = !0, shown: i = !0, onOpen: a, onLost: o }) {
	let c = t.status === "done" ? [t.front[1]?.image ?? null, t.front[2]?.image ?? null] : Qa, { phrase: l, daemonText: u } = s(), d = t.status === "done" ? "done" : t.status === "error" ? "failed" : "loading", [f, p] = (0, z.useState)(!1), [m, h] = Ca(i, t.status === "error" || t.status === "done" && f), g = t.status !== "done" || t.image.w <= t.image.h, _ = t.status === "done" ? t.sheets : 0, v = t.status === "error" ? u(t.failure) : "";
	return /* @__PURE__ */ (0, W.jsx)("article", {
		className: "gcard",
		"data-state": d,
		"data-stale": n || void 0,
		"aria-busy": d === "loading",
		children: /* @__PURE__ */ (0, W.jsxs)("button", {
			className: "gcard-hit",
			type: "button",
			"aria-haspopup": "dialog",
			onClick: (e) => a?.(e.detail === 0),
			children: [/* @__PURE__ */ (0, W.jsx)("span", {
				className: "gcard-cover",
				"data-veil": m,
				onAnimationEnd: h,
				children: t.status === "error" ? /* @__PURE__ */ (0, W.jsxs)("span", {
					className: "gcard-fail",
					children: [
						/* @__PURE__ */ (0, W.jsx)(ya, {}),
						/* @__PURE__ */ (0, W.jsx)("span", {
							className: "gcard-fail-t",
							children: l("gallery.failed")
						}),
						v && /* @__PURE__ */ (0, W.jsx)("span", {
							className: "gcard-fail-why",
							children: v
						})
					]
				}) : t.status === "done" && /* @__PURE__ */ (0, W.jsxs)("span", {
					className: "gcard-stack",
					"data-o": g ? "tall" : "wide",
					children: [["r", "l"].slice(0, c.filter(Boolean).length).map((e) => {
						let t = i ? c[e === "r" ? 0 : 1] : null;
						return /* @__PURE__ */ (0, W.jsx)("span", {
							className: "gcard-ghost",
							"data-g": e,
							children: t && /* @__PURE__ */ (0, W.jsx)("img", {
								src: t.url,
								width: t.w,
								height: t.h,
								alt: "",
								decoding: "async"
							})
						}, e);
					}), /* @__PURE__ */ (0, W.jsx)("span", {
						className: "gcard-shot",
						children: r && /* @__PURE__ */ (0, W.jsx)("img", {
							src: t.image.url,
							width: t.image.w,
							height: t.image.h,
							alt: "",
							decoding: "async",
							onLoad: (e) => {
								e.currentTarget.classList.add("in"), p(!0);
							},
							onError: () => {
								p(!0), o?.();
							}
						})
					})]
				})
			}), /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "gcard-body",
				children: [
					/* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-head",
						children: [
							/* @__PURE__ */ (0, W.jsx)(xa, {
								className: "gcard-file",
								title: e.title,
								file: e.file
							}),
							_ > 1 && /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gcard-n",
								children: l("board.count", { n: _ })
							}),
							n && /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gcard-old",
								"data-tip": l("gallery.stale.why"),
								children: l("gallery.stale")
							})
						]
					}),
					e.names.length > 0 && /* @__PURE__ */ (0, W.jsx)(Sa, {
						className: "gcard-fns",
						names: e.names
					}),
					e.pkg != null && /* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-loc",
						children: [e.mod && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("b", {
							className: "gcard-mod",
							children: e.mod
						}), " "] }), /* @__PURE__ */ (0, W.jsx)("span", {
							className: "gcard-pkg",
							children: e.pkg
						})]
					})
				]
			})]
		})
	});
}), eo = (0, z.memo)(function({ f: e, order: t, text: n, cards: r, onOpen: i }) {
	let a = (0, z.useRef)(null), o = ca(e), s = (0, z.useSyncExternalStore)(r.subscribe, () => r.get(o)), [c, l] = (0, z.useState)(!1), u = (0, z.useMemo)(() => c ? null : la(e), [c, e]), d = !!u, f = u ?? s, [p, m] = (0, z.useState)(!1), [h, g] = (0, z.useState)(!1);
	(0, z.useEffect)(() => {
		let n = a.current, i = Xa().add(n, (n) => {
			g(n), n ? d || r.want(o, e.path, t) : r.drop(o);
		}), s = Za().add(n, m);
		return () => {
			i(), s(), r.drop(o);
		};
	}, [
		o,
		t,
		r,
		d
	]);
	let _ = (0, z.useCallback)((t) => i(e, t), [i, e]), v = (0, z.useCallback)(() => d ? l(!0) : r.lost(o, e.path, t), [
		d,
		r,
		o,
		e,
		t
	]), y = f.status === "done" && ua(e, f.image);
	return /* @__PURE__ */ (0, W.jsx)("div", {
		ref: a,
		className: "gcard-slot",
		"data-path": e.path,
		children: /* @__PURE__ */ (0, W.jsx)($a, {
			text: n,
			view: f,
			stale: y,
			near: p,
			shown: h,
			onOpen: _,
			onLost: v
		})
	});
});
function to(e) {
	let t = aa(e), n = ga(e.map((e) => e.module)), r = va(sa(e).map((e) => ({
		f: e,
		pkg: oa(e, t)
	}))), i = 0;
	return r.map((e) => ({
		name: e.name,
		rows: e.items.map(({ f: t, pkg: r }) => {
			let a = ra(t), o = Fe(t.module);
			return {
				f: t,
				order: i++,
				text: {
					title: da(a),
					file: a,
					names: pa(t.functions, a),
					mod: e.name == null ? _a(o, t.module, r, n) : "",
					pkg: e.name == null ? r : null
				}
			};
		})
	}));
}
async function no(e, { phrase: t, daemonText: n }) {
	if (e.path === V(L.st)) {
		qe();
		return;
	}
	let r = await M("/viewer/open", { file: e.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	r.ok || P(n(r.message) || t("open.cannot"));
}
var ro = (0, z.memo)(function({ files: e, ready: t, cards: n, onOpen: r }) {
	let { phrase: i } = s(), a = (0, z.useMemo)(() => e ? to(e) : null, [e]);
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "gallery-in",
		children: [/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "gallery-head",
			children: [
				/* @__PURE__ */ (0, W.jsx)("h1", {
					className: "gallery-title",
					children: i("gallery.title")
				}),
				e && /* @__PURE__ */ (0, W.jsx)("span", {
					className: "gallery-n",
					children: e.length
				}),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "gallery-sort",
					children: i("gallery.sort")
				})
			]
		}), !a || !t && !a.length ? /* @__PURE__ */ (0, W.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.loading")
		}) : a.length ? a.map((e) => /* @__PURE__ */ (0, W.jsxs)("section", {
			className: "gallery-group",
			children: [/* @__PURE__ */ (0, W.jsxs)("h2", {
				className: "gallery-ghead",
				children: [e.name ?? i("gallery.other"), /* @__PURE__ */ (0, W.jsx)("span", { children: e.rows.length })]
			}), /* @__PURE__ */ (0, W.jsx)("div", {
				className: "gallery-grid",
				children: e.rows.map((e) => /* @__PURE__ */ (0, W.jsx)(eo, {
					f: e.f,
					order: e.order,
					text: e.text,
					cards: n,
					onOpen: r
				}, e.f.path))
			})]
		}, e.name ?? "")) : /* @__PURE__ */ (0, W.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.none")
		})]
	});
});
function io({ shown: e, state: t, draw: n, host: r }) {
	let i = s(), a = Ve(), { element: c, place: l } = o(r), u = (0, z.useRef)({
		gallery: 0,
		board: 0,
		over: !1
	});
	(0, z.useLayoutEffect)(() => {
		if (!t) return;
		let e = He();
		e.open && (t.screen === "focus" || V(t) !== e.openedOver) && qe();
	}, [n]), (0, z.useLayoutEffect)(() => {
		if (!c) return;
		let n = Ge();
		if (Ke(e), c.hidden = !e, e === n) return;
		let r = t?.screen === "board" || t?.screen === "vacant";
		if (e) {
			Qe(), r && (u.current.board = scrollY), u.current.over = r;
			let e = u.current.gallery;
			queueMicrotask(() => scrollTo(0, e));
		} else if (u.current.gallery = scrollY, u.current.over && r && V(t) === He().openedOver) {
			let e = u.current.board;
			queueMicrotask(() => scrollTo(0, e));
		}
	}, [e, c]), (0, z.useLayoutEffect)(() => {
		Ja.pause(!e || !!a.sheet);
	}, [e, a.sheet]), (0, z.useEffect)(() => {
		a.sheet && (!e || a.files && !a.files.some((e) => e.path === a.sheet.path)) && Xe();
	}, [
		e,
		a.files,
		a.sheet
	]);
	let d = (0, z.useRef)(i);
	d.current = i;
	let f = (0, z.useCallback)((e, t) => Je(e.path, t), []), p = e && a.sheet ? a.files?.find((e) => e.path === a.sheet.path) ?? null : null;
	return l(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)(ro, {
		files: a.files,
		ready: a.ready,
		cards: Ja,
		onOpen: f
	}), p && /* @__PURE__ */ (0, W.jsx)(oo, {
		f: p,
		files: a.files,
		closing: a.sheet.closing,
		byKey: a.sheet.byKey,
		onOpen: () => no(p, d.current)
	}, p.path)] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("section", {
		id: "galleryView",
		className: "gallery",
		ref: e,
		children: t
	}));
}
function ao(e, t) {
	let n = ra(e), r = Fe(e.module);
	return {
		title: da(n),
		file: n,
		names: pa(e.functions, n),
		pkg: oa(e, []),
		mod: _a(r, e.module, oa(e, aa(t)), ga(t.map((e) => e.module)))
	};
}
function oo({ f: e, files: t, closing: n, byKey: r, onOpen: i }) {
	let a = ca(e), o = (0, z.useSyncExternalStore)(Ja.subscribe, () => Ja.get(a)), s = (0, z.useMemo)(() => la(e), [e]), c = s ?? o;
	(0, z.useEffect)(() => {
		s || Ja.urgent(a, e.path);
	}, [a]);
	let l = (0, z.useMemo)(() => ao(e, t), [e, t]);
	return /* @__PURE__ */ (0, W.jsx)(qa, {
		file: e,
		text: l,
		view: c,
		closing: n,
		byKey: r,
		onClose: Ye,
		onClosed: Xe,
		onOpen: i
	});
}
function so({ on: e, count: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n);
	return (0, z.useLayoutEffect)(() => {
		i && (i.classList.toggle("on", e), e ? i.setAttribute("aria-current", "page") : i.removeAttribute("aria-current"));
	}, [i, e]), (0, z.useLayoutEffect)(() => {
		if (!i) return;
		let t = () => {
			e || U();
		};
		return i.addEventListener("click", t), () => i.removeEventListener("click", t);
	}, [i, e]), a(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("span", {
		className: "rail-open-t",
		children: r("rail.all")
	}), t != null && /* @__PURE__ */ (0, W.jsx)("span", {
		className: "rail-all-n",
		children: t
	})] }), (t, n) => /* @__PURE__ */ (0, W.jsx)("button", {
		className: e ? "rail-all on" : "rail-all",
		id: "railAll",
		ref: t,
		type: "button",
		children: n
	}));
}
// src/components/NotificationCapsule.tsx
var co = (0, z.memo)(function({ content: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = (0, z.useSyncExternalStore)(ce, N), { error: c, log: l, once: u } = e ?? a, d = !!(c.trim() || l.trim()) || !!u;
	(0, z.useLayoutEffect)(() => {
		r?.classList.toggle("on", d);
	}, [r, d]);
	let [f, ...p] = u ? u.text.split(/(?<=[.。])\s+/) : [];
	return i(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsxs)("div", {
		className: "cap-once",
		id: "capOnce",
		hidden: !u,
		children: [/* @__PURE__ */ (0, W.jsx)("span", {
			id: "capOnceText",
			children: u && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("b", { children: f }), p.length ? " " + p.join(" ") : null] })
		}), /* @__PURE__ */ (0, W.jsx)("button", {
			className: "cap-x",
			id: "capOnceX",
			type: "button",
			"data-tip": n("capsule.dismiss"),
			"aria-label": n("capsule.dismiss"),
			onClick: re,
			children: /* @__PURE__ */ (0, W.jsx)("svg", {
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.6",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, W.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
			})
		})]
	}), /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "cap-main",
		children: [/* @__PURE__ */ (0, W.jsx)("div", {
			id: "sel",
			className: c ? "error" : "",
			children: c
		}), /* @__PURE__ */ (0, W.jsx)("div", {
			className: "log",
			id: "log",
			children: l
		})]
	})] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "capsule",
		id: "strip",
		ref: e,
		role: "status",
		children: t
	}));
}), lo = {
	cursor: null,
	returned: null
}, uo = (e, t) => e.groups.flatMap((e) => e.cards).find((e) => e.index === t), fo = 300 / 360, po = .25, mo = 100, ho = 160, go = 360, _o = 640, vo = 120;
function yo(e, t, n) {
	let r = (t) => e.reduce((e, n) => e + Math.max(n * t, mo), 0) + n * (e.length - 1);
	if (r(fo) <= t) return {
		s: fo,
		w: r(fo),
		wrap: !1
	};
	if (r(po) > t) return {
		s: Math.min(fo, ...e.map((e) => e * po >= mo ? po : mo / e)),
		w: t,
		wrap: !0
	};
	let i = po, a = fo;
	for (let e = 0; e < 24; e++) {
		let e = (i + a) / 2;
		r(e) <= t ? i = e : a = e;
	}
	return {
		s: i,
		w: r(i),
		wrap: !1
	};
}
var bo = /* @__PURE__ */ new Map();
function xo(e, t) {
	let n = t.cards.map((t) => {
		let n = e + "|" + t.previewId, r = bo.get(n);
		return t.widthDp && t.heightDp && bo.set(n, [t.widthDp, t.heightDp]), [t.widthDp || r?.[0], t.heightDp || r?.[1]];
	}), r = n.filter(([e, t]) => e && t).sort((e, t) => t[0] - e[0])[0];
	return n.map(([e, n], i) => {
		let a = t.cards[i].failure && r;
		return [e || (a ? r[0] : go), n || (a ? r[1] : _o)];
	});
}
function So(e, t, n) {
	let r = e.clientWidth;
	if (!r) return 0;
	let i = e.querySelectorAll(":scope > .group"), a = i[0]?.querySelector(".board"), o = a && parseFloat(getComputedStyle(a).columnGap) || 24;
	return t.groups.forEach((a, s) => {
		let c = i[s];
		if (!c) return;
		let l = xo(t.file, a), { s: u, w: d, wrap: f } = yo(l.map((e) => e[0]), r, o);
		c.style.width = f ? "100%" : Math.max(ho, d) + "px", c.querySelector(".board").classList.toggle("spill", f);
		let p = c.querySelector(".sc"), m = u < .8333323333333333, h = a.cards.some((e) => e.dpGuess);
		p.hidden = !m, p.textContent = m ? (h ? "≈" : "") + Math.round(u * 100) + "%" : "", p.dataset.tip = n("zoom.tip.real") + (h ? " · " + n("board.scale.guess") : ""), a.cards.forEach((t, n) => {
			let r = e.querySelector(`.card[data-i="${t.index}"]`);
			if (!r) return;
			let [i, a] = l[n], o = Math.max(i * u, mo);
			r.style.width = o + "px";
			let s = r.querySelector(".cstage img");
			s.style.width = i * u + "px", s.style.aspectRatio = `auto ${i} / ${a}`;
			let c = r.querySelector(".ph"), d = Math.max(vo, a * u);
			c.style.width = o + "px", c.style.height = d + "px", c.style.setProperty("--lines", String(Math.max(1, Math.floor((d - 55) / 16.7))));
		});
	}), r;
}
var Co = (e) => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 12 12",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.1",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: e
}), wo = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
	x: "3.25",
	y: "1.25",
	width: "5.5",
	height: "9.5",
	rx: "1.2"
}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M5.25 9h1.5" })] }), To = {
	portrait: Co(wo),
	landscape: Co(/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "1.25",
		y: "3",
		width: "9.5",
		height: "6",
		rx: "1.2"
	})),
	device: Co(wo),
	dark: Co(/* @__PURE__ */ (0, W.jsx)("path", { d: "M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" })),
	font: /* @__PURE__ */ (0, W.jsx)("span", {
		className: "aa",
		children: "Aa"
	}),
	locale: Co(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("circle", {
		cx: "6",
		cy: "6",
		r: "4.75"
	}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" })] })),
	api: Co(/* @__PURE__ */ (0, W.jsx)("path", { d: "M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" })),
	systemUi: Co(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "3.25",
		y: "1.25",
		width: "5.5",
		height: "9.5",
		rx: "1.2"
	}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M3.5 3.25h5" })] }))
}, Eo = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "currentColor",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" })
});
function Do({ card: e }) {
	let { daemonText: t } = s();
	return /* @__PURE__ */ (0, W.jsx)("span", {
		className: "specs",
		"data-tip": e.args,
		children: e.specs.map((e, n) => {
			let r = t(e.text), [i, a] = e.kind === "size" ? r.split("×").map(Number) : [], o = e.kind === "size" ? i > a ? "landscape" : "portrait" : e.kind;
			return /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "spec",
				children: [To[o] ?? null, /* @__PURE__ */ (0, W.jsxs)("span", { children: [r, e.kind === "size" && /* @__PURE__ */ (0, W.jsx)("span", {
					className: "unit",
					children: "dp"
				})] })]
			}, n);
		})
	});
}
var Oo = (0, z.memo)(function({ card: e, fn: t, cursor: n = !1, returned: r = !1, actions: i }) {
	let { phrase: a, daemonText: o } = s(), c = (0, z.useRef)(null), l = (0, z.useRef)(null), u = (0, z.useRef)(null), d = (0, z.useRef)(null), f = (0, z.useRef)(null), p = !!(e.ok && e.imageUrl);
	(0, z.useLayoutEffect)(() => {
		if (!i) return;
		let t = new AbortController();
		return i.point(e.index, {
			stage: c.current,
			img: l.current,
			box: u.current,
			pick: d.current,
			marks: f.current
		}, t.signal), () => t.abort();
	}, [i, e.index]), (0, z.useLayoutEffect)(() => {
		let t = l.current;
		p ? (t.dataset.url !== e.imageUrl && (ge(t, e.imageUrl), u.current.classList.remove("on"), d.current.hidden = !0), t.hidden = !1) : t.hidden = !0;
	}, [p, e.imageUrl]);
	let m = !p && e.failure ? o(e.failure) : null;
	return /* @__PURE__ */ (0, W.jsxs)("article", {
		"data-i": e.index,
		"data-fn": t,
		className: [
			"card",
			e.isFocus && "focus",
			e.stale && "stale",
			!e.label && "noname",
			n && "cursor",
			r && "returned"
		].filter(Boolean).join(" "),
		children: [/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "label",
			children: [
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "fn",
					"data-tip": e.label ? e.label + "\n" + e.title : e.title,
					children: e.label
				}),
				/* @__PURE__ */ (0, W.jsxs)("button", {
					className: "go",
					type: "button",
					"data-tip": a("card.go.tip"),
					onClick: () => {
						x(e.index), i?.open(e.index);
					},
					children: [Eo, /* @__PURE__ */ (0, W.jsx)("span", {
						className: "go-t",
						children: a("card.go")
					})]
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "sub",
					children: /* @__PURE__ */ (0, W.jsx)(Do, { card: e })
				})
			]
		}), /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "cstage",
			ref: c,
			children: [
				/* @__PURE__ */ (0, W.jsx)("img", {
					alt: "",
					hidden: !0,
					ref: l
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "marks",
					"aria-hidden": "true",
					ref: f
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "box",
					ref: u
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "box pick",
					hidden: !0,
					ref: d
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: m ? "ph bad" : "ph",
					hidden: p,
					"data-tip": m ?? "",
					children: m ? /* @__PURE__ */ (0, W.jsx)("span", {
						className: "why",
						children: m
					}) : a("card.waiting")
				})
			]
		})]
	});
});
function ko({ group: e, marks: t = lo, actions: n }) {
	let { phrase: r } = s(), i = e.cards.every((e) => !e.label);
	return /* @__PURE__ */ (0, W.jsxs)("section", {
		className: i ? "group nameless" : "group",
		"data-fn": e.name,
		children: [/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "ghead",
			children: [/* @__PURE__ */ (0, W.jsx)("span", {
				className: "gn",
				"data-tip": e.name,
				children: e.name
			}), /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "m",
				children: [
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "n",
						children: r("board.count", { n: e.cards.length })
					}),
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "sc",
						hidden: !0
					}),
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "bad",
						children: e.failed ? `· ${r("board.failed", { n: e.failed })}` : ""
					})
				]
			})]
		}), /* @__PURE__ */ (0, W.jsx)("div", {
			className: "gbody",
			children: /* @__PURE__ */ (0, W.jsx)("div", {
				className: "board",
				children: e.cards.map((r) => /* @__PURE__ */ (0, W.jsx)(Oo, {
					card: r,
					fn: e.name,
					cursor: t.cursor === r.index,
					returned: t.returned === r.index,
					actions: n
				}, r.index))
			})
		})]
	});
}
function Ao({ board: e, screen: t, hosts: n, actions: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n?.cards), [l, u] = (0, z.useState)(null), f = n?.view ?? l, p = (0, z.useSyncExternalStore)(C, d), m = (0, z.useRef)({
		board: null,
		live: null
	}), g = (0, z.useMemo)(() => {
		let n = m.current;
		if (t === "focus" && e) return n.live = uo(e, e.focus)?.imageUrl ?? null, n.board;
		let r = e && uo(e, e.focus);
		return e && n.board?.file === e.file && n.live && r?.imageUrl === n.live ? {
			...n.board,
			focus: e.focus
		} : (n.board = e, n.live = null, e);
	}, [e, t]), v = g ? g.file + "|" + g.groups.map((e) => e.cards.map((e) => e.previewId).join(",")).join("|") : "";
	(0, z.useLayoutEffect)(() => {
		h();
	}, [v]);
	let y = (0, z.useRef)(g), b = (0, z.useRef)(i), x = (0, z.useRef)(0);
	y.current = g, b.current = i, (0, z.useLayoutEffect)(() => {
		f && (t !== null && (f.hidden = t !== "board"), t !== "focus" && (w(g), g && a && (x.current = So(a, g, i) || x.current)));
	}, [
		g,
		t,
		f,
		a
	]), (0, z.useEffect)(() => {
		if (!a) return;
		let e = () => {
			y.current && (x.current = So(a, y.current, b.current) || x.current);
		}, t = new ResizeObserver(() => {
			let t = a.clientWidth;
			t && t !== x.current && e();
		});
		return t.observe(a), _(e), () => {
			t.disconnect(), _(() => {});
		};
	}, [a]);
	let S = g && /* @__PURE__ */ (0, W.jsx)(z.Fragment, { children: g.groups.map((e, t) => /* @__PURE__ */ (0, W.jsx)(ko, {
		group: e,
		marks: p,
		actions: r
	}, t)) }, v);
	return n ? c(S, () => null) : /* @__PURE__ */ (0, W.jsx)("section", {
		id: "boardView",
		ref: u,
		children: c(S, (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
			className: "board",
			id: "cards",
			ref: e,
			children: t
		}))
	});
}
// src/components/StaleBanner.tsx
function jo({ rows: e, host: t }) {
	let { daemonText: n } = s(), { element: r, place: i } = o(t), a = (0, z.useRef)([]);
	e?.length && (a.current = e);
	let c = !!e?.length;
	return (0, z.useLayoutEffect)(() => {
		r && e && (r.classList.toggle("on", c), t && document.body.classList.toggle("stale", c));
	}, [
		r,
		t,
		e,
		c
	]), i(/* @__PURE__ */ (0, W.jsx)("div", {
		className: "in",
		children: /* @__PURE__ */ (0, W.jsx)("div", {
			className: "rows",
			id: "staleRows",
			children: a.current.map((e, t) => /* @__PURE__ */ (0, W.jsxs)("div", {
				className: "row",
				children: [/* @__PURE__ */ (0, W.jsx)("span", {
					className: "head",
					children: n(e.head)
				}), /* @__PURE__ */ (0, W.jsx)("span", {
					className: "why",
					children: e.why.map(n).join(" · ")
				})]
			}, t))
		})
	}), (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "stalebar",
		id: "staleBar",
		ref: e,
		children: t
	}));
}
// src/components/StatusPill.tsx
function Mo({ state: e, connection: t = null, host: n, bar: r }) {
	let { phrase: i, daemonText: a } = s(), { element: c, place: l } = o(n), u = e?.timing.find((e) => e.head), d = !!e?.timing.some((e) => e.over), f = !!e && (!!e.error || e.stale.length > 0 || !!e.board?.groups.some((e) => e.failed)), p = e ? e.busy ? "busy" : f ? "error" : d ? "over" : u ? "idle" : "none" : "none", m = e ? e.busy ? a(e.boardNote) : u ? u.text : "" : "";
	t === "restarting" && (p = "busy", m = i("status.restarting")), t === "lost" && (p = "error", m = i("status.lost.short"));
	let h = t === "restarting" || t !== "lost" && !!e?.busy;
	return (0, z.useLayoutEffect)(() => {
		c && (e || t) && (c.dataset.state = p);
	}, [
		c,
		e,
		t,
		p
	]), (0, z.useLayoutEffect)(() => {
		r && (e || t) && r.classList.toggle("busy", h);
	}, [
		r,
		e,
		t,
		h
	]), l(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsx)("span", {
			className: "st-dot",
			"aria-hidden": "true"
		}),
		/* @__PURE__ */ (0, W.jsx)("span", {
			className: "st-text",
			id: "statusText",
			children: m
		}),
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "pop",
			role: "tooltip",
			children: [
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "note",
					id: "note",
					children: a(e?.boardNote ?? null)
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "who",
					id: "who",
					children: a(e?.who ?? null)
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "settle",
					id: "settle",
					children: a(e?.settle ?? null)
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "timing",
					id: "timing",
					children: e?.timing.flatMap((e, t) => [/* @__PURE__ */ (0, W.jsx)("span", {
						className: e.over ? "over" : void 0,
						children: a(e.label)
					}, `k${t}`), /* @__PURE__ */ (0, W.jsx)("b", {
						className: e.over ? "over" : void 0,
						children: e.text
					}, `v${t}`)])
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "where",
					id: "where",
					children: e ? location.host : ""
				})
			]
		})
	] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "status",
		id: "status",
		ref: e,
		tabIndex: 0,
		"data-state": "none",
		"data-tip-card": !0,
		children: t
	}));
}
// src/tooltip-timing.ts
function No(e, t, n) {
	let r = null, i = null, a = null, o = -Infinity, s = () => {
		i &&= (t.clear(i.handle), null);
	}, c = () => {
		a != null && (t.clear(a), a = null);
	}, l = (e, t, i) => {
		s(), c(), r = {
			target: e,
			kind: t
		}, n.open(e, t, i);
	}, u = (e) => {
		c(), r && (r = null, o = t.now(), n.close(e));
	};
	return {
		hover(n, a) {
			if (r?.target === n) c();
			else if (i?.target !== n) {
				if (a === "card") return l(n, a, !1);
				if (r != null || t.now() - o < e.warm) return l(n, a, !0);
				s(), i = {
					target: n,
					handle: t.set(() => {
						i = null, l(n, a, !1);
					}, e.delay)
				};
			}
		},
		unhover(n) {
			i?.target === n && s(), r?.target === n && (r.kind === "card" ? (c(), a = t.set(() => {
				a = null, u(!1);
			}, e.grace)) : u(!1));
		},
		dismiss() {
			s(), u(!0), o = -Infinity;
		},
		get open() {
			return r?.target ?? null;
		}
	};
}
// src/components/Tooltip.tsx
var Po = "[data-tip], [data-tip-card]", Fo = 6, Io = 8, Lo = (e) => e.hasAttribute("data-tip-card") ? "card" : "tip";
function Ro(e) {
	let t = e instanceof Element ? e.closest(Po) : null;
	return t && (Lo(t) === "card" || t.dataset.tip) ? t : null;
}
function zo(e = document.body) {
	let t = e.ownerDocument, n = t.defaultView, r = t.documentElement;
	if (r.hasAttribute("data-tip-layer")) return () => {};
	r.setAttribute("data-tip-layer", "");
	let i = t.createElement("div");
	i.className = "tip", i.setAttribute("aria-hidden", "true");
	let a = t.createElement("div");
	a.id = "pvTipText", a.hidden = !0, e.append(i, a);
	let o = null, s = null, c = 0, l = null, u = (e) => {
		let t = e.getBoundingClientRect(), n = i.offsetWidth, a = i.offsetHeight, o = t.bottom + Fo + a <= r.clientHeight - Io || t.top - Fo - a < Io, s = o ? t.bottom + Fo : t.top - Fo - a, c = Math.max(Io, Math.min(t.left + t.width / 2 - n / 2, r.clientWidth - Io - n));
		i.style.translate = `${Math.round(c)}px ${Math.round(s)}px`, i.style.transformOrigin = `${Math.round(t.left + t.width / 2 - c)}px ${o ? 0 : "100%"}`;
	}, d = () => {
		if (c && n.cancelAnimationFrame(c), c = 0, !o) return;
		let e = o.dataset.tip;
		if (!o.isConnected || !e) return h.dismiss();
		i.textContent !== e && (i.textContent = e), u(o), c = n.requestAnimationFrame(d);
	}, f = () => {
		s && delete s.dataset.tipOpen, s = null;
	}, p = (t) => {
		o = null, c && n.cancelAnimationFrame(c), c = 0, i.classList.toggle("instant", t), delete i.dataset.open, i.parentElement !== e && e.append(i);
	}, m = (e) => parseFloat(n.getComputedStyle(r).getPropertyValue(e)) || 0, h = No({
		delay: m("--tooltip-delay"),
		warm: m("--duration-medium2"),
		grace: m("--duration-short3")
	}, {
		set: (e, t) => n.setTimeout(e, t),
		clear: (e) => n.clearTimeout(e),
		now: () => n.performance.now()
	}, {
		open(t, n, r) {
			if (n === "card") {
				p(!0), s = t, t.dataset.tipOpen = "";
				return;
			}
			f(), o = t;
			let a = t.closest("dialog") ?? e;
			i.parentElement !== a && a.append(i), i.textContent = t.dataset.tip ?? "", i.classList.toggle("instant", r), r || (i.classList.add("from"), u(t), i.offsetWidth, i.classList.remove("from")), i.dataset.open = "", d();
		},
		close(e) {
			f(), p(e);
		}
	}), g = (e) => {
		let t = e.dataset.tip;
		if (!t || t === e.getAttribute("aria-label") || t === e.textContent?.trim()) return;
		a.textContent = t;
		let n = (e.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
		n.includes(a.id) || e.setAttribute("aria-describedby", [...n, a.id].join(" "));
	}, _ = (e) => {
		let t = (e.getAttribute("aria-describedby") ?? "").split(" ").filter((e) => e && e !== a.id);
		t.length ? e.setAttribute("aria-describedby", t.join(" ")) : e.removeAttribute("aria-describedby");
	}, v = (e, t) => !(t instanceof Node && e.contains(t)), y = [
		["pointerover", (e) => {
			let t = e;
			if (t.pointerType === "touch" || t.buttons !== 0) return;
			let n = Ro(e.target);
			n && h.hover(n, Lo(n));
		}],
		["pointerout", (e) => {
			let n = Ro(e.target);
			n && v(n, e.relatedTarget) && (Lo(n) === "card" && n.contains(t.activeElement) || h.unhover(n));
		}],
		["focusin", (e) => {
			let t = Ro(e.target);
			if (!t) return;
			if (Lo(t) === "card") return h.hover(t, "card");
			g(t);
			let n = l != null && t.contains(l);
			t === e.target && !n && t.matches(":focus-visible") && h.hover(t, "tip");
		}],
		["focusout", (e) => {
			let t = Ro(e.target);
			t && v(t, e.relatedTarget) && (_(t), h.unhover(t));
		}],
		[
			"pointerdown",
			(e) => {
				l = e.target instanceof Node ? e.target : null, s && e.target instanceof Node && s.contains(e.target) || h.dismiss();
			},
			{ capture: !0 }
		],
		[
			"keydown",
			(e) => {
				l = null;
				let n = h.open;
				n && (e.key === "Escape" || !n.contains(t.activeElement)) && h.dismiss();
			},
			{ capture: !0 }
		],
		[
			"scroll",
			() => {
				h.open && h.dismiss();
			},
			{
				capture: !0,
				passive: !0
			}
		]
	];
	for (let [e, n, r] of y) t.addEventListener(e, n, r);
	return () => {
		h.dismiss();
		for (let [e, n, r] of y) t.removeEventListener(e, n, r);
		i.remove(), a.remove(), r.removeAttribute("data-tip-layer");
	};
}
function Bo() {
	return (0, z.useEffect)(() => zo(), []), null;
}
// src/components/PointOverlay.tsx
var Vo = {
	choose() {},
	cancel() {},
	follow() {},
	pick() {},
	peek() {},
	jump() {},
	close() {}
}, Q = (e) => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), Ho = Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })), Uo = Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
	/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "2",
		y: "3",
		width: "12",
		height: "10",
		rx: "1.5"
	}),
	/* @__PURE__ */ (0, W.jsx)("path", { d: "M2.5 11.5L6 8l2.5 2.5 2-2 3 3" }),
	/* @__PURE__ */ (0, W.jsx)("circle", {
		cx: "10.5",
		cy: "6",
		r: "0.75",
		fill: "currentColor",
		stroke: "none"
	})
] })), Wo = {
	width: Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5" })),
	height: Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" })),
	size: Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M2.5 6V2.5H6M10 13.5h3.5V10" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M2.5 2.5l11 11" })] })),
	padding: Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "2.5",
		y: "2.5",
		width: "11",
		height: "11",
		rx: "1.5"
	}), /* @__PURE__ */ (0, W.jsx)("rect", {
		x: "5.5",
		y: "5.5",
		width: "5",
		height: "5",
		rx: "0.5",
		strokeDasharray: "1.5 1.5"
	})] })),
	click: Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M5 2.5l7.5 4.8-3.4.9 2 3.4-1.6.9-2-3.4L5 11.5z" })),
	text: Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M3.5 3.5h9M8 3.5v9M6 12.5h4" })),
	color: Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M8 2.5S4 7 4 9.75a4 4 0 0 0 8 0C12 7 8 2.5 8 2.5z" }))
};
function Go(e) {
	let t = /#L(\d+)$/.exec(e), n = e.replace(/^@/, "").replace(/#L\d+$/, "");
	return t ? `${n.slice(n.lastIndexOf("/") + 1)}:${t[1]}` : n;
}
function Ko(e, t) {
	let n = t && e.startsWith(t + "/") ? e.slice(t.length + 1) : e, r = n.lastIndexOf("/") + 1, i = n.indexOf("/src/");
	return (i > 0 && i < r ? n.slice(0, i) + "/…/" : n.slice(0, r)) + n.slice(r);
}
function qo(e, t) {
	let n = (e.uchain || e.chain || []).slice(-6).join(" › ");
	return (t.ref ? [
		t.ref,
		e.name,
		n
	] : [t.msg, n]).filter(Boolean).join("\n");
}
var Jo = [.5, 3.2], Yo = 2, Xo = (e) => String(Math.round(e * 10) / 10), Zo = () => typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, Qo = (e) => {
	e.button === 0 && e.target.closest("button") && e.preventDefault();
};
function $o({ row: e, here: t, actions: n, children: r }) {
	return /* @__PURE__ */ (0, W.jsxs)("li", {
		className: `pc-node${t ? " here" : ""}`,
		"data-id": e.id,
		children: [/* @__PURE__ */ (0, W.jsx)("div", {
			className: "pc-row",
			onMouseEnter: () => n.peek(e),
			onMouseLeave: () => n.peek(null),
			children: /* @__PURE__ */ (0, W.jsx)("button", {
				type: "button",
				className: "pc-pick",
				"aria-current": t ? "true" : void 0,
				onFocus: () => n.peek(e),
				onBlur: () => n.peek(null),
				onClick: () => n.pick(e),
				children: e.name
			})
		}), r]
	});
}
function es({ tree: e, actions: t, settled: n }) {
	let { ups: r, here: i, before: a, after: o, downs: s } = e, [c, l] = (0, z.useState)(null), [u, d] = (0, z.useState)(!1), f = (0, z.useRef)(null);
	(0, z.useLayoutEffect)(() => {
		let e = f.current;
		if (e && e.here !== i.id) {
			d(!s.some((t) => t.id === e.here));
			let t = [
				...a,
				...o,
				...s
			], n = new Set([
				...r,
				i,
				...t
			].map((e) => e.id)), c = e.downs.filter((e) => !n.has(e.id));
			l(c.length && t.some((t) => t.id === e.here) ? {
				at: e.here,
				rows: c
			} : null);
		}
		f.current = {
			here: i.id,
			downs: s
		};
	}, [i.id]);
	let p = (e) => c?.at === e.id ? /* @__PURE__ */ (0, W.jsx)("div", {
		className: "pc-foldout",
		inert: !0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && (l(null), n());
		},
		children: /* @__PURE__ */ (0, W.jsx)("ul", {
			className: "pc-group",
			children: c.rows.map((e) => /* @__PURE__ */ (0, W.jsx)($o, {
				row: e,
				actions: t
			}, e.id))
		})
	}, `fold-${e.id}`) : void 0, m = (e) => /* @__PURE__ */ (0, W.jsx)($o, {
		row: e,
		actions: t,
		children: p(e)
	}, e.id), h = s.length ? /* @__PURE__ */ (0, W.jsx)("div", {
		className: u ? "pc-unfold" : void 0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && n();
		},
		children: /* @__PURE__ */ (0, W.jsx)("ul", {
			className: "pc-group",
			children: s.map(m)
		})
	}, `unfold-${i.id}`) : null, g = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		a.map(m),
		/* @__PURE__ */ (0, W.jsx)($o, {
			row: i,
			here: !0,
			actions: t,
			children: h
		}, i.id),
		o.map(m)
	] }), _ = Math.max(0, r.length - Yo), v = r.slice(_).reduceRight((e, n) => /* @__PURE__ */ (0, W.jsx)($o, {
		row: n,
		actions: t,
		children: /* @__PURE__ */ (0, W.jsx)("ul", {
			className: "pc-group",
			children: e
		})
	}, n.id), g);
	return /* @__PURE__ */ (0, W.jsxs)("ul", {
		className: "pc-tree",
		children: [r.slice(0, _).map((e) => /* @__PURE__ */ (0, W.jsx)($o, {
			row: e,
			actions: t
		}, e.id)), v]
	});
}
function ts({ say: e }) {
	let { phrase: t } = s();
	return e.copied === !1 ? e.again ? /* @__PURE__ */ (0, W.jsx)("button", {
		type: "button",
		className: "pc-rescue",
		"data-tip": t("point.card.retry.title", { ref: e.ref ?? "" }),
		onClick: e.again,
		children: t("point.card.retry")
	}) : /* @__PURE__ */ (0, W.jsx)("span", {
		className: "pc-rescue off",
		children: t("point.card.blocked")
	}) : null;
}
var ns = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" })
}), rs = Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M8 4.5v9" })] }));
function is({ origin: e }) {
	let { phrase: t } = s();
	return e ? e === "compose" ? /* @__PURE__ */ (0, W.jsxs)("span", {
		className: "pc-chip compose",
		"data-tip": t("point.card.compose.title"),
		children: [ns, t("point.card.compose")]
	}) : e === "library" ? /* @__PURE__ */ (0, W.jsxs)("span", {
		className: "pc-chip library",
		"data-tip": t("point.card.library.title"),
		children: [rs, t("point.card.library")]
	}) : /* @__PURE__ */ (0, W.jsx)("span", {
		className: "pc-chip module",
		"data-tip": t("point.card.module.title", { module: e.module }),
		children: e.module
	}) : null;
}
function as({ box: e }) {
	let t = e.width > 0 && e.height > 0 ? e.width / e.height : 1, n = Math.min(Jo[1], Math.max(Jo[0], t));
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "pc-size",
		children: [/* @__PURE__ */ (0, W.jsx)("div", {
			className: "pc-glyph",
			children: /* @__PURE__ */ (0, W.jsx)("div", {
				className: `pc-shape${e.padded ? " padded" : ""}`,
				style: { "--ratio": n },
				children: e.padded && /* @__PURE__ */ (0, W.jsx)("i", {})
			})
		}), /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "pc-dims",
			children: [
				Xo(e.width),
				/* @__PURE__ */ (0, W.jsx)("i", { children: "×" }),
				Xo(e.height),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "pc-unit",
					children: e.unit
				})
			]
		})]
	});
}
function os(e) {
	return e.sizes?.length ? e.sizes.length === 2 ? "size" : e.sizes[0] : e.color ? "color" : {
		padding: "padding",
		clickable: "click",
		text: "text"
	}[e.name] ?? null;
}
function ss({ modifiers: e }) {
	let { phrase: t } = s();
	return /* @__PURE__ */ (0, W.jsx)("div", {
		className: "pc-mods",
		children: /* @__PURE__ */ (0, W.jsx)("ol", {
			className: "pc-scroll",
			tabIndex: 0,
			"aria-label": t("point.card.modifiers"),
			children: e.map((e, n) => {
				let r = os(e);
				return /* @__PURE__ */ (0, W.jsxs)("li", { children: [
					r ? /* @__PURE__ */ (0, W.jsx)("span", {
						className: "pc-kind",
						"data-tip": t(`point.card.kind.${r}`),
						"aria-label": t(`point.card.kind.${r}`),
						children: Wo[r]
					}) : /* @__PURE__ */ (0, W.jsx)("span", { className: "pc-kind" }),
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "pc-mod-name",
						children: e.name
					}),
					(e.value || e.color) && /* @__PURE__ */ (0, W.jsxs)("span", {
						className: "pc-mod-value",
						"data-tip": e.value,
						children: [e.color && /* @__PURE__ */ (0, W.jsx)("i", {
							className: "pc-swatch",
							style: { background: e.color }
						}), /* @__PURE__ */ (0, W.jsx)("span", { children: e.value })]
					})
				] }, `${n}-${e.name}`);
			})
		})
	});
}
function cs({ card: e, actions: t = Vo }) {
	let { phrase: n } = s(), { node: r, say: i, box: a, tree: o, modifiers: c, previews: l, origin: u } = e, d = (0, z.useRef)(null), f = (0, z.useRef)(!1), p = (e) => {
		let t = d.current, n = t?.querySelector(".pc-node.here > .pc-row");
		if (!t || !n) return;
		let r = t.scrollTop + n.getBoundingClientRect().top - t.getBoundingClientRect().top - (t.clientHeight - n.offsetHeight) / 2;
		t.scrollTo({
			top: r,
			behavior: e && !Zo() ? "smooth" : "auto"
		});
	}, m = o?.here.id;
	(0, z.useLayoutEffect)(() => {
		p(f.current), f.current = !0;
	}, [m]);
	let [h, g] = (0, z.useState)(!1);
	(0, z.useEffect)(() => g(!1), [m, r.lineNumber]);
	let _ = i.file ? `${i.file.slice(i.file.lastIndexOf("/") + 1)}:${r.lineNumber}` : i.ref ? Go(i.ref) : "", v = l.length > 1, y = v ? n("point.card.previews", { n: l.length }) : l[0] && n("point.card.jump", { name: l[0].fn }), b = m ?? `${r.name}:${r.lineNumber}`;
	return /* @__PURE__ */ (0, W.jsx)("section", {
		className: "point-card",
		"aria-label": n("point.card.label"),
		onMouseDown: Qo,
		children: /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "pc-body",
			children: [
				/* @__PURE__ */ (0, W.jsxs)("header", {
					className: "pc-head",
					children: [
						/* @__PURE__ */ (0, W.jsxs)("div", {
							className: "pc-id pc-swap",
							"data-tip": qo(r, i),
							children: [/* @__PURE__ */ (0, W.jsxs)("span", {
								className: "pc-nameline",
								children: [/* @__PURE__ */ (0, W.jsx)("span", {
									className: "pc-name",
									children: r.name || r.fileName
								}), /* @__PURE__ */ (0, W.jsx)(is, { origin: u })]
							}), i.ref && /* @__PURE__ */ (0, W.jsxs)("span", {
								className: "pc-refline",
								children: [/* @__PURE__ */ (0, W.jsx)("span", {
									className: "pc-ref",
									children: _
								}), /* @__PURE__ */ (0, W.jsx)(ts, { say: i })]
							})]
						}, `id-${b}`),
						y && /* @__PURE__ */ (0, W.jsxs)("button", {
							type: "button",
							className: "pc-jump",
							"data-tip": y,
							"aria-label": y,
							"aria-expanded": v ? h : void 0,
							onClick: () => v ? g((e) => !e) : t.jump(l[0]),
							children: [Uo, v && /* @__PURE__ */ (0, W.jsx)("span", { children: l.length })]
						}),
						/* @__PURE__ */ (0, W.jsx)("button", {
							type: "button",
							className: "pc-close",
							"data-tip": n("point.card.close"),
							"aria-label": n("point.card.close"),
							onClick: t.close,
							children: Ho
						})
					]
				}),
				v && /* @__PURE__ */ (0, W.jsx)("div", {
					className: "pc-fold",
					"data-open": h || void 0,
					inert: !h,
					children: /* @__PURE__ */ (0, W.jsx)("ul", {
						className: "pc-previews",
						children: l.map((e) => /* @__PURE__ */ (0, W.jsx)("li", { children: /* @__PURE__ */ (0, W.jsxs)("button", {
							type: "button",
							className: "pc-preview",
							"data-tip": `${e.fn} — ${e.rel}`,
							onClick: () => t.jump(e),
							children: [Uo, /* @__PURE__ */ (0, W.jsx)("span", { children: e.fn })]
						}) }, `${e.file}#${e.fn}`))
					})
				}),
				!i.ref && /* @__PURE__ */ (0, W.jsx)("p", {
					className: "pc-msg",
					children: i.msg
				}),
				o && /* @__PURE__ */ (0, W.jsx)("div", {
					className: "pc-panel pc-tree-panel",
					children: /* @__PURE__ */ (0, W.jsx)("div", {
						className: "pc-scroll",
						ref: d,
						children: /* @__PURE__ */ (0, W.jsx)(es, {
							tree: o,
							actions: t,
							settled: () => p(!0)
						})
					})
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "pc-panel pc-detail",
					children: /* @__PURE__ */ (0, W.jsxs)("div", {
						className: "pc-detail-in pc-swap",
						children: [/* @__PURE__ */ (0, W.jsx)(as, { box: a }), c && c.length > 0 && /* @__PURE__ */ (0, W.jsx)(ss, { modifiers: c })]
					}, `detail-${b}`)
				})
			]
		})
	});
}
function ls({ room: e, shot: t, card: n, space: r }) {
	let i = t.left + t.width + r.gap;
	return {
		left: i + n.width <= e.right - r.edge ? i : Math.max(e.left + r.edge, t.left - r.gap - n.width),
		top: Math.max(r.edge, t.top)
	};
}
var us = (e, t) => parseFloat(getComputedStyle(e).getPropertyValue(t)) || 0, ds = (e) => {
	let t = document.getElementById(e);
	return t && !t.hidden && t.offsetWidth ? t.getBoundingClientRect() : null;
};
function fs({ host: e, shot: t, leaving: n = !1, onLeft: r, children: i }) {
	let a = (0, z.useRef)(null), o = (0, z.useRef)(r);
	o.current = r;
	let [s, c] = (0, z.useState)(0), [l, u] = (0, z.useState)(!1);
	(0, z.useLayoutEffect)(() => {
		let e = a.current?.querySelector(".pc-body");
		if (!e) return;
		let t = 0, n = new ResizeObserver(() => {
			let n = e.getAnimations({ subtree: !0 }).filter((e) => e.playState === "running" && e instanceof CSSTransition && e.transitionProperty === "grid-template-rows"), r = ++t;
			n.length ? Promise.all(n.map((e) => e.finished.catch(() => {}))).then(() => {
				r === t && c(e.offsetHeight);
			}) : c(e.offsetHeight);
		});
		return n.observe(e), c(e.offsetHeight), () => {
			t = -1, n.disconnect();
		};
	}, []), (0, z.useLayoutEffect)(() => {
		let n = a.current;
		if (!n) return;
		let r = {
			gap: us(n, "--space-16"),
			edge: us(n, "--space-8")
		}, i = 0, o = "", s = () => {
			let a = t(), c = e.getBoundingClientRect(), l = "hidden";
			if (a && a.width) {
				let t = ds("rail"), i = ls({
					room: {
						left: Math.max(0, (t?.right ?? 0) - c.left),
						right: Math.min(e.clientWidth, innerWidth - c.left)
					},
					shot: {
						left: a.left - c.left,
						top: a.top - c.top,
						width: a.width,
						height: a.height
					},
					card: { width: n.offsetWidth },
					space: r
				});
				l = `${Math.round(i.left)},${Math.round(i.top)},${i.left < a.left - c.left ? "left" : "right"}`;
			}
			if (l !== o) {
				if (o = l, l === "hidden") n.style.visibility = "hidden";
				else {
					let [e, t, r] = l.split(",");
					n.style.left = e + "px", n.style.top = t + "px", n.dataset.side = r, n.style.visibility = "";
				}
			}
			i = requestAnimationFrame(s);
		};
		s();
		let c = requestAnimationFrame(() => u(!0));
		return () => {
			cancelAnimationFrame(i), cancelAnimationFrame(c);
		};
	}, [e, t]), (0, z.useEffect)(() => {
		let e = a.current;
		if (!n || !e) return;
		let t = !0;
		return (e.getAnimations().find((e) => e instanceof CSSTransition && e.transitionProperty === "opacity")?.finished ?? Promise.resolve()).catch(() => {}).then(() => {
			t && o.current?.();
		}), () => {
			t = !1;
		};
	}, [n]);
	let d = { "--h": s ? `${s}px` : void 0 };
	return /* @__PURE__ */ (0, W.jsx)("div", {
		ref: a,
		className: "pc-float",
		style: d,
		"data-placed": l || void 0,
		"data-leaving": n || void 0,
		inert: n,
		"aria-hidden": n || void 0,
		children: i
	});
}
function ps({ host: e, shot: t, card: n, actions: r }) {
	let i = (0, z.useRef)(/* @__PURE__ */ new WeakMap()), a = (0, z.useRef)(0), o = (0, z.useRef)(null), [s, c] = (0, z.useState)(!0), l = !!(e && t && n);
	e && t && n && (o.current = {
		host: e,
		shot: t,
		card: n
	}, s && c(!1));
	let u = o.current;
	return !u || s ? null : (i.current.has(u.shot) || i.current.set(u.shot, ++a.current), (0, Zi.createPortal)(/* @__PURE__ */ (0, W.jsx)(fs, {
		host: u.host,
		shot: u.shot,
		leaving: !l,
		onLeft: () => c(!0),
		children: /* @__PURE__ */ (0, W.jsx)(cs, {
			card: u.card,
			actions: r
		})
	}, i.current.get(u.shot)), u.host));
}
function ms({ actions: e }) {
	let { host: t, shot: n, card: r } = (0, z.useSyncExternalStore)(er.subscribe, er.get);
	return /* @__PURE__ */ (0, W.jsx)(ps, {
		host: t,
		shot: n,
		card: r,
		actions: e
	});
}
function hs({ choice: e, repo: t, host: n, actions: r = Vo }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), l = (0, z.useRef)(e);
	e && (l.current = e);
	let u = l.current;
	return (0, z.useLayoutEffect)(() => {
		a && (a.classList.toggle("on", !!e), a.setAttribute("aria-hidden", String(!e)), e ? r.follow(a) : a.contains(document.activeElement) && document.activeElement.blur());
	}, [e, a]), c(u && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsx)("h2", { children: i("choose.title", {
			file: u.fileName,
			n: u.candidates.length
		}) }),
		/* @__PURE__ */ (0, W.jsx)("p", { children: i("choose.sub") }),
		u.candidates.map((e) => /* @__PURE__ */ (0, W.jsx)("button", {
			type: "button",
			className: "opt",
			"data-tip": e,
			onClick: () => r.choose(e),
			children: Ko(e.startsWith(u.repoRoot + "/") ? e.slice(u.repoRoot.length + 1) : e, t)
		}, e)),
		/* @__PURE__ */ (0, W.jsx)("button", {
			type: "button",
			className: "cancel",
			onClick: r.cancel,
			children: i("choose.cancel")
		})
	] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "chooser",
		id: "chooser",
		role: "dialog",
		"aria-label": i("choose.label"),
		"aria-hidden": "true",
		ref: e,
		children: t
	}));
}
// src/components/VacantTab.tsx
function gs({ screen: e, vacant: t, host: n }) {
	let { phrase: r, daemonText: i } = s(), { element: a, place: c } = o(n);
	return (0, z.useLayoutEffect)(() => {
		a && e !== null && (a.hidden = e !== "vacant");
	}, [e, a]), c(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("p", {
		className: "vacant-msg",
		id: "vacantMsg",
		children: i(t)
	}), /* @__PURE__ */ (0, W.jsx)("p", {
		className: "vacant-hint",
		children: r("vacant.hint")
	})] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("section", {
		id: "vacantView",
		className: "vacant",
		ref: e,
		children: t
	}));
}
// src/components/WorkspaceShell.tsx
function _s() {
	let { phrase: e } = s();
	return {
		text: (t) => ({
			"data-t": t,
			children: e(t)
		}),
		tip: (t) => ({
			"data-t-data-tip": t,
			"data-tip": e(t)
		}),
		label: (t) => ({
			"data-t-aria-label": t,
			"aria-label": e(t)
		})
	};
}
var vs = ({ id: e, hidden: t }) => /* @__PURE__ */ (0, W.jsxs)("div", {
	className: "unit",
	id: e,
	hidden: t,
	children: [
		/* @__PURE__ */ (0, W.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "shell" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "home" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "outline" }),
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "stage",
			children: [
				/* @__PURE__ */ (0, W.jsx)("img", {
					className: "ly l0",
					alt: ""
				}),
				/* @__PURE__ */ (0, W.jsx)("div", { className: "veil" }),
				/* @__PURE__ */ (0, W.jsx)("img", {
					className: "ly l1",
					alt: ""
				}),
				/* @__PURE__ */ (0, W.jsx)("div", { className: "crease" }),
				/* @__PURE__ */ (0, W.jsx)("div", { className: "cam" })
			]
		}),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "tick t-top" }),
		/* @__PURE__ */ (0, W.jsx)("div", { className: "tick t-bot" })
	]
});
function ys() {
	let e = _s();
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "ruler",
		id: "ruler",
		hidden: !0,
		children: [
			/* @__PURE__ */ (0, W.jsxs)("svg", {
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, W.jsx)("path", {
					className: "ext",
					id: "rlExt"
				}), /* @__PURE__ */ (0, W.jsx)("path", {
					className: "dim",
					id: "rlDim"
				})]
			}),
			/* @__PURE__ */ (0, W.jsx)("input", {
				className: "rl-badge",
				id: "rlW",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.w.label"),
				...e.tip("size.w.tip")
			}),
			/* @__PURE__ */ (0, W.jsx)("input", {
				className: "rl-badge",
				id: "rlH",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.h.label"),
				...e.tip("size.h.tip")
			})
		]
	});
}
function bs({ marks: e = Cs() }) {
	return /* @__PURE__ */ (0, W.jsx)("div", {
		className: "resize-scene",
		id: "resizeScene",
		hidden: !0,
		children: /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "resize-geometry",
			id: "resizeGeometry",
			children: [
				/* @__PURE__ */ (0, W.jsx)(vs, { id: "ua" }),
				/* @__PURE__ */ (0, W.jsx)(vs, {
					id: "ub",
					hidden: !0
				}),
				/* @__PURE__ */ (0, W.jsx)(ys, {}),
				e,
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "rig",
					id: "rig",
					hidden: !0,
					children: /* @__PURE__ */ (0, W.jsx)("div", {
						className: "lift",
						children: /* @__PURE__ */ (0, W.jsxs)("div", {
							className: "space",
							children: [
								/* @__PURE__ */ (0, W.jsx)("div", { className: "plate" }),
								/* @__PURE__ */ (0, W.jsxs)("div", {
									className: "slab base",
									children: [/* @__PURE__ */ (0, W.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, W.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "cast" }),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, W.jsx)("div", {
										className: "face rear",
										children: /* @__PURE__ */ (0, W.jsx)("div", { className: "lit" })
									})]
								}),
								/* @__PURE__ */ (0, W.jsxs)("div", {
									className: "slab leaf",
									children: [/* @__PURE__ */ (0, W.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, W.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, W.jsxs)("div", {
										className: "face rear",
										children: [
											/* @__PURE__ */ (0, W.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, W.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, W.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, W.jsx)("div", { className: "edge ring" })
										]
									})]
								}),
								/* @__PURE__ */ (0, W.jsx)("div", { className: "spine" }),
								/* @__PURE__ */ (0, W.jsx)("div", { className: "crease" }),
								/* @__PURE__ */ (0, W.jsx)("div", { className: "tick r-top" }),
								/* @__PURE__ */ (0, W.jsx)("div", { className: "tick r-bot" })
							]
						})
					})
				})
			]
		})
	});
}
var xs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "workspace-loading",
	id: "workspaceLoading",
	role: "status",
	hidden: !0,
	ref: e,
	children: t
}), Ss = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "inset-overlay",
	id: "insetOverlay",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), Cs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "inset-marks",
	id: "insetMarks",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), ws = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "sys-ui",
	id: "sysUiCtl",
	role: "group",
	"data-t-aria-label": "systemUi.label",
	hidden: !0,
	ref: e,
	children: t
}), Ts = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "zoom at-fit",
	id: "zoomCtl",
	role: "group",
	"data-t-aria-label": "zoom.label",
	ref: e,
	children: t
});
function Es({ loading: e = xs(), inset: t = Ss() }) {
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "stage",
		id: "stage",
		children: [
			/* @__PURE__ */ (0, W.jsx)("img", {
				id: "shot",
				alt: "preview"
			}),
			e,
			t,
			/* @__PURE__ */ (0, W.jsx)("div", {
				className: "marks",
				id: "marks",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, W.jsx)("div", {
				className: "box",
				id: "box"
			}),
			/* @__PURE__ */ (0, W.jsx)("div", {
				className: "box pick",
				id: "pickBox",
				hidden: !0
			})
		]
	});
}
function Ds({ loading: e, inset: t, marks: n }) {
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "wrap",
		children: [/* @__PURE__ */ (0, W.jsx)(bs, { marks: n }), /* @__PURE__ */ (0, W.jsx)(Es, {
			loading: e,
			inset: t
		})]
	});
}
var Os = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "pn-fold",
	id: "pnFold",
	ref: e,
	children: t
}), ks = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "dock-seg",
	id: "devCtl",
	role: "group",
	"data-t-aria-label": "posture.label",
	hidden: !0,
	ref: e,
	children: t
}), As = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "pn-sl",
	id: "pnSl",
	role: "group",
	"data-t-aria-label": "size.custom.label",
	hidden: !0,
	ref: e,
	children: t
});
function js({ menu: e = Os(), posture: t = ks(), sliders: n = As(), systemUi: r = ws(), zoom: i = Ts() }) {
	return /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		e,
		t,
		n,
		r,
		i
	] });
}
// src/components/Dock.tsx
var $ = (e, t) => (0, z.useSyncExternalStore)(e.view.subscribe, () => e.view.get()[t]), Ms = (e) => /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), Ns = Ms(/* @__PURE__ */ (0, W.jsxs)("g", {
	className: "turn",
	children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "6.5",
		y: "3",
		width: "7",
		height: "14",
		rx: "1.6"
	}), /* @__PURE__ */ (0, W.jsx)("circle", {
		cx: "10",
		cy: "5.8",
		r: ".6",
		fill: "currentColor"
	})]
})), Ps = Ms(/* @__PURE__ */ (0, W.jsxs)("g", {
	className: "fold-ic",
	children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" })]
})), Fs = Ms(/* @__PURE__ */ (0, W.jsxs)("g", {
	className: "unfold-ic",
	children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" })]
})), Is = Ms(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
	x: "3.5",
	y: "4",
	width: "13",
	height: "12",
	rx: "1.5"
}), /* @__PURE__ */ (0, W.jsx)("path", {
	d: "M10 4v12",
	strokeDasharray: "1.6 1.6"
})] })), Ls = /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "tb-chev",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "m4.5 6.5 3.5 3.5 3.5-3.5" })
}), Rs = ({ dev: e }) => /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "pn-sil",
	viewBox: "0 0 20 20",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: we(R[e]) }
}), zs = [
	"portrait",
	"landscape-left",
	"landscape-right"
];
function Bs(e, t, n) {
	return [
		"ArrowDown",
		"ArrowUp",
		"Home",
		"End"
	].includes(e.key) ? (e.preventDefault(), e.stopPropagation(), e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : (n + (e.key === "ArrowUp" ? -1 : 1) + t.length) % t.length) : -1;
}
function Vs({ dock: e }) {
	let { phrase: t } = s(), n = $(e, "checked"), r = $(e, "rows"), i = $(e, "locked"), a = (0, z.useRef)(null), o = (t, n = !1) => {
		e.pick(t, n);
		let r = document.activeElement;
		r instanceof HTMLElement && r.matches("#pnSl [role=\"slider\"]") && r.blur();
	}, c = (a, s, c = !1) => {
		let l = R[a];
		return /* @__PURE__ */ (0, W.jsxs)("button", {
			className: c ? "pn-it mono" : "pn-it",
			type: "button",
			role: "radio",
			"data-sel": a,
			"aria-checked": a === n,
			"data-tip": l ? l.name : s && t(s),
			disabled: i,
			onClick: () => {
				o(a), e.setMenu(!1);
			},
			children: [
				l && /* @__PURE__ */ (0, W.jsx)(Rs, { dev: a }),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "nm",
					children: Ce(a)
				}),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "d",
					children: r[a] ?? ""
				})
			]
		}, a);
	};
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "pn-pick",
		id: "pnPick",
		role: "radiogroup",
		"aria-label": t("panel.pick"),
		ref: a,
		onKeyDown: (e) => {
			let t = [...a.current.querySelectorAll("[data-sel]")], n = t.indexOf(e.target);
			if (n < 0) return;
			let r = Bs(e, t, n);
			r < 0 || (t[r].focus(), o(t[r].dataset.sel, !0));
		},
		onPointerDown: e.cancelRuler,
		children: [/* @__PURE__ */ (0, W.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, W.jsx)("h4", {
				className: "pn-h",
				children: t("panel.size")
			}), /* @__PURE__ */ (0, W.jsxs)("div", {
				className: "pn-list",
				children: [
					c("original", "size.original.tip", !0),
					c("narrow", "size.narrow.tip"),
					c("foldable", "size.foldable.tip"),
					c("custom", "size.custom.tip")
				]
			})]
		}), /* @__PURE__ */ (0, W.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, W.jsx)("h4", {
				className: "pn-h",
				children: t("panel.device")
			}), /* @__PURE__ */ (0, W.jsx)("div", {
				className: "pn-list",
				children: De.map(({ group: e, ids: t }) => /* @__PURE__ */ (0, W.jsxs)(z.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("h5", {
					className: "pn-g",
					children: e
				}), t.map((e) => c(e))] }, e))
			})]
		})]
	});
}
function Hs({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "menu"), c = $(e, "locked"), l = $(e, "checked"), u = $(e, "sumTitle"), d = (0, z.useRef)(null), f = (0, z.useRef)(null);
	return (0, z.useLayoutEffect)(() => {
		r?.classList.toggle("open", a), !a && f.current?.contains(document.activeElement) && d.current?.focus({ preventScroll: !0 });
	}, [r, a]), i(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsxs)("button", {
		className: l === "original" ? "tb-btn pn-sum mono" : "tb-btn pn-sum",
		id: "pnSum",
		type: "button",
		"aria-haspopup": "true",
		"aria-expanded": a,
		"aria-controls": "pnBody",
		"data-tip": u || n("panel.pick"),
		disabled: c,
		ref: d,
		onClick: () => e.setMenu(!a),
		children: [
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "pn-sum-sil",
				children: R[l] && /* @__PURE__ */ (0, W.jsx)(Rs, { dev: l })
			}),
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "nm",
				children: l && Ce(l)
			}),
			Ls
		]
	}), /* @__PURE__ */ (0, W.jsx)("div", {
		className: "pn-body",
		id: "pnBody",
		inert: !a,
		ref: f,
		children: /* @__PURE__ */ (0, W.jsx)(Vs, { dock: e })
	})] }), Os);
}
function Us({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "posture"), c = $(e, "locked"), l = $(e, "orientMenu"), u = $(e, "foldable"), d = $(e, "folded"), f = $(e, "orientFixed"), p = $(e, "orientation"), m = $(e, "hinge"), h = (0, z.useRef)(null), g = (0, z.useRef)(null);
	(0, z.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), (0, z.useLayoutEffect)(() => {
		let e = [...g.current?.querySelectorAll("[data-orientation]") ?? []];
		l ? (e.find((e) => e.getAttribute("aria-checked") === "true") ?? e[0])?.focus() : g.current?.contains(document.activeElement) && h.current?.focus({ preventScroll: !0 });
	}, [l]);
	let _ = (t) => {
		if (t.key === "Tab") {
			e.setOrientMenu(!1);
			return;
		}
		let n = [...g.current.querySelectorAll("[data-orientation]")], r = Bs(t, n, n.indexOf(document.activeElement));
		r >= 0 && n[r].focus();
	}, v = n("posture.orientation.tip", { orientation: n(`posture.${p}`) }), y = n(d ? "posture.unfold" : "posture.fold");
	return i(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "orientation-pick",
			id: "dcOrientation",
			hidden: f,
			children: [/* @__PURE__ */ (0, W.jsxs)("button", {
				className: "tb-btn",
				id: "dcRot",
				type: "button",
				"data-orientation": p,
				"aria-haspopup": "menu",
				"aria-expanded": l,
				"aria-controls": "dcOrientMenu",
				"data-tip": v,
				"aria-label": v,
				disabled: c,
				ref: h,
				onClick: () => e.setOrientMenu(!l),
				onKeyDown: (t) => {
					(t.key === "ArrowDown" || t.key === "ArrowUp") && (t.preventDefault(), t.stopPropagation(), e.setOrientMenu(!0));
				},
				children: [Ns, Ls]
			}), /* @__PURE__ */ (0, W.jsx)("div", {
				className: l ? "zoom-menu on" : "zoom-menu",
				id: "dcOrientMenu",
				role: "menu",
				"aria-label": n("posture.orientation"),
				inert: !l,
				ref: g,
				onKeyDown: _,
				children: zs.map((t) => /* @__PURE__ */ (0, W.jsx)("button", {
					type: "button",
					role: "menuitemradio",
					tabIndex: -1,
					"aria-checked": t === p,
					"data-orientation": t,
					disabled: c,
					onClick: () => e.orient(t),
					children: n(`posture.${t}`)
				}, t))
			})]
		}),
		/* @__PURE__ */ (0, W.jsxs)("button", {
			className: "tb-btn",
			id: "dcFold",
			type: "button",
			"data-folded": d,
			"data-tip": y,
			"aria-label": y,
			hidden: !u,
			disabled: c,
			onClick: e.fold,
			children: [Ps, Fs]
		}),
		/* @__PURE__ */ (0, W.jsx)("button", {
			className: "tb-btn",
			id: "dcHinge",
			type: "button",
			"aria-pressed": m,
			"data-tip": n(m ? "posture.hinge.hide" : "posture.hinge.show"),
			"aria-label": n("posture.hinge"),
			hidden: !u,
			disabled: c,
			onClick: e.hinge,
			children: Is
		})
	] }), ks);
}
var Ws = {
	ArrowRight: (e, t) => e + t,
	ArrowUp: (e, t) => e + t,
	ArrowLeft: (e, t) => e - t,
	ArrowDown: (e, t) => e - t,
	Home: () => xe,
	End: () => be
};
function Gs({ dock: e, axis: t, label: n, ticks: r }) {
	let { phrase: i } = s(), a = $(e, t === "w" ? "slW" : "slH"), o = $(e, "locked"), c = (0, z.useRef)(null), l = t === "w" ? "slWLb" : "slHLb", u = Te(a), d = (e, t) => {
		let n = e.getBoundingClientRect();
		return xe + Math.min(1, Math.max(0, (t - n.left) / n.width)) * (be - xe);
	};
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "sl",
		"data-axis": t,
		children: [/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "sl-h",
			children: [/* @__PURE__ */ (0, W.jsx)("span", {
				id: l,
				children: i(n)
			}), /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "v",
				children: [/* @__PURE__ */ (0, W.jsx)("b", { children: a }), /* @__PURE__ */ (0, W.jsx)("small", { children: "dp" })]
			})]
		}), /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "sl-track",
			onPointerDown: (n) => {
				n.button !== 0 || o || (n.preventDefault(), c.current.focus({
					preventScroll: !0,
					focusVisible: !1
				}), n.currentTarget.setPointerCapture(n.pointerId), e.grab(t, d(n.currentTarget, n.clientX)));
			},
			onPointerMove: (n) => {
				n.currentTarget.hasPointerCapture(n.pointerId) && e.drag(t, d(n.currentTarget, n.clientX));
			},
			onPointerUp: () => e.release(t),
			onLostPointerCapture: () => e.release(t),
			children: [
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "fill",
					style: { width: u }
				}),
				r.map((e) => /* @__PURE__ */ (0, W.jsxs)("span", {
					className: e <= a ? "tick on" : "tick",
					"data-v": e,
					style: { left: Te(e) },
					children: [/* @__PURE__ */ (0, W.jsx)("i", {}), /* @__PURE__ */ (0, W.jsx)("em", { children: e })]
				}, e)),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "thumb",
					role: "slider",
					tabIndex: o ? -1 : 0,
					"aria-labelledby": l,
					"aria-valuemin": xe,
					"aria-valuemax": be,
					"aria-valuenow": a,
					"aria-valuetext": `${a}dp`,
					"aria-disabled": o,
					style: { left: u },
					ref: c,
					onKeyDown: (n) => {
						let r = Ws[n.key]?.(a, Ee(n.nativeEvent));
						r === void 0 || o || (n.preventDefault(), n.stopPropagation(), e.step(t, r));
					},
					onFocus: () => e.sliderFocus(!0),
					onBlur: (t) => {
						t.relatedTarget instanceof Element && t.relatedTarget.matches("#pnSl [role=\"slider\"]") || e.sliderFocus(!1);
					}
				})
			]
		})]
	});
}
function Ks({ dock: e, host: t }) {
	let { element: n, place: r } = o(t), i = $(e, "sliders"), a = $(e, "locked");
	return (0, z.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("off", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)(Gs, {
		dock: e,
		axis: "w",
		label: "size.w",
		ticks: [600, 840]
	}), /* @__PURE__ */ (0, W.jsx)(Gs, {
		dock: e,
		axis: "h",
		label: "size.h",
		ticks: [480, 900]
	})] }), As);
}
// src/components/InsetOverlay.tsx
function qs(e, t, n) {
	if (!e || !t || n?.kind !== "device") return null;
	let r = n.widthDp, i = n.heightDp, a = Object.fromEntries(Yr.map((e) => [e, Math.max(0, ...Jr.map((n) => t.values[n][e]))]));
	return {
		w: r,
		h: i,
		insets: t,
		widest: a,
		safe: {
			x: a.left,
			y: a.top,
			w: Math.max(0, r - a.left - a.right),
			h: Math.max(0, i - a.top - a.bottom)
		}
	};
}
function Js(e, t) {
	let { on: n } = (0, z.useSyncExternalStore)(tr.subscribe, tr.get);
	return qs(n, e, t);
}
function Ys(e, t, n, r) {
	switch (e) {
		case "top": return {
			fill: {
				x: 0,
				y: 0,
				w: n,
				h: t
			},
			line: [
				0,
				t,
				n,
				t
			]
		};
		case "bottom": return {
			fill: {
				x: 0,
				y: r - t,
				w: n,
				h: t
			},
			line: [
				0,
				r - t,
				n,
				r - t
			]
		};
		case "left": return {
			fill: {
				x: 0,
				y: 0,
				w: t,
				h: r
			},
			line: [
				t,
				0,
				t,
				r
			]
		};
		case "right": return {
			fill: {
				x: n - t,
				y: 0,
				w: t,
				h: r
			},
			line: [
				n - t,
				0,
				n - t,
				r
			]
		};
	}
}
function Xs({ deviceInsets: e, size: t, host: n }) {
	let { element: r, place: i } = o(n), a = Js(e, t);
	if ((0, z.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), !a) return i(null, Ss);
	let { w: s, h: c, safe: l } = a;
	return i(/* @__PURE__ */ (0, W.jsxs)("svg", {
		viewBox: `0 0 ${s} ${c}`,
		preserveAspectRatio: "none",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, W.jsx)("rect", {
			className: "io-safe",
			"data-kind": "safeDrawing",
			x: l.x,
			y: l.y,
			width: l.w,
			height: l.h
		}), Jr.map((e) => /* @__PURE__ */ (0, W.jsx)("g", {
			className: "io-band",
			"data-kind": e,
			children: Yr.filter((t) => a.insets.values[e][t] > 0).map((t) => {
				let { fill: n, line: r } = Ys(t, a.insets.values[e][t], s, c);
				return /* @__PURE__ */ (0, W.jsxs)("g", {
					"data-edge": t,
					children: [/* @__PURE__ */ (0, W.jsx)("rect", {
						className: "io-fill",
						x: n.x,
						y: n.y,
						width: n.w,
						height: n.h
					}), /* @__PURE__ */ (0, W.jsx)("line", {
						className: "io-line",
						x1: r[0],
						y1: r[1],
						x2: r[2],
						y2: r[3],
						vectorEffect: "non-scaling-stroke"
					})]
				}, t);
			})
		}, e))]
	}), Ss);
}
var Zs = (e) => String(Math.round(e * 100) / 100);
function Qs({ w: e, h: t, insets: n, widest: r }) {
	return Yr.flatMap((i) => {
		let a = i === "top" || i === "bottom" ? t : e, o = Jr.filter((e) => e !== "displayCutout").reduce((e, t) => n.values[t][i] > n.values[e][i] ? t : e);
		return [[o, Xr(o, i)], ["displayCutout", Xr("displayCutout", i)]].flatMap(([e, t]) => {
			let o = Math.max(0, n.values[e][i]);
			if (!(o > 0)) return [];
			let [s, c] = i === "top" || i === "left" ? [0, o / a] : [1 - o / a, 1];
			return [{
				kind: e,
				edge: i,
				value: o,
				side: t,
				bold: o === r[i],
				from: s,
				to: c
			}];
		});
	});
}
var $s = (e) => `${e * 100}%`;
function ec({ deviceInsets: e, size: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = Js(e, t);
	if ((0, z.useLayoutEffect)(() => {
		i && (i.hidden = !c);
	}, [i, c]), !c) return a(null, Cs);
	let { w: l, h: u, safe: d } = c;
	return a(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [Qs(c).map((e) => {
		let t = e.side === "right" || e.side === "left" ? {
			top: $s(e.from),
			height: $s(e.to - e.from)
		} : {
			left: $s(e.from),
			width: $s(e.to - e.from)
		};
		return /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "im-dim",
			"data-kind": e.kind,
			"data-edge": e.edge,
			"data-side": e.side,
			"data-bold": e.bold,
			style: t,
			children: [
				/* @__PURE__ */ (0, W.jsx)("i", { className: "im-ext im-from" }),
				/* @__PURE__ */ (0, W.jsx)("i", { className: "im-ext im-to" }),
				/* @__PURE__ */ (0, W.jsxs)("span", {
					className: "im-badge",
					children: [/* @__PURE__ */ (0, W.jsx)("em", {
						className: "im-label",
						children: r(`insetOverlay.kind.${e.kind}`)
					}), /* @__PURE__ */ (0, W.jsx)("span", {
						className: "im-val",
						children: Zs(e.value)
					})]
				})
			]
		}, `${e.kind} ${e.edge}`);
	}), /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "im-safe",
		"data-kind": "safeDrawing",
		style: {
			left: $s((d.x + d.w / 2) / l),
			top: $s((d.y + d.h / 2) / u)
		},
		children: [/* @__PURE__ */ (0, W.jsx)("b", { children: r("insetOverlay.safeArea") }), /* @__PURE__ */ (0, W.jsxs)("span", { children: [
			Zs(d.w),
			" × ",
			Zs(d.h)
		] })]
	})] }), Cs);
}
var tc = /* @__PURE__ */ (0, W.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "4.5",
		y: "2.5",
		width: "11",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, W.jsx)("rect", {
		x: "7",
		y: "5.5",
		width: "6",
		height: "9",
		strokeDasharray: "1.6 1.6"
	})]
});
function nc() {
	let { phrase: e } = s(), { on: t } = (0, z.useSyncExternalStore)(tr.subscribe, tr.get), { on: n } = (0, z.useSyncExternalStore)($n.subscribe, $n.get), r = e("insetOverlay.now", { value: e(t ? "systemUi.on" : "systemUi.off") });
	return /* @__PURE__ */ (0, W.jsx)("button", {
		type: "button",
		id: "insetBtn",
		className: "tb-btn",
		"aria-pressed": t,
		"aria-label": r,
		"data-tip": r,
		disabled: n,
		onClick: () => tr.set({ on: !t }),
		children: tc
	});
}
// src/components/Workspace.tsx
var rc = {
	exit() {},
	zoomIn() {},
	zoomOut() {},
	zoomFit() {},
	zoomMenuPick() {},
	toggleZoomMenu() {},
	pickSystemUi() {}
};
function ic({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e), { on: i, failed: a } = (0, z.useSyncExternalStore)($n.subscribe, $n.get);
	return (0, z.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("failed", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsxs)("svg", {
		className: "workspace-spinner",
		viewBox: "0 0 14 14",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, W.jsx)("circle", {
			className: "track",
			cx: "7",
			cy: "7",
			r: "5"
		}), /* @__PURE__ */ (0, W.jsx)("circle", {
			className: "arc",
			cx: "7",
			cy: "7",
			r: "5"
		})]
	}), /* @__PURE__ */ (0, W.jsx)("span", {
		id: "workspaceLoadingText",
		children: t(a ? "workspace.loading.failed" : "workspace.loading")
	})] }), xs);
}
var ac = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M4 8h8" })
}), oc = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M4 8h8M8 4v8" })
}), sc = (e) => (0, z.useSyncExternalStore)(Qn.subscribe, () => Qn.get()[e]);
function cc({ real: e, menu: t, disabled: n, actions: r }) {
	let { phrase: i } = s(), a = sc("pct");
	return /* @__PURE__ */ (0, W.jsxs)("button", {
		type: "button",
		id: "zoomPct",
		className: "z-pct",
		"aria-haspopup": "menu",
		"aria-expanded": t,
		disabled: n,
		"data-tip": i(e ? "zoom.tip.real" : "zoom.tip.fit"),
		onClick: (e) => r.toggleZoomMenu(e.detail === 0),
		children: [a, "%"]
	});
}
var lc = (0, z.memo)(function({ host: e, actions: t = rc }) {
	let { phrase: n } = s(), { element: r, place: i } = o(e), a = sc("real"), c = sc("atFit"), l = sc("menu"), u = sc("disabled");
	return (0, z.useLayoutEffect)(() => {
		r?.classList.toggle("at-fit", c);
	}, [r, c]), i(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsx)("button", {
			type: "button",
			id: "zoomOutBtn",
			"aria-label": n("zoom.out"),
			"data-tip": n("zoom.out.tip"),
			disabled: u,
			onClick: t.zoomOut,
			children: ac
		}),
		/* @__PURE__ */ (0, W.jsx)(cc, {
			real: a,
			menu: l,
			disabled: u,
			actions: t
		}),
		/* @__PURE__ */ (0, W.jsx)("button", {
			type: "button",
			id: "zoomInBtn",
			"aria-label": n("zoom.in"),
			"data-tip": n("zoom.in.tip"),
			disabled: u,
			onClick: t.zoomIn,
			children: oc
		}),
		/* @__PURE__ */ (0, W.jsx)("button", {
			type: "button",
			id: "zoomFitBtn",
			className: "z-fit",
			"data-tip": n("zoom.fit.tip"),
			disabled: u,
			tabIndex: c ? -1 : 0,
			"aria-hidden": c,
			onClick: t.zoomFit,
			children: n("zoom.fit")
		}),
		/* @__PURE__ */ (0, W.jsxs)("div", {
			className: l ? "zoom-menu on" : "zoom-menu",
			id: "zoomMenu",
			role: "menu",
			children: [
				/* @__PURE__ */ (0, W.jsxs)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "fit",
					disabled: u,
					onClick: () => t.zoomMenuPick("fit"),
					children: [/* @__PURE__ */ (0, W.jsx)("span", { children: n("zoom.fit") }), /* @__PURE__ */ (0, W.jsx)("kbd", { children: "0" })]
				}),
				/* @__PURE__ */ (0, W.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "1",
					hidden: !a,
					disabled: u,
					onClick: () => t.zoomMenuPick("1"),
					children: n("zoom.real")
				}),
				/* @__PURE__ */ (0, W.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "2",
					disabled: u,
					onClick: () => t.zoomMenuPick("2"),
					children: "200%"
				})
			]
		})
	] }), Ts);
}), uc = /* @__PURE__ */ (0, W.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "5.5",
		y: "2.5",
		width: "9",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M5.5 5.5h9M8.5 15h3" })]
});
function dc({ systemUi: e, deviceInsets: t = null, host: n, actions: r = rc }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), { on: l } = (0, z.useSyncExternalStore)($n.subscribe, $n.get), u = !e && !t;
	(0, z.useLayoutEffect)(() => {
		a && (a.hidden = u);
	}, [a, u]);
	let d = !!e?.shown, f = i(t ? "insetOverlay.label" : "systemUi.label");
	if ((0, z.useLayoutEffect)(() => {
		a?.setAttribute("aria-label", f);
	}, [a, f]), t) return c(/* @__PURE__ */ (0, W.jsx)(nc, {}), ws);
	let p = d ? e?.bars?.insets : null, m = [
		i("systemUi.now", { value: i(d ? "systemUi.on" : "systemUi.off") }),
		p && i("systemUi.tip.device", {
			status: p.statusDp,
			nav: p.navDp,
			source: `${p.source} (${p.kind})`
		}),
		i("systemUi.tip")
	].filter(Boolean).join("\n");
	return c(/* @__PURE__ */ (0, W.jsx)("button", {
		type: "button",
		id: "sysUiBtn",
		className: "tb-btn",
		"aria-pressed": d,
		"aria-label": f,
		disabled: l,
		"data-tip": m,
		onClick: () => {
			e && r.pickSystemUi(!d === e.annotated ? "annotated" : d ? "off" : "on");
		},
		children: uc
	}), ws);
}
var fc = 12, pc = 48;
function mc(e, t) {
	let n = e.querySelector("#backName"), r = t.querySelector("#wsName"), i = t.querySelector("#wsFn"), a = e.parentElement, o = document.getElementById("barR");
	if (!n || !r || !i || !a || !o || (n.style.maxWidth = "", n.style.display = "", t.hidden || !(t.offsetParent instanceof HTMLElement))) return;
	if (getComputedStyle(t).position !== "absolute") {
		t.style.removeProperty("--ws-left"), t.style.removeProperty("--ws-max");
		return;
	}
	let s = t.offsetParent.clientWidth, c = o.offsetLeft - fc, l = Math.min(Math.max(r.scrollWidth, i.hidden ? 0 : i.scrollWidth) + 1, s * .34), u = Math.min(s / 2 - l / 2, c - l), d = () => {
		let e = 0;
		for (let t of a.children) t instanceof HTMLElement && t.offsetParent && (e = Math.max(e, a.offsetLeft + t.offsetLeft + t.offsetWidth));
		return e + fc;
	}, f = d();
	if (f > u && !e.hidden) {
		let e = n.offsetWidth - (f - u);
		e < pc ? n.style.display = "none" : n.style.maxWidth = `${e}px`, f = d();
	}
	let p = Math.max(u, f), m = Math.max(0, Math.min(l, c - p));
	t.style.setProperty("--ws-left", `${p + m / 2}px`), t.style.setProperty("--ws-max", `${m}px`);
}
var hc = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.8",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5 5.5 8l4.5 4.5" })
});
function gc({ state: e, hosts: t, actions: n = rc }) {
	let { phrase: r } = s(), i = o(t?.back), a = o(t?.title), c = e?.screen === "focus" ? e.focus : null, l = c ? (e.tabs || []).find((e) => e.active) : void 0, u = c ? Ie(e?.board, e?.board?.focus) : null;
	(0, z.useLayoutEffect)(() => {
		document.body.classList.toggle("ws", !!c), i.element && (i.element.hidden = !c), a.element && (a.element.hidden = !c, a.element.dataset.tip = c ? u ? u.title : l ? l.title : c.previewId : ""), i.element && a.element && mc(i.element, a.element);
	}), (0, z.useLayoutEffect)(() => () => document.body.classList.remove("ws"), []), (0, z.useLayoutEffect)(() => {
		let e = i.element, t = a.element, n = e?.parentElement?.parentElement, r = document.getElementById("barR");
		if (!e || !t) return;
		let o = new ResizeObserver(() => mc(e, t));
		for (let e of [n, r]) e && o.observe(e);
		return () => o.disconnect();
	}, [i.element, a.element]);
	let d = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [hc, /* @__PURE__ */ (0, W.jsx)("span", {
		id: "backName",
		children: l ? l.name : r("nav.board")
	})] }), f = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("span", {
		className: "ws-name",
		id: "wsName",
		children: c ? c.name || c.fn || c.previewId : ""
	}), /* @__PURE__ */ (0, W.jsx)("span", {
		className: "ws-fn",
		id: "wsFn",
		hidden: !c?.name,
		children: c?.name ? c.fn : ""
	})] });
	return (0, z.useLayoutEffect)(() => {
		let e = i.element;
		if (!e) return;
		let t = () => n.exit();
		return e.addEventListener("click", t), () => e.removeEventListener("click", t);
	}, [i.element, n]), /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [i.place(d, (e, t) => /* @__PURE__ */ (0, W.jsx)("button", {
		className: "back",
		id: "back",
		type: "button",
		ref: e,
		children: t
	})), a.place(f, (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
		className: "ws-title",
		id: "wsTitle",
		ref: e,
		children: t
	}))] });
}
function _c({ screen: e, systemUi: t = null, deviceInsets: n = null, size: r = null, hosts: i, actions: a = rc, dock: o }) {
	let { phrase: c } = s(), [l, u] = (0, z.useState)(null), d = i?.view ?? l;
	return (0, z.useLayoutEffect)(() => {
		d && e !== null && (d.hidden = e !== "focus");
	}, [e, d]), i ? /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		o && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
			/* @__PURE__ */ (0, W.jsx)(Hs, {
				dock: o,
				host: i.menu
			}),
			/* @__PURE__ */ (0, W.jsx)(Us, {
				dock: o,
				host: i.posture
			}),
			/* @__PURE__ */ (0, W.jsx)(Ks, {
				dock: o,
				host: i.sliders
			})
		] }),
		/* @__PURE__ */ (0, W.jsx)(ic, { host: i.loading }),
		/* @__PURE__ */ (0, W.jsx)(Xs, {
			deviceInsets: n,
			size: r,
			host: i.inset
		}),
		/* @__PURE__ */ (0, W.jsx)(ec, {
			deviceInsets: n,
			size: r,
			host: i.insetMarks
		}),
		/* @__PURE__ */ (0, W.jsx)(dc, {
			systemUi: t,
			deviceInsets: n,
			host: i.systemUi,
			actions: a
		}),
		/* @__PURE__ */ (0, W.jsx)(lc, {
			host: i.zoom,
			actions: a
		})
	] }) : /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("section", {
		id: "focusView",
		ref: u,
		children: /* @__PURE__ */ (0, W.jsx)(Ds, {
			loading: /* @__PURE__ */ (0, W.jsx)(ic, {}),
			inset: /* @__PURE__ */ (0, W.jsx)(Xs, {
				deviceInsets: n,
				size: r
			}),
			marks: /* @__PURE__ */ (0, W.jsx)(ec, {
				deviceInsets: n,
				size: r
			})
		})
	}), /* @__PURE__ */ (0, W.jsx)("div", {
		className: "panel",
		id: "panel",
		role: "toolbar",
		"aria-label": c("panel.label"),
		children: /* @__PURE__ */ (0, W.jsx)(js, {
			...o && {
				menu: /* @__PURE__ */ (0, W.jsx)(Hs, { dock: o }),
				posture: /* @__PURE__ */ (0, W.jsx)(Us, { dock: o }),
				sliders: /* @__PURE__ */ (0, W.jsx)(Ks, { dock: o })
			},
			systemUi: /* @__PURE__ */ (0, W.jsx)(dc, {
				systemUi: t,
				deviceInsets: n,
				actions: a
			}),
			zoom: /* @__PURE__ */ (0, W.jsx)(lc, { actions: a })
		})
	})] });
}
// src/ViewerRoot.tsx
function vc() {
	let e = (e) => document.getElementById(e);
	return {
		bar: e("bar"),
		brand: e("brand"),
		app: e("app"),
		status: e("status"),
		helpButton: e("helpBtn"),
		rail: {
			rail: e("rail"),
			list: e("railList"),
			empty: e("railEmpty"),
			open: e("railOpen"),
			all: e("railAll"),
			toggle: e("railToggle"),
			scrim: e("railScrim")
		},
		railAll: e("railAll"),
		gallery: e("galleryView"),
		stale: e("staleBar"),
		buildNotice: e("buildNotice"),
		board: {
			view: e("boardView"),
			cards: e("cards")
		},
		quickOpen: {
			sheet: e("qoSheet"),
			curtain: e("qoCurtain")
		},
		capsule: e("strip"),
		help: e("help"),
		vacant: e("vacantView"),
		workspace: {
			view: e("focusView"),
			panel: e("panel"),
			menu: e("pnFold"),
			posture: e("devCtl"),
			sliders: e("pnSl"),
			systemUi: e("sysUiCtl"),
			inset: e("insetOverlay"),
			insetMarks: e("insetMarks"),
			zoom: e("zoomCtl"),
			loading: e("workspaceLoading")
		},
		workspaceHeader: {
			back: e("back"),
			title: e("wsTitle")
		},
		chooser: e("chooser")
	};
}
function yc({ state: e, draw: t = 0, statusState: n = e, connection: r = null, app: i = null, shortcuts: a = [], hosts: o, board: s, workspace: c, dock: l, point: u, afterCommit: d }) {
	(0, z.useLayoutEffect)(() => {
		e && d(e);
	}, [t]);
	let f = et(e, r), { files: p, ready: m } = Ve(), h = f ? "gallery" : e?.screen ?? null;
	return o ? /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		/* @__PURE__ */ (0, W.jsx)(pn, {
			header: e?.header ?? null,
			tabs: e?.tabs ?? [],
			app: i,
			host: o.app,
			brand: o.brand
		}),
		/* @__PURE__ */ (0, W.jsx)(Mo, {
			state: n,
			connection: r,
			host: o.status,
			bar: o.bar
		}),
		/* @__PURE__ */ (0, W.jsx)(Sn, { host: o.helpButton }),
		/* @__PURE__ */ (0, W.jsx)(cn, {
			tabs: e?.tabs ?? null,
			screen: e?.screen ?? null,
			gallery: f,
			hosts: o.rail
		}),
		/* @__PURE__ */ (0, W.jsx)(so, {
			on: f,
			count: m ? p?.length ?? null : null,
			host: o.railAll
		}),
		/* @__PURE__ */ (0, W.jsx)(jo, {
			rows: e?.stale ?? null,
			host: o.stale
		}),
		/* @__PURE__ */ (0, W.jsx)($i, {
			pending: !!e?.buildPending,
			host: o.buildNotice
		}),
		/* @__PURE__ */ (0, W.jsx)(io, {
			shown: f,
			state: e,
			draw: t,
			host: o.gallery
		}),
		/* @__PURE__ */ (0, W.jsx)(Ao, {
			board: e?.board ?? null,
			screen: h,
			hosts: o.board,
			actions: s
		}),
		/* @__PURE__ */ (0, W.jsx)(Bt, {
			state: e,
			draw: t,
			connection: r,
			hosts: o.quickOpen
		}),
		/* @__PURE__ */ (0, W.jsx)(gs, {
			screen: h,
			vacant: e?.vacant ?? null,
			host: o.vacant
		}),
		/* @__PURE__ */ (0, W.jsx)(_c, {
			screen: e?.screen ?? null,
			systemUi: e?.focus?.systemUi ?? null,
			deviceInsets: e?.focus?.deviceInsets ?? null,
			size: e?.focus?.size ?? null,
			hosts: o.workspace,
			actions: c,
			dock: l
		}),
		/* @__PURE__ */ (0, W.jsx)(gc, {
			state: e,
			hosts: o.workspaceHeader,
			actions: c
		}),
		/* @__PURE__ */ (0, W.jsx)(ms, { actions: u }),
		/* @__PURE__ */ (0, W.jsx)(hs, {
			choice: e?.choice ?? null,
			repo: e?.header?.repo,
			host: o.chooser,
			actions: u
		}),
		/* @__PURE__ */ (0, W.jsx)(co, { host: o.capsule }),
		/* @__PURE__ */ (0, W.jsx)(xn, {
			table: a,
			host: o.help
		}),
		/* @__PURE__ */ (0, W.jsx)(Bo, {})
	] }) : null;
}
function bc({ afterCommit: e, messages: t, hosts: n, shortcuts: r, board: i, workspace: a, dock: o, point: s }) {
	let c = document.createElement("div");
	c.hidden = !0, document.body.append(c);
	let u = (0, Qi.createRoot)(c), d = null, f = null, p = null, m = null, h = 0, g = () => u.render(/* @__PURE__ */ (0, W.jsx)(l.Provider, {
		value: t,
		children: /* @__PURE__ */ (0, W.jsx)(yc, {
			state: d,
			draw: h,
			statusState: f,
			connection: p,
			app: m,
			shortcuts: r,
			hosts: n,
			board: i,
			workspace: a,
			dock: o,
			point: s,
			afterCommit: e
		})
	}));
	return (0, Zi.flushSync)(g), ee("/app.json").then((e) => e.json()).then((e) => {
		m = e, g();
	}).catch(() => {
		m = {}, g();
	}), {
		apply(e, t = !1) {
			d = e, t && f || (f = e), h++, (0, Zi.flushSync)(g);
		},
		connection(e) {
			p = e, (0, Zi.flushSync)(g);
		},
		dispose() {
			u.unmount(), c.remove();
		}
	};
}
// src/main.tsx
var xc = mn(), Sc = mi(pi()), Cc = (e) => {
	ki(e), xc?.update(e);
}, wc = () => {
	let { cursor: e } = d();
	e != null && yi(e);
}, Tc = {
	exit: bi,
	zoomIn: Sc.zoomIn,
	zoomOut: Sc.zoomOut,
	zoomFit: Sc.zoomFit,
	zoomMenuPick: Sc.zoomMenuPick,
	toggleZoomMenu: Sc.toggleZoomMenu,
	pickSystemUi: xi
}, Ec = {
	choose: Br,
	cancel: Vr,
	follow: Kr,
	pick: Fr,
	peek: Ir,
	jump: Lr,
	close: X
};
zr();
var Dc = {
	screen: () => L.st ? Ge() ? "gallery" : L.st.screen : "offline",
	tabCount: rn,
	moveCursor: g,
	openCursor: wc,
	exitFocus: bi,
	openGallery: U,
	stepTab: tn,
	jumpTab: nn,
	openQuickOpen: At,
	helpOpen: yn,
	toggleHelp: bn,
	zoomIn: Tc.zoomIn,
	zoomOut: Tc.zoomOut,
	zoomFit: Tc.zoomFit
}, Oc = qi(D, Dc);
Xi(Oc, Dc, {
	chooserOpen: () => !!document.getElementById("chooser")?.classList.contains("on"),
	cancelChoice: Vr,
	closeZoomMenu: Sc.closeZoomMenu,
	closeDeviceMenu: Sc.closeDeviceMenu,
	closeDirPop: fn,
	closeRailDrawer: $t,
	closeCard: Rr,
	closeSheet: Ye,
	sheetOpen: Ze,
	openSheetFile: () => {
		He().sheet?.closing || document.querySelector(".gsheet-go")?.click();
	}
});
var kc = bc({
	afterCommit: Cc,
	messages: {
		phrase: D,
		daemonText: E
	},
	hosts: vc(),
	shortcuts: Oc,
	board: {
		open: yi,
		point: qr
	},
	workspace: Tc,
	dock: Sc.dock,
	point: Ec
});
Ki({
	workspace: Sc,
	render: kc.apply,
	onConnection: kc.connection,
	onPreviewFiles: () => {
		jt(), Qe(), Or();
	},
	onGalleryShots: $e,
	onStreamOpen: Qe,
	prepared: xc
});
for (let e of [
	"bar",
	"rail",
	"panel",
	"strip",
	"chooser"
]) document.getElementById(e)?.addEventListener("mousedown", (e) => {
	e.button === 0 && e.target.closest("button, [role=button]") && e.preventDefault();
});
try {
	for (let e of Object.keys(localStorage)) e.startsWith("prevue.search:") && localStorage.removeItem(e);
} catch {}
