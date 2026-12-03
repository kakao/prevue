import { i as e, n as t, r as n, t as r } from "./react.js";
import { createScene as i, handoffMs as a, i as o, n as s, r as c, t as l } from "./preparation-scene.js";
import { applyReveal as u, boardMarks as d, cancelReveal as f, cardAt as p, cardStage as m, clearTrees as h, moveCursor as g, onRelayout as _, returnCard as v, reveal as y, ringCard as b, setCursor as x, stuckHead as S, subscribeBoard as C, syncBoard as w, trees as T } from "./board.js";
import { daemonText as E, phrase as D } from "./strings.js";
import { connect as O, fetchGalleryCard as k, fetchPreviewFiles as A, fetchProjectFiles as j, get as M, post as N, reportStreamWidth as ee, viewerStream as te } from "./api.js";
import { capsuleContent as P, dismissOnce as ne, flash as F, hideOnce as I, renderError as re, setStatus as ie, setSummary as ae, showOnce as oe, subscribeCapsule as se } from "./capsule.js";
import { MORPH_LEAD as ce, frameMorph as le, freeze as ue, hold as de, motionMs as L, motionToken as fe, radiiOf as pe, reduced as me, swapImage as he, transition as ge, transitioning as _e } from "./motion.js";
import { createStore as ve, store as R } from "./store.js";
import { DP_MAX as ye, DP_MIN as be, createResizeScene as xe, itemName as Se, silhouette as Ce, slAt as we, stepOf as Te } from "./resize-scene.js";
import { DEVICES as z, DEVICE_MENU as Ee } from "./devices.js";
// src/match.ts
var B = e(), V = -1e9, De = /[/._\-\s]/, Oe = (e) => e !== e.toLowerCase();
function ke(e, t) {
	if (t === 0) return !0;
	let n = e[t - 1], r = e[t];
	return De.test(n) || Oe(r) && !Oe(n) || /\d/.test(r) && !/\d/.test(n);
}
function Ae(e, t) {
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
	let o = Array.from({ length: n }, () => new Float64Array(r).fill(V)), s = Array.from({ length: n }, () => new Int32Array(r).fill(-1));
	for (let e = 0; e < r; e++) a[e] === i[0] && (o[0][e] = 1 + (ke(t, e) ? 8 : 0) + (e === 0 ? 4 : 0) - e * .02);
	for (let e = 1; e < n; e++) {
		let n = V, c = -1;
		for (let l = e; l < r; l++) {
			if (l >= 2 && o[e - 1][l - 2] > n && (n = o[e - 1][l - 2], c = l - 2), a[l] !== i[e]) continue;
			let r = ke(t, l) ? 8 : 0, u = o[e - 1][l - 1] > V ? o[e - 1][l - 1] + 1 + 5 + r : V, d = n > V ? n + 1 + r - 3 : V;
			u >= d && u > V ? (o[e][l] = u, s[e][l] = l - 1) : d > V && (o[e][l] = d, s[e][l] = c);
		}
	}
	let c = V, l = -1;
	for (let e = 0; e < r; e++) o[n - 1][e] > c && (c = o[n - 1][e], l = e);
	if (l < 0) return null;
	let u = Array(n);
	for (let e = n - 1; e >= 0; e--) u[e] = l, l = s[e][l];
	return {
		score: c,
		idx: u
	};
}
var je = (e) => e.dir ??= e.rel.slice(0, e.rel.length - e.name.length).toLowerCase(), Me = {
	name: 30,
	fn: 15,
	path: 0
};
function Ne(e, t) {
	let n = 0, r = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Map();
	for (let a of e) {
		let e = null, o = Ae(a, t.name);
		o && (e = {
			s: o.score + Me.name,
			kind: "name",
			idx: o.idx
		});
		for (let n of t.functions) {
			let t = Ae(a, n);
			t && (!e || t.score + Me.fn > e.s) && (e = {
				s: t.score + Me.fn,
				kind: "fn",
				fn: n,
				idx: t.idx
			});
		}
		if (!e && je(t).includes(a.toLowerCase()) && (e = {
			s: 10 + Me.path,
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
function Pe(e) {
	let t = (e || "").split(":").filter(Boolean);
	for (; t.length > 1 && (t.at(-1) === "impl" || t.at(-1) === "api");) t.pop();
	return t.join("/");
}
// src/state.ts
var H = (e) => {
	let t = (e?.tabs || []).find((e) => e.active);
	return t ? t.key : e?.board?.file ?? null;
};
function Fe(e, t) {
	if (!e || t == null) return null;
	for (let n of e.groups) for (let e of n.cards) if (e.index === t) return e;
	return null;
}
// src/gallery/layer.ts
var U = {
	open: !1,
	openedOver: null,
	files: null,
	ready: !1,
	sheet: null
}, Ie = /* @__PURE__ */ new Set();
function Le(e) {
	if (!Object.keys(e).every((t) => U[t] === e[t])) {
		U = {
			...U,
			...e
		};
		for (let e of Ie) e();
	}
}
var Re = (e) => (Ie.add(e), () => {
	Ie.delete(e);
}), ze = () => U, Be = () => (0, B.useSyncExternalStore)(Re, ze), Ve = () => U, He = !1, Ue = 0, We = () => He;
function Ge(e) {
	He = e;
}
function W() {
	Le({
		open: !0,
		openedOver: H(R.st)
	});
}
function Ke() {
	Le({
		open: !1,
		sheet: null
	});
}
function qe(e, t) {
	Le({ sheet: {
		path: e,
		closing: !1,
		byKey: t
	} });
}
function Je() {
	let e = U.sheet;
	return !e || !He ? !1 : (e.closing || Le({ sheet: {
		...e,
		closing: !0
	} }), !0);
}
function Ye() {
	Le({ sheet: null });
}
var Xe = () => He && !!U.sheet;
async function Ze() {
	let e = ++Ue, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Ue && Le(t);
}
function Qe() {
	He && Ze();
}
addEventListener("visibilitychange", () => {
	He && document.visibilityState === "visible" && Ze();
});
function $e(e, t) {
	let n = Be();
	return t === "lost" || !e?.header.repo ? !1 : e.screen === "empty" || n.open && e.screen !== "focus" && H(e) === n.openedOver;
}
// src/components/FileIcon.tsx
var G = t(), et = {
	file: /* @__PURE__ */ (0, G.jsx)("path", { d: "M4 2h5.5L12 4.5V14H4z" }),
	kmp: /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("path", { d: "M7 13H2.5V1.5h5L10 4V7" }), /* @__PURE__ */ (0, G.jsx)("path", {
		className: "mk-kmp",
		fill: "currentColor",
		stroke: "none",
		transform: "translate(7.2 7.2) scale(.18333)",
		d: "M0 22.5629V0.0835311L22.4794 22.5629H0ZM0 25.4372V48H0.0572568L22.6201 25.4372H0ZM25.9906 22.0094L48 0H3.98128L25.9906 22.0094ZM26.0193 26.1028L4.1221 48H47.9164L26.0193 26.1028Z"
	})] })
};
function tt({ shared: e }) {
	return /* @__PURE__ */ (0, G.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.4",
		strokeLinejoin: "round",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: et[e ? "kmp" : "file"]
	});
}
function nt() {
	return /* @__PURE__ */ (0, G.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z" })
	});
}
function rt() {
	return /* @__PURE__ */ (0, G.jsxs)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, G.jsx)("circle", {
			cx: "7",
			cy: "7",
			r: "4.25"
		}), /* @__PURE__ */ (0, G.jsx)("path", { d: "m10.25 10.25 3.25 3.25" })]
	});
}
// src/components/QuickOpen.tsx
var it = 8, at = 5, ot = [], st = (e) => e.map((e) => ({
	...e,
	name: e.rel.split("/").pop()
}));
function ct(e) {
	if (!e || !e.fns.size) return null;
	let t = null;
	for (let [n, r] of e.fns) (!t || r.size > t[1].size) && (t = [n, r]);
	return {
		fn: t[0],
		idx: t[1],
		more: e.fns.size - 1
	};
}
function lt(e, t, n) {
	let r = t.trim().split(/\s+/).filter(Boolean);
	if (!e) return {
		sections: [],
		more: 0,
		empty: !r.length,
		loading: !0
	};
	if (!r.length) {
		let t = new Map(e.map((e) => [e.path, e])), r = e.slice(0, at), i = new Set(r.map((e) => e.path)), a = n.map((e) => t.get(e)).filter((e) => !!e && !i.has(e.path)), o = it - r.length, s = a.length < o ? e.slice(at).filter((e) => !a.includes(e)).slice(0, o - a.length) : [], c = [{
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
		let e = Ne(r, t);
		e && i.push({
			f: t,
			m: e
		});
	}
	i.sort((e, t) => t.m.score - e.m.score || t.f.mtime - e.f.mtime);
	let a = i.slice(0, it).map((e) => ({
		...e,
		fn: ct(e.m)
	}));
	return {
		sections: a.length ? [{ rows: a }] : [],
		more: Math.max(0, i.length - it),
		empty: !1,
		loading: !1
	};
}
function ut({ text: e, idx: t }) {
	if (!t?.size) return e;
	let n = [];
	return [...e].forEach((e, r) => {
		let i = t.has(r), a = n[n.length - 1];
		a && a[1] === i ? a[0] += e : n.push([e, i]);
	}), n.map(([e, t], n) => t ? /* @__PURE__ */ (0, G.jsx)("b", { children: e }, n) : e);
}
var dt = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.4",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M3 8h10M9 4l4 4-4 4" })
}), ft = -1, pt = -1, mt = !1;
addEventListener("mousemove", (e) => {
	mt = e.screenX !== ft || e.screenY !== pt, ft = e.screenX, pt = e.screenY;
}, !0);
var ht = (0, B.memo)(function({ files: e, ready: t, query: n, sel: r, recent: i = ot, fieldRef: a, onQuery: o, onSelect: l, onPick: u, onEscape: d, onLeave: f }) {
	let { phrase: p } = s(), m = (0, B.useRef)(null), h = (0, B.useRef)(null), [g, _] = (0, B.useState)(null), v = (0, B.useRef)({
		fieldRef: a,
		onQuery: o
	});
	v.current = {
		fieldRef: a,
		onQuery: o
	};
	let y = (0, B.useCallback)((e) => {
		_(e), v.current.fieldRef?.(e);
	}, []), b = (0, B.useMemo)(() => e && st(e), [e]), { sections: x, more: S, empty: C, loading: w } = (0, B.useMemo)(() => lt(b, n, i), [
		b,
		n,
		i
	]), T = (0, B.useMemo)(() => x.flatMap((e) => e.rows), [x]), E = Math.min(r, T.length - 1);
	(0, B.useLayoutEffect)(() => {
		r > E && l(E);
	}, [r, E]), (0, B.useLayoutEffect)(() => {
		if (!g) return;
		let e = () => v.current.onQuery(g.value, g.value.trim() ? 0 : -1);
		return g.addEventListener("input", e), () => g.removeEventListener("input", e);
	}, [g]), (0, B.useLayoutEffect)(() => {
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
	}, O = (e, t) => /* @__PURE__ */ (0, G.jsxs)("div", {
		className: t === E ? "qo-row sel" : "qo-row",
		role: "option",
		"aria-selected": t === E,
		"data-i": t,
		style: { "--i": t },
		"data-tip": e.f.rel,
		onMouseDown: (e) => e.preventDefault(),
		onMouseMove: () => {
			mt && E !== t && l(t);
		},
		onClick: () => u?.(e),
		children: [
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "qo-arrow",
				children: dt
			}),
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "qo-name",
				children: /* @__PURE__ */ (0, G.jsx)(ut, {
					text: e.f.name,
					idx: e.m?.name
				})
			}),
			e.fn && /* @__PURE__ */ (0, G.jsxs)("span", {
				className: "qo-fn",
				children: [
					"› ",
					/* @__PURE__ */ (0, G.jsx)(ut, {
						text: e.fn.fn,
						idx: e.fn.idx
					}),
					e.fn.more ? /* @__PURE__ */ (0, G.jsx)("span", {
						className: "qo-fn-more",
						children: ` +${e.fn.more}`
					}) : null
				]
			}),
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "qo-mod",
				children: Pe(e.f.module)
			})
		]
	}, e.f.path), k = null;
	w || !t && !T.length ? k = /* @__PURE__ */ (0, G.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.loading")
	}) : T.length || (k = C ? /* @__PURE__ */ (0, G.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.none")
	}) : /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "qo-none",
		children: [p("quickopen.noMatch", { q: n.trim() }), /* @__PURE__ */ (0, G.jsx)("div", {
			className: "qo-why",
			children: p("quickopen.noMatch.why")
		})]
	}));
	let A = 0;
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "qo-col",
		ref: m,
		onMouseDown: (e) => {
			e.target !== g && e.preventDefault();
		},
		children: [
			/* @__PURE__ */ (0, G.jsxs)("label", {
				className: "qo-field",
				children: [
					/* @__PURE__ */ (0, G.jsxs)("svg", {
						viewBox: "0 0 16 16",
						fill: "none",
						stroke: "currentColor",
						strokeWidth: "1.6",
						strokeLinecap: "round",
						"aria-hidden": "true",
						children: [/* @__PURE__ */ (0, G.jsx)("circle", {
							cx: "7",
							cy: "7",
							r: "4.5"
						}), /* @__PURE__ */ (0, G.jsx)("path", { d: "m10.5 10.5 3 3" })]
					}),
					/* @__PURE__ */ (0, G.jsx)("input", {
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
					/* @__PURE__ */ (0, G.jsx)("kbd", {
						className: "qo-esc",
						"aria-hidden": "true",
						children: "esc"
					})
				]
			}),
			/* @__PURE__ */ (0, G.jsxs)("div", {
				className: "qo-in",
				id: "qoIn",
				role: "listbox",
				"aria-label": p("quickopen.list"),
				ref: h,
				children: [
					k,
					x.map((e, t) => [e.title ? /* @__PURE__ */ (0, G.jsx)("div", {
						className: "qo-h",
						children: p(e.title)
					}, `h${t}`) : null, ...e.rows.map((e) => O(e, A++))]),
					S ? /* @__PURE__ */ (0, G.jsx)("div", {
						className: "qo-foot",
						children: p("quickopen.more", { n: S })
					}) : null
				]
			}),
			/* @__PURE__ */ (0, G.jsx)("div", {
				className: "qo-hint",
				children: /* @__PURE__ */ (0, G.jsxs)("span", {
					className: "qo-keys",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, G.jsx)("span", { children: p("quickopen.keys.move") }),
						/* @__PURE__ */ (0, G.jsx)("span", { children: p("quickopen.keys.open") }),
						/* @__PURE__ */ (0, G.jsx)("span", { children: p("quickopen.keys.close") })
					]
				})
			})
		]
	});
});
function gt({ hosts: e, children: t }) {
	let { place: n } = o(e?.sheet);
	return n(t, (e, t) => /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("div", {
		className: "qo-curtain on",
		id: "qoCurtain"
	}), /* @__PURE__ */ (0, G.jsx)("div", {
		className: "qo-sheet on",
		id: "qoSheet",
		ref: e,
		children: t
	})] }));
}
var K = {
	open: !1,
	files: null,
	ready: !1,
	query: "",
	sel: -1,
	recent: []
}, _t = /* @__PURE__ */ new Set();
function vt(e, t = !1) {
	if (!Object.keys(e).every((t) => K[t] === e[t]) && (K = {
		...K,
		...e
	}, !t)) for (let e of _t) e();
}
var yt = (e) => (_t.add(e), () => {
	_t.delete(e);
}), bt = () => K, xt = null, q = null, St = null, Ct = null, wt = 0, Tt = !1, Et = !1, Dt = null, Ot = 0, kt = () => "prevue.recent:" + (R.st?.header.repo || "");
function At() {
	try {
		return JSON.parse(localStorage.getItem(kt()) || "[]");
	} catch {
		return [];
	}
}
function jt(e, t = !1) {
	if (!e) return;
	let n = [e, ...At().filter((t) => t !== e)].slice(0, 20);
	try {
		localStorage.setItem(kt(), JSON.stringify(n));
	} catch {}
	vt({ recent: n }, t);
}
async function Mt() {
	let e = ++Ot, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Ot && vt(t);
}
function Nt(e = null) {
	if (xt) {
		if (!K.open) {
			let { sheet: t, curtain: n } = xt;
			Tt = !0, Ct = e && e !== document.body ? e : null, St?.setAttribute("aria-expanded", "true"), t.hidden = !1, n.hidden = !1, t.classList.remove("closing"), vt({
				open: !0,
				query: "",
				sel: -1,
				recent: At()
			}), requestAnimationFrame(() => {
				K.open && (n.classList.add("on"), t.classList.add("on"));
			}), Mt();
		}
		q?.focus({ preventScroll: !0 }), q?.select();
	}
}
function Pt(e = !1, t = !1) {
	if (wt = 0, !K.open || !xt) return;
	let { sheet: n, curtain: r } = xt;
	q && (q.value = "", q.blur()), t && Ct?.isConnected && Ct.focus({ preventScroll: !0 }), Ct = null, vt({ open: !1 }), St?.setAttribute("aria-expanded", "false"), r.classList.remove("on"), n.classList.remove("on"), e ? (n.hidden = !0, r.hidden = !0) : (n.classList.add("closing"), setTimeout(() => {
		K.open || (n.hidden = !0, r.hidden = !0, n.classList.remove("closing"));
	}, L("--duration-short4")));
}
function Ft() {
	K.open && Mt();
}
function It() {
	let e = wt = performance.now();
	setTimeout(() => {
		wt === e && Pt();
	}, 1500);
}
async function Lt(e, { phrase: t, daemonText: n }) {
	let r = e.f, i = R.st, a = e.fn ? e.fn.fn : null;
	if (jt(r.path, !0), r.path === H(i)) {
		Ke(), y(r.path, a), i?.screen === "focus" && i.focus ? (It(), N("/viewer/exit")) : (Pt(), u());
		return;
	}
	y(r.path, a), It();
	let o = await N("/viewer/open", { file: r.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	o.ok || (wt = 0, f(), F(n(o.message) || t("open.cannot")));
}
var Rt = (e) => {
	e ? q = e : q && !q.isConnected && (q = null);
}, zt = (e, t) => vt({
	query: e,
	sel: t
}), Bt = (e) => vt({ sel: e }), Vt = () => Pt(!1, !0), Ht = (e) => {
	K.open && xt && e && !xt.sheet.contains(e) && e !== St && Pt();
}, Ut = (0, B.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, B.useLayoutEffect)(() => {
		if (!n) return;
		St = n, n.dataset.tip = t("rail.open.tip"), n.setAttribute("aria-label", t("rail.open.label"));
		let e = (e) => K.open ? Pt(!1, !0) : Nt(e.detail === 0 ? n : null);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), St = null;
		};
	}, [n, t]), r(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)(rt, {}),
		/* @__PURE__ */ (0, G.jsx)("span", {
			className: "rail-open-t",
			children: t("rail.open")
		}),
		/* @__PURE__ */ (0, G.jsx)("kbd", { children: "⌘K" })
	] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("button", {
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
function Wt({ state: e, draw: t, connection: n, hosts: r }) {
	let i = s(), a = (0, B.useSyncExternalStore)(yt, bt);
	(0, B.useLayoutEffect)(() => {
		xt = r;
		let e = (e) => {
			let t = e.target;
			K.open && !r.sheet.contains(t) && !r.curtain.contains(t) && !St?.contains(t) && Pt();
		}, t = () => Pt(!1, !0);
		return document.addEventListener("pointerdown", e, !0), r.curtain.addEventListener("click", t), () => {
			document.removeEventListener("pointerdown", e, !0), r.curtain.removeEventListener("click", t), xt = null;
		};
	}, [r]), (0, B.useLayoutEffect)(() => {
		if (!e) return;
		let t = H(e);
		t && t !== Dt && (Dt = t, jt(t)), wt && e.screen !== "empty" && Pt(!0);
	}, [t]), (0, B.useLayoutEffect)(() => {
		n === "lost" && Pt(!0);
	}, [n]), (0, B.useLayoutEffect)(() => {
		Tt ? (r.sheet.classList.add("enter"), Tt = !1, Et = !0, requestAnimationFrame(() => {
			Et = !1;
		})) : Et || r.sheet.classList.remove("enter");
	});
	let o = (0, B.useCallback)((e) => Lt(e, i), [i]), c = /* @__PURE__ */ (0, G.jsx)(ht, {
		files: a.files,
		ready: a.ready,
		query: a.query,
		sel: a.sel,
		recent: a.recent,
		fieldRef: Rt,
		onQuery: zt,
		onSelect: Bt,
		onPick: o,
		onEscape: Vt,
		onLeave: Ht
	});
	return /* @__PURE__ */ (0, G.jsx)(gt, {
		hosts: r,
		children: c
	});
}
// src/components/fit.ts
var Gt = /[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])|./g;
function Kt(e) {
	let t = e.match(Gt) || [e], n = "";
	for (let e = t.length - 1; e > 0 && !(n && (t[e] + n).length > 12); e--) n = t[e] + n;
	return n.length >= e.length - 2 ? "" : n;
}
var qt = null, Jt = (e, t) => (qt ??= document.createElement("canvas").getContext("2d"), qt.font = t.font, qt.letterSpacing = t.spacing, qt.measureText(e).width), Yt = (e) => {
	let t = getComputedStyle(e);
	return {
		font: `${t.fontWeight} ${t.fontSize} ${t.fontFamily}`,
		spacing: t.letterSpacing === "normal" ? "0px" : t.letterSpacing
	};
};
function Xt(e, t, n) {
	if (Jt(e, n) <= t) return e;
	let r = Kt(e), i = r.match(Gt) || [], a = i.map((e, t) => i.slice(t).join(""));
	for (let [r, i] of [...a.map((e) => [e, 3]), [a[a.length - 1] || "", 1]]) for (let a = e.length - r.length - 1; a >= i; a--) {
		let i = e.slice(0, a) + "…" + r;
		if (Jt(i, n) <= t) return i;
	}
	for (let i = 1; i < r.length; i++) {
		let a = e[0] + "…" + r.slice(i);
		if (Jt(a, n) <= t) return a;
	}
	return e[0] + "…";
}
// src/components/FileRail.tsx
var Zt = "prevue.sharedOnce", Qt = (e) => !(!e || e.startsWith("android")), $t = [], en = "pointer";
addEventListener("keydown", () => {
	en = "key";
}, !0), addEventListener("pointerdown", () => {
	en = "pointer";
}, !0);
var tn = matchMedia("(max-width: 640px)"), nn = (e) => {}, rn = () => document.body.classList.contains("rail-drawer"), an = () => rn() ? (nn(!1), !0) : !1, on = [];
function sn(e) {
	let t = on.findIndex((e) => e.active), n = on[Math.max(0, Math.min(on.length - 1, t + e))];
	n && (n.active ? Ke() : N("/viewer/tab", { key: n.key }));
}
function cn(e) {
	let t = on[e - 1];
	t && (t.active ? Ke() : N("/viewer/tab", { key: t.key }));
}
var ln = () => on.length, un = 56;
function dn(e, t, n = !1) {
	let r = [...t.querySelectorAll(".rt:not(.leaving)")];
	if (!r.length || e.hidden) return;
	let i = (e, t) => e.querySelector(t), a = Yt(i(r[0], ".rt-name")), o = Yt(i(r[0], ".rt-mod")), s = parseFloat(getComputedStyle(r[0]).columnGap) || 0, c = (t) => t.dataset.name + "|" + i(t, ".rt-mod").textContent + "|" + e.clientWidth, l = r.filter((e) => n || e.dataset.fitted !== c(e));
	if (!l.length) return;
	for (let e of l) i(e, ".rt-mod").style.maxWidth = "0px";
	let u = l.map((e) => i(e, ".rt-name").clientWidth + (i(e, ".rt-mod").textContent ? s : 0));
	l.forEach((e, t) => {
		let n = i(e, ".rt-name"), r = i(e, ".rt-mod"), l = u[t], d = l;
		if (r.textContent) {
			let t = Math.min(Math.ceil(Jt(r.textContent, o)), Math.max(l - s - Math.ceil(Jt(e.dataset.name, a)), un));
			r.style.maxWidth = t + "px", d = l - s - t;
		} else r.style.maxWidth = "";
		n.textContent = Xt(e.dataset.name, d, a), e.dataset.fitted = c(e);
	});
}
function fn({ tab: e, leaving: t, enter: n, onGone: r, observe: i, onPress: a }) {
	let { phrase: o } = s(), l = (0, B.useRef)(null), [u, d] = (0, B.useState)(n);
	(0, B.useLayoutEffect)(() => {
		let e = l.current;
		c(e), i(e, !0);
		let t = 0;
		return u && (t = requestAnimationFrame(() => {
			t = requestAnimationFrame(() => d(!1));
		})), () => {
			cancelAnimationFrame(t), i(e, !1);
		};
	}, []), (0, B.useLayoutEffect)(() => {
		if (!t) return;
		let n = l.current;
		if (me.matches || document.hidden) {
			r(e.key);
			return;
		}
		let i = (t) => {
			(!t || t.target === n && t.propertyName === "height") && r(e.key);
		};
		n.addEventListener("transitionend", i);
		let a = setTimeout(i, L("--duration-medium1") + 200);
		return () => {
			n.removeEventListener("transitionend", i), clearTimeout(a);
		};
	}, [t]);
	let f = Qt(e.sourceSet), p = () => N("/viewer/close", { key: e.key });
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		ref: l,
		role: "tab",
		"data-key": e.key,
		"data-name": e.name,
		"aria-selected": e.active,
		className: [
			"rt",
			e.active && "active",
			e.stale && "stale",
			u && "entering",
			t && "leaving"
		].filter(Boolean).join(" "),
		"data-tip": f ? e.title + "\n" + o("tabs.sharedTip") : e.title,
		onPointerDown: (t) => {
			t.button === 0 && !t.target.closest(".rt-x") && a(e.key, t.currentTarget);
		},
		onClick: () => {
			e.active ? (an(), Ke()) : N("/viewer/tab", { key: e.key });
		},
		onAuxClick: (e) => {
			e.button === 1 && (e.preventDefault(), p());
		},
		children: [
			/* @__PURE__ */ (0, G.jsx)(tt, { shared: f }),
			/* @__PURE__ */ (0, G.jsx)("span", { className: "rt-name" }),
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "rt-mod",
				children: ((e.dim || "") + (e.module ? " · " + e.module : "")).replace(/^\s*·\s*/, "")
			}),
			/* @__PURE__ */ (0, G.jsx)("button", {
				type: "button",
				className: "rt-x",
				tabIndex: -1,
				"aria-label": o("tabs.close"),
				onClick: (e) => {
					e.stopPropagation(), p();
				},
				children: /* @__PURE__ */ (0, G.jsx)("svg", {
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.6",
					strokeLinecap: "round",
					children: /* @__PURE__ */ (0, G.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
				})
			})
		]
	});
}
function pn({ tabs: e, screen: t, gallery: n = !1, hosts: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(r?.list), [l, u] = (0, B.useState)(null), [d, f] = (0, B.useState)(null), p = r?.rail ?? l, m = r?.empty ?? d, h = (0, B.useRef)(null), g = (0, B.useRef)(null);
	g.current = a;
	let _ = e ?? $t, v = t !== "focus", y = (0, B.useRef)(_), [b, x] = (0, B.useState)([]);
	if (y.current !== _) {
		let e = new Set(_.map((e) => e.key)), t = y.current.filter((t) => !e.has(t.key) && !b.some((e) => e.key === t.key));
		(t.length || b.some((t) => e.has(t.key))) && x([...b.filter((t) => !e.has(t.key)), ...t]), y.current = _;
	}
	let S = (e) => x((t) => t.filter((t) => t.key !== e)), C = (0, B.useRef)([]), w = (0, B.useRef)(!1), T = (0, B.useRef)(null), E = w.current && v && !me.matches && !document.hidden, D = (0, B.useRef)({
		y: 0,
		stretch: null,
		sliding: !1
	}), O = (0, B.useRef)(null), k = (e) => {
		let t = h.current, n = D.current;
		if (!t || !a) return;
		let r = O.current?.key, i = A.current ? null : r && a.querySelector(`.rt[data-key="${CSS.escape(r)}"]:not(.leaving)`) || a.querySelector(".rt.active:not(.leaving)");
		if (t.hidden = !i, !i) return;
		let o = i.offsetTop, s = !1;
		for (let e of a.querySelectorAll(".rt.leaving")) e.offsetTop >= i.offsetTop || (o -= e.offsetHeight + (parseFloat(getComputedStyle(a).rowGap) || 0) + (parseFloat(getComputedStyle(e).marginBottom) || 0), s = !0);
		if (en === "key" && !O.current && (e = !1), (e || s) && !me.matches && o !== n.y) {
			let r = n.stretch ? new DOMMatrix(getComputedStyle(t).transform).m42 : n.y;
			n.stretch?.cancel(), n.sliding = !0, (n.stretch = t.animate([{ transform: `translateY(${r}px)` }, { transform: `translateY(${o}px)` }], s && !e ? {
				duration: L("--duration-medium1"),
				easing: fe("--easing-standard")
			} : {
				duration: L("--duration-medium1"),
				easing: fe("--easing-spring")
			})).finished.then(() => {
				n.stretch = null, n.sliding = !1;
			}, () => {});
		} else n.stretch && !e && !s && (n.stretch.cancel(), n.stretch = null, n.sliding = !1);
		n.y = o, t.style.transform = `translateY(${o}px)`;
	}, A = (0, B.useRef)(n);
	A.current = n;
	let j = (0, B.useRef)(k);
	j.current = k;
	let M = (e) => {
		let t = O.current;
		t && (t.timer && clearTimeout(t.timer), O.current = null, e && j.current(!0));
	}, N = (e, t) => {
		if (t.classList.contains("active")) return;
		M(!1), O.current = {
			key: e,
			timer: 0
		}, j.current(!0);
		let n = (r) => {
			removeEventListener("pointerup", n), removeEventListener("pointercancel", n);
			let i = O.current;
			i && i.key === e && (r.type === "pointercancel" || !t.contains(r.target) ? M(!0) : i.timer = setTimeout(() => M(!0), 2e3));
		};
		addEventListener("pointerup", n), addEventListener("pointercancel", n);
	};
	(0, B.useEffect)(() => () => M(!1), []);
	let [ee] = (0, B.useState)(() => new ResizeObserver(() => {
		g.current?.querySelector(".rt.leaving") || j.current(D.current.sliding);
	})), te = (e, t) => {
		e && (t ? ee.observe(e) : ee.unobserve(e));
	};
	(0, B.useEffect)(() => () => ee.disconnect(), [ee]), (0, B.useEffect)(() => {
		if (!p || !a || !document.fonts) return;
		let e = () => dn(p, a, !0);
		return document.fonts.ready.then(e), document.fonts.addEventListener("loadingdone", e), () => document.fonts.removeEventListener("loadingdone", e);
	}, [p, a]), (0, B.useEffect)(() => {
		if (!r) return;
		let { toggle: e, scrim: t, open: n, all: i } = r;
		nn = (t) => {
			document.body.classList.toggle("rail-drawer", t), e.setAttribute("aria-expanded", String(t));
		};
		let a = () => nn(!rn()), o = () => nn(!1);
		return e.addEventListener("click", a), t.addEventListener("click", o), n.addEventListener("click", o), i.addEventListener("click", o), tn.addEventListener("change", o), () => {
			e.removeEventListener("click", a), t.removeEventListener("click", o), n.removeEventListener("click", o), i.removeEventListener("click", o), tn.removeEventListener("change", o);
		};
	}, [r]), (0, B.useLayoutEffect)(() => {
		if (!e || !p || !a) return;
		p.hidden = !v, v || an(), r && document.body.classList.toggle("rail-on", v), m && (m.hidden = e.length > 0), dn(p, a), on = e;
		let t = e.find((e) => e.active);
		t && Qt(t.sourceSet) ? oe(Zt, () => i("capsule.sharedOnce", { sourceSet: t.sourceSet })) : I(Zt);
		let n = t?.key ?? null, o = w.current && v && n !== T.current && T.current !== null;
		o && an();
		let s = O.current, c = !!s && (s.key === n || o || !e.some((e) => e.key === s.key));
		c && M(!1), T.current = n, w.current = v, k(o || c);
	}, [
		e,
		t,
		n,
		p,
		a,
		m
	]), (0, B.useLayoutEffect)(() => {
		j.current(D.current.sliding);
	}, [b.length]);
	let P = _.map((e) => ({
		tab: e,
		leaving: !1
	}));
	for (let e of b) {
		let t = C.current.slice(0, Math.max(0, C.current.indexOf(e.key))).reverse().find((e) => P.some((t) => t.tab.key === e));
		P.splice(t ? P.findIndex((e) => e.tab.key === t) + 1 : 0, 0, {
			tab: e,
			leaving: !0
		});
	}
	let ne = P.map((e) => e.tab.key);
	(0, B.useLayoutEffect)(() => {
		C.current = ne;
	});
	let F = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("div", {
		className: "rail-glider instant",
		id: "railGlider",
		ref: h,
		hidden: !0
	}), P.map(({ tab: e, leaving: t }) => /* @__PURE__ */ (0, G.jsx)(fn, {
		tab: e,
		leaving: t,
		enter: E,
		onGone: S,
		observe: te,
		onPress: N
	}, e.key))] });
	return r ? /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [c(F, () => null), /* @__PURE__ */ (0, G.jsx)(Ut, { host: r.open })] }) : /* @__PURE__ */ (0, G.jsxs)("nav", {
		className: "rail",
		id: "rail",
		ref: u,
		"aria-label": i("rail.title"),
		children: [
			/* @__PURE__ */ (0, G.jsx)(Ut, {}),
			/* @__PURE__ */ (0, G.jsx)("h4", {
				className: "rail-h",
				children: i("rail.title")
			}),
			c(F, (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
				className: "rail-list",
				id: "railList",
				ref: e,
				role: "tablist",
				"aria-orientation": "vertical",
				children: t
			})),
			/* @__PURE__ */ (0, G.jsx)("p", {
				className: "rail-empty",
				id: "railEmpty",
				ref: f,
				hidden: !0,
				children: i("rail.empty")
			})
		]
	});
}
// src/components/ProjectHeader.tsx
var mn = n(), hn = 8, gn = (e) => [...e].reduce((e, t) => e * 31 + t.codePointAt(0) >>> 0, 7) % hn + 1, _n = () => !1, vn = () => _n();
function yn({ header: e, tabs: t, app: n, iconUrl: r = "/app-icon.png", host: i, brand: a }) {
	let { phrase: c } = s(), { element: l, place: u } = o(i), [d, f] = (0, B.useState)(!1), [p, m] = (0, B.useState)({
		open: !1,
		left: 0,
		top: 0
	}), h = (0, B.useRef)({
		open: !1,
		byKey: !1
	}), g = (0, B.useRef)(null), _ = (0, B.useRef)(null), v = (0, B.useRef)(null), y = e ? n?.name || e.repoLeaf : "";
	(0, B.useLayoutEffect)(() => {
		a && n?.prevue && (a.dataset.tip = `Prevue ${n.prevue}`);
	}, [a, n]), (0, B.useLayoutEffect)(() => {
		v.current?.style.setProperty("background", e ? `var(--avatar-${gn(y)})` : "");
	}, [e, y]), (0, B.useLayoutEffect)(() => {
		if (!e || !i) return;
		let n = t.find((e) => e.active);
		document.title = n ? `${n.name} — ${y}` : y;
	}, [
		e,
		i,
		t,
		y
	]), (0, B.useEffect)(() => {
		_n = () => {
			if (!h.current.open) return !1;
			h.current.open = !1;
			let e = document.activeElement;
			return e && _.current?.contains(e) && (h.current.byKey ? g.current?.focus({ preventScroll: !0 }) : e.blur()), m((e) => ({
				...e,
				open: !1
			})), !0;
		};
		let e = (e) => {
			!_.current?.contains(e.target) && e.target !== g.current && _n();
		};
		return addEventListener("pointerdown", e), () => {
			removeEventListener("pointerdown", e), _n = () => !1;
		};
	}, []), (0, B.useEffect)(() => {
		p.open && h.current.byKey && _.current?.querySelector("button:not([hidden])")?.focus({ preventScroll: !0 });
	}, [p.open]);
	let b = (e, t) => {
		navigator.clipboard.writeText(e).then(() => F(c("header.copied", {
			what: t,
			text: e
		})), () => F(e));
	}, x = (e) => {
		if (_n()) return;
		h.current = {
			open: !0,
			byKey: e.detail === 0
		};
		let t = e.currentTarget.getBoundingClientRect();
		m({
			open: !0,
			left: Math.round(t.left - 6),
			top: Math.round(t.bottom + 6)
		});
	}, S = e ? [
		e.module,
		e.sourceSet && /* @__PURE__ */ (0, G.jsx)("span", {
			"data-tip": c("header.sourceSet", { variant: e.variant }),
			children: e.sourceSet
		}, "ss"),
		e.variant
	].filter(Boolean).flatMap((e, t) => [t ? " · " : "", /* @__PURE__ */ (0, G.jsx)(B.Fragment, { children: e }, t)]) : [], C = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)("span", {
			className: "app-tile",
			id: "appTile",
			ref: v,
			"aria-hidden": "true",
			hidden: d,
			children: [...y][0] || ""
		}),
		/* @__PURE__ */ (0, G.jsx)("img", {
			className: "app-icon",
			id: "appIcon",
			alt: "",
			hidden: !d,
			src: n?.icon ? r : void 0,
			onLoad: () => f(!0)
		}),
		/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "app-t",
			children: [/* @__PURE__ */ (0, G.jsx)("div", {
				className: "app-name",
				id: "appName",
				children: y
			}), /* @__PURE__ */ (0, G.jsxs)("div", {
				className: "proj",
				id: "proj",
				children: [
					/* @__PURE__ */ (0, G.jsx)("button", {
						className: "pj",
						id: "pjDir",
						ref: g,
						type: "button",
						"aria-haspopup": "dialog",
						"aria-expanded": p.open ? "true" : "false",
						"aria-controls": "dirPop",
						onClick: x,
						children: e?.repoLeaf
					}),
					/* @__PURE__ */ (0, G.jsxs)("button", {
						className: "pj pj-br",
						id: "pjBr",
						type: "button",
						"data-tip": c("brand.copyBranch"),
						hidden: !e?.branch,
						onClick: () => b(e?.branch || "", c("header.copy.branch")),
						children: [/* @__PURE__ */ (0, G.jsxs)("svg", {
							viewBox: "0 0 16 16",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.5",
							strokeLinecap: "round",
							"aria-hidden": "true",
							children: [
								/* @__PURE__ */ (0, G.jsx)("circle", {
									cx: "5",
									cy: "3.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, G.jsx)("circle", {
									cx: "5",
									cy: "12.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, G.jsx)("circle", {
									cx: "11",
									cy: "5.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, G.jsx)("path", { d: "M5 5v6M11 7c0 2.5-6 2-6 4" })
							]
						}), /* @__PURE__ */ (0, G.jsx)("span", {
							id: "pjBrName",
							children: e?.branch || ""
						})]
					}),
					/* @__PURE__ */ (0, G.jsx)("span", {
						className: "pj-rest",
						id: "pjRest",
						children: S
					})
				]
			})]
		})
	] }), w = /* @__PURE__ */ (0, G.jsx)(G.Fragment, { children: /* @__PURE__ */ (0, G.jsxs)("div", {
		className: `pop dir-pop${p.open ? " on" : ""}`,
		id: "dirPop",
		ref: _,
		role: "dialog",
		"aria-label": c("header.dir"),
		style: {
			left: `${p.left}px`,
			top: `${p.top}px`
		},
		children: [/* @__PURE__ */ (0, G.jsx)("div", {
			className: "dir-path",
			id: "dirPath",
			children: (e?.repo || "").split(/(?<=\/)/).flatMap((e, t) => [e, /* @__PURE__ */ (0, G.jsx)("wbr", {}, t)])
		}), /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "dir-act",
			children: [/* @__PURE__ */ (0, G.jsx)("button", {
				type: "button",
				id: "dirCopy",
				onClick: () => {
					b(e?.repo || "", c("header.copy.path")), _n();
				},
				children: c("header.dir.copy")
			}), /* @__PURE__ */ (0, G.jsx)("button", {
				type: "button",
				id: "dirReveal",
				hidden: n ? !n.reveal : !1,
				onClick: () => {
					N("/viewer/reveal"), _n();
				},
				children: c("header.dir.reveal")
			})]
		})]
	}) });
	return /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [u(C, (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
		className: "app",
		id: "app",
		ref: e,
		children: t
	})), typeof document < "u" && (0, mn.createPortal)(w, document.body)] });
}
// src/preparation/PreparationScreen.ts
function bn() {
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
		let t = L("--duration-extra-long2"), r = L("--motion-stagger"), i = getComputedStyle(document.documentElement).getPropertyValue("--motion-enter-shift").trim() || "0px";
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
			easing: fe("--easing-decelerate") || "ease",
			fill: "backwards"
		})), n.host.style.pointerEvents = "none", n.animate(n.host, [{ opacity: 1 }, { opacity: 0 }], {
			duration: t,
			easing: fe("--easing-standard") || "ease",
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
	async function M(e, r) {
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
			M(e, d).catch((e) => {
				o && d === p && k(e.message);
			});
		},
		fail: k
	};
}
// src/components/ShortcutHelp.tsx
var xn = !1, Sn = null, Cn = null, wn = null, Tn = () => xn;
function En(e = !xn, t = !1) {
	if (!Cn) return;
	let { scrim: n, sheet: r } = Cn;
	if (e && !xn && (Sn = t && document.activeElement !== document.body ? document.activeElement : null), xn = e, e) n.open || n.showModal(), requestAnimationFrame(() => {
		xn && (n.classList.add("on"), r.focus({ preventScroll: !0 }));
	});
	else {
		n.classList.remove("on");
		let e = Sn;
		n.contains(document.activeElement) && document.activeElement.blur(), e && e.isConnected && e.focus({ preventScroll: !0 }), Sn = null, setTimeout(() => {
			if (xn || !n.open) return;
			let t = document.activeElement;
			n.close(), !e && document.activeElement !== t && document.activeElement instanceof HTMLElement && document.activeElement.blur();
		}, L("--duration-medium2"));
	}
	wn?.setAttribute("aria-expanded", String(e));
}
var Dn = (0, B.memo)(function({ table: e, logo: t = "prevue.svg", host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = (0, B.useRef)(null);
	return (0, B.useLayoutEffect)(() => {
		if (!(i instanceof HTMLDialogElement) || !c.current) return;
		i.setAttribute("aria-labelledby", "helpTitle"), Cn = {
			scrim: i,
			sheet: c.current
		};
		let e = (e) => {
			e.target === i && En(!1);
		}, t = (e) => {
			e.preventDefault(), En(!1);
		};
		return i.addEventListener("click", e), i.addEventListener("cancel", t), () => {
			i.removeEventListener("click", e), i.removeEventListener("cancel", t), Cn = null;
		};
	}, [i]), a(/* @__PURE__ */ (0, G.jsxs)("div", {
		className: "sheet",
		ref: c,
		tabIndex: -1,
		children: [
			/* @__PURE__ */ (0, G.jsxs)("div", {
				className: "sheet-brand",
				children: [/* @__PURE__ */ (0, G.jsx)("img", {
					src: t,
					alt: ""
				}), "Prevue"]
			}),
			/* @__PURE__ */ (0, G.jsx)("h2", {
				id: "helpTitle",
				children: r("help.title")
			}),
			/* @__PURE__ */ (0, G.jsx)("div", {
				className: "sheet-body",
				children: e.map((e) => [/* @__PURE__ */ (0, G.jsx)("h3", { children: e.group }, `h${e.group}`), /* @__PURE__ */ (0, G.jsx)("dl", { children: e.rows.map((e, t) => [/* @__PURE__ */ (0, G.jsx)("dt", { children: e.cap.map((t, n) => [n && e.combo ? /* @__PURE__ */ (0, G.jsx)("span", {
					className: "plus",
					children: "+"
				}, `p${n}`) : null, /* @__PURE__ */ (0, G.jsx)("kbd", { children: t }, `k${n}`)]) }, `t${t}`), /* @__PURE__ */ (0, G.jsx)("dd", { children: e.label }, `d${t}`)]) }, `l${e.group}`)])
			})
		]
	}), (e, t) => /* @__PURE__ */ (0, G.jsx)("dialog", {
		className: "scrim",
		id: "help",
		ref: e,
		children: t
	}));
}), On = (0, B.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, B.useLayoutEffect)(() => {
		if (!n) return;
		wn = n, n.dataset.tip = t("header.help.tip"), n.setAttribute("aria-label", t("header.help"));
		let e = (e) => En(!xn, e.detail === 0);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), wn = null;
		};
	}, [n, t]), r("?", (e, t) => /* @__PURE__ */ (0, G.jsx)("button", {
		className: "icon-btn",
		id: "helpBtn",
		ref: e,
		type: "button",
		"aria-haspopup": "dialog",
		"aria-expanded": "false",
		children: t
	}));
}), kn = (e) => (e.tabs || []).find((e) => e.active)?.key ?? null;
function An(e, t) {
	if (!e) return { kind: "draw" };
	let n = kn(e), r = kn(t);
	if (n && r && n !== r) {
		let t = e.tabs.findIndex((e) => e.key === r), i = e.tabs.findIndex((e) => e.key === n), a = t < 0 ? e.tabs.length : t;
		return {
			kind: "tab",
			direction: Math.sign(a - i)
		};
	}
	return e.screen === "board" && t.screen === "focus" ? { kind: "morph-in" } : e.screen === "focus" && t.screen === "board" ? { kind: "morph-out" } : e.screen === "focus" && t.screen === "focus" && e.board && t.board && e.board.focus !== t.board.focus ? { kind: "crossfade" } : { kind: "draw" };
}
function jn(e, t) {
	let n = An(e, t);
	return {
		transition: n,
		clearPick: e !== null && (e.screen !== t.screen || n.kind === "tab" || n.kind === "crossfade")
	};
}
var Mn = (e) => e?.screen === "focus" && e.focus?.interactive ? `${kn(e)} ${e.board?.focus ?? ""} ${e.focus.previewId}` : null;
function Nn(e, t) {
	return Mn(e) !== Mn(t);
}
function Pn(e, t) {
	return !e?.interactive || !t?.interactive || e.previewId !== t.previewId || JSON.stringify(e.size) === JSON.stringify(t.size) ? null : {
		id: t.previewId,
		stream: e.streamUrl,
		image: e.imageUrl
	};
}
function Fn(e, t) {
	return !t || e.error || e.screen !== "focus" || e.focus?.previewId !== t.id ? !1 : e.busy || !e.focus.streamUrl || e.focus.streamUrl === t.stream && e.focus.imageUrl === t.image;
}
function In(e, t, n) {
	return n ? e.boot === t ? "ignore" : !e.busy && !(e.board?.groups || []).some((e) => e.cards.some((e) => !e.rendered)) ? "reattach-reload" : "reattach-wait" : t && e.boot !== t ? "reload" : "apply";
}
// src/workspace/wheel-queue.ts
function Ln(e) {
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
var Rn = Promise.resolve();
async function zn(e, t, n) {
	let r = await N("/viewer/touch", {
		x: t,
		y: n,
		type: e
	});
	r.ok || F(D("input.touch.failed", { status: r.status }));
}
function Bn(e, t, n) {
	Xn.seal(), Rn = Rn.then(() => zn(e, t, n)).catch(() => {});
}
var J = null, Vn = () => !!J;
function Hn(e, t) {
	Gn(), J = [e, t], Bn("press", e, t);
}
function Un(e, t) {
	J && Math.abs(e - J[0]) + Math.abs(t - J[1]) > 6 && (J = [e, t], Yn(e, t));
}
function Wn(e, t) {
	J && (J = null, Bn("release", e, t));
}
function Gn() {
	J && Wn(...J);
}
function Kn() {
	J = null, qn = null;
}
var qn = null, Jn = !1;
function Yn(e, t) {
	qn = [e, t], Jn || (Jn = !0, Xn.seal(), Rn = Rn.then(() => {
		Jn = !1;
		let e = qn;
		return qn = null, e ? zn("drag", e[0], e[1]) : null;
	}).catch(() => {}));
}
var Xn = Ln((e) => {
	Rn = Rn.then(() => {
		let t = e();
		return t ? N("/viewer/wheel", t) : null;
	}).catch(() => {});
});
function Zn(e, t, n, r) {
	Xn.push(e, t, n, r);
}
// src/workspace/card.ts
var Qn = (e) => ({
	id: String(e.id),
	name: e.name || `${e.fileName}:${e.lineNumber}`
});
function $n(e, t) {
	let n = new Map(e.map((e) => [e.id, e])), r = (e) => {
		for (let t = e.ups.length - 1; t >= 0; t--) if (n.has(e.ups[t])) return e.ups[t];
		return null;
	}, i = r(t), a = e.filter((e) => r(e) === i).sort((e, t) => e.id - t.id);
	return {
		ups: t.ups.filter((e) => n.has(e)).map((e) => Qn(n.get(e))),
		here: Qn(t),
		before: a.filter((e) => e.id < t.id).map(Qn),
		after: a.filter((e) => e.id > t.id).map(Qn),
		downs: e.filter((e) => r(e) === t.id).sort((e, t) => e.id - t.id).map(Qn)
	};
}
function er(e, t) {
	let [n, r, i, a] = e.bounds, o = t ?? 1;
	return {
		width: (i - n) * o,
		height: (a - r) * o,
		unit: t ? "dp" : "px",
		padded: !!e.mods?.some((e) => e.name === "padding")
	};
}
function tr(e) {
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
function nr(e, t) {
	if (e.origin === "compose" || e.origin === "library") return e.origin;
	if (e.origin !== "project" || !t || !e.name) return null;
	let n = t.modules.get(e.name);
	return n ? { module: n } : null;
}
function rr(e, t, n) {
	return !t || !e ? [] : (t.callers.get(e) || []).filter((e) => e.file !== n.file || e.fn !== n.fn);
}
// src/workspace/view.ts
var ir = ve({
	pct: 100,
	real: !1,
	atFit: !0,
	menu: !1,
	disabled: !1
}), ar = ve({
	on: !1,
	failed: !1
}), or = ve({
	host: null,
	shot: null,
	card: null
}), sr = ve({ on: !1 }), cr = (e, t) => e.every((e, n) => e === t[n]);
function lr(e) {
	if (e.modifiers) return e.modifiers;
	for (let t of e.children || []) if (cr(t.bounds, e.bounds)) {
		let e = lr(t);
		if (e) return e;
	}
	return null;
}
function ur(e) {
	let t = R.projectFiles.size ? (e) => R.projectFiles.has(e.fileName) : () => !0, n = [], r = (e, i, a, o) => {
		for (let s of e) {
			let { children: e, modifiers: c, ...l } = s, [u, d, f, p] = s.bounds, m = i.concat(s.name ? [s.name] : []), h = s.name && t(s) ? a.concat([s.name]) : a, g = o;
			if (f > u && p > d && s.lineNumber > 0) {
				let e = n.length;
				n.push({
					...l,
					id: e,
					ups: o,
					mods: lr(s),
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
var dr = (e, t) => e.area - t.area || t.chain.length - e.chain.length;
function fr(e) {
	return R.projectFiles.size ? e.filter((e) => R.projectFiles.has(e.fileName)) : e;
}
function pr(e, t, n) {
	return e.find((e) => {
		let [r, i, a, o] = e.bounds;
		return t >= r && t < a && n >= i && n < o;
	});
}
var mr = (e) => +(e.dataset.fullW ?? 0) || e.naturalWidth, hr = (e) => +(e.dataset.fullH ?? 0) || e.naturalHeight;
function gr(e, t, n) {
	let r = mr(n), i = hr(n);
	return !r || !i ? 0 : Math.min(e / r, t / i);
}
function _r(e) {
	let t = e.getBoundingClientRect();
	return gr(t.width, t.height, e) || 1;
}
function vr(e, t) {
	let n = t.getBoundingClientRect(), r = _r(t) || 1;
	return [Math.round((e.clientX - n.left) / r), Math.round((e.clientY - n.top) / r)];
}
function yr(e, t, n) {
	let [r, i, a, o] = t.bounds;
	e.style.left = r * n + "px", e.style.top = i * n + "px", e.style.width = (a - r) * n + "px", e.style.height = (o - i) * n + "px";
}
function br(e, t, n) {
	e.hidden = !1, yr(e, t, n);
}
function xr(e, t, n) {
	t ? (yr(e, t, n), e.classList.add("on")) : e.classList.remove("on");
}
function Sr(e, t) {
	t.classList.remove("over"), t.classList.contains("peek") || xr(e, null, 1);
}
var Cr = /* @__PURE__ */ new WeakMap();
function wr(e, t, n) {
	let r = Cr.get(e);
	r && r.list === t && r.s === n || (Cr.set(e, {
		list: t,
		s: n
	}), R.projectFiles.size ? e.replaceChildren(...t.map((e) => {
		let t = document.createElement("div");
		return t.className = "ol", yr(t, e, n), t;
	})) : e.replaceChildren());
}
async function Tr(e, t, n) {
	let r = ++Er;
	try {
		let i = await N("/viewer/point", {
			fileName: e.fileName,
			line: e.lineNumber,
			node: e.name || null,
			chain: e.chain || [],
			userChain: e.uchain || e.chain || [],
			bounds: e.bounds,
			previewId: t
		}).then((e) => e.json());
		if (r !== Er) return;
		i.ref ? Or(i.ref, n, i.file) : i.needChoice || n(E(i.message ?? null) || `${e.fileName}:${e.lineNumber}`);
	} catch (e) {
		if (r === Er) {
			let t = e.message;
			n(D("point.failed", { why: t })), F(D("point.failed", { why: t }));
		}
	}
}
var Er = 0, Dr = (e) => navigator.clipboard ? navigator.clipboard.writeText(e) : Promise.reject(Error(D("point.noClipboard")));
function Or(e, t, n) {
	let r = ++Er, i = () => {
		r === Er && t(D("point.copied", { ref: e }), e, !0, n);
	}, a = () => {
		Dr(e).then(i, () => {
			r === Er && t(D("point.copyBlocked", { ref: e }), e, !1, n);
		});
	};
	Dr(e).then(i, () => {
		r === Er && t(D("point.copyRetry", { ref: e }), e, !1, n, a);
	});
}
var kr = (e) => {
	e && F(e);
}, Ar = kr, jr = null, Mr = null, Nr = 0;
function Pr() {
	jr = null, Mr = null, Nr++;
}
function Fr() {
	if (jr) return Promise.resolve(jr);
	let e = Nr;
	return Mr ??= A().then((t) => e === Nr ? (Mr = null, t.ready ? jr = tr(t) : null) : null, () => (e === Nr && (Mr = null), null));
}
var Y = null, Ir = /* @__PURE__ */ new WeakMap();
function Lr(e) {
	let t = Ir.get(e);
	return t || Ir.set(e, t = () => e.isConnected ? e.getBoundingClientRect() : null), t;
}
var Rr = () => Y?.img ?? null;
function zr(e, t) {
	for (let t of document.querySelectorAll(".box.pick")) t !== e.pick && (t.hidden = !0);
	Y && Y.hover !== e.hover && xr(Y.hover, null, 1), br(e.pick, t, e.scale()), e.pick.style.animation = "none", e.pick.offsetWidth, e.pick.style.animation = "", Y = {
		...e,
		hit: t,
		shot: Lr(e.img)
	};
	let n = Br(t);
	Ar = n, Tr(t, e.previewId, n);
}
function Br(e) {
	let t = Y, n = R.projectFiles.size ? $n(t.list, e) : null, r = {
		msg: null,
		ref: `${e.fileName}:${e.lineNumber}`
	}, i = () => ({
		node: e,
		say: r,
		box: er(e, t.dpPerPx),
		tree: n,
		modifiers: e.mods,
		previews: rr(e.name, jr, t.seen),
		origin: nr(e, jr)
	}), a = () => {
		Y?.hit === e && or.set({
			host: t.host,
			shot: t.shot,
			card: i()
		});
	};
	return a(), jr || Fr().then((e) => {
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
function Vr(e) {
	let t = Y?.list.find((t) => String(t.id) === e.id);
	Y && t && zr(Y, t);
}
function Hr(e) {
	if (!Y) return;
	let t = e ? Y.list.find((t) => String(t.id) === e.id) ?? null : null;
	xr(Y.hover, t, Y.scale()), t && wr(Y.marks, Y.list, Y.scale()), Y.marks.classList.toggle("peek", !!t);
}
async function Ur(e) {
	X();
	let t = R.st;
	if (y(e.file, e.fn), e.file === H(t)) {
		t?.screen === "focus" && t.focus ? N("/viewer/exit") : u();
		return;
	}
	let n = await N("/viewer/open", {
		file: e.file,
		fn: e.fn
	}).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: D("open.failed", { why: e.message })
	}));
	n.ok || (f(), F(E(n.message ?? null) || D("open.cannot")));
}
function X() {
	for (let e of document.querySelectorAll(".box.pick")) e.hidden = !0;
	Y && (xr(Y.hover, null, 1), Y.marks.classList.remove("peek")), Y = null, or.set({
		host: null,
		shot: null,
		card: null
	}), Ar = kr, Er++;
}
function Wr() {
	return Y ? (X(), !0) : !1;
}
function Gr() {
	addEventListener("pointerdown", (e) => {
		if (!Y || e.button !== 0) return;
		let t = e.target;
		t?.closest && t.closest("main") && !t.closest(".point-card, .cstage, #stage") && X();
	}, !0);
}
async function Kr(e) {
	let t = await N("/viewer/choose", { path: e }).then((e) => e.json()).catch(() => ({}));
	t.ref && Or(t.ref, Ar, t.file);
}
function qr() {
	N("/viewer/cancel");
}
var Jr = 8, Yr = 16;
function Xr(e) {
	let t = document.documentElement, n = t.clientWidth, r = t.clientHeight, i = e.offsetWidth, a = e.offsetHeight, o = document.querySelector(".pc-float:not([data-leaving]) .pc-head"), s = o && o.getClientRects().length && getComputedStyle(o).visibility !== "hidden" ? o.getBoundingClientRect() : null, c, l, u = !1;
	s ? (c = s.left, l = s.bottom + Jr, l + a > r - Yr && s.top - Jr - a >= Yr && (l = s.top - Jr - a, u = !0)) : (c = (n - i) / 2, l = document.getElementById("bar").getBoundingClientRect().bottom + Yr), c = Math.max(Yr, Math.min(c, n - i - Yr)), l = Math.max(Yr, Math.min(l, r - a - Yr));
	let d = Math.round(c) + "px", f = Math.round(l) + "px";
	e.style.left !== d && (e.style.left = d), e.style.top !== f && (e.style.top = f), e.classList.toggle("up", u);
}
var Zr = !1;
function Qr(e) {
	if (Xr(e), Zr) return;
	Zr = !0;
	let t = () => {
		e.classList.contains("on") ? (Xr(e), requestAnimationFrame(t)) : Zr = !1;
	};
	requestAnimationFrame(t);
}
function $r(e, { stage: t, img: n, box: r, pick: i, marks: a }, o) {
	let s = null, c = !1, l = async () => {
		let t = Fe(R.st?.board, e);
		if (!t || !t.ok || !t.treeUrl) return null;
		let n = T.get(t.treeUrl);
		if (n) return s = n, s;
		try {
			s = fr(ur((await M(t.treeUrl).then((e) => e.json())).composeViewInfo || []).sort(dr)), T.set(t.treeUrl, s);
		} catch {
			s = null;
		}
		return s;
	};
	t.addEventListener("mouseenter", () => {
		s = null, c = !0, a.classList.add("over"), l().then((e) => {
			e && c && wr(a, e, _r(n));
		});
	}, { signal: o }), t.addEventListener("mouseleave", () => {
		c = !1, Sr(r, a);
	}, { signal: o }), n.addEventListener("mousemove", (e) => {
		s && xr(r, pr(s, ...vr(e, n)) ?? null, _r(n));
	}, { signal: o }), n.addEventListener("load", () => {
		s = null, Y?.img === n && X();
	}, { signal: o }), o.addEventListener("abort", () => {
		Y?.img === n && X();
	}), n.addEventListener("click", async (o) => {
		x(e);
		let c = s || await l();
		if (!c) return;
		let u = pr(c, ...vr(o, n));
		if (!u) {
			Y?.img === n && X();
			return;
		}
		let d = Fe(R.st?.board, e), f = mr(n);
		zr({
			list: c,
			img: n,
			hover: r,
			pick: i,
			marks: a,
			host: document.getElementById("boardView"),
			scale: () => _r(n),
			previewId: d.previewId,
			dpPerPx: d.widthDp && f ? d.widthDp / f : null,
			seen: {
				file: R.st?.board?.file ?? null,
				fn: t.closest(".card")?.dataset.fn ?? null
			}
		}, u);
	}, { signal: o });
}
// src/workspace/insets.ts
var ei = [
	"statusBars",
	"navigationBars",
	"captionBar",
	"displayCutout",
	"systemOverlays"
], ti = [
	"top",
	"right",
	"bottom",
	"left"
];
function ni(e, t) {
	let n = t === "top" || t === "bottom";
	return e === "displayCutout" ? n ? "left" : "top" : n ? "right" : "bottom";
}
var ri = (e) => !!e && ei.some((t) => ti.some((n) => ni(t, n) === "bottom" && e.values[t][n] > 0));
// src/workspace/resize-request.ts
function ii(e) {
	let { sel: t } = e;
	if (e.kind === "size") return { size: t.startsWith("custom:") ? t.slice(7) : t };
	let [n, r] = t.split(":"), i = e.kind === "device-right" ? "landscape-right" : e.dimensions.w > e.dimensions.h ? "landscape-left" : "portrait";
	return {
		device: n,
		folded: r === "cover",
		orientation: i
	};
}
function ai(e) {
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
function oi(e, t, n) {
	return e ? 1 / e : t && n ? 1 / (t * n) : null;
}
function si({ z: e }, t) {
	return {
		pct: Math.round((t ? e / t : e) * 100),
		real: !!t,
		atFit: e === 1
	};
}
function ci(e, t) {
	let n = t || 1;
	return Math.min(Math.max(8, n * 4), Math.max(Math.min(1, n), e));
}
function li({ z: e, x: t, y: n }, { stage: r, wrap: i }) {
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
function ui(e, t, n) {
	return li({
		...e,
		z: ci(e.z, t)
	}, n);
}
function di(e, t, n, r, i, a) {
	let o = ci(t, i), s = r.x - e.x, c = r.y - e.y, l = (n.x - r.x) / e.z, u = (n.y - r.y) / e.z;
	return li({
		z: o,
		x: n.x - s - l * o,
		y: n.y - c - u * o
	}, a);
}
function fi({ cx: e, w: t, y: n }) {
	return {
		x: e - t / 2,
		y: n
	};
}
function pi(e, t, n) {
	if (!t || e.z === 1) return e;
	let r = fi(t), i = fi(n);
	return {
		z: e.z,
		x: e.x + (1 - e.z) * (r.x - i.x),
		y: e.y + (1 - e.z) * (r.y - i.y)
	};
}
function mi(e, t) {
	return `translate(${t ? e.x + (1 - e.z) * t.x : e.x}px, ${t ? e.y + (1 - e.z) * t.y : e.y}px) scale(${e.z})`;
}
function hi({ deltaMode: e, deltaX: t, deltaY: n }, [r, i], a, o, s, c) {
	let l = e === 1 ? 16 : e === 2 ? o : 1, u = s * c || 1;
	return {
		x: Math.max(0, Math.min(a.w, r)),
		y: Math.max(0, Math.min(a.h, i)),
		dx: t * l / u,
		dy: n * l / u
	};
}
// src/workspace/resize.ts
var gi = (e) => e ? e.kind === "device" ? `${e.device}:${e.folded ? "cover" : "open"}${e.landscape ? ":rot" : ""}${e.orientation === "landscape-right" ? ":right" : ""}` : e.preset || `custom:${e.widthDp}x${e.heightDp}` : "original";
function _i(e, t, n) {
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
function vi({ root: e, geometry: t, shot: n, stage: r, wrap: i, layout: a, dimensions: o, originalSize: s, getZoom: c, preparation: l, firstFrame: u }) {
	let d = null, f = !1, p = null, m = null, h = null, g = null, _ = null, v = 0, y = null, b = !1, x = !1, S = !1, C = null, w = /* @__PURE__ */ new Map(), T = /* @__PURE__ */ new Map(), E = ai(async (e) => {
		try {
			let t = await N("/viewer/resize", e);
			if (!t.ok) throw Error(`HTTP ${t.status}`);
		} catch (e) {
			throw F(D("resize.failed", { why: e.message })), e;
		}
	}), O = (e) => (T.has(e.src) || T.set(e.src, _i(e, e.naturalWidth, e.naturalHeight)), T.get(e.src)), k = xe(e, {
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
			return E(ii(r)).then((e) => e !== "failed");
		},
		insetOn: () => sr.get().on,
		insetBelow: () => ri(m?.deviceInsets),
		layout: (t, n) => {
			if (!f) return;
			let i = d;
			d = t, a(t, i), oe(), r.classList.toggle("resize-hidden", n || !b && !S), e.classList.toggle("await-live", !b);
		}
	});
	sr.subscribe(() => {
		f && k.relayout(!0);
	});
	function A(t, r = !1) {
		S = t, e.classList.toggle("preparing", t), n.setAttribute("aria-busy", String(t && !r)), ar.set({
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
	function M() {
		if (n.naturalWidth && m && b) try {
			let e = document.createElement("canvas");
			e.width = n.naturalWidth, e.height = n.naturalHeight, e.getContext("2d").drawImage(n, 0, 0);
			let t = o(), r = m.pxPerDp || 2.625;
			k.image(h, {
				url: e.toDataURL("image/jpeg", .92),
				dpW: m.size?.widthDp || t.w / r,
				dpH: m.size?.heightDp || t.h / r,
				edge: _i(e, e.width, e.height)
			});
		} catch {}
	}
	function ee(e) {
		if (!w.has(e)) {
			let t = new Image();
			t.src = e, w.set(e, t.decode().then(() => t).catch((t) => {
				throw w.delete(e), t;
			}));
		}
		return w.get(e);
	}
	function P(e) {
		let t = /* @__PURE__ */ new Set([e.imageUrl, ...(e.postures || []).map((e) => e.imageUrl)]);
		for (let e of w.keys()) t.has(e) || w.delete(e);
		let n = new Set([...t].map((e) => new URL(e, location.href).href));
		for (let e of T.keys()) n.has(e) || T.delete(e);
	}
	function ne(e, t) {
		let n = t.pxPerDp || 2.625, r = {
			w: e.naturalWidth / n,
			h: e.naturalHeight / n,
			img: j(e, null)
		}, i = y?.w !== r.w || y.h !== r.h;
		return y = r, k.setOriginal(y.w, y.h, y.img), i;
	}
	function I(e, t, n, r) {
		!t.size && (ne(e, t) || r) && k.update(re(t), r), k.image(n, j(e, t.size)), o(e.naturalWidth, e.naturalHeight);
	}
	function re(e) {
		let t = e.size;
		return {
			sel: gi(t),
			w: t?.widthDp || y?.w || 411,
			h: t?.heightDp || y?.h || 891
		};
	}
	function ie(a, c) {
		if (!a?.interactive) return ae(), !1;
		let l = p !== a.previewId;
		if (l && ae(), f = !0, r.parentElement !== t && t.append(r), document.body.classList.add("resizing-ui"), i.classList.add("resize-wrap"), l || !p) {
			p = a.previewId, A(!0), n.removeAttribute("src"), n.dataset.url = "";
			let t = s(), r = o(), i = a.pxPerDp || 2.625, c = !!(t?.w && t?.h || r.w && r.h);
			y = {
				w: t?.w || r.w / i || 411,
				h: t?.h || r.h / i || 891,
				img: null
			}, e.classList.toggle("measuring", !a.size && !c), k.setOriginal(y.w, y.h, null), k.enable(!0);
		}
		let d = gi(a.size), w = !!m && d !== h;
		w && (M(), x = !0, b = !1, r.classList.add("resize-hidden"));
		let T = m;
		m = a, h = d;
		let E = !w && !!T && ri(T.deviceInsets) !== ri(a.deviceInsets);
		if (T && !w && a.imageUrl !== T.imageUrl) {
			k.clearImages();
			let e = v, t = a.imageUrl;
			ee(t).then((n) => {
				f && e === v && h === d && m?.imageUrl === t && I(n, a, d, !1);
			}).catch(() => {});
		}
		for (let e of a.postures || []) {
			let t = v;
			ee(e.imageUrl).then((n) => {
				f && t === v && m?.postures?.some((t) => t.imageUrl === e.imageUrl) && k.image(gi(e.size), j(n, e.size));
			}).catch(() => {});
		}
		if (y && k.update(re(a), !T), E && sr.get().on && k.relayout(!0), c) return b = !1, _ = g = null, n.onload = null, n.removeAttribute("src"), A(!0, !0), r.classList.remove("resize-hidden"), !0;
		if (S && A(!0, !!c), !c && !document.hidden && a.streamUrl && (!x || a.streamUrl !== g || a.imageUrl !== T?.imageUrl) && (a.streamUrl !== g || !b || w)) {
			let t = `${v}:${d}:${a.streamUrl}:${a.imageUrl}`;
			if (_ !== t) {
				_ = t;
				let i = v;
				ee(a.imageUrl).then((o) => {
					f && !document.hidden && i === v && _ === t && h === d && (I(o, a, d, S), g = a.streamUrl, x = !1, n.onload = () => {
						if (n.onload = null, !f || document.hidden || i !== v || h !== d || g !== a.streamUrl) return;
						b = !0;
						let t = S;
						A(!1), e.classList.remove("await-live", "measuring"), r.classList.toggle("resize-hidden", k.moving()), n.dataset.still = a.imageUrl, n.src = n.dataset.url = te(a.streamUrl), t && !u() && !me.matches && (C = n.animate([{ opacity: 0 }, { opacity: 1 }], {
							duration: L("--duration-short3"),
							easing: fe("--easing-decelerate")
						}));
					}, n.src = a.imageUrl, n.dataset.url = a.imageUrl);
				}).catch((e) => {
					i === v && (_ = null, S && A(!0, !0), F(D("resize.image.failed", { why: e.message })));
				});
			}
		}
		return P(a), !0;
	}
	function ae() {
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
	function oe() {
		d && (t.style.transform = mi(c(), fi(d)));
	}
	return {
		update: ie,
		disable: ae,
		dock: k.dock,
		preparing: () => S,
		suspend() {
			v++, g = _ = null, n.onload = null;
		},
		zoom(e) {
			return f ? (t.classList.toggle("zoom-anim", !!e), oe(), !0) : !1;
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
function yi() {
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
function bi({ focusView: e, wrap: t, stage: n, shot: r, box: i, pickBox: a, marks: o, scene: s, insetMarks: c, geometry: l, panel: u, header: d }) {
	let f = [], p = [], m = !1;
	function h() {
		m && (p = fr(f));
	}
	function g() {
		if (e.hidden) return;
		let n = getComputedStyle(document.documentElement), r = parseInt(n.getPropertyValue("--cap-room")) || 76, i = document.body.classList.contains("resizing-ui"), a = window.innerHeight - t.getBoundingClientRect().top - (i ? 0 : r + 16), o = parseInt(n.getPropertyValue("--stage-min-h")) || 260, s = Math.max(o, Math.round(a));
		document.documentElement.style.setProperty("--view-h", s + "px");
		let c = getComputedStyle(t), l = s - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom);
		document.documentElement.style.setProperty("--stage-max-h", l + "px"), W.relayout(), t.classList.contains("resize-wrap") || x(l - 2), Ne(), T();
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
			if (W.moving()) {
				T();
				return;
			}
			let e = Math.round(r.offsetWidth * devicePixelRatio * z.z);
			e && e !== C && (C = e, ee(e).catch(() => {}));
		}, 120));
	}
	let E = null, O = Promise.resolve();
	function k(e) {
		return e === E ? O : (E = e, O = A(e));
	}
	async function A(e) {
		try {
			let t = await M(e).then((e) => {
				if (!e.ok) throw Error(D("focus.tree.http", { status: e.status }));
				return e.json();
			});
			if (e !== E) return;
			if (t.failure) {
				m = !1;
				return;
			}
			f = ur(t.composeViewInfo || []).sort(dr), p = fr(f), ae(R.projectFiles.size ? "" : D("focus.noIndex", { n: f.length })), m = !0, xr(i, null, 1), a.hidden = !0, Rr() === r && X();
		} catch (e) {
			ie(D("focus.tree.failed", { why: e.message }), "error");
		}
	}
	function j(e) {
		let t = !!(e && e.interactive);
		if (t || Kn(), u.hidden = !e, e || Be(), n.classList.toggle("live", t), De = e && e.pxPerDp || null, e && e.previewId === Ee || (W.disable(), Ee = e ? e.previewId : null, _ = v = 0, delete r.dataset.fullW, delete r.dataset.fullH, r.style.width = "", je(1, 0, 0, !1)), !e) {
			P?.entering && re(), W.disable(), r.hasAttribute("src") && (r.removeAttribute("src"), r.dataset.url = "");
			for (let e of n.querySelectorAll("img.ghost")) e.remove();
			return;
		}
		let i = R.st;
		if (n.style.cursor = t ? "pointer" : "crosshair", e.treeUrl !== E && k(e.treeUrl), W.update(e, i.error)) return;
		je(z.z, z.x, z.y, !1);
		let a = t ? e.streamUrl ? te(e.streamUrl) : Fe(i.board, i.board?.focus)?.imageUrl || "" : e.imageUrl;
		r.dataset.url !== a && (a.startsWith("/stream") && (C = 0), he(r, a));
	}
	let P = null, ne = (e, t) => e > 0 && t > 0 && Math.abs(e / t - 1) < .01, I = (e, t) => {
		for (let n of [
			s,
			u,
			...d
		]) n.style.setProperty("--deco-dur", t + "ms"), n.classList.toggle("deco-off", !e);
	};
	function re() {
		if (!P) return;
		let t = P;
		P = null, clearTimeout(t.lead), clearTimeout(t.giveUp), t.m.cancel();
		for (let e of t.hidden) e.classList.remove("morph-target");
		e.classList.remove("morph-hold"), I(!0, 0);
	}
	function oe(t) {
		P === t && (P = null, clearTimeout(t.lead), clearTimeout(t.giveUp), e.classList.remove("morph-hold"), I(!0, L("--duration-short4")), t.m.finish(t.same ? 150 : 0));
	}
	function se(r) {
		if (re(), !r || me.matches || document.hidden || e.hidden || !t.classList.contains("resize-wrap")) return;
		let i = n.getBoundingClientRect();
		if (!i.width || !i.height) return;
		let a = ne(r.ratio, i.width / i.height), o = getComputedStyle(n);
		e.classList.add("morph-hold"), I(!1, 0);
		let s = le({
			from: r.rect,
			to: () => n.getBoundingClientRect(),
			radius: [r.radius, pe(o)],
			shadow: [r.shadow, o.boxShadow],
			a: r.url,
			b: a ? null : "",
			swapAt: 0,
			swapMs: 250
		}), c = P = {
			m: s,
			same: a,
			hidden: [],
			entering: !0,
			ready: !W.preparing(),
			landed: !1
		};
		c.lead = window.setTimeout(() => {
			P === c && I(!0, L("--duration-short4"));
		}, ce), s.landed.then(() => requestAnimationFrame(() => {
			P === c && (c.landed = !0, !c.same || c.ready ? oe(c) : c.giveUp = window.setTimeout(() => oe(c), 5e3));
		}));
	}
	function fe() {
		P?.entering && oe(P);
	}
	function _e() {
		let e = P;
		return !e || !e.entering || !e.same ? !1 : (e.ready = !0, e.landed && oe(e), !0);
	}
	function ve(t, i, a, o = () => {}, s = () => !0) {
		re();
		let c = () => ge(() => {
			t(), a(), o();
		}, i, {
			workspace: !0,
			image: r
		});
		if (me.matches || document.hidden || e.hidden || !n.offsetWidth) {
			c();
			return;
		}
		let l = de();
		W.suspend(), I(!1, L("--duration-short2"));
		let u = y() && r.naturalWidth ? ue(r) : null;
		Promise.all([u, new Promise((e) => setTimeout(e, L("--duration-short2")))]).then(() => {
			n.style.setProperty("--z", "1");
			let e = wi(n);
			n.style.removeProperty("--z"), l(), s() ? ge(() => {
				t(), I(!0, 0);
				let n = a(), r = n && wi(n);
				if (!n || !r || !r.rect.width || !e.url) {
					o();
					return;
				}
				let i = ne(e.ratio, r.ratio);
				n.classList.add("morph-target");
				let s = r.rect, c = le({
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
				}), l = P = {
					m: c,
					same: i,
					hidden: [n]
				};
				c.landed.then(() => requestAnimationFrame(() => {
					if (P === l) {
						P = null;
						for (let e of l.hidden) e.classList.remove("morph-target");
						c.finish(0);
					}
				}));
			}, i, { workspace: !0 }) : (I(!0, 0), t(), i());
		});
	}
	let ye = !1, be = () => !!(history.state && history.state.prevueWs);
	function xe(e) {
		let t = !!(e && e.screen === "focus" && e.focus);
		t && !be() ? (history.scrollRestoration = "manual", history.pushState({ prevueWs: !0 }, "")) : !t && be() && !ye && (ye = !0, history.back());
	}
	addEventListener("popstate", () => {
		ye ? ye = !1 : R.st && R.st.screen === "focus" && R.st.focus && N("/viewer/exit");
	});
	let Se = (e) => vr(e, r), Ce = () => !!(R.st && R.st.focus && R.st.focus.interactive), we = () => {
		Rr() === r && X();
	}, Te = (e) => !Ce() || e.altKey;
	n.addEventListener("mousemove", (e) => {
		let t = m && Te(e);
		o.classList.toggle("over", t), t && wr(o, p, Oe()), xr(i, t ? pr(p, ...Se(e)) ?? null : null, Oe());
	}), n.addEventListener("mouseleave", () => Sr(i, o)), n.addEventListener("mousedown", (e) => {
		e.button !== 0 || W.moving() || (B || !Ce() && z.z > 1 && !e.altKey ? We(e) : Ce() && !e.altKey && (e.preventDefault(), we(), Hn(...Se(e))));
	}), window.addEventListener("mousemove", (e) => {
		Vn() && Un(...Se(e));
	}), window.addEventListener("mouseup", (e) => {
		Vn() && Wn(...Se(e));
	}), n.addEventListener("click", async (t) => {
		if (W.moving()) return;
		if (V) {
			V = !1;
			return;
		}
		if (Ce() && !t.altKey || !m || !R.st || !R.st.focus) return;
		if (Ce()) try {
			await k((await N("/viewer/catchup").then((e) => e.json())).treeUrl || E);
		} catch (e) {
			F(D("point.sync.failed", { why: e.message }));
			return;
		}
		await O;
		let n = pr(p, ...Se(t));
		if (!n) {
			Rr() === r && X();
			return;
		}
		let s = R.st, c = s.focus, l = s.board;
		zr({
			list: p,
			img: r,
			hover: i,
			pick: a,
			marks: o,
			host: e,
			scale: Oe,
			previewId: c.previewId,
			dpPerPx: c.pxPerDp ? 1 / c.pxPerDp : null,
			seen: {
				file: l?.file ?? null,
				fn: l?.groups.find((e) => e.cards.some((e) => e.index === l.focus))?.name ?? null
			}
		}, n);
	});
	let z = {
		z: 1,
		x: 0,
		y: 0
	}, Ee = null, B = !1, V = !1, De = null;
	function Oe() {
		return gr(r.offsetWidth, r.offsetHeight, r) || 1;
	}
	function ke() {
		let e = W.pxPerDp();
		return oi(e, !e && De && (_ || r.naturalWidth) ? Oe() : null, De);
	}
	function Ae() {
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
	function je(e, t, n, r) {
		W.preparing() || Me(ui({
			z: e,
			x: t,
			y: n
		}, ke(), Ae()), r);
	}
	function Me(e, r) {
		z = e, n.classList.toggle("zoom-anim", !!r), n.style.transform = W.zoom(r) || z.z === 1 ? "" : mi(z), t.style.setProperty("--z", String(z.z)), n.classList.toggle("zoomed", z.z > 1), Ne(), T();
	}
	function Ne() {
		ir.set(si(z, ke()));
	}
	function Pe(e, t, r, i) {
		if (W.preparing()) return;
		let { left: a, top: o } = n.getBoundingClientRect();
		Me(di(z, e, {
			x: t,
			y: r
		}, {
			x: a,
			y: o
		}, ke(), Ae()), i);
	}
	function H(e) {
		let n = t.getBoundingClientRect();
		Pe(e, n.left + n.width / 2, n.top + n.height / 2, !0);
	}
	let U = (e) => H(z.z * e), Ie = () => U(1.25), Le = () => U(1 / 1.25), Re = () => je(1, 0, 0, !0), ze = !1;
	function Be() {
		if (!ir.get().menu) return !1;
		ir.set({ menu: !1 });
		let e = document.getElementById("zoomMenu"), t = document.activeElement;
		return e && t && e.contains(t) && (ze ? document.getElementById("zoomPct")?.focus({ preventScroll: !0 }) : t.blur()), !0;
	}
	function Ve(e) {
		let t = !ir.get().menu;
		t && (ze = e), ir.set({ menu: t });
	}
	function He(e) {
		Be(), e === "fit" ? Re() : H((ke() || 1) * Number(e));
	}
	addEventListener("pointerdown", (e) => {
		let t = document.getElementById("zoomCtl");
		t && t.contains(e.target) || Be();
	}), addEventListener("resize", () => {
		g(), je(z.z, z.x, z.y, !1);
	}), r.addEventListener("load", () => {
		b(), g();
	}), t.addEventListener("wheel", (t) => {
		e.hidden || (t.ctrlKey || t.metaKey ? (t.preventDefault(), Pe(z.z * Math.exp(-t.deltaY * .01), t.clientX, t.clientY, !1)) : Ce() ? (t.preventDefault(), W.moving() || (we(), Ue(t))) : z.z > 1 && (t.preventDefault(), je(z.z, z.x - t.deltaX, z.y - t.deltaY, !1)));
	}, { passive: !1 });
	function Ue(e) {
		let n = Oe(), { x: i, y: a, dx: o, dy: s } = hi(e, Se(e), {
			w: _ || r.naturalWidth,
			h: v || r.naturalHeight
		}, e.deltaMode === 2 ? t.clientHeight : 0, n, z.z);
		Zn(i, a, o, s);
	}
	function We(e) {
		e.preventDefault();
		let t = e.clientX, r = e.clientY, i = z.x, a = z.y;
		n.classList.add("panning");
		let o = (e) => {
			Math.abs(e.clientX - t) + Math.abs(e.clientY - r) > 3 && (V = !0), je(z.z, i + e.clientX - t, a + e.clientY - r, !1);
		}, s = () => {
			n.classList.remove("panning"), removeEventListener("mousemove", o), removeEventListener("mouseup", s);
		};
		addEventListener("mousemove", o), addEventListener("mouseup", s);
	}
	let Ge = (e) => !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
	addEventListener("keydown", (t) => {
		let r = t.target;
		t.code !== "Space" || e.hidden || Ge(r) || r?.closest && r.closest("button, [role=button]") || (t.preventDefault(), B || (B = !0, n.classList.add("grab")));
	}), addEventListener("keyup", (e) => {
		e.code === "Space" && (B = !1, n.classList.remove("grab"));
	}), addEventListener("blur", () => {
		B = !1, n.classList.remove("grab"), Gn();
	});
	let W = vi({
		root: s,
		geometry: l,
		shot: r,
		stage: n,
		wrap: t,
		getZoom: () => z,
		preparation(e, t) {
			t && fe(), ir.set({ disabled: e }), e && Be();
		},
		firstFrame: _e,
		originalSize() {
			let e = Fe(R.st?.board, R.st?.board?.focus);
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
			z = pi(z, t, e);
			let { x: r, y: i } = fi(e);
			n.style.left = r + "px", n.style.top = i + "px", n.style.width = e.w + "px", n.style.height = e.h + "px", n.style.borderRadius = e.radius.map((e) => e + "px").join(" "), Object.assign(c.style, {
				left: n.style.left,
				top: n.style.top,
				width: n.style.width,
				height: n.style.height
			}), c.style.setProperty("--im-bezel", e.bezel + "px"), Ne(), T();
		}
	});
	return document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			if (clearTimeout(w), W.suspend(), !y()) return;
			let e = r.getAttribute("src");
			ue(r), r.getAttribute("src") === e && r.removeAttribute("src"), r.dataset.url = "";
		} else R.st?.screen === "focus" && j(R.st.focus);
	}), {
		render: j,
		fitStage: g,
		renarrow: h,
		syncHistory: xe,
		morphIn: se,
		morphOut: ve,
		image: () => r,
		zoomIn: Ie,
		zoomOut: Le,
		zoomFit: Re,
		zoomMenuPick: He,
		toggleZoomMenu: Ve,
		closeZoomMenu: Be,
		closeDeviceMenu: () => W.closeMenu(),
		dock: W.dock
	};
}
var xi = (e) => e && e.naturalWidth ? e.naturalWidth / e.naturalHeight : 0, Si = /* @__PURE__ */ new Map();
function Ci(e) {
	let t = e?.dataset.still;
	if (!t) return null;
	if (!Si.has(t)) {
		let e = new Image();
		e.src = t, Si.set(t, e), Si.size > 8 && Si.delete(Si.keys().next().value);
	}
	return Si.get(t);
}
function wi(e) {
	if (!e) return null;
	let t = e.querySelector("img"), n = getComputedStyle(e), r = t && t.getAttribute("src") || "";
	return {
		el: e,
		rect: e.getBoundingClientRect(),
		radius: pe(n),
		shadow: n.boxShadow,
		url: t ? r.startsWith("/stream") ? t.dataset.still || "" : t.currentSrc || r : "",
		ratio: xi(t) || xi(Ci(t))
	};
}
function Ti(e) {
	N("/viewer/focus", { index: e }).catch((e) => ie(D("focus.enter.failed", { why: e.message }), "error"));
}
function Ei() {
	R.st && R.st.focus && N("/viewer/exit");
}
function Di(e) {
	N("/viewer/systemUi", { systemUi: e }).catch((e) => F(D("request.failed", { why: e.message })));
}
// src/session.ts
var Oi = () => document.getElementById("boardView"), ki, Ai = null, ji = /* @__PURE__ */ new Map(), Mi = null, Ni = {
	wasBoard: !1,
	arrive: !1,
	file: null
};
function Pi(e) {
	let t = !Oi().hidden, n = e.board ? e.board.file : null;
	t && Mi && (e.screen !== "board" || n !== Mi) && ji.set(Mi, scrollY), Ni = {
		wasBoard: t,
		arrive: e.screen === "board" && (!t || n !== Mi),
		file: n
	}, Mi = n;
}
function Fi(e) {
	let { wasBoard: t, arrive: n, file: r } = Ni;
	ki.render(e.screen === "focus" ? e.focus : null), ki.syncHistory(e), re(E(e.error)), ki.fitStage(), n ? scrollTo(0, ji.get(r) || 0) : t && e.screen !== "board" && scrollTo(0, 0), u();
}
var Ii = (e) => {}, Li = !1;
function Ri(e) {
	if (R.st && e.version <= R.st.version) return;
	let t = R.st;
	if (Ai = Pn(t?.focus, e.focus) ?? Ai, R.st = e, Nn(t, e) && sr.set({ on: !1 }), _e()) {
		Li = !0;
		return;
	}
	let { transition: n, clearPick: r } = jn(t, e);
	r && X();
	let i = () => {
		Li && (Li = !1, Ii(R.st));
	}, a = () => R.st;
	if (n.kind === "tab") {
		let e = document.documentElement;
		e.style.setProperty("--tab-dir", String(n.direction)), e.classList.add("vt-tab"), ge(() => Ii(a()), i), setTimeout(() => e.classList.remove("vt-tab"), 500);
	} else if (n.kind === "morph-in") {
		let t = e.board ? wi(m(p(e.board.focus))) : null;
		ge(() => {
			Ii(a()), ki.morphIn(t);
		}, i, { workspace: !0 });
	} else if (n.kind === "morph-out") {
		let e = null;
		ki.morphOut(() => Ii(a()), i, () => m(e = a().screen === "board" ? v(a().board.focus) : null), () => b(e), () => a().screen === "board");
	} else n.kind === "crossfade" ? ge(() => Ii(a()), i, { workspace: !0 }) : Ii(e);
}
var zi = 0, Bi = () => {
	let e = ++zi;
	j().then((t) => {
		e === zi && (R.projectFiles = new Map(Object.entries(t.files || {})), h(), ki.renarrow());
	}).catch(() => {});
}, Vi = !1, Hi = () => {}, Ui = null, Wi = () => {
	Ui?.fail(D("prep.lost")), ie(D("status.lost"), "error"), Hi("lost"), R.st = null;
}, Gi = 6e4, Ki = !1, qi = 0, Ji = 0, Yi = null;
function Xi() {
	Ki = !0, Hi("restarting"), clearTimeout(qi), qi = window.setTimeout(Wi, Gi);
}
function Zi(e) {
	let t = In(e, Yi, Ki);
	t !== "ignore" && (t === "reattach-wait" || t === "reattach-reload" ? (Ji ||= (clearTimeout(qi), window.setTimeout(() => location.reload(), Gi)), t === "reattach-reload" && location.reload()) : t === "reload" ? location.reload() : (Yi = e.boot, Ri(e)));
}
function Qi({ workspace: e, render: t, onConnection: n, onPreviewFiles: r, onGalleryShots: i, onStreamOpen: a, prepared: o = null }) {
	ki = e, Ii = (e) => {
		Pi(e);
		let n = Fn(e, Ai);
		n || (Ai = null), t(e, n);
	}, Hi = n, Ui = o, O({
		open: () => {
			Vi && !Ki ? location.reload() : (Vi || Bi(), a());
		},
		state: Zi,
		ui: (e) => {
			e.kind === "flash" ? F(E(e.text ?? null)) : e.kind === "previewFiles" ? r() : e.kind === "galleryShots" ? i() : e.kind === "projectFiles" ? Bi() : e.kind === "restart" && !Ui && Xi();
		},
		error: () => {
			Vi = !0, Ki || Wi();
		}
	});
}
// src/shortcuts.ts
function $i(e, t) {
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
					run: (e) => (ta(e) === "+" ? t.zoomIn : t.zoomOut)()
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
					run: (e) => t.jumpTab(Number(ta(e)))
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
function ea(e) {
	return e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
}
function ta(e) {
	return e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? "⇧" + e.key : /^Digit[1-9]$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.code === "KeyI" ? "i" : e.code === "Slash" && e.shiftKey ? "?" : e.code === "Equal" ? "+" : e.code === "Minus" ? "-" : e.code === "Digit0" ? "0" : e.key;
}
function na(e, t, n) {
	let r = (r) => {
		if ((r.metaKey || r.ctrlKey) && !r.altKey && !r.shiftKey && r.code === "KeyK" && t.screen() !== "offline") {
			r.preventDefault(), !n.sheetOpen() && !t.helpOpen() && t.openQuickOpen(document.activeElement);
			return;
		}
		if (r.metaKey || r.ctrlKey || r.altKey || ea(r.target)) return;
		let i = ta(r), a = i === "Enter" && r.target instanceof Element && r.target.closest("button, [role=button]");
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
var ra = r();
function ia({ pending: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t);
	return (0, B.useLayoutEffect)(() => {
		r && (r.hidden = !e);
	}, [r, e]), i(n("build.notice"), (e, t) => /* @__PURE__ */ (0, G.jsx)("aside", {
		className: "build-notice",
		id: "buildNotice",
		role: "status",
		ref: e,
		hidden: !0,
		children: t
	}));
}
// src/gallery/queue.ts
var aa = { status: "idle" };
function oa(e) {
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
function sa(e, t = 1) {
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
			r.delete(n), o++, c(n, { status: "loading" }), e(i).then((e) => c(n, oa(e)), () => c(n, oa(null))).finally(() => {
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
			!r.get(e)?.urgent && r.delete(e) && c(e, aa);
		},
		lost(e, t, r) {
			a.has(e) || n.get(e)?.status !== "done" || (a.add(e), c(e, aa), u(e, t, r));
		},
		pause(e) {
			s = e, e || l();
		},
		get: (e) => n.get(e) ?? aa,
		subscribe(e) {
			return i.add(e), () => {
				i.delete(e);
			};
		}
	};
}
// src/gallery/cards.ts
var ca = (e) => e.rel.slice(e.rel.lastIndexOf("/") + 1).replace(/\.kts?$/, ""), la = (e) => e.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split("/") ?? [];
function ua(e) {
	let t = e.map(la).filter((e) => e.length);
	return t.length ? t.reduce((e, t) => {
		let n = 0;
		for (; n < e.length && n < t.length && e[n] === t[n];) n++;
		return e.slice(0, n);
	}) : [];
}
function da(e, t) {
	let n = la(e);
	return n.length ? n.slice(t.length).join(".") || n.join(".") : e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
}
var fa = (e) => [...e].sort((e, t) => t.mtime - e.mtime || e.rel.localeCompare(t.rel)), pa = (e) => `${e.mtime} ${e.path}`, ma = (e) => e.shots ? oa(e.shots) : null, ha = (e, t) => t?.at != null && e.mtime > t.at, ga = (e) => e.replace(/(?<=.)Previews?$/, "");
function _a(e, t) {
	let n = e.replace(/Preview$/, ""), r = [t, ga(t)].find((e) => n.startsWith(e) && (n.length === e.length || /^[A-Z0-9]/.test(n[e.length])));
	return (r ? n.slice(r.length) : n) || n || e;
}
function va(e, t) {
	let n = ga(t);
	return [...new Set(e.map((e) => _a(e, t)))].filter((e) => e !== n && e !== t);
}
function ya(e, t, n) {
	let r = 1, i = 0;
	for (let a of e.split(" ")) {
		let e = n(a), o = i ? n(" ") : 0;
		i && i + o + e <= t ? i += o + e : (i && r++, r += Math.max(0, Math.ceil(e / t) - 1), i = e > t ? e % t || t : e);
	}
	return r;
}
function ba(e, t) {
	for (let n = e.length; n >= 1; n--) {
		let r = e.slice(0, n).join(", ") + (n < e.length ? ` +${e.length - n}` : "");
		if (t(r)) return r;
	}
	return null;
}
function xa(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n, (t.get(n) ?? 0) + 1);
	for (let [n, r] of t) if (r > e.length / 2) return n;
	return null;
}
function Sa(e, t, n, r) {
	if (!e || t === r) return "";
	let i = n.replace(/\./g, "/");
	return i === e || i.startsWith(`${e}/`) ? "" : e;
}
function Ca(e) {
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
var wa = () => /* @__PURE__ */ (0, G.jsxs)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, G.jsx)("path", {
		d: "M8 2.5l6 10.5H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	}), /* @__PURE__ */ (0, G.jsx)("path", {
		d: "M8 6.5v3M8 11.2v.1",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})]
});
function Ta(e, t, n) {
	(0, B.useLayoutEffect)(() => {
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
function Ea({ title: e, file: t, className: n }) {
	let r = (0, B.useRef)(null), [i, a] = (0, B.useState)(!1);
	return Ta(r, (e) => a(e.scrollWidth > e.clientWidth), [e]), /* @__PURE__ */ (0, G.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": i || e !== t ? t : void 0,
		children: e
	});
}
function Da({ names: e, lines: t = 1, className: n }) {
	let r = (0, B.useRef)(null), i = e.join(", "), [a, o] = (0, B.useState)(i);
	return Ta(r, (n) => {
		let r = n.clientWidth, i = Yt(n), a = (e) => Jt(e, i), s = ba(e, t > 1 ? (e) => ya(e, r, a) <= t : (e) => a(e) <= r), c = e.length > 1 ? ` +${e.length - 1}` : "";
		o(s ?? (t > 1 ? e[0] + c : Xt(e[0], r - a(c), i) + c));
	}, [i, t]), /* @__PURE__ */ (0, G.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": a === i ? void 0 : i,
		children: a
	});
}
// src/components/Veil.tsx
function Oa(e, t) {
	let [n, r] = (0, B.useState)(!1);
	return e && !t && !n && r(!0), !e && n && r(!1), [n ? t ? "clear" : "wait" : void 0, (e) => {
		t && e.animationName === "gveil-in" && r(!1);
	}];
}
// src/components/GallerySheet.tsx
var ka = 1.5, Aa = 420, ja = 16, Ma = 10 / 16, Na = 40, Pa = .6, Fa = 1.2, Ia = 3;
function La(e) {
	let t = Math.min(innerWidth - 32, (innerHeight * Pa + Na) / Ma);
	return Math.max(Math.min(Aa, t), Math.min(t, e * ka));
}
function Ra(e, t) {
	return (e.startsWith(t) ? e.slice(t.length) : e).replace(/^Preview/, "").replace(/Preview$/, "").replace(/^_+|_+$/g, "");
}
function za(e, t) {
	let n = ca(t);
	return e.status === "done" ? e.front.map((e) => ({
		shot: e.image,
		label: e.variant ?? Ra(e.name, n)
	})) : [];
}
var Ba = () => /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, G.jsx)("path", {
		d: "M3 8h10M9 4l4 4-4 4",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})
}), Va = () => /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, G.jsx)("path", {
		d: "M4 4l8 8M12 4l-8 8",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})
}), Ha = (e) => e.bottom > 0 && e.top < innerHeight && e.right > 0 && e.left < innerWidth && e.width > 0, Z = (e) => e?.getBoundingClientRect() ?? null, Ua = (e, t) => [{
	transformOrigin: "top left",
	transform: `translate(${e.left - t.left}px, ${e.top - t.top}px) scale(${e.width / t.width}, ${e.height / t.height})`
}, {
	transformOrigin: "top left",
	transform: "none"
}], Wa = (e, t) => [{ transform: `translate(${e}px, ${t}px)` }, { transform: "none" }];
function Ga(e, t) {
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
function Ka(e, t) {
	let n = (e) => t.querySelector(e), r = Z(e.querySelector(".gcard-hit")), i = Z(e.querySelector(".gcard-cover")), a = Z(n(".gsheet-shell")), o = Z(n(".gsheet-mediabg")), s = [{
		el: n(".gsheet-shell"),
		kf: Ua(r, a)
	}, {
		el: n(".gsheet-mediabg"),
		kf: Ua(i, o)
	}];
	t.querySelectorAll(".gsheet-failed").forEach((e) => s.push({
		el: e,
		kf: Ua(i, Z(e))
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
			kf: Wa(n.left - r.left, n.top - r.top)
		});
	};
	Ja(t);
	let f = e.querySelector(".gcard-shot");
	return t.querySelectorAll(".gsheet-shot").forEach((e) => l(e, f, (e, t) => s.push({
		el: e,
		kf: Ga(Z(t), Z(e))
	}))), l(n(".gsheet-file"), e.querySelector(".gcard-file"), u), l(t.querySelector(".gsheet-n"), e.querySelector(".gcard-n"), d), t.querySelectorAll(".gsheet-cap, .gsheet-fns, .gsheet-loc, .gsheet-x").forEach((e) => s.push(c(e))), s.push({
		el: n(".gsheet-go"),
		kf: Wa(r.right - a.right, r.bottom - a.bottom),
		fade: !0
	}), s;
}
var qa = (e) => e.getAnimations({ subtree: !0 }).filter((e) => !(e instanceof CSSAnimation || e instanceof CSSTransition)), Ja = (e) => e.parentElement?.querySelectorAll(".gsheet-ghost").forEach((e) => e.remove()), Ya = (e) => e.slice().reverse().map((e, t, n) => ({
	...e,
	offset: e.offset == null ? n.length === 1 ? 1 : t / (n.length - 1) : 1 - e.offset
}));
function Xa(e) {
	if (e.key !== "Tab") return;
	let t = [...e.currentTarget.querySelectorAll("button")], n = t[(t.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + t.length) % t.length];
	n && (e.preventDefault(), n.focus());
}
var Za = (e) => document.querySelector(`#galleryView .gcard-slot[data-path="${CSS.escape(e)}"] .gcard`);
function Qa({ file: e, text: t, view: n, closing: r, byKey: i = !1, onClose: a, onClosed: o, onOpen: c }) {
	let { phrase: l, daemonText: u } = s(), d = (0, B.useRef)(null), f = (0, B.useRef)(null), [p, m] = (0, B.useState)(null), h = za(n, e), g = h.length && h.every((e) => e.shot.w > e.shot.h * Fa) ? "col" : "row", [_, v] = (0, B.useState)(n.status === "done"), y = n.status === "error" || n.status === "done" && _, b = n.status === "done" ? n.sheets : 0, [x, S] = Oa(!0, y), [C, w] = (0, B.useState)(!i);
	(0, B.useLayoutEffect)(() => {
		let t = document.documentElement, n = document.body, r = [
			t.style.overflow,
			n.style.overflow,
			t.style.scrollbarGutter
		];
		t.style.scrollbarGutter = "stable", t.style.overflow = n.style.overflow = "hidden", d.current.open || d.current.showModal();
		let i = Za(e.path)?.getBoundingClientRect(), a = f.current, o = La(i?.width ?? 0), s = `${Math.round(o * Ma - Na)}px`;
		a.style.width = `${o}px`, a.style.setProperty("--stage-h", s);
		let c = a.offsetHeight, l = i ? i.left + i.width / 2 : innerWidth / 2, u = i ? i.top + i.height / 2 : innerHeight / 2;
		return m({
			width: o,
			left: Math.min(Math.max(ja, l - o / 2), innerWidth - o - ja),
			top: Math.max(ja, Math.min(u - c / 2, innerHeight - c - ja)),
			"--stage-h": s
		}), () => {
			t.style.overflow = r[0], n.style.overflow = r[1], t.style.scrollbarGutter = r[2];
			let i = Za(e.path);
			i && (i.style.visibility = ""), f.current && Ja(f.current);
		};
	}, []), (0, B.useLayoutEffect)(() => {
		if (!p) return;
		let t = Za(e.path), n = f.current, r = L("--duration-long3"), i = fe("--easing-spring"), a = L("--duration-medium2");
		if (n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 0 }, { opacity: 1 }], { duration: a }), n.querySelector(".gsheet-go")?.focus({ preventScroll: !0 }), !t || me.matches || !Ha(t.getBoundingClientRect())) {
			n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: a });
			return;
		}
		let o = [];
		for (let e of Ka(t, n)) o.push(e.el.animate(e.kf, {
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
			Ja(n), qa(n).forEach((e) => {
				e.effect?.getKeyframes().some((e) => "opacity" in e) && e.cancel();
			});
		}).catch(() => void 0);
	}, [p]), (0, B.useLayoutEffect)(() => {
		if (!r) return;
		let t = Za(e.path), n = f.current, i = !0, a = () => {
			i && (n.parentElement.style.visibility = "hidden", d.current?.open && d.current.close(), t && (t.style.visibility = "", t.querySelector(".gcard-hit")?.focus({ preventScroll: !0 })), o());
		}, s = L("--duration-long1"), c = fe("--easing-standard"), l = L("--duration-short2");
		qa(n.parentElement).forEach((e) => e.cancel()), n.contains(document.activeElement) && document.activeElement.blur(), Ja(n), n.classList.add("closing");
		let u = [n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: s,
			easing: c,
			fill: "forwards"
		})];
		if (t && !me.matches && Ha(t.getBoundingClientRect())) for (let e of Ka(t, n)) u.push(e.el.animate(Ya(e.kf), {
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
			duration: L("--duration-short4"),
			easing: c,
			fill: "forwards"
		}));
		return Promise.all(u.map((e) => e.finished)).then(a).catch(() => void 0), () => {
			i = !1;
		};
	}, [r]);
	let T = n.status === "error" ? u(n.failure) : "";
	return (0, mn.createPortal)(/* @__PURE__ */ (0, G.jsxs)("dialog", {
		ref: d,
		className: "gsheet-layer",
		"aria-label": t.file,
		onCancel: (e) => {
			e.preventDefault(), a();
		},
		children: [/* @__PURE__ */ (0, G.jsx)("div", {
			className: "gsheet-scrim",
			onClick: a
		}), /* @__PURE__ */ (0, G.jsxs)("section", {
			ref: f,
			className: "gsheet",
			"data-cap": h.some((e) => e.label) || void 0,
			"data-veil": x,
			"data-pointer": C || void 0,
			onAnimationEnd: S,
			style: p ?? { visibility: "hidden" },
			onKeyDown: (e) => {
				w(!1), Xa(e);
			},
			children: [
				/* @__PURE__ */ (0, G.jsx)("span", { className: "gsheet-shell" }),
				/* @__PURE__ */ (0, G.jsx)("span", { className: "gsheet-mediabg" }),
				n.status === "error" && /* @__PURE__ */ (0, G.jsxs)("span", {
					className: "gsheet-failed",
					children: [
						/* @__PURE__ */ (0, G.jsx)(wa, {}),
						/* @__PURE__ */ (0, G.jsx)("span", {
							className: "gsheet-failed-t",
							children: l("gallery.failed")
						}),
						T && /* @__PURE__ */ (0, G.jsx)("span", {
							className: "gsheet-failed-why",
							children: T
						})
					]
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "gsheet-stage",
					"data-flow": g,
					style: { "--k": h.length },
					children: h.map((t, n) => {
						let r = ha(e, t.shot);
						return /* @__PURE__ */ (0, G.jsxs)("span", {
							className: "gsheet-fig",
							"data-stale": r || void 0,
							style: { zIndex: h.length - n },
							children: [/* @__PURE__ */ (0, G.jsxs)("span", {
								className: "gsheet-shot",
								children: [r && /* @__PURE__ */ (0, G.jsx)("span", {
									className: "gsheet-old",
									"data-tip": l("gallery.stale.why"),
									children: l("gallery.stale")
								}), /* @__PURE__ */ (0, G.jsx)("img", {
									src: t.shot.url,
									width: t.shot.w,
									height: t.shot.h,
									alt: "",
									onLoad: n ? void 0 : () => v(!0),
									onError: n ? void 0 : () => v(!0)
								})]
							}), t.label && /* @__PURE__ */ (0, G.jsx)("span", {
								className: "gsheet-cap",
								children: t.label
							})]
						}, n);
					})
				}),
				/* @__PURE__ */ (0, G.jsxs)("div", {
					className: "gsheet-body",
					children: [
						/* @__PURE__ */ (0, G.jsxs)("span", {
							className: "gsheet-head",
							children: [/* @__PURE__ */ (0, G.jsx)(Ea, {
								className: "gsheet-file",
								title: t.title,
								file: t.file
							}), b > 1 && /* @__PURE__ */ (0, G.jsx)("span", {
								className: "gsheet-n",
								children: l("board.count", { n: b })
							})]
						}),
						t.names.length > 0 && /* @__PURE__ */ (0, G.jsx)(Da, {
							className: "gsheet-fns",
							names: t.names,
							lines: Ia
						}),
						t.pkg && /* @__PURE__ */ (0, G.jsxs)("span", {
							className: "gsheet-loc",
							children: [t.mod && /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("b", {
								className: "gsheet-mod",
								children: t.mod
							}), " "] }), t.pkg]
						}),
						/* @__PURE__ */ (0, G.jsx)("span", {
							className: "gsheet-foot",
							children: /* @__PURE__ */ (0, G.jsxs)("button", {
								className: "gsheet-go",
								type: "button",
								onClick: c,
								children: [/* @__PURE__ */ (0, G.jsx)("span", { children: l("gallery.sheet.open") }), /* @__PURE__ */ (0, G.jsx)(Ba, {})]
							})
						})
					]
				}),
				/* @__PURE__ */ (0, G.jsx)("button", {
					className: "icon-btn gsheet-x",
					type: "button",
					onClick: a,
					"aria-label": l("gallery.sheet.close"),
					"data-tip": l("gallery.sheet.close"),
					children: /* @__PURE__ */ (0, G.jsx)(Va, {})
				})
			]
		})]
	}), document.body);
}
// src/components/Gallery.tsx
var $a = sa(k);
function eo(e) {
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
var to = eo("0px"), no = eo("200% 0px"), ro = [], io = (0, B.memo)(function({ text: e, view: t, stale: n = !1, near: r = !0, shown: i = !0, onOpen: a, onLost: o }) {
	let c = t.status === "done" ? [t.front[1]?.image ?? null, t.front[2]?.image ?? null] : ro, { phrase: l, daemonText: u } = s(), d = t.status === "done" ? "done" : t.status === "error" ? "failed" : "loading", [f, p] = (0, B.useState)(!1), [m, h] = Oa(i, t.status === "error" || t.status === "done" && f), g = t.status !== "done" || t.image.w <= t.image.h, _ = t.status === "done" ? t.sheets : 0, v = t.status === "error" ? u(t.failure) : "";
	return /* @__PURE__ */ (0, G.jsx)("article", {
		className: "gcard",
		"data-state": d,
		"data-stale": n || void 0,
		"aria-busy": d === "loading",
		children: /* @__PURE__ */ (0, G.jsxs)("button", {
			className: "gcard-hit",
			type: "button",
			"aria-haspopup": "dialog",
			onClick: (e) => a?.(e.detail === 0),
			children: [/* @__PURE__ */ (0, G.jsx)("span", {
				className: "gcard-cover",
				"data-veil": m,
				onAnimationEnd: h,
				children: t.status === "error" ? /* @__PURE__ */ (0, G.jsxs)("span", {
					className: "gcard-fail",
					children: [
						/* @__PURE__ */ (0, G.jsx)(wa, {}),
						/* @__PURE__ */ (0, G.jsx)("span", {
							className: "gcard-fail-t",
							children: l("gallery.failed")
						}),
						v && /* @__PURE__ */ (0, G.jsx)("span", {
							className: "gcard-fail-why",
							children: v
						})
					]
				}) : t.status === "done" && /* @__PURE__ */ (0, G.jsxs)("span", {
					className: "gcard-stack",
					"data-o": g ? "tall" : "wide",
					children: [["r", "l"].slice(0, c.filter(Boolean).length).map((e) => {
						let t = i ? c[e === "r" ? 0 : 1] : null;
						return /* @__PURE__ */ (0, G.jsx)("span", {
							className: "gcard-ghost",
							"data-g": e,
							children: t && /* @__PURE__ */ (0, G.jsx)("img", {
								src: t.url,
								width: t.w,
								height: t.h,
								alt: "",
								decoding: "async"
							})
						}, e);
					}), /* @__PURE__ */ (0, G.jsx)("span", {
						className: "gcard-shot",
						children: r && /* @__PURE__ */ (0, G.jsx)("img", {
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
			}), /* @__PURE__ */ (0, G.jsxs)("span", {
				className: "gcard-body",
				children: [
					/* @__PURE__ */ (0, G.jsxs)("span", {
						className: "gcard-head",
						children: [
							/* @__PURE__ */ (0, G.jsx)(Ea, {
								className: "gcard-file",
								title: e.title,
								file: e.file
							}),
							_ > 1 && /* @__PURE__ */ (0, G.jsx)("span", {
								className: "gcard-n",
								children: l("board.count", { n: _ })
							}),
							n && /* @__PURE__ */ (0, G.jsx)("span", {
								className: "gcard-old",
								"data-tip": l("gallery.stale.why"),
								children: l("gallery.stale")
							})
						]
					}),
					e.names.length > 0 && /* @__PURE__ */ (0, G.jsx)(Da, {
						className: "gcard-fns",
						names: e.names
					}),
					e.pkg != null && /* @__PURE__ */ (0, G.jsxs)("span", {
						className: "gcard-loc",
						children: [e.mod && /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("b", {
							className: "gcard-mod",
							children: e.mod
						}), " "] }), /* @__PURE__ */ (0, G.jsx)("span", {
							className: "gcard-pkg",
							children: e.pkg
						})]
					})
				]
			})]
		})
	});
}), ao = (0, B.memo)(function({ f: e, order: t, text: n, cards: r, onOpen: i }) {
	let a = (0, B.useRef)(null), o = pa(e), s = (0, B.useSyncExternalStore)(r.subscribe, () => r.get(o)), [c, l] = (0, B.useState)(!1), u = (0, B.useMemo)(() => c ? null : ma(e), [c, e]), d = !!u, f = u ?? s, [p, m] = (0, B.useState)(!1), [h, g] = (0, B.useState)(!1);
	(0, B.useEffect)(() => {
		let n = a.current, i = to().add(n, (n) => {
			g(n), n ? d || r.want(o, e.path, t) : r.drop(o);
		}), s = no().add(n, m);
		return () => {
			i(), s(), r.drop(o);
		};
	}, [
		o,
		t,
		r,
		d
	]);
	let _ = (0, B.useCallback)((t) => i(e, t), [i, e]), v = (0, B.useCallback)(() => d ? l(!0) : r.lost(o, e.path, t), [
		d,
		r,
		o,
		e,
		t
	]), y = f.status === "done" && ha(e, f.image);
	return /* @__PURE__ */ (0, G.jsx)("div", {
		ref: a,
		className: "gcard-slot",
		"data-path": e.path,
		children: /* @__PURE__ */ (0, G.jsx)(io, {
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
function oo(e) {
	let t = ua(e), n = xa(e.map((e) => e.module)), r = Ca(fa(e).map((e) => ({
		f: e,
		pkg: da(e, t)
	}))), i = 0;
	return r.map((e) => ({
		name: e.name,
		rows: e.items.map(({ f: t, pkg: r }) => {
			let a = ca(t), o = Pe(t.module);
			return {
				f: t,
				order: i++,
				text: {
					title: ga(a),
					file: a,
					names: va(t.functions, a),
					mod: e.name == null ? Sa(o, t.module, r, n) : "",
					pkg: e.name == null ? r : null
				}
			};
		})
	}));
}
async function so(e, { phrase: t, daemonText: n }) {
	if (e.path === H(R.st)) {
		Ke();
		return;
	}
	let r = await N("/viewer/open", { file: e.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	r.ok || F(n(r.message) || t("open.cannot"));
}
var co = (0, B.memo)(function({ files: e, ready: t, cards: n, onOpen: r }) {
	let { phrase: i } = s(), a = (0, B.useMemo)(() => e ? oo(e) : null, [e]);
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "gallery-in",
		children: [/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "gallery-head",
			children: [
				/* @__PURE__ */ (0, G.jsx)("h1", {
					className: "gallery-title",
					children: i("gallery.title")
				}),
				e && /* @__PURE__ */ (0, G.jsx)("span", {
					className: "gallery-n",
					children: e.length
				}),
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "gallery-sort",
					children: i("gallery.sort")
				})
			]
		}), !a || !t && !a.length ? /* @__PURE__ */ (0, G.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.loading")
		}) : a.length ? a.map((e) => /* @__PURE__ */ (0, G.jsxs)("section", {
			className: "gallery-group",
			children: [/* @__PURE__ */ (0, G.jsxs)("h2", {
				className: "gallery-ghead",
				children: [e.name ?? i("gallery.other"), /* @__PURE__ */ (0, G.jsx)("span", { children: e.rows.length })]
			}), /* @__PURE__ */ (0, G.jsx)("div", {
				className: "gallery-grid",
				children: e.rows.map((e) => /* @__PURE__ */ (0, G.jsx)(ao, {
					f: e.f,
					order: e.order,
					text: e.text,
					cards: n,
					onOpen: r
				}, e.f.path))
			})]
		}, e.name ?? "")) : /* @__PURE__ */ (0, G.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.none")
		})]
	});
});
function lo({ shown: e, state: t, draw: n, host: r }) {
	let i = s(), a = Be(), { element: c, place: l } = o(r), u = (0, B.useRef)({
		gallery: 0,
		board: 0,
		over: !1
	});
	(0, B.useLayoutEffect)(() => {
		if (!t) return;
		let e = Ve();
		e.open && (t.screen === "focus" || H(t) !== e.openedOver) && Ke();
	}, [n]), (0, B.useLayoutEffect)(() => {
		if (!c) return;
		let n = We();
		if (Ge(e), c.hidden = !e, e === n) return;
		let r = t?.screen === "board" || t?.screen === "vacant";
		if (e) {
			Ze(), r && (u.current.board = scrollY), u.current.over = r;
			let e = u.current.gallery;
			queueMicrotask(() => scrollTo(0, e));
		} else if (u.current.gallery = scrollY, u.current.over && r && H(t) === Ve().openedOver) {
			let e = u.current.board;
			queueMicrotask(() => scrollTo(0, e));
		}
	}, [e, c]), (0, B.useLayoutEffect)(() => {
		$a.pause(!e || !!a.sheet);
	}, [e, a.sheet]), (0, B.useEffect)(() => {
		a.sheet && (!e || a.files && !a.files.some((e) => e.path === a.sheet.path)) && Ye();
	}, [
		e,
		a.files,
		a.sheet
	]);
	let d = (0, B.useRef)(i);
	d.current = i;
	let f = (0, B.useCallback)((e, t) => qe(e.path, t), []), p = e && a.sheet ? a.files?.find((e) => e.path === a.sheet.path) ?? null : null;
	return l(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)(co, {
		files: a.files,
		ready: a.ready,
		cards: $a,
		onOpen: f
	}), p && /* @__PURE__ */ (0, G.jsx)(fo, {
		f: p,
		files: a.files,
		closing: a.sheet.closing,
		byKey: a.sheet.byKey,
		onOpen: () => so(p, d.current)
	}, p.path)] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("section", {
		id: "galleryView",
		className: "gallery",
		ref: e,
		children: t
	}));
}
function uo(e, t) {
	let n = ca(e), r = Pe(e.module);
	return {
		title: ga(n),
		file: n,
		names: va(e.functions, n),
		pkg: da(e, []),
		mod: Sa(r, e.module, da(e, ua(t)), xa(t.map((e) => e.module)))
	};
}
function fo({ f: e, files: t, closing: n, byKey: r, onOpen: i }) {
	let a = pa(e), o = (0, B.useSyncExternalStore)($a.subscribe, () => $a.get(a)), s = (0, B.useMemo)(() => ma(e), [e]), c = s ?? o;
	(0, B.useEffect)(() => {
		s || $a.urgent(a, e.path);
	}, [a]);
	let l = (0, B.useMemo)(() => uo(e, t), [e, t]);
	return /* @__PURE__ */ (0, G.jsx)(Qa, {
		file: e,
		text: l,
		view: c,
		closing: n,
		byKey: r,
		onClose: Je,
		onClosed: Ye,
		onOpen: i
	});
}
function po({ on: e, count: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n);
	return (0, B.useLayoutEffect)(() => {
		i && (i.classList.toggle("on", e), e ? i.setAttribute("aria-current", "page") : i.removeAttribute("aria-current"));
	}, [i, e]), (0, B.useLayoutEffect)(() => {
		if (!i) return;
		let t = () => {
			e || W();
		};
		return i.addEventListener("click", t), () => i.removeEventListener("click", t);
	}, [i, e]), a(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)(nt, {}),
		/* @__PURE__ */ (0, G.jsx)("span", {
			className: "rail-open-t",
			children: r("rail.all")
		}),
		t != null && /* @__PURE__ */ (0, G.jsx)("span", {
			className: "rail-all-n",
			children: t
		})
	] }), (t, n) => /* @__PURE__ */ (0, G.jsx)("button", {
		className: e ? "rail-all on" : "rail-all",
		id: "railAll",
		ref: t,
		type: "button",
		children: n
	}));
}
// src/components/NotificationCapsule.tsx
var mo = (0, B.memo)(function({ content: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = (0, B.useSyncExternalStore)(se, P), { error: c, log: l, once: u } = e ?? a, d = !!(c.trim() || l.trim()) || !!u;
	(0, B.useLayoutEffect)(() => {
		r?.classList.toggle("on", d);
	}, [r, d]);
	let [f, ...p] = u ? u.text.split(/(?<=[.。])\s+/) : [];
	return i(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsxs)("div", {
		className: "cap-once",
		id: "capOnce",
		hidden: !u,
		children: [/* @__PURE__ */ (0, G.jsx)("span", {
			id: "capOnceText",
			children: u && /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("b", { children: f }), p.length ? " " + p.join(" ") : null] })
		}), /* @__PURE__ */ (0, G.jsx)("button", {
			className: "cap-x",
			id: "capOnceX",
			type: "button",
			"data-tip": n("capsule.dismiss"),
			"aria-label": n("capsule.dismiss"),
			onClick: ne,
			children: /* @__PURE__ */ (0, G.jsx)("svg", {
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.6",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, G.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
			})
		})]
	}), /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "cap-main",
		children: [/* @__PURE__ */ (0, G.jsx)("div", {
			id: "sel",
			className: c ? "error" : "",
			children: c
		}), /* @__PURE__ */ (0, G.jsx)("div", {
			className: "log",
			id: "log",
			children: l
		})]
	})] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
		className: "capsule",
		id: "strip",
		ref: e,
		role: "status",
		children: t
	}));
}), ho = 300 / 360, go = .25, _o = .5;
function vo(e) {
	let t = Math.max(...e);
	return t < 120 ? 1 : Math.min(ho, Math.max(_o, 480 / t));
}
var yo = (e, t) => e * t > 480.5;
function bo(e, t, n, r = ho) {
	let i = (t) => e.reduce((e, n) => e + Math.max(n * t, 100), 0) + n * (e.length - 1);
	if (i(r) <= t) return {
		s: r,
		w: i(r),
		wrap: !1
	};
	if (i(.25) > t) return {
		s: Math.min(r, ...e.map((e) => e * .25 >= 100 ? go : 100 / e)),
		w: t,
		wrap: !0
	};
	let a = go, o = r;
	for (let e = 0; e < 24; e++) {
		let e = (a + o) / 2;
		i(e) <= t ? a = e : o = e;
	}
	return {
		s: a,
		w: i(a),
		wrap: !1
	};
}
// src/components/PreviewBoard.tsx
var xo = {
	cursor: null,
	returned: null
}, So = (e, t) => e.groups.flatMap((e) => e.cards).find((e) => e.index === t), Co = 160, wo = 360, To = 640, Eo = 120, Do = /* @__PURE__ */ new Map();
function Oo(e, t) {
	let n = t.cards.map((t) => {
		let n = e + "|" + t.previewId, r = Do.get(n);
		return t.widthDp && t.heightDp && Do.set(n, [t.widthDp, t.heightDp]), [t.widthDp || r?.[0], t.heightDp || r?.[1]];
	}), r = n.filter(([e, t]) => e && t).sort((e, t) => t[0] - e[0])[0];
	return n.map(([e, n], i) => {
		let a = t.cards[i].failure && r;
		return [e || (a ? r[0] : wo), n || (a ? r[1] : To)];
	});
}
function ko(e, t, n) {
	let r = e.clientWidth;
	if (!r) return 0;
	let i = e.querySelectorAll(":scope > .group"), a = i[0]?.querySelector(".board"), o = a && parseFloat(getComputedStyle(a).columnGap) || 24;
	return t.groups.forEach((a, s) => {
		let c = i[s];
		if (!c) return;
		let l = Oo(t.file, a), u = vo(l.map((e) => e[1])), { s: d, w: f, wrap: p } = bo(l.map((e) => e[0]), r, o, u);
		c.style.width = p ? "100%" : Math.max(Co, f) + "px", c.querySelector(".board").classList.toggle("spill", p);
		let m = c.querySelector(".sc"), h = d < u - 1e-6, g = a.cards.some((e) => e.dpGuess);
		m.hidden = !h, m.textContent = h ? (g ? "≈" : "") + Math.round(d * 100) + "%" : "", m.dataset.tip = n("zoom.tip.real") + (g ? " · " + n("board.scale.guess") : ""), a.cards.forEach((t, n) => {
			let r = e.querySelector(`.card[data-i="${t.index}"]`);
			if (!r) return;
			let [i, a] = l[n], o = Math.max(i * d, 100), s = yo(a, d);
			r.style.width = o + "px", r.querySelector(".cstage").classList.toggle("clip", s);
			let c = r.querySelector(".cstage img");
			c.style.width = i * d + "px", c.style.aspectRatio = `auto ${i} / ${a}`;
			let u = r.querySelector(".ph"), f = s ? 480 : Math.max(Eo, a * d);
			u.style.width = o + "px", u.style.height = f + "px", u.style.setProperty("--lines", String(Math.max(1, Math.floor((f - 55) / 16.7))));
		});
	}), r;
}
var Ao = (e) => /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 12 12",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.1",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: e
}), jo = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("rect", {
	x: "3.25",
	y: "1.25",
	width: "5.5",
	height: "9.5",
	rx: "1.2"
}), /* @__PURE__ */ (0, G.jsx)("path", { d: "M5.25 9h1.5" })] }), Mo = {
	portrait: Ao(jo),
	landscape: Ao(/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "1.25",
		y: "3",
		width: "9.5",
		height: "6",
		rx: "1.2"
	})),
	device: Ao(jo),
	dark: Ao(/* @__PURE__ */ (0, G.jsx)("path", { d: "M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" })),
	font: /* @__PURE__ */ (0, G.jsx)("span", {
		className: "aa",
		children: "Aa"
	}),
	locale: Ao(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("circle", {
		cx: "6",
		cy: "6",
		r: "4.75"
	}), /* @__PURE__ */ (0, G.jsx)("path", { d: "M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" })] })),
	api: Ao(/* @__PURE__ */ (0, G.jsx)("path", { d: "M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" })),
	systemUi: Ao(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "3.25",
		y: "1.25",
		width: "5.5",
		height: "9.5",
		rx: "1.2"
	}), /* @__PURE__ */ (0, G.jsx)("path", { d: "M3.5 3.25h5" })] }))
}, No = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "currentColor",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" })
});
function Po({ card: e }) {
	let { daemonText: t } = s();
	return /* @__PURE__ */ (0, G.jsx)("span", {
		className: "specs",
		"data-tip": e.args,
		children: e.specs.map((e, n) => {
			let r = t(e.text), [i, a] = e.kind === "size" ? r.split("×").map(Number) : [], o = e.kind === "size" ? i > a ? "landscape" : "portrait" : e.kind;
			return /* @__PURE__ */ (0, G.jsxs)("span", {
				className: "spec",
				children: [Mo[o] ?? null, /* @__PURE__ */ (0, G.jsxs)("span", { children: [r, e.kind === "size" && /* @__PURE__ */ (0, G.jsx)("span", {
					className: "unit",
					children: "dp"
				})] })]
			}, n);
		})
	});
}
var Fo = (0, B.memo)(function({ card: e, fn: t, cursor: n = !1, returned: r = !1, actions: i }) {
	let { phrase: a, daemonText: o } = s(), c = (0, B.useRef)(null), l = (0, B.useRef)(null), u = (0, B.useRef)(null), d = (0, B.useRef)(null), f = (0, B.useRef)(null), p = !!(e.ok && e.imageUrl);
	(0, B.useLayoutEffect)(() => {
		if (!i) return;
		let t = new AbortController();
		return i.point(e.index, {
			stage: c.current,
			img: l.current,
			box: u.current,
			pick: d.current,
			marks: f.current
		}, t.signal), () => t.abort();
	}, [i, e.index]), (0, B.useLayoutEffect)(() => {
		let t = l.current;
		p ? (t.dataset.url !== e.imageUrl && (he(t, e.imageUrl), u.current.classList.remove("on"), d.current.hidden = !0), t.hidden = !1) : t.hidden = !0;
	}, [p, e.imageUrl]);
	let m = !p && e.failure ? o(e.failure) : null;
	return /* @__PURE__ */ (0, G.jsxs)("article", {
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
		children: [/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "label",
			children: [
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "fn",
					"data-tip": e.label ? e.label + "\n" + e.title : e.title,
					children: e.label
				}),
				/* @__PURE__ */ (0, G.jsxs)("button", {
					className: "go",
					type: "button",
					"data-tip": a("card.go.tip"),
					onClick: () => {
						x(e.index), i?.open(e.index);
					},
					children: [No, /* @__PURE__ */ (0, G.jsx)("span", {
						className: "go-t",
						children: a("card.go")
					})]
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "sub",
					children: /* @__PURE__ */ (0, G.jsx)(Po, { card: e })
				})
			]
		}), /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "cstage",
			ref: c,
			children: [
				/* @__PURE__ */ (0, G.jsx)("img", {
					alt: "",
					hidden: !0,
					ref: l
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "marks",
					"aria-hidden": "true",
					ref: f
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "box",
					ref: u
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "box pick",
					hidden: !0,
					ref: d
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: m ? "ph bad" : "ph",
					hidden: p,
					"data-tip": m ?? "",
					children: m ? /* @__PURE__ */ (0, G.jsx)("span", {
						className: "why",
						children: m
					}) : a("card.waiting")
				})
			]
		})]
	});
});
function Io({ group: e, marks: t = xo, actions: n }) {
	let { phrase: r } = s(), i = e.cards.every((e) => !e.label);
	return /* @__PURE__ */ (0, G.jsxs)("section", {
		className: i ? "group nameless" : "group",
		"data-fn": e.name,
		children: [/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "ghead",
			children: [/* @__PURE__ */ (0, G.jsx)("span", {
				className: "gn",
				"data-tip": e.name,
				children: e.name
			}), /* @__PURE__ */ (0, G.jsxs)("span", {
				className: "m",
				children: [
					/* @__PURE__ */ (0, G.jsx)("span", {
						className: "n",
						children: r("board.count", { n: e.cards.length })
					}),
					/* @__PURE__ */ (0, G.jsx)("span", {
						className: "sc",
						hidden: !0
					}),
					/* @__PURE__ */ (0, G.jsx)("span", {
						className: "bad",
						children: e.failed ? `· ${r("board.failed", { n: e.failed })}` : ""
					})
				]
			})]
		}), /* @__PURE__ */ (0, G.jsx)("div", {
			className: "gbody",
			children: /* @__PURE__ */ (0, G.jsx)("div", {
				className: "board",
				children: e.cards.map((r) => /* @__PURE__ */ (0, G.jsx)(Fo, {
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
function Lo({ board: e, screen: t, hosts: n, actions: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n?.cards), [l, u] = (0, B.useState)(null), f = n?.view ?? l, p = (0, B.useSyncExternalStore)(C, d), m = (0, B.useRef)({
		board: null,
		live: null
	}), g = (0, B.useMemo)(() => {
		let n = m.current;
		if (t === "focus" && e) return n.live = So(e, e.focus)?.imageUrl ?? null, n.board;
		let r = e && So(e, e.focus);
		return e && n.board?.file === e.file && n.live && r?.imageUrl === n.live ? {
			...n.board,
			focus: e.focus
		} : (n.board = e, n.live = null, e);
	}, [e, t]), v = g ? g.file + "|" + g.groups.map((e) => e.cards.map((e) => e.previewId).join(",")).join("|") : "";
	(0, B.useLayoutEffect)(() => {
		h();
	}, [v]);
	let y = (0, B.useRef)(g), b = (0, B.useRef)(i), x = (0, B.useRef)(0);
	y.current = g, b.current = i, (0, B.useLayoutEffect)(() => {
		f && (t !== null && (f.hidden = t !== "board"), t !== "focus" && (w(g), g && a && (x.current = ko(a, g, i) || x.current)));
	}, [
		g,
		t,
		f,
		a
	]), (0, B.useEffect)(() => {
		if (!a) return;
		let e = () => {
			y.current && (x.current = ko(a, y.current, b.current) || x.current);
		}, t = new ResizeObserver(() => {
			let t = a.clientWidth;
			t && t !== x.current && e();
		});
		return t.observe(a), _(e), () => {
			t.disconnect(), _(() => {});
		};
	}, [a]);
	let S = g && /* @__PURE__ */ (0, G.jsx)(B.Fragment, { children: g.groups.map((e, t) => /* @__PURE__ */ (0, G.jsx)(Io, {
		group: e,
		marks: p,
		actions: r
	}, t)) }, v);
	return n ? c(S, () => null) : /* @__PURE__ */ (0, G.jsx)("section", {
		id: "boardView",
		ref: u,
		children: c(S, (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
			className: "board",
			id: "cards",
			ref: e,
			children: t
		}))
	});
}
// src/components/StaleBanner.tsx
function Ro({ rows: e, host: t }) {
	let { daemonText: n } = s(), { element: r, place: i } = o(t), a = (0, B.useRef)([]);
	e?.length && (a.current = e);
	let c = !!e?.length;
	return (0, B.useLayoutEffect)(() => {
		r && e && (r.classList.toggle("on", c), t && document.body.classList.toggle("stale", c));
	}, [
		r,
		t,
		e,
		c
	]), i(/* @__PURE__ */ (0, G.jsx)("div", {
		className: "in",
		children: /* @__PURE__ */ (0, G.jsx)("div", {
			className: "rows",
			id: "staleRows",
			children: a.current.map((e, t) => /* @__PURE__ */ (0, G.jsxs)("div", {
				className: "row",
				children: [/* @__PURE__ */ (0, G.jsx)("span", {
					className: "head",
					children: n(e.head)
				}), /* @__PURE__ */ (0, G.jsx)("span", {
					className: "why",
					children: e.why.map(n).join(" · ")
				})]
			}, t))
		})
	}), (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
		className: "stalebar",
		id: "staleBar",
		ref: e,
		children: t
	}));
}
// src/components/StatusPill.tsx
function zo({ state: e, connection: t = null, host: n, bar: r }) {
	let { phrase: i, daemonText: a } = s(), { element: c, place: l } = o(n), u = e?.timing.find((e) => e.head), d = !!e?.timing.some((e) => e.over), f = !!e && (!!e.error || e.stale.length > 0 || !!e.board?.groups.some((e) => e.failed)), p = e ? e.busy ? "busy" : f ? "error" : d ? "over" : u ? "idle" : "none" : "none", m = e ? e.busy ? a(e.boardNote) : u ? u.text : "" : "";
	t === "restarting" && (p = "busy", m = i("status.restarting")), t === "lost" && (p = "error", m = i("status.lost.short"));
	let h = t === "restarting" || t !== "lost" && !!e?.busy;
	return (0, B.useLayoutEffect)(() => {
		c && (e || t) && (c.dataset.state = p);
	}, [
		c,
		e,
		t,
		p
	]), (0, B.useLayoutEffect)(() => {
		r && (e || t) && r.classList.toggle("busy", h);
	}, [
		r,
		e,
		t,
		h
	]), l(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)("span", {
			className: "st-dot",
			"aria-hidden": "true"
		}),
		/* @__PURE__ */ (0, G.jsx)("span", {
			className: "st-text",
			id: "statusText",
			children: m
		}),
		/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "pop",
			role: "tooltip",
			children: [
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "note",
					id: "note",
					children: a(e?.boardNote ?? null)
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "who",
					id: "who",
					children: a(e?.who ?? null)
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "settle",
					id: "settle",
					children: a(e?.settle ?? null)
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "timing",
					id: "timing",
					children: e?.timing.flatMap((e, t) => [/* @__PURE__ */ (0, G.jsx)("span", {
						className: e.over ? "over" : void 0,
						children: a(e.label)
					}, `k${t}`), /* @__PURE__ */ (0, G.jsx)("b", {
						className: e.over ? "over" : void 0,
						children: e.text
					}, `v${t}`)])
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "where",
					id: "where",
					children: e ? location.host : ""
				})
			]
		})
	] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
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
function Bo(e, t, n) {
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
var Vo = "[data-tip], [data-tip-card]", Ho = 6, Uo = 8, Wo = (e) => e.hasAttribute("data-tip-card") ? "card" : "tip";
function Go(e) {
	let t = e instanceof Element ? e.closest(Vo) : null;
	return t && (Wo(t) === "card" || t.dataset.tip) ? t : null;
}
function Ko(e = document.body) {
	let t = e.ownerDocument, n = t.defaultView, r = t.documentElement;
	if (r.hasAttribute("data-tip-layer")) return () => {};
	r.setAttribute("data-tip-layer", "");
	let i = t.createElement("div");
	i.className = "tip", i.setAttribute("aria-hidden", "true");
	let a = t.createElement("div");
	a.id = "pvTipText", a.hidden = !0, e.append(i, a);
	let o = null, s = null, c = 0, l = null, u = (e) => {
		let t = e.getBoundingClientRect(), n = i.offsetWidth, a = i.offsetHeight, o = t.bottom + Ho + a <= r.clientHeight - Uo || t.top - Ho - a < Uo, s = o ? t.bottom + Ho : t.top - Ho - a, c = Math.max(Uo, Math.min(t.left + t.width / 2 - n / 2, r.clientWidth - Uo - n));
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
	}, m = (e) => parseFloat(n.getComputedStyle(r).getPropertyValue(e)) || 0, h = Bo({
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
			let n = Go(e.target);
			n && h.hover(n, Wo(n));
		}],
		["pointerout", (e) => {
			let n = Go(e.target);
			n && v(n, e.relatedTarget) && (Wo(n) === "card" && n.contains(t.activeElement) || h.unhover(n));
		}],
		["focusin", (e) => {
			let t = Go(e.target);
			if (!t) return;
			if (Wo(t) === "card") return h.hover(t, "card");
			g(t);
			let n = l != null && t.contains(l);
			t === e.target && !n && t.matches(":focus-visible") && h.hover(t, "tip");
		}],
		["focusout", (e) => {
			let t = Go(e.target);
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
function qo() {
	return (0, B.useEffect)(() => Ko(), []), null;
}
// src/components/PointOverlay.tsx
var Jo = {
	choose() {},
	cancel() {},
	follow() {},
	pick() {},
	peek() {},
	jump() {},
	close() {}
}, Q = (e) => /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), Yo = Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })), Xo = Q(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
	/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "2",
		y: "3",
		width: "12",
		height: "10",
		rx: "1.5"
	}),
	/* @__PURE__ */ (0, G.jsx)("path", { d: "M2.5 11.5L6 8l2.5 2.5 2-2 3 3" }),
	/* @__PURE__ */ (0, G.jsx)("circle", {
		cx: "10.5",
		cy: "6",
		r: "0.75",
		fill: "currentColor",
		stroke: "none"
	})
] })), Zo = {
	width: Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5" })),
	height: Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" })),
	size: Q(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("path", { d: "M2.5 6V2.5H6M10 13.5h3.5V10" }), /* @__PURE__ */ (0, G.jsx)("path", { d: "M2.5 2.5l11 11" })] })),
	padding: Q(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "2.5",
		y: "2.5",
		width: "11",
		height: "11",
		rx: "1.5"
	}), /* @__PURE__ */ (0, G.jsx)("rect", {
		x: "5.5",
		y: "5.5",
		width: "5",
		height: "5",
		rx: "0.5",
		strokeDasharray: "1.5 1.5"
	})] })),
	click: Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M5 2.5l7.5 4.8-3.4.9 2 3.4-1.6.9-2-3.4L5 11.5z" })),
	text: Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M3.5 3.5h9M8 3.5v9M6 12.5h4" })),
	color: Q(/* @__PURE__ */ (0, G.jsx)("path", { d: "M8 2.5S4 7 4 9.75a4 4 0 0 0 8 0C12 7 8 2.5 8 2.5z" }))
};
function Qo(e) {
	let t = /#L(\d+)$/.exec(e), n = e.replace(/^@/, "").replace(/#L\d+$/, "");
	return t ? `${n.slice(n.lastIndexOf("/") + 1)}:${t[1]}` : n;
}
function $o(e, t) {
	let n = t && e.startsWith(t + "/") ? e.slice(t.length + 1) : e, r = n.lastIndexOf("/") + 1, i = n.indexOf("/src/");
	return (i > 0 && i < r ? n.slice(0, i) + "/…/" : n.slice(0, r)) + n.slice(r);
}
function es(e, t) {
	let n = (e.uchain || e.chain || []).slice(-6).join(" › ");
	return (t.ref ? [
		t.ref,
		e.name,
		n
	] : [t.msg, n]).filter(Boolean).join("\n");
}
var ts = [.5, 3.2], ns = 2, rs = (e) => String(Math.round(e * 10) / 10), is = () => typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, as = (e) => {
	e.button === 0 && e.target.closest("button") && e.preventDefault();
};
function os({ row: e, here: t, actions: n, children: r }) {
	return /* @__PURE__ */ (0, G.jsxs)("li", {
		className: `pc-node${t ? " here" : ""}`,
		"data-id": e.id,
		children: [/* @__PURE__ */ (0, G.jsx)("div", {
			className: "pc-row",
			onMouseEnter: () => n.peek(e),
			onMouseLeave: () => n.peek(null),
			children: /* @__PURE__ */ (0, G.jsx)("button", {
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
function ss({ tree: e, actions: t, settled: n }) {
	let { ups: r, here: i, before: a, after: o, downs: s } = e, [c, l] = (0, B.useState)(null), [u, d] = (0, B.useState)(!1), f = (0, B.useRef)(null);
	(0, B.useLayoutEffect)(() => {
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
	let p = (e) => c?.at === e.id ? /* @__PURE__ */ (0, G.jsx)("div", {
		className: "pc-foldout",
		inert: !0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && (l(null), n());
		},
		children: /* @__PURE__ */ (0, G.jsx)("ul", {
			className: "pc-group",
			children: c.rows.map((e) => /* @__PURE__ */ (0, G.jsx)(os, {
				row: e,
				actions: t
			}, e.id))
		})
	}, `fold-${e.id}`) : void 0, m = (e) => /* @__PURE__ */ (0, G.jsx)(os, {
		row: e,
		actions: t,
		children: p(e)
	}, e.id), h = s.length ? /* @__PURE__ */ (0, G.jsx)("div", {
		className: u ? "pc-unfold" : void 0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && n();
		},
		children: /* @__PURE__ */ (0, G.jsx)("ul", {
			className: "pc-group",
			children: s.map(m)
		})
	}, `unfold-${i.id}`) : null, g = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		a.map(m),
		/* @__PURE__ */ (0, G.jsx)(os, {
			row: i,
			here: !0,
			actions: t,
			children: h
		}, i.id),
		o.map(m)
	] }), _ = Math.max(0, r.length - ns), v = r.slice(_).reduceRight((e, n) => /* @__PURE__ */ (0, G.jsx)(os, {
		row: n,
		actions: t,
		children: /* @__PURE__ */ (0, G.jsx)("ul", {
			className: "pc-group",
			children: e
		})
	}, n.id), g);
	return /* @__PURE__ */ (0, G.jsxs)("ul", {
		className: "pc-tree",
		children: [r.slice(0, _).map((e) => /* @__PURE__ */ (0, G.jsx)(os, {
			row: e,
			actions: t
		}, e.id)), v]
	});
}
function cs({ say: e }) {
	let { phrase: t } = s();
	return e.copied === !1 ? e.again ? /* @__PURE__ */ (0, G.jsx)("button", {
		type: "button",
		className: "pc-rescue",
		"data-tip": t("point.card.retry.title", { ref: e.ref ?? "" }),
		onClick: e.again,
		children: t("point.card.retry")
	}) : /* @__PURE__ */ (0, G.jsx)("span", {
		className: "pc-rescue off",
		children: t("point.card.blocked")
	}) : null;
}
var ls = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" })
}), us = Q(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("path", { d: "M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" }), /* @__PURE__ */ (0, G.jsx)("path", { d: "M8 4.5v9" })] }));
function ds({ origin: e }) {
	let { phrase: t } = s();
	return e ? e === "compose" ? /* @__PURE__ */ (0, G.jsxs)("span", {
		className: "pc-chip compose",
		"data-tip": t("point.card.compose.title"),
		children: [ls, t("point.card.compose")]
	}) : e === "library" ? /* @__PURE__ */ (0, G.jsxs)("span", {
		className: "pc-chip library",
		"data-tip": t("point.card.library.title"),
		children: [us, t("point.card.library")]
	}) : /* @__PURE__ */ (0, G.jsx)("span", {
		className: "pc-chip module",
		"data-tip": t("point.card.module.title", { module: e.module }),
		children: e.module
	}) : null;
}
function fs({ box: e }) {
	let t = e.width > 0 && e.height > 0 ? e.width / e.height : 1, n = Math.min(ts[1], Math.max(ts[0], t));
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "pc-size",
		children: [/* @__PURE__ */ (0, G.jsx)("div", {
			className: "pc-glyph",
			children: /* @__PURE__ */ (0, G.jsx)("div", {
				className: `pc-shape${e.padded ? " padded" : ""}`,
				style: { "--ratio": n },
				children: e.padded && /* @__PURE__ */ (0, G.jsx)("i", {})
			})
		}), /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "pc-dims",
			children: [
				rs(e.width),
				/* @__PURE__ */ (0, G.jsx)("i", { children: "×" }),
				rs(e.height),
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "pc-unit",
					children: e.unit
				})
			]
		})]
	});
}
function ps(e) {
	return e.sizes?.length ? e.sizes.length === 2 ? "size" : e.sizes[0] : e.color ? "color" : {
		padding: "padding",
		clickable: "click",
		text: "text"
	}[e.name] ?? null;
}
function ms({ modifiers: e }) {
	let { phrase: t } = s();
	return /* @__PURE__ */ (0, G.jsx)("div", {
		className: "pc-mods",
		children: /* @__PURE__ */ (0, G.jsx)("ol", {
			className: "pc-scroll",
			tabIndex: 0,
			"aria-label": t("point.card.modifiers"),
			children: e.map((e, n) => {
				let r = ps(e);
				return /* @__PURE__ */ (0, G.jsxs)("li", { children: [
					r ? /* @__PURE__ */ (0, G.jsx)("span", {
						className: "pc-kind",
						"data-tip": t(`point.card.kind.${r}`),
						"aria-label": t(`point.card.kind.${r}`),
						children: Zo[r]
					}) : /* @__PURE__ */ (0, G.jsx)("span", { className: "pc-kind" }),
					/* @__PURE__ */ (0, G.jsx)("span", {
						className: "pc-mod-name",
						children: e.name
					}),
					(e.value || e.color) && /* @__PURE__ */ (0, G.jsxs)("span", {
						className: "pc-mod-value",
						"data-tip": e.value,
						children: [e.color && /* @__PURE__ */ (0, G.jsx)("i", {
							className: "pc-swatch",
							style: { background: e.color }
						}), /* @__PURE__ */ (0, G.jsx)("span", { children: e.value })]
					})
				] }, `${n}-${e.name}`);
			})
		})
	});
}
function hs({ card: e, actions: t = Jo }) {
	let { phrase: n } = s(), { node: r, say: i, box: a, tree: o, modifiers: c, previews: l, origin: u } = e, d = (0, B.useRef)(null), f = (0, B.useRef)(!1), p = (e) => {
		let t = d.current, n = t?.querySelector(".pc-node.here > .pc-row");
		if (!t || !n) return;
		let r = t.scrollTop + n.getBoundingClientRect().top - t.getBoundingClientRect().top - (t.clientHeight - n.offsetHeight) / 2;
		t.scrollTo({
			top: r,
			behavior: e && !is() ? "smooth" : "auto"
		});
	}, m = o?.here.id;
	(0, B.useLayoutEffect)(() => {
		p(f.current), f.current = !0;
	}, [m]);
	let [h, g] = (0, B.useState)(!1);
	(0, B.useEffect)(() => g(!1), [m, r.lineNumber]);
	let _ = i.file ? `${i.file.slice(i.file.lastIndexOf("/") + 1)}:${r.lineNumber}` : i.ref ? Qo(i.ref) : "", v = l.length > 1, y = v ? n("point.card.previews", { n: l.length }) : l[0] && n("point.card.jump", { name: l[0].fn }), b = m ?? `${r.name}:${r.lineNumber}`;
	return /* @__PURE__ */ (0, G.jsx)("section", {
		className: "point-card",
		"aria-label": n("point.card.label"),
		onMouseDown: as,
		children: /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "pc-body",
			children: [
				/* @__PURE__ */ (0, G.jsxs)("header", {
					className: "pc-head",
					children: [
						/* @__PURE__ */ (0, G.jsxs)("div", {
							className: "pc-id pc-swap",
							"data-tip": es(r, i),
							children: [/* @__PURE__ */ (0, G.jsxs)("span", {
								className: "pc-nameline",
								children: [/* @__PURE__ */ (0, G.jsx)("span", {
									className: "pc-name",
									children: r.name || r.fileName
								}), /* @__PURE__ */ (0, G.jsx)(ds, { origin: u })]
							}), i.ref && /* @__PURE__ */ (0, G.jsxs)("span", {
								className: "pc-refline",
								children: [/* @__PURE__ */ (0, G.jsx)("span", {
									className: "pc-ref",
									children: _
								}), /* @__PURE__ */ (0, G.jsx)(cs, { say: i })]
							})]
						}, `id-${b}`),
						y && /* @__PURE__ */ (0, G.jsxs)("button", {
							type: "button",
							className: "pc-jump",
							"data-tip": y,
							"aria-label": y,
							"aria-expanded": v ? h : void 0,
							onClick: () => v ? g((e) => !e) : t.jump(l[0]),
							children: [Xo, v && /* @__PURE__ */ (0, G.jsx)("span", { children: l.length })]
						}),
						/* @__PURE__ */ (0, G.jsx)("button", {
							type: "button",
							className: "pc-close",
							"data-tip": n("point.card.close"),
							"aria-label": n("point.card.close"),
							onClick: t.close,
							children: Yo
						})
					]
				}),
				v && /* @__PURE__ */ (0, G.jsx)("div", {
					className: "pc-fold",
					"data-open": h || void 0,
					inert: !h,
					children: /* @__PURE__ */ (0, G.jsx)("ul", {
						className: "pc-previews",
						children: l.map((e) => /* @__PURE__ */ (0, G.jsx)("li", { children: /* @__PURE__ */ (0, G.jsxs)("button", {
							type: "button",
							className: "pc-preview",
							"data-tip": `${e.fn} — ${e.rel}`,
							onClick: () => t.jump(e),
							children: [Xo, /* @__PURE__ */ (0, G.jsx)("span", { children: e.fn })]
						}) }, `${e.file}#${e.fn}`))
					})
				}),
				!i.ref && /* @__PURE__ */ (0, G.jsx)("p", {
					className: "pc-msg",
					children: i.msg
				}),
				o && /* @__PURE__ */ (0, G.jsx)("div", {
					className: "pc-panel pc-tree-panel",
					children: /* @__PURE__ */ (0, G.jsx)("div", {
						className: "pc-scroll",
						ref: d,
						children: /* @__PURE__ */ (0, G.jsx)(ss, {
							tree: o,
							actions: t,
							settled: () => p(!0)
						})
					})
				}),
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "pc-panel pc-detail",
					children: /* @__PURE__ */ (0, G.jsxs)("div", {
						className: "pc-detail-in pc-swap",
						children: [/* @__PURE__ */ (0, G.jsx)(fs, { box: a }), c && c.length > 0 && /* @__PURE__ */ (0, G.jsx)(ms, { modifiers: c })]
					}, `detail-${b}`)
				})
			]
		})
	});
}
function gs({ room: e, shot: t, card: n, space: r }) {
	let i = t.left + t.width + r.gap;
	return {
		left: i + n.width <= e.right - r.edge ? i : Math.max(e.left + r.edge, t.left - r.gap - n.width),
		top: Math.max(r.edge, t.top)
	};
}
var _s = (e, t) => parseFloat(getComputedStyle(e).getPropertyValue(t)) || 0, vs = (e) => {
	let t = document.getElementById(e);
	return t && !t.hidden && t.offsetWidth ? t.getBoundingClientRect() : null;
};
function ys({ host: e, shot: t, leaving: n = !1, onLeft: r, children: i }) {
	let a = (0, B.useRef)(null), o = (0, B.useRef)(r);
	o.current = r;
	let [s, c] = (0, B.useState)(0), [l, u] = (0, B.useState)(!1);
	(0, B.useLayoutEffect)(() => {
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
	}, []), (0, B.useLayoutEffect)(() => {
		let n = a.current;
		if (!n) return;
		let r = {
			gap: _s(n, "--space-16"),
			edge: _s(n, "--space-8")
		}, i = 0, o = "", s = () => {
			let a = t(), c = e.getBoundingClientRect(), l = "hidden";
			if (a && a.width) {
				let t = vs("rail"), i = gs({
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
	}, [e, t]), (0, B.useEffect)(() => {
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
	return /* @__PURE__ */ (0, G.jsx)("div", {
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
function bs({ host: e, shot: t, card: n, actions: r }) {
	let i = (0, B.useRef)(/* @__PURE__ */ new WeakMap()), a = (0, B.useRef)(0), o = (0, B.useRef)(null), [s, c] = (0, B.useState)(!0), l = !!(e && t && n);
	e && t && n && (o.current = {
		host: e,
		shot: t,
		card: n
	}, s && c(!1));
	let u = o.current;
	return !u || s ? null : (i.current.has(u.shot) || i.current.set(u.shot, ++a.current), (0, mn.createPortal)(/* @__PURE__ */ (0, G.jsx)(ys, {
		host: u.host,
		shot: u.shot,
		leaving: !l,
		onLeft: () => c(!0),
		children: /* @__PURE__ */ (0, G.jsx)(hs, {
			card: u.card,
			actions: r
		})
	}, i.current.get(u.shot)), u.host));
}
function xs({ actions: e }) {
	let { host: t, shot: n, card: r } = (0, B.useSyncExternalStore)(or.subscribe, or.get);
	return /* @__PURE__ */ (0, G.jsx)(bs, {
		host: t,
		shot: n,
		card: r,
		actions: e
	});
}
function Ss({ choice: e, repo: t, host: n, actions: r = Jo }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), l = (0, B.useRef)(e);
	e && (l.current = e);
	let u = l.current;
	return (0, B.useLayoutEffect)(() => {
		a && (a.classList.toggle("on", !!e), a.setAttribute("aria-hidden", String(!e)), e ? r.follow(a) : a.contains(document.activeElement) && document.activeElement.blur());
	}, [e, a]), c(u && /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)("h2", { children: i("choose.title", {
			file: u.fileName,
			n: u.candidates.length
		}) }),
		/* @__PURE__ */ (0, G.jsx)("p", { children: i("choose.sub") }),
		u.candidates.map((e) => /* @__PURE__ */ (0, G.jsx)("button", {
			type: "button",
			className: "opt",
			"data-tip": e,
			onClick: () => r.choose(e),
			children: $o(e.startsWith(u.repoRoot + "/") ? e.slice(u.repoRoot.length + 1) : e, t)
		}, e)),
		/* @__PURE__ */ (0, G.jsx)("button", {
			type: "button",
			className: "cancel",
			onClick: r.cancel,
			children: i("choose.cancel")
		})
	] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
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
function Cs({ screen: e, vacant: t, host: n }) {
	let { phrase: r, daemonText: i } = s(), { element: a, place: c } = o(n);
	return (0, B.useLayoutEffect)(() => {
		a && e !== null && (a.hidden = e !== "vacant");
	}, [e, a]), c(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("p", {
		className: "vacant-msg",
		id: "vacantMsg",
		children: i(t)
	}), /* @__PURE__ */ (0, G.jsx)("p", {
		className: "vacant-hint",
		children: r("vacant.hint")
	})] }), (e, t) => /* @__PURE__ */ (0, G.jsx)("section", {
		id: "vacantView",
		className: "vacant",
		ref: e,
		children: t
	}));
}
// src/components/WorkspaceShell.tsx
function ws() {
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
var Ts = ({ id: e, hidden: t }) => /* @__PURE__ */ (0, G.jsxs)("div", {
	className: "unit",
	id: e,
	hidden: t,
	children: [
		/* @__PURE__ */ (0, G.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "shell" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "home" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "outline" }),
		/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "stage",
			children: [
				/* @__PURE__ */ (0, G.jsx)("img", {
					className: "ly l0",
					alt: ""
				}),
				/* @__PURE__ */ (0, G.jsx)("div", { className: "veil" }),
				/* @__PURE__ */ (0, G.jsx)("img", {
					className: "ly l1",
					alt: ""
				}),
				/* @__PURE__ */ (0, G.jsx)("div", { className: "crease" }),
				/* @__PURE__ */ (0, G.jsx)("div", { className: "cam" })
			]
		}),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "tick t-top" }),
		/* @__PURE__ */ (0, G.jsx)("div", { className: "tick t-bot" })
	]
});
function Es() {
	let e = ws();
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "ruler",
		id: "ruler",
		hidden: !0,
		children: [
			/* @__PURE__ */ (0, G.jsxs)("svg", {
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, G.jsx)("path", {
					className: "ext",
					id: "rlExt"
				}), /* @__PURE__ */ (0, G.jsx)("path", {
					className: "dim",
					id: "rlDim"
				})]
			}),
			/* @__PURE__ */ (0, G.jsx)("input", {
				className: "rl-badge",
				id: "rlW",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.w.label"),
				...e.tip("size.w.tip")
			}),
			/* @__PURE__ */ (0, G.jsx)("input", {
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
function Ds({ marks: e = As() }) {
	return /* @__PURE__ */ (0, G.jsx)("div", {
		className: "resize-scene",
		id: "resizeScene",
		hidden: !0,
		children: /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "resize-geometry",
			id: "resizeGeometry",
			children: [
				/* @__PURE__ */ (0, G.jsx)(Ts, { id: "ua" }),
				/* @__PURE__ */ (0, G.jsx)(Ts, {
					id: "ub",
					hidden: !0
				}),
				/* @__PURE__ */ (0, G.jsx)(Es, {}),
				e,
				/* @__PURE__ */ (0, G.jsx)("div", {
					className: "rig",
					id: "rig",
					hidden: !0,
					children: /* @__PURE__ */ (0, G.jsx)("div", {
						className: "lift",
						children: /* @__PURE__ */ (0, G.jsxs)("div", {
							className: "space",
							children: [
								/* @__PURE__ */ (0, G.jsx)("div", { className: "plate" }),
								/* @__PURE__ */ (0, G.jsxs)("div", {
									className: "slab base",
									children: [/* @__PURE__ */ (0, G.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, G.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "cast" }),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, G.jsx)("div", {
										className: "face rear",
										children: /* @__PURE__ */ (0, G.jsx)("div", { className: "lit" })
									})]
								}),
								/* @__PURE__ */ (0, G.jsxs)("div", {
									className: "slab leaf",
									children: [/* @__PURE__ */ (0, G.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, G.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, G.jsxs)("div", {
										className: "face rear",
										children: [
											/* @__PURE__ */ (0, G.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, G.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, G.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, G.jsx)("div", { className: "edge ring" })
										]
									})]
								}),
								/* @__PURE__ */ (0, G.jsx)("div", { className: "spine" }),
								/* @__PURE__ */ (0, G.jsx)("div", { className: "crease" }),
								/* @__PURE__ */ (0, G.jsx)("div", { className: "tick r-top" }),
								/* @__PURE__ */ (0, G.jsx)("div", { className: "tick r-bot" })
							]
						})
					})
				})
			]
		})
	});
}
var Os = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "workspace-loading",
	id: "workspaceLoading",
	role: "status",
	hidden: !0,
	ref: e,
	children: t
}), ks = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "inset-overlay",
	id: "insetOverlay",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), As = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "inset-marks",
	id: "insetMarks",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), js = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "sys-ui",
	id: "sysUiCtl",
	role: "group",
	"data-t-aria-label": "systemUi.label",
	hidden: !0,
	ref: e,
	children: t
}), Ms = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "zoom at-fit",
	id: "zoomCtl",
	role: "group",
	"data-t-aria-label": "zoom.label",
	ref: e,
	children: t
});
function Ns({ loading: e = Os(), inset: t = ks() }) {
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "stage",
		id: "stage",
		children: [
			/* @__PURE__ */ (0, G.jsx)("img", {
				id: "shot",
				alt: "preview"
			}),
			e,
			t,
			/* @__PURE__ */ (0, G.jsx)("div", {
				className: "marks",
				id: "marks",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, G.jsx)("div", {
				className: "box",
				id: "box"
			}),
			/* @__PURE__ */ (0, G.jsx)("div", {
				className: "box pick",
				id: "pickBox",
				hidden: !0
			})
		]
	});
}
function Ps({ loading: e, inset: t, marks: n }) {
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "wrap",
		children: [/* @__PURE__ */ (0, G.jsx)(Ds, { marks: n }), /* @__PURE__ */ (0, G.jsx)(Ns, {
			loading: e,
			inset: t
		})]
	});
}
var Fs = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "pn-fold",
	id: "pnFold",
	ref: e,
	children: t
}), Is = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "dock-seg",
	id: "devCtl",
	role: "group",
	"data-t-aria-label": "posture.label",
	hidden: !0,
	ref: e,
	children: t
}), Ls = (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
	className: "pn-sl",
	id: "pnSl",
	role: "group",
	"data-t-aria-label": "size.custom.label",
	hidden: !0,
	ref: e,
	children: t
});
function Rs({ menu: e = Fs(), posture: t = Is(), sliders: n = Ls(), systemUi: r = js(), zoom: i = Ms() }) {
	return /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		e,
		t,
		n,
		r,
		i
	] });
}
// src/components/Dock.tsx
var $ = (e, t) => (0, B.useSyncExternalStore)(e.view.subscribe, () => e.view.get()[t]), zs = (e) => /* @__PURE__ */ (0, G.jsx)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), Bs = zs(/* @__PURE__ */ (0, G.jsxs)("g", {
	className: "turn",
	children: [/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "6.5",
		y: "3",
		width: "7",
		height: "14",
		rx: "1.6"
	}), /* @__PURE__ */ (0, G.jsx)("circle", {
		cx: "10",
		cy: "5.8",
		r: ".6",
		fill: "currentColor"
	})]
})), Vs = zs(/* @__PURE__ */ (0, G.jsxs)("g", {
	className: "fold-ic",
	children: [/* @__PURE__ */ (0, G.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, G.jsx)("path", { d: "M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" })]
})), Hs = zs(/* @__PURE__ */ (0, G.jsxs)("g", {
	className: "unfold-ic",
	children: [/* @__PURE__ */ (0, G.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, G.jsx)("path", { d: "M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" })]
})), Us = zs(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("rect", {
	x: "3.5",
	y: "4",
	width: "13",
	height: "12",
	rx: "1.5"
}), /* @__PURE__ */ (0, G.jsx)("path", {
	d: "M10 4v12",
	strokeDasharray: "1.6 1.6"
})] })), Ws = /* @__PURE__ */ (0, G.jsx)("svg", {
	className: "tb-chev",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "m4.5 6.5 3.5 3.5 3.5-3.5" })
}), Gs = ({ dev: e }) => /* @__PURE__ */ (0, G.jsx)("svg", {
	className: "pn-sil",
	viewBox: "0 0 20 20",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: Ce(z[e]) }
}), Ks = [
	"portrait",
	"landscape-left",
	"landscape-right"
];
function qs(e, t, n) {
	return [
		"ArrowDown",
		"ArrowUp",
		"Home",
		"End"
	].includes(e.key) ? (e.preventDefault(), e.stopPropagation(), e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : (n + (e.key === "ArrowUp" ? -1 : 1) + t.length) % t.length) : -1;
}
function Js({ dock: e }) {
	let { phrase: t } = s(), n = $(e, "checked"), r = $(e, "rows"), i = $(e, "locked"), a = (0, B.useRef)(null), o = (t, n = !1) => {
		e.pick(t, n);
		let r = document.activeElement;
		r instanceof HTMLElement && r.matches("#pnSl [role=\"slider\"]") && r.blur();
	}, c = (a, s, c = !1) => {
		let l = z[a];
		return /* @__PURE__ */ (0, G.jsxs)("button", {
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
				l && /* @__PURE__ */ (0, G.jsx)(Gs, { dev: a }),
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "nm",
					children: Se(a)
				}),
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "d",
					children: r[a] ?? ""
				})
			]
		}, a);
	};
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "pn-pick",
		id: "pnPick",
		role: "radiogroup",
		"aria-label": t("panel.pick"),
		ref: a,
		onKeyDown: (e) => {
			let t = [...a.current.querySelectorAll("[data-sel]")], n = t.indexOf(e.target);
			if (n < 0) return;
			let r = qs(e, t, n);
			r < 0 || (t[r].focus(), o(t[r].dataset.sel, !0));
		},
		onPointerDown: e.cancelRuler,
		children: [/* @__PURE__ */ (0, G.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, G.jsx)("h4", {
				className: "pn-h",
				children: t("panel.size")
			}), /* @__PURE__ */ (0, G.jsxs)("div", {
				className: "pn-list",
				children: [
					c("original", "size.original.tip", !0),
					c("narrow", "size.narrow.tip"),
					c("foldable", "size.foldable.tip"),
					c("custom", "size.custom.tip")
				]
			})]
		}), /* @__PURE__ */ (0, G.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, G.jsx)("h4", {
				className: "pn-h",
				children: t("panel.device")
			}), /* @__PURE__ */ (0, G.jsx)("div", {
				className: "pn-list",
				children: Ee.map(({ group: e, ids: t }) => /* @__PURE__ */ (0, G.jsxs)(B.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("h5", {
					className: "pn-g",
					children: e
				}), t.map((e) => c(e))] }, e))
			})]
		})]
	});
}
function Ys({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "menu"), c = $(e, "locked"), l = $(e, "checked"), u = $(e, "sumTitle"), d = (0, B.useRef)(null), f = (0, B.useRef)(null);
	return (0, B.useLayoutEffect)(() => {
		r?.classList.toggle("open", a), !a && f.current?.contains(document.activeElement) && d.current?.focus({ preventScroll: !0 });
	}, [r, a]), i(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsxs)("button", {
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
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "pn-sum-sil",
				children: z[l] && /* @__PURE__ */ (0, G.jsx)(Gs, { dev: l })
			}),
			/* @__PURE__ */ (0, G.jsx)("span", {
				className: "nm",
				children: l && Se(l)
			}),
			Ws
		]
	}), /* @__PURE__ */ (0, G.jsx)("div", {
		className: "pn-body",
		id: "pnBody",
		inert: !a,
		ref: f,
		children: /* @__PURE__ */ (0, G.jsx)(Js, { dock: e })
	})] }), Fs);
}
function Xs({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "posture"), c = $(e, "locked"), l = $(e, "orientMenu"), u = $(e, "foldable"), d = $(e, "folded"), f = $(e, "orientFixed"), p = $(e, "orientation"), m = $(e, "hinge"), h = (0, B.useRef)(null), g = (0, B.useRef)(null);
	(0, B.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), (0, B.useLayoutEffect)(() => {
		let e = [...g.current?.querySelectorAll("[data-orientation]") ?? []];
		l ? (e.find((e) => e.getAttribute("aria-checked") === "true") ?? e[0])?.focus() : g.current?.contains(document.activeElement) && h.current?.focus({ preventScroll: !0 });
	}, [l]);
	let _ = (t) => {
		if (t.key === "Tab") {
			e.setOrientMenu(!1);
			return;
		}
		let n = [...g.current.querySelectorAll("[data-orientation]")], r = qs(t, n, n.indexOf(document.activeElement));
		r >= 0 && n[r].focus();
	}, v = n("posture.orientation.tip", { orientation: n(`posture.${p}`) }), y = n(d ? "posture.unfold" : "posture.fold");
	return i(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "orientation-pick",
			id: "dcOrientation",
			hidden: f,
			children: [/* @__PURE__ */ (0, G.jsxs)("button", {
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
				children: [Bs, Ws]
			}), /* @__PURE__ */ (0, G.jsx)("div", {
				className: l ? "zoom-menu on" : "zoom-menu",
				id: "dcOrientMenu",
				role: "menu",
				"aria-label": n("posture.orientation"),
				inert: !l,
				ref: g,
				onKeyDown: _,
				children: Ks.map((t) => /* @__PURE__ */ (0, G.jsx)("button", {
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
		/* @__PURE__ */ (0, G.jsxs)("button", {
			className: "tb-btn",
			id: "dcFold",
			type: "button",
			"data-folded": d,
			"data-tip": y,
			"aria-label": y,
			hidden: !u,
			disabled: c,
			onClick: e.fold,
			children: [Vs, Hs]
		}),
		/* @__PURE__ */ (0, G.jsx)("button", {
			className: "tb-btn",
			id: "dcHinge",
			type: "button",
			"aria-pressed": m,
			"data-tip": n(m ? "posture.hinge.hide" : "posture.hinge.show"),
			"aria-label": n("posture.hinge"),
			hidden: !u,
			disabled: c,
			onClick: e.hinge,
			children: Us
		})
	] }), Is);
}
var Zs = {
	ArrowRight: (e, t) => e + t,
	ArrowUp: (e, t) => e + t,
	ArrowLeft: (e, t) => e - t,
	ArrowDown: (e, t) => e - t,
	Home: () => be,
	End: () => ye
};
function Qs({ dock: e, axis: t, label: n, ticks: r }) {
	let { phrase: i } = s(), a = $(e, t === "w" ? "slW" : "slH"), o = $(e, "locked"), c = (0, B.useRef)(null), l = t === "w" ? "slWLb" : "slHLb", u = we(a), d = (e, t) => {
		let n = e.getBoundingClientRect();
		return be + Math.min(1, Math.max(0, (t - n.left) / n.width)) * (ye - be);
	};
	return /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "sl",
		"data-axis": t,
		children: [/* @__PURE__ */ (0, G.jsxs)("div", {
			className: "sl-h",
			children: [/* @__PURE__ */ (0, G.jsx)("span", {
				id: l,
				children: i(n)
			}), /* @__PURE__ */ (0, G.jsxs)("span", {
				className: "v",
				children: [/* @__PURE__ */ (0, G.jsx)("b", { children: a }), /* @__PURE__ */ (0, G.jsx)("small", { children: "dp" })]
			})]
		}), /* @__PURE__ */ (0, G.jsxs)("div", {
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
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "fill",
					style: { width: u }
				}),
				r.map((e) => /* @__PURE__ */ (0, G.jsxs)("span", {
					className: e <= a ? "tick on" : "tick",
					"data-v": e,
					style: { left: we(e) },
					children: [/* @__PURE__ */ (0, G.jsx)("i", {}), /* @__PURE__ */ (0, G.jsx)("em", { children: e })]
				}, e)),
				/* @__PURE__ */ (0, G.jsx)("span", {
					className: "thumb",
					role: "slider",
					tabIndex: o ? -1 : 0,
					"aria-labelledby": l,
					"aria-valuemin": be,
					"aria-valuemax": ye,
					"aria-valuenow": a,
					"aria-valuetext": `${a}dp`,
					"aria-disabled": o,
					style: { left: u },
					ref: c,
					onKeyDown: (n) => {
						let r = Zs[n.key]?.(a, Te(n.nativeEvent));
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
function $s({ dock: e, host: t }) {
	let { element: n, place: r } = o(t), i = $(e, "sliders"), a = $(e, "locked");
	return (0, B.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("off", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)(Qs, {
		dock: e,
		axis: "w",
		label: "size.w",
		ticks: [600, 840]
	}), /* @__PURE__ */ (0, G.jsx)(Qs, {
		dock: e,
		axis: "h",
		label: "size.h",
		ticks: [480, 900]
	})] }), Ls);
}
// src/components/InsetOverlay.tsx
function ec(e, t, n) {
	if (!e || !t || n?.kind !== "device") return null;
	let r = n.widthDp, i = n.heightDp, a = Object.fromEntries(ti.map((e) => [e, Math.max(0, ...ei.map((n) => t.values[n][e]))]));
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
function tc(e, t) {
	let { on: n } = (0, B.useSyncExternalStore)(sr.subscribe, sr.get);
	return ec(n, e, t);
}
function nc(e, t, n, r) {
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
function rc({ deviceInsets: e, size: t, host: n }) {
	let { element: r, place: i } = o(n), a = tc(e, t);
	if ((0, B.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), !a) return i(null, ks);
	let { w: s, h: c, safe: l } = a;
	return i(/* @__PURE__ */ (0, G.jsxs)("svg", {
		viewBox: `0 0 ${s} ${c}`,
		preserveAspectRatio: "none",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, G.jsx)("rect", {
			className: "io-safe",
			"data-kind": "safeDrawing",
			x: l.x,
			y: l.y,
			width: l.w,
			height: l.h
		}), ei.map((e) => /* @__PURE__ */ (0, G.jsx)("g", {
			className: "io-band",
			"data-kind": e,
			children: ti.filter((t) => a.insets.values[e][t] > 0).map((t) => {
				let { fill: n, line: r } = nc(t, a.insets.values[e][t], s, c);
				return /* @__PURE__ */ (0, G.jsxs)("g", {
					"data-edge": t,
					children: [/* @__PURE__ */ (0, G.jsx)("rect", {
						className: "io-fill",
						x: n.x,
						y: n.y,
						width: n.w,
						height: n.h
					}), /* @__PURE__ */ (0, G.jsx)("line", {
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
	}), ks);
}
var ic = (e) => String(Math.round(e * 100) / 100);
function ac({ w: e, h: t, insets: n, widest: r }) {
	return ti.flatMap((i) => {
		let a = i === "top" || i === "bottom" ? t : e, o = ei.filter((e) => e !== "displayCutout").reduce((e, t) => n.values[t][i] > n.values[e][i] ? t : e);
		return [[o, ni(o, i)], ["displayCutout", ni("displayCutout", i)]].flatMap(([e, t]) => {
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
var oc = (e) => `${e * 100}%`;
function sc({ deviceInsets: e, size: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = tc(e, t);
	if ((0, B.useLayoutEffect)(() => {
		i && (i.hidden = !c);
	}, [i, c]), !c) return a(null, As);
	let { w: l, h: u, safe: d } = c;
	return a(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [ac(c).map((e) => {
		let t = e.side === "right" || e.side === "left" ? {
			top: oc(e.from),
			height: oc(e.to - e.from)
		} : {
			left: oc(e.from),
			width: oc(e.to - e.from)
		};
		return /* @__PURE__ */ (0, G.jsxs)("div", {
			className: "im-dim",
			"data-kind": e.kind,
			"data-edge": e.edge,
			"data-side": e.side,
			"data-bold": e.bold,
			style: t,
			children: [
				/* @__PURE__ */ (0, G.jsx)("i", { className: "im-ext im-from" }),
				/* @__PURE__ */ (0, G.jsx)("i", { className: "im-ext im-to" }),
				/* @__PURE__ */ (0, G.jsxs)("span", {
					className: "im-badge",
					children: [/* @__PURE__ */ (0, G.jsx)("em", {
						className: "im-label",
						children: r(`insetOverlay.kind.${e.kind}`)
					}), /* @__PURE__ */ (0, G.jsx)("span", {
						className: "im-val",
						children: ic(e.value)
					})]
				})
			]
		}, `${e.kind} ${e.edge}`);
	}), /* @__PURE__ */ (0, G.jsxs)("div", {
		className: "im-safe",
		"data-kind": "safeDrawing",
		style: {
			left: oc((d.x + d.w / 2) / l),
			top: oc((d.y + d.h / 2) / u)
		},
		children: [/* @__PURE__ */ (0, G.jsx)("b", { children: r("insetOverlay.safeArea") }), /* @__PURE__ */ (0, G.jsxs)("span", { children: [
			ic(d.w),
			" × ",
			ic(d.h)
		] })]
	})] }), As);
}
var cc = /* @__PURE__ */ (0, G.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "4.5",
		y: "2.5",
		width: "11",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, G.jsx)("rect", {
		x: "7",
		y: "5.5",
		width: "6",
		height: "9",
		strokeDasharray: "1.6 1.6"
	})]
});
function lc() {
	let { phrase: e } = s(), { on: t } = (0, B.useSyncExternalStore)(sr.subscribe, sr.get), { on: n } = (0, B.useSyncExternalStore)(ar.subscribe, ar.get), r = e("insetOverlay.now", { value: e(t ? "systemUi.on" : "systemUi.off") });
	return /* @__PURE__ */ (0, G.jsx)("button", {
		type: "button",
		id: "insetBtn",
		className: "tb-btn",
		"aria-pressed": t,
		"aria-label": r,
		"data-tip": r,
		disabled: n,
		onClick: () => sr.set({ on: !t }),
		children: cc
	});
}
// src/components/Workspace.tsx
var uc = {
	exit() {},
	zoomIn() {},
	zoomOut() {},
	zoomFit() {},
	zoomMenuPick() {},
	toggleZoomMenu() {},
	pickSystemUi() {}
};
function dc({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e), { on: i, failed: a } = (0, B.useSyncExternalStore)(ar.subscribe, ar.get);
	return (0, B.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("failed", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsxs)("svg", {
		className: "workspace-spinner",
		viewBox: "0 0 14 14",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, G.jsx)("circle", {
			className: "track",
			cx: "7",
			cy: "7",
			r: "5"
		}), /* @__PURE__ */ (0, G.jsx)("circle", {
			className: "arc",
			cx: "7",
			cy: "7",
			r: "5"
		})]
	}), /* @__PURE__ */ (0, G.jsx)("span", {
		id: "workspaceLoadingText",
		children: t(a ? "workspace.loading.failed" : "workspace.loading")
	})] }), Os);
}
var fc = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M4 8h8" })
}), pc = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M4 8h8M8 4v8" })
}), mc = (e) => (0, B.useSyncExternalStore)(ir.subscribe, () => ir.get()[e]);
function hc({ real: e, menu: t, disabled: n, actions: r }) {
	let { phrase: i } = s(), a = mc("pct");
	return /* @__PURE__ */ (0, G.jsxs)("button", {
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
var gc = (0, B.memo)(function({ host: e, actions: t = uc }) {
	let { phrase: n } = s(), { element: r, place: i } = o(e), a = mc("real"), c = mc("atFit"), l = mc("menu"), u = mc("disabled");
	return (0, B.useLayoutEffect)(() => {
		r?.classList.toggle("at-fit", c);
	}, [r, c]), i(/* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)("button", {
			type: "button",
			id: "zoomOutBtn",
			"aria-label": n("zoom.out"),
			"data-tip": n("zoom.out.tip"),
			disabled: u,
			onClick: t.zoomOut,
			children: fc
		}),
		/* @__PURE__ */ (0, G.jsx)(hc, {
			real: a,
			menu: l,
			disabled: u,
			actions: t
		}),
		/* @__PURE__ */ (0, G.jsx)("button", {
			type: "button",
			id: "zoomInBtn",
			"aria-label": n("zoom.in"),
			"data-tip": n("zoom.in.tip"),
			disabled: u,
			onClick: t.zoomIn,
			children: pc
		}),
		/* @__PURE__ */ (0, G.jsx)("button", {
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
		/* @__PURE__ */ (0, G.jsxs)("div", {
			className: l ? "zoom-menu on" : "zoom-menu",
			id: "zoomMenu",
			role: "menu",
			children: [
				/* @__PURE__ */ (0, G.jsxs)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "fit",
					disabled: u,
					onClick: () => t.zoomMenuPick("fit"),
					children: [/* @__PURE__ */ (0, G.jsx)("span", { children: n("zoom.fit") }), /* @__PURE__ */ (0, G.jsx)("kbd", { children: "0" })]
				}),
				/* @__PURE__ */ (0, G.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "1",
					hidden: !a,
					disabled: u,
					onClick: () => t.zoomMenuPick("1"),
					children: n("zoom.real")
				}),
				/* @__PURE__ */ (0, G.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "2",
					disabled: u,
					onClick: () => t.zoomMenuPick("2"),
					children: "200%"
				})
			]
		})
	] }), Ms);
}), _c = /* @__PURE__ */ (0, G.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, G.jsx)("rect", {
		x: "5.5",
		y: "2.5",
		width: "9",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, G.jsx)("path", { d: "M5.5 5.5h9M8.5 15h3" })]
});
function vc({ systemUi: e, deviceInsets: t = null, host: n, actions: r = uc }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), { on: l } = (0, B.useSyncExternalStore)(ar.subscribe, ar.get), u = !e && !t;
	(0, B.useLayoutEffect)(() => {
		a && (a.hidden = u);
	}, [a, u]);
	let d = !!e?.shown, f = i(t ? "insetOverlay.label" : "systemUi.label");
	if ((0, B.useLayoutEffect)(() => {
		a?.setAttribute("aria-label", f);
	}, [a, f]), t) return c(/* @__PURE__ */ (0, G.jsx)(lc, {}), js);
	let p = d ? e?.bars?.insets : null, m = [
		i("systemUi.now", { value: i(d ? "systemUi.on" : "systemUi.off") }),
		p && i("systemUi.tip.device", {
			status: p.statusDp,
			nav: p.navDp,
			source: `${p.source} (${p.kind})`
		}),
		i("systemUi.tip")
	].filter(Boolean).join("\n");
	return c(/* @__PURE__ */ (0, G.jsx)("button", {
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
		children: _c
	}), js);
}
var yc = 12, bc = 48;
function xc(e, t) {
	let n = e.querySelector("#backName"), r = t.querySelector("#wsName"), i = t.querySelector("#wsFn"), a = e.parentElement, o = document.getElementById("barR");
	if (!n || !r || !i || !a || !o || (n.style.maxWidth = "", n.style.display = "", t.hidden || !(t.offsetParent instanceof HTMLElement))) return;
	if (getComputedStyle(t).position !== "absolute") {
		t.style.removeProperty("--ws-left"), t.style.removeProperty("--ws-max");
		return;
	}
	let s = t.offsetParent.clientWidth, c = o.offsetLeft - yc, l = getComputedStyle(t), u = parseFloat(l.paddingLeft) + parseFloat(l.paddingRight), d = Math.min(Math.max(r.scrollWidth, i.hidden ? 0 : i.scrollWidth) + 1 + u, s * .34), f = Math.min(s / 2 - d / 2, c - d), p = () => {
		let e = 0;
		for (let t of a.children) t instanceof HTMLElement && t.offsetParent && (e = Math.max(e, a.offsetLeft + t.offsetLeft + t.offsetWidth));
		return e + yc;
	}, m = p();
	if (m > f && !e.hidden) {
		let e = n.offsetWidth - (m - f);
		e < bc ? n.style.display = "none" : n.style.maxWidth = `${e}px`, m = p();
	}
	let h = Math.max(f, m), g = Math.max(0, Math.min(d, c - h));
	t.style.setProperty("--ws-left", `${h + g / 2}px`), t.style.setProperty("--ws-max", `${g}px`);
}
var Sc = /* @__PURE__ */ (0, G.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.8",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, G.jsx)("path", { d: "M10 3.5 5.5 8l4.5 4.5" })
});
function Cc({ state: e, hosts: t, actions: n = uc }) {
	let { phrase: r } = s(), i = o(t?.back), a = o(t?.title), c = e?.screen === "focus" ? e.focus : null, l = c ? (e.tabs || []).find((e) => e.active) : void 0, u = c ? Fe(e?.board, e?.board?.focus) : null;
	(0, B.useLayoutEffect)(() => {
		document.body.classList.toggle("ws", !!c), i.element && (i.element.hidden = !c), a.element && (a.element.hidden = !c, a.element.dataset.tip = c ? u ? u.title : l ? l.title : c.previewId : ""), i.element && a.element && xc(i.element, a.element);
	}), (0, B.useLayoutEffect)(() => () => document.body.classList.remove("ws"), []), (0, B.useLayoutEffect)(() => {
		let e = i.element, t = a.element, n = e?.parentElement?.parentElement, r = document.getElementById("barR");
		if (!e || !t) return;
		let o = new ResizeObserver(() => xc(e, t));
		for (let e of [n, r]) e && o.observe(e);
		return () => o.disconnect();
	}, [i.element, a.element]);
	let d = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [Sc, /* @__PURE__ */ (0, G.jsx)("span", {
		id: "backName",
		children: l ? l.name : r("nav.board")
	})] }), f = /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("span", {
		className: "ws-name",
		id: "wsName",
		children: c ? c.name || c.fn || c.previewId : ""
	}), /* @__PURE__ */ (0, G.jsx)("span", {
		className: "ws-fn",
		id: "wsFn",
		hidden: !c?.name,
		children: c?.name ? c.fn : ""
	})] });
	return (0, B.useLayoutEffect)(() => {
		let e = i.element;
		if (!e) return;
		let t = () => n.exit();
		return e.addEventListener("click", t), () => e.removeEventListener("click", t);
	}, [i.element, n]), /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [i.place(d, (e, t) => /* @__PURE__ */ (0, G.jsx)("button", {
		className: "back",
		id: "back",
		type: "button",
		ref: e,
		children: t
	})), a.place(f, (e, t) => /* @__PURE__ */ (0, G.jsx)("div", {
		className: "ws-title",
		id: "wsTitle",
		ref: e,
		children: t
	}))] });
}
function wc({ screen: e, systemUi: t = null, deviceInsets: n = null, size: r = null, hosts: i, actions: a = uc, dock: o }) {
	let { phrase: c } = s(), [l, u] = (0, B.useState)(null), d = i?.view ?? l;
	return (0, B.useLayoutEffect)(() => {
		d && e !== null && (d.hidden = e !== "focus");
	}, [e, d]), i ? /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		o && /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
			/* @__PURE__ */ (0, G.jsx)(Ys, {
				dock: o,
				host: i.menu
			}),
			/* @__PURE__ */ (0, G.jsx)(Xs, {
				dock: o,
				host: i.posture
			}),
			/* @__PURE__ */ (0, G.jsx)($s, {
				dock: o,
				host: i.sliders
			})
		] }),
		/* @__PURE__ */ (0, G.jsx)(dc, { host: i.loading }),
		/* @__PURE__ */ (0, G.jsx)(rc, {
			deviceInsets: n,
			size: r,
			host: i.inset
		}),
		/* @__PURE__ */ (0, G.jsx)(sc, {
			deviceInsets: n,
			size: r,
			host: i.insetMarks
		}),
		/* @__PURE__ */ (0, G.jsx)(vc, {
			systemUi: t,
			deviceInsets: n,
			host: i.systemUi,
			actions: a
		}),
		/* @__PURE__ */ (0, G.jsx)(gc, {
			host: i.zoom,
			actions: a
		})
	] }) : /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [/* @__PURE__ */ (0, G.jsx)("section", {
		id: "focusView",
		ref: u,
		children: /* @__PURE__ */ (0, G.jsx)(Ps, {
			loading: /* @__PURE__ */ (0, G.jsx)(dc, {}),
			inset: /* @__PURE__ */ (0, G.jsx)(rc, {
				deviceInsets: n,
				size: r
			}),
			marks: /* @__PURE__ */ (0, G.jsx)(sc, {
				deviceInsets: n,
				size: r
			})
		})
	}), /* @__PURE__ */ (0, G.jsx)("div", {
		className: "panel",
		id: "panel",
		role: "toolbar",
		"aria-label": c("panel.label"),
		children: /* @__PURE__ */ (0, G.jsx)(Rs, {
			...o && {
				menu: /* @__PURE__ */ (0, G.jsx)(Ys, { dock: o }),
				posture: /* @__PURE__ */ (0, G.jsx)(Xs, { dock: o }),
				sliders: /* @__PURE__ */ (0, G.jsx)($s, { dock: o })
			},
			systemUi: /* @__PURE__ */ (0, G.jsx)(vc, {
				systemUi: t,
				deviceInsets: n,
				actions: a
			}),
			zoom: /* @__PURE__ */ (0, G.jsx)(gc, { actions: a })
		})
	})] });
}
// src/ViewerRoot.tsx
function Tc() {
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
function Ec({ state: e, draw: t = 0, statusState: n = e, connection: r = null, app: i = null, shortcuts: a = [], hosts: o, board: s, workspace: c, dock: l, point: u, afterCommit: d }) {
	(0, B.useLayoutEffect)(() => {
		e && d(e);
	}, [t]);
	let f = $e(e, r), { files: p, ready: m } = Be(), h = f ? "gallery" : e?.screen ?? null;
	return o ? /* @__PURE__ */ (0, G.jsxs)(G.Fragment, { children: [
		/* @__PURE__ */ (0, G.jsx)(yn, {
			header: e?.header ?? null,
			tabs: e?.tabs ?? [],
			app: i,
			host: o.app,
			brand: o.brand
		}),
		/* @__PURE__ */ (0, G.jsx)(zo, {
			state: n,
			connection: r,
			host: o.status,
			bar: o.bar
		}),
		/* @__PURE__ */ (0, G.jsx)(On, { host: o.helpButton }),
		/* @__PURE__ */ (0, G.jsx)(pn, {
			tabs: e?.tabs ?? null,
			screen: e?.screen ?? null,
			gallery: f,
			hosts: o.rail
		}),
		/* @__PURE__ */ (0, G.jsx)(po, {
			on: f,
			count: m ? p?.length ?? null : null,
			host: o.railAll
		}),
		/* @__PURE__ */ (0, G.jsx)(Ro, {
			rows: e?.stale ?? null,
			host: o.stale
		}),
		/* @__PURE__ */ (0, G.jsx)(ia, {
			pending: !!e?.buildPending,
			host: o.buildNotice
		}),
		/* @__PURE__ */ (0, G.jsx)(lo, {
			shown: f,
			state: e,
			draw: t,
			host: o.gallery
		}),
		/* @__PURE__ */ (0, G.jsx)(Lo, {
			board: e?.board ?? null,
			screen: h,
			hosts: o.board,
			actions: s
		}),
		/* @__PURE__ */ (0, G.jsx)(Wt, {
			state: e,
			draw: t,
			connection: r,
			hosts: o.quickOpen
		}),
		/* @__PURE__ */ (0, G.jsx)(Cs, {
			screen: h,
			vacant: e?.vacant ?? null,
			host: o.vacant
		}),
		/* @__PURE__ */ (0, G.jsx)(wc, {
			screen: e?.screen ?? null,
			systemUi: e?.focus?.systemUi ?? null,
			deviceInsets: e?.focus?.deviceInsets ?? null,
			size: e?.focus?.size ?? null,
			hosts: o.workspace,
			actions: c,
			dock: l
		}),
		/* @__PURE__ */ (0, G.jsx)(Cc, {
			state: e,
			hosts: o.workspaceHeader,
			actions: c
		}),
		/* @__PURE__ */ (0, G.jsx)(xs, { actions: u }),
		/* @__PURE__ */ (0, G.jsx)(Ss, {
			choice: e?.choice ?? null,
			repo: e?.header?.repo,
			host: o.chooser,
			actions: u
		}),
		/* @__PURE__ */ (0, G.jsx)(mo, { host: o.capsule }),
		/* @__PURE__ */ (0, G.jsx)(Dn, {
			table: a,
			host: o.help
		}),
		/* @__PURE__ */ (0, G.jsx)(qo, {})
	] }) : null;
}
function Dc({ afterCommit: e, messages: t, hosts: n, shortcuts: r, board: i, workspace: a, dock: o, point: s }) {
	let c = document.createElement("div");
	c.hidden = !0, document.body.append(c);
	let u = (0, ra.createRoot)(c), d = null, f = null, p = null, m = null, h = 0, g = () => u.render(/* @__PURE__ */ (0, G.jsx)(l.Provider, {
		value: t,
		children: /* @__PURE__ */ (0, G.jsx)(Ec, {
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
	return (0, mn.flushSync)(g), M("/app.json").then((e) => e.json()).then((e) => {
		m = e, g();
	}).catch(() => {
		m = {}, g();
	}), {
		apply(e, t = !1) {
			d = e, t && f || (f = e), h++, (0, mn.flushSync)(g);
		},
		connection(e) {
			p = e, (0, mn.flushSync)(g);
		},
		dispose() {
			u.unmount(), c.remove();
		}
	};
}
// src/main.tsx
var Oc = bn(), kc = bi(yi()), Ac = (e) => {
	Fi(e), Oc?.update(e);
}, jc = () => {
	let { cursor: e } = d();
	e != null && Ti(e);
}, Mc = {
	exit: Ei,
	zoomIn: kc.zoomIn,
	zoomOut: kc.zoomOut,
	zoomFit: kc.zoomFit,
	zoomMenuPick: kc.zoomMenuPick,
	toggleZoomMenu: kc.toggleZoomMenu,
	pickSystemUi: Di
}, Nc = {
	choose: Kr,
	cancel: qr,
	follow: Qr,
	pick: Vr,
	peek: Hr,
	jump: Ur,
	close: X
};
Gr();
var Pc = {
	screen: () => R.st ? We() ? "gallery" : R.st.screen : "offline",
	tabCount: ln,
	moveCursor: g,
	openCursor: jc,
	exitFocus: Ei,
	openGallery: W,
	stepTab: sn,
	jumpTab: cn,
	openQuickOpen: Nt,
	helpOpen: Tn,
	toggleHelp: En,
	zoomIn: Mc.zoomIn,
	zoomOut: Mc.zoomOut,
	zoomFit: Mc.zoomFit
}, Fc = $i(D, Pc);
na(Fc, Pc, {
	chooserOpen: () => !!document.getElementById("chooser")?.classList.contains("on"),
	cancelChoice: qr,
	closeZoomMenu: kc.closeZoomMenu,
	closeDeviceMenu: kc.closeDeviceMenu,
	closeDirPop: vn,
	closeRailDrawer: an,
	closeCard: Wr,
	closeSheet: Je,
	sheetOpen: Xe,
	openSheetFile: () => {
		Ve().sheet?.closing || document.querySelector(".gsheet-go")?.click();
	}
});
var Ic = Dc({
	afterCommit: Ac,
	messages: {
		phrase: D,
		daemonText: E
	},
	hosts: Tc(),
	shortcuts: Fc,
	board: {
		open: Ti,
		point: $r
	},
	workspace: Mc,
	dock: kc.dock,
	point: Nc
});
Qi({
	workspace: kc,
	render: Ic.apply,
	onConnection: Ic.connection,
	onPreviewFiles: () => {
		Ft(), Ze(), Pr();
	},
	onGalleryShots: Qe,
	onStreamOpen: Ze,
	prepared: Oc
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
