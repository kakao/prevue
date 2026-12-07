import { i as e, n as t, r as n, t as r } from "./react.js";
import { createScene as i, handoffMs as a, i as o, n as s, r as c, t as l } from "./preparation-scene.js";
import { applyReveal as u, boardMarks as d, cancelReveal as f, cardAt as p, cardStage as m, clearTrees as h, moveCursor as g, onRelayout as _, returnCard as v, reveal as y, ringCard as b, setCursor as x, stuckHead as S, subscribeBoard as C, syncBoard as w, trees as T } from "./board.js";
import { daemonText as E, phrase as D } from "./strings.js";
import { connect as O, fetchGalleryCard as k, fetchPreviewFiles as A, fetchProjectFiles as j, get as M, post as N, reportStreamWidth as P, viewerStream as ee } from "./api.js";
import { capsuleContent as F, dismissOnce as te, flash as I, hideOnce as L, renderError as ne, setStatus as re, setSummary as ie, showOnce as ae, subscribeCapsule as oe } from "./capsule.js";
import { lastInputWasKey as se } from "./input.js";
import { MORPH_LEAD as ce, frameMorph as le, freeze as ue, hold as de, motionMs as R, motionToken as fe, radiiOf as pe, reduced as me, swapImage as he, transition as ge, transitioning as _e } from "./motion.js";
import { createStore as ve, store as z } from "./store.js";
import { DP_MAX as ye, DP_MIN as be, createResizeScene as xe, itemName as Se, silhouette as Ce, slAt as we, stepOf as B } from "./resize-scene.js";
import { DEVICES as Te, DEVICE_MENU as Ee } from "./devices.js";
// src/match.ts
var V = e(), H = -1e9, De = /[/._\-\s]/, Oe = (e) => e !== e.toLowerCase();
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
	let o = Array.from({ length: n }, () => new Float64Array(r).fill(H)), s = Array.from({ length: n }, () => new Int32Array(r).fill(-1));
	for (let e = 0; e < r; e++) a[e] === i[0] && (o[0][e] = 1 + (ke(t, e) ? 8 : 0) + (e === 0 ? 4 : 0) - e * .02);
	for (let e = 1; e < n; e++) {
		let n = H, c = -1;
		for (let l = e; l < r; l++) {
			if (l >= 2 && o[e - 1][l - 2] > n && (n = o[e - 1][l - 2], c = l - 2), a[l] !== i[e]) continue;
			let r = ke(t, l) ? 8 : 0, u = o[e - 1][l - 1] > H ? o[e - 1][l - 1] + 1 + 5 + r : H, d = n > H ? n + 1 + r - 3 : H;
			u >= d && u > H ? (o[e][l] = u, s[e][l] = l - 1) : d > H && (o[e][l] = d, s[e][l] = c);
		}
	}
	let c = H, l = -1;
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
var U = (e) => {
	let t = (e?.tabs || []).find((e) => e.active);
	return t ? t.key : e?.board?.file ?? null;
};
function Fe(e, t) {
	if (!e || t == null) return null;
	for (let n of e.groups) for (let e of n.cards) if (e.index === t) return e;
	return null;
}
// src/gallery/layer.ts
var Ie = {
	open: !1,
	openedOver: null,
	files: null,
	ready: !1,
	sheet: null
}, Le = /* @__PURE__ */ new Set();
function W(e) {
	if (!Object.keys(e).every((t) => Ie[t] === e[t])) {
		Ie = {
			...Ie,
			...e
		};
		for (let e of Le) e();
	}
}
var Re = (e) => (Le.add(e), () => {
	Le.delete(e);
}), ze = () => Ie, Be = () => (0, V.useSyncExternalStore)(Re, ze), Ve = () => Ie, He = !1, Ue = 0, We = () => He;
function G(e) {
	He = e;
}
function Ge() {
	W({
		open: !0,
		openedOver: U(z.st)
	});
}
function Ke() {
	W({
		open: !1,
		sheet: null
	});
}
function qe(e, t) {
	W({ sheet: {
		path: e,
		closing: !1,
		byKey: t
	} });
}
function Je() {
	let e = Ie.sheet;
	return !e || !He ? !1 : (e.closing || W({ sheet: {
		...e,
		closing: !0
	} }), !0);
}
function Ye() {
	let e = Ie.sheet;
	e?.closing && He && W({ sheet: {
		...e,
		closing: !1
	} });
}
function Xe() {
	W({ sheet: null });
}
var Ze = () => He && !!Ie.sheet;
async function Qe() {
	let e = ++Ue, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Ue && W(t);
}
function $e() {
	He && Qe();
}
addEventListener("visibilitychange", () => {
	He && document.visibilityState === "visible" && Qe();
});
function et(e, t) {
	let n = Be();
	return t === "lost" || !e?.header.repo ? !1 : e.screen === "empty" || n.open && e.screen !== "focus" && U(e) === n.openedOver;
}
// src/components/FileIcon.tsx
var K = t(), tt = {
	file: /* @__PURE__ */ (0, K.jsx)("path", { d: "M4 2h5.5L12 4.5V14H4z" }),
	kmp: /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("path", { d: "M7 13H2.5V1.5h5L10 4V7" }), /* @__PURE__ */ (0, K.jsx)("path", {
		className: "mk-kmp",
		fill: "currentColor",
		stroke: "none",
		transform: "translate(7.2 7.2) scale(.18333)",
		d: "M0 22.5629V0.0835311L22.4794 22.5629H0ZM0 25.4372V48H0.0572568L22.6201 25.4372H0ZM25.9906 22.0094L48 0H3.98128L25.9906 22.0094ZM26.0193 26.1028L4.1221 48H47.9164L26.0193 26.1028Z"
	})] })
};
function nt({ shared: e }) {
	return /* @__PURE__ */ (0, K.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.4",
		strokeLinejoin: "round",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: tt[e ? "kmp" : "file"]
	});
}
function rt() {
	return /* @__PURE__ */ (0, K.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z" })
	});
}
function it() {
	return /* @__PURE__ */ (0, K.jsxs)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, K.jsx)("circle", {
			cx: "7",
			cy: "7",
			r: "4.25"
		}), /* @__PURE__ */ (0, K.jsx)("path", { d: "m10.25 10.25 3.25 3.25" })]
	});
}
// src/components/QuickOpen.tsx
var at = 8, ot = 5, st = [], ct = (e) => e.map((e) => ({
	...e,
	name: e.rel.split("/").pop()
}));
function lt(e) {
	if (!e || !e.fns.size) return null;
	let t = null;
	for (let [n, r] of e.fns) (!t || r.size > t[1].size) && (t = [n, r]);
	return {
		fn: t[0],
		idx: t[1],
		more: e.fns.size - 1
	};
}
function ut(e, t, n) {
	let r = t.trim().split(/\s+/).filter(Boolean);
	if (!e) return {
		sections: [],
		more: 0,
		empty: !r.length,
		loading: !0
	};
	if (!r.length) {
		let t = new Map(e.map((e) => [e.path, e])), r = e.slice(0, ot), i = new Set(r.map((e) => e.path)), a = n.map((e) => t.get(e)).filter((e) => !!e && !i.has(e.path)), o = at - r.length, s = a.length < o ? e.slice(ot).filter((e) => !a.includes(e)).slice(0, o - a.length) : [], c = [{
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
	let a = i.slice(0, at).map((e) => ({
		...e,
		fn: lt(e.m)
	}));
	return {
		sections: a.length ? [{ rows: a }] : [],
		more: Math.max(0, i.length - at),
		empty: !1,
		loading: !1
	};
}
function dt({ text: e, idx: t }) {
	if (!t?.size) return e;
	let n = [];
	return [...e].forEach((e, r) => {
		let i = t.has(r), a = n[n.length - 1];
		a && a[1] === i ? a[0] += e : n.push([e, i]);
	}), n.map(([e, t], n) => t ? /* @__PURE__ */ (0, K.jsx)("b", { children: e }, n) : e);
}
var ft = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.4",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M3 8h10M9 4l4 4-4 4" })
}), pt = -1, mt = -1, ht = !1;
addEventListener("mousemove", (e) => {
	ht = e.screenX !== pt || e.screenY !== mt, pt = e.screenX, mt = e.screenY;
}, !0);
var gt = (0, V.memo)(function({ files: e, ready: t, query: n, sel: r, recent: i = st, fieldRef: a, onQuery: o, onSelect: l, onPick: u, onEscape: d, onLeave: f }) {
	let { phrase: p } = s(), m = (0, V.useRef)(null), h = (0, V.useRef)(null), [g, _] = (0, V.useState)(null), v = (0, V.useRef)({
		fieldRef: a,
		onQuery: o
	});
	v.current = {
		fieldRef: a,
		onQuery: o
	};
	let y = (0, V.useCallback)((e) => {
		_(e), v.current.fieldRef?.(e);
	}, []), b = (0, V.useMemo)(() => e && ct(e), [e]), { sections: x, more: S, empty: C, loading: w } = (0, V.useMemo)(() => ut(b, n, i), [
		b,
		n,
		i
	]), T = (0, V.useMemo)(() => x.flatMap((e) => e.rows), [x]), E = Math.min(r, T.length - 1);
	(0, V.useLayoutEffect)(() => {
		r > E && l(E);
	}, [r, E]), (0, V.useLayoutEffect)(() => {
		if (!g) return;
		let e = () => v.current.onQuery(g.value, g.value.trim() ? 0 : -1);
		return g.addEventListener("input", e), () => g.removeEventListener("input", e);
	}, [g]), (0, V.useLayoutEffect)(() => {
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
	}, O = (e, t) => /* @__PURE__ */ (0, K.jsxs)("div", {
		className: t === E ? "qo-row sel" : "qo-row",
		role: "option",
		"aria-selected": t === E,
		"data-i": t,
		"data-tip": e.f.rel,
		onMouseDown: (e) => e.preventDefault(),
		onMouseMove: () => {
			ht && E !== t && l(t);
		},
		onClick: () => u?.(e),
		children: [
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "qo-arrow",
				children: ft
			}),
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "qo-name",
				children: /* @__PURE__ */ (0, K.jsx)(dt, {
					text: e.f.name,
					idx: e.m?.name
				})
			}),
			e.fn && /* @__PURE__ */ (0, K.jsxs)("span", {
				className: "qo-fn",
				children: [
					"› ",
					/* @__PURE__ */ (0, K.jsx)(dt, {
						text: e.fn.fn,
						idx: e.fn.idx
					}),
					e.fn.more ? /* @__PURE__ */ (0, K.jsx)("span", {
						className: "qo-fn-more",
						children: ` +${e.fn.more}`
					}) : null
				]
			}),
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "qo-mod",
				children: Pe(e.f.module)
			})
		]
	}, e.f.path), k = null;
	w || !t && !T.length ? k = /* @__PURE__ */ (0, K.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.loading")
	}) : T.length || (k = C ? /* @__PURE__ */ (0, K.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.none")
	}) : /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "qo-none",
		children: [p("quickopen.noMatch", { q: n.trim() }), /* @__PURE__ */ (0, K.jsx)("div", {
			className: "qo-why",
			children: p("quickopen.noMatch.why")
		})]
	}));
	let A = 0;
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "qo-col",
		ref: m,
		onMouseDown: (e) => {
			e.target !== g && e.preventDefault();
		},
		children: [
			/* @__PURE__ */ (0, K.jsxs)("label", {
				className: "qo-field",
				children: [
					/* @__PURE__ */ (0, K.jsxs)("svg", {
						viewBox: "0 0 16 16",
						fill: "none",
						stroke: "currentColor",
						strokeWidth: "1.6",
						strokeLinecap: "round",
						"aria-hidden": "true",
						children: [/* @__PURE__ */ (0, K.jsx)("circle", {
							cx: "7",
							cy: "7",
							r: "4.5"
						}), /* @__PURE__ */ (0, K.jsx)("path", { d: "m10.5 10.5 3 3" })]
					}),
					/* @__PURE__ */ (0, K.jsx)("input", {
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
					/* @__PURE__ */ (0, K.jsx)("kbd", {
						className: "qo-esc",
						"aria-hidden": "true",
						children: "esc"
					})
				]
			}),
			/* @__PURE__ */ (0, K.jsxs)("div", {
				className: "qo-in",
				id: "qoIn",
				role: "listbox",
				"aria-label": p("quickopen.list"),
				ref: h,
				children: [
					k,
					x.map((e, t) => [e.title ? /* @__PURE__ */ (0, K.jsx)("div", {
						className: "qo-h",
						children: p(e.title)
					}, `h${t}`) : null, ...e.rows.map((e) => O(e, A++))]),
					S ? /* @__PURE__ */ (0, K.jsx)("div", {
						className: "qo-foot",
						children: p("quickopen.more", { n: S })
					}) : null
				]
			}),
			/* @__PURE__ */ (0, K.jsx)("div", {
				className: "qo-hint",
				children: /* @__PURE__ */ (0, K.jsxs)("span", {
					className: "qo-keys",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, K.jsx)("span", { children: p("quickopen.keys.move") }),
						/* @__PURE__ */ (0, K.jsx)("span", { children: p("quickopen.keys.open") }),
						/* @__PURE__ */ (0, K.jsx)("span", { children: p("quickopen.keys.close") })
					]
				})
			})
		]
	});
});
function _t({ hosts: e, children: t }) {
	let { place: n } = o(e?.sheet);
	return n(t, (e, t) => /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("div", {
		className: "qo-curtain",
		id: "qoCurtain"
	}), /* @__PURE__ */ (0, K.jsx)("div", {
		className: "qo-sheet",
		id: "qoSheet",
		ref: e,
		children: t
	})] }));
}
var q = {
	open: !1,
	files: null,
	ready: !1,
	query: "",
	sel: -1,
	recent: []
}, vt = /* @__PURE__ */ new Set();
function yt(e, t = !1) {
	if (!Object.keys(e).every((t) => q[t] === e[t]) && (q = {
		...q,
		...e
	}, !t)) for (let e of vt) e();
}
var bt = (e) => (vt.add(e), () => {
	vt.delete(e);
}), xt = () => q, St = null, Ct = null, wt = null, Tt = null, Et = 0, Dt = null, Ot = 0, kt = () => "prevue.recent:" + (z.st?.header.repo || "");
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
	yt({ recent: n }, t);
}
async function Mt() {
	let e = ++Ot, t = await A().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Ot && yt(t);
}
function Nt(e = null) {
	if (St) {
		if (!q.open) {
			let { sheet: t, curtain: n } = St;
			Tt = e && e !== document.body ? e : null, wt?.setAttribute("aria-expanded", "true"), t.hidden = !1, n.hidden = !1, yt({
				open: !0,
				query: "",
				sel: -1,
				recent: At()
			}), Mt();
		}
		Ct?.focus({ preventScroll: !0 }), Ct?.select();
	}
}
function Pt(e = !1) {
	if (Et = 0, !q.open || !St) return;
	let { sheet: t, curtain: n } = St;
	Ct && (Ct.value = "", Ct.blur()), e && Tt?.isConnected && Tt.focus({ preventScroll: !0 }), Tt = null, yt({ open: !1 }), wt?.setAttribute("aria-expanded", "false"), t.hidden = !0, n.hidden = !0;
}
function Ft() {
	q.open && Mt();
}
function It() {
	let e = Et = performance.now();
	setTimeout(() => {
		Et === e && Pt();
	}, 1500);
}
async function Lt(e, { phrase: t, daemonText: n }) {
	let r = e.f, i = z.st, a = e.fn ? e.fn.fn : null;
	if (jt(r.path, !0), r.path === U(i)) {
		Ke(), y(r.path, a), i?.screen === "focus" && i.focus ? (It(), N("/viewer/exit")) : (Pt(), u());
		return;
	}
	y(r.path, a), It();
	let o = await N("/viewer/open", { file: r.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	o.ok || (Et = 0, f(), I(n(o.message) || t("open.cannot")));
}
var Rt = (e) => {
	e ? Ct = e : Ct && !Ct.isConnected && (Ct = null);
}, zt = (e, t) => yt({
	query: e,
	sel: t
}), Bt = (e) => yt({ sel: e }), Vt = () => Pt(!0), Ht = (e) => {
	q.open && St && e && !St.sheet.contains(e) && e !== wt && Pt();
}, Ut = (0, V.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, V.useLayoutEffect)(() => {
		if (!n) return;
		wt = n, n.dataset.tip = t("rail.open.tip"), n.setAttribute("aria-label", t("rail.open.label"));
		let e = (e) => q.open ? Pt(!0) : Nt(e.detail === 0 ? n : null);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), wt = null;
		};
	}, [n, t]), r(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)(it, {}),
		/* @__PURE__ */ (0, K.jsx)("span", {
			className: "rail-open-t",
			children: t("rail.open")
		}),
		/* @__PURE__ */ (0, K.jsx)("kbd", { children: "⌘K" })
	] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("button", {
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
	let i = s(), a = (0, V.useSyncExternalStore)(bt, xt);
	(0, V.useLayoutEffect)(() => {
		St = r;
		let e = (e) => {
			let t = e.target;
			q.open && !r.sheet.contains(t) && !r.curtain.contains(t) && !wt?.contains(t) && Pt();
		}, t = () => Pt(!0);
		return document.addEventListener("pointerdown", e, !0), r.curtain.addEventListener("click", t), () => {
			document.removeEventListener("pointerdown", e, !0), r.curtain.removeEventListener("click", t), St = null;
		};
	}, [r]), (0, V.useLayoutEffect)(() => {
		if (!e) return;
		let t = U(e);
		t && t !== Dt && (Dt = t, jt(t)), Et && e.screen !== "empty" && Pt();
	}, [t]), (0, V.useLayoutEffect)(() => {
		n === "lost" && Pt();
	}, [n]);
	let o = (0, V.useCallback)((e) => Lt(e, i), [i]), c = /* @__PURE__ */ (0, K.jsx)(gt, {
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
	return /* @__PURE__ */ (0, K.jsx)(_t, {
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
var Zt = "prevue.sharedOnce", Qt = (e) => !(!e || e.startsWith("android")), $t = [], en = matchMedia("(max-width: 640px)"), tn = (e) => {}, nn = () => document.body.classList.contains("rail-drawer"), rn = () => nn() ? (tn(!1), !0) : !1, an = [];
function on(e) {
	let t = an.findIndex((e) => e.active), n = an[Math.max(0, Math.min(an.length - 1, t + e))];
	n && (n.active ? Ke() : N("/viewer/tab", { key: n.key }));
}
function sn(e) {
	let t = an[e - 1];
	t && (t.active ? Ke() : N("/viewer/tab", { key: t.key }));
}
var cn = () => an.length, ln = 56;
function un(e, t, n = !1) {
	let r = [...t.querySelectorAll(".rt:not(.leaving)")];
	if (!r.length || e.hidden) return;
	let i = (e, t) => e.querySelector(t), a = Yt(i(r[0], ".rt-name")), o = Yt(i(r[0], ".rt-mod")), s = parseFloat(getComputedStyle(r[0]).columnGap) || 0, c = (t) => t.dataset.name + "|" + i(t, ".rt-mod").textContent + "|" + e.clientWidth, l = r.filter((e) => n || e.dataset.fitted !== c(e));
	if (!l.length) return;
	for (let e of l) i(e, ".rt-mod").style.maxWidth = "0px";
	let u = l.map((e) => i(e, ".rt-name").clientWidth + (i(e, ".rt-mod").textContent ? s : 0));
	l.forEach((e, t) => {
		let n = i(e, ".rt-name"), r = i(e, ".rt-mod"), l = u[t], d = l;
		if (r.textContent) {
			let t = Math.min(Math.ceil(Jt(r.textContent, o)), Math.max(l - s - Math.ceil(Jt(e.dataset.name, a)), ln));
			r.style.maxWidth = t + "px", d = l - s - t;
		} else r.style.maxWidth = "";
		n.textContent = Xt(e.dataset.name, d, a), e.dataset.fitted = c(e);
	});
}
function dn({ tab: e, leaving: t, enter: n, onGone: r, observe: i, onPress: a }) {
	let { phrase: o } = s(), l = (0, V.useRef)(null), [u, d] = (0, V.useState)(n);
	(0, V.useLayoutEffect)(() => {
		let e = l.current;
		c(e), i(e, !0);
		let t = 0;
		return u && (t = requestAnimationFrame(() => {
			t = requestAnimationFrame(() => d(!1));
		})), () => {
			cancelAnimationFrame(t), i(e, !1);
		};
	}, []), (0, V.useLayoutEffect)(() => {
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
		let a = setTimeout(i, R("--duration-medium1") + 200);
		return () => {
			n.removeEventListener("transitionend", i), clearTimeout(a);
		};
	}, [t]);
	let f = Qt(e.sourceSet), p = () => N("/viewer/close", { key: e.key });
	return /* @__PURE__ */ (0, K.jsxs)("div", {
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
			e.active ? (rn(), Ke()) : N("/viewer/tab", { key: e.key });
		},
		onAuxClick: (e) => {
			e.button === 1 && (e.preventDefault(), p());
		},
		children: [
			/* @__PURE__ */ (0, K.jsx)(nt, { shared: f }),
			/* @__PURE__ */ (0, K.jsx)("span", { className: "rt-name" }),
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "rt-mod",
				children: ((e.dim || "") + (e.module ? " · " + e.module : "")).replace(/^\s*·\s*/, "")
			}),
			/* @__PURE__ */ (0, K.jsx)("button", {
				type: "button",
				className: "rt-x",
				tabIndex: -1,
				"aria-label": o("tabs.close"),
				onClick: (e) => {
					e.stopPropagation(), p();
				},
				children: /* @__PURE__ */ (0, K.jsx)("svg", {
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.6",
					strokeLinecap: "round",
					children: /* @__PURE__ */ (0, K.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
				})
			})
		]
	});
}
function fn({ tabs: e, screen: t, gallery: n = !1, hosts: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(r?.list), [l, u] = (0, V.useState)(null), [d, f] = (0, V.useState)(null), p = r?.rail ?? l, m = r?.empty ?? d, h = (0, V.useRef)(null), g = (0, V.useRef)(null);
	g.current = a;
	let _ = e ?? $t, v = t !== "focus", y = (0, V.useRef)(_), [b, x] = (0, V.useState)([]);
	if (y.current !== _) {
		let e = new Set(_.map((e) => e.key)), t = y.current.filter((t) => !e.has(t.key) && !b.some((e) => e.key === t.key));
		(t.length || b.some((t) => e.has(t.key))) && x([...b.filter((t) => !e.has(t.key)), ...t]), y.current = _;
	}
	let S = (e) => x((t) => t.filter((t) => t.key !== e)), C = (0, V.useRef)([]), w = (0, V.useRef)(!1), T = (0, V.useRef)(null), E = w.current && v && !me.matches && !document.hidden, D = (0, V.useRef)({
		y: 0,
		stretch: null,
		sliding: !1
	}), O = (0, V.useRef)(null), k = (e) => {
		let t = h.current, n = D.current;
		if (!t || !a) return;
		let r = O.current?.key, i = A.current ? null : r && a.querySelector(`.rt[data-key="${CSS.escape(r)}"]:not(.leaving)`) || a.querySelector(".rt.active:not(.leaving)");
		if (t.hidden = !i, !i) return;
		let o = i.offsetTop, s = !1;
		for (let e of a.querySelectorAll(".rt.leaving")) e.offsetTop >= i.offsetTop || (o -= e.offsetHeight + (parseFloat(getComputedStyle(a).rowGap) || 0) + (parseFloat(getComputedStyle(e).marginBottom) || 0), s = !0);
		if (se() && !O.current && (e = !1), (e || s) && !me.matches && o !== n.y) {
			let r = n.stretch ? new DOMMatrix(getComputedStyle(t).transform).m42 : n.y;
			n.stretch?.cancel(), n.sliding = !0, (n.stretch = t.animate([{ transform: `translateY(${r}px)` }, { transform: `translateY(${o}px)` }], s && !e ? {
				duration: R("--duration-medium1"),
				easing: fe("--easing-standard")
			} : {
				duration: R("--duration-medium1"),
				easing: fe("--easing-spring")
			})).finished.then(() => {
				n.stretch = null, n.sliding = !1;
			}, () => {});
		} else n.stretch && !e && !s && (n.stretch.cancel(), n.stretch = null, n.sliding = !1);
		n.y = o, t.style.transform = `translateY(${o}px)`;
	}, A = (0, V.useRef)(n);
	A.current = n;
	let j = (0, V.useRef)(k);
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
	(0, V.useEffect)(() => () => M(!1), []);
	let [P] = (0, V.useState)(() => new ResizeObserver(() => {
		g.current?.querySelector(".rt.leaving") || j.current(D.current.sliding);
	})), ee = (e, t) => {
		e && (t ? P.observe(e) : P.unobserve(e));
	};
	(0, V.useEffect)(() => () => P.disconnect(), [P]), (0, V.useEffect)(() => {
		if (!p || !a || !document.fonts) return;
		let e = () => un(p, a, !0);
		return document.fonts.ready.then(e), document.fonts.addEventListener("loadingdone", e), () => document.fonts.removeEventListener("loadingdone", e);
	}, [p, a]), (0, V.useEffect)(() => {
		if (!r) return;
		let { toggle: e, scrim: t, open: n, all: i } = r;
		tn = (t) => {
			document.body.classList.toggle("rail-drawer", t), e.setAttribute("aria-expanded", String(t));
		};
		let a = () => tn(!nn()), o = () => tn(!1);
		return e.addEventListener("click", a), t.addEventListener("click", o), n.addEventListener("click", o), i.addEventListener("click", o), en.addEventListener("change", o), () => {
			e.removeEventListener("click", a), t.removeEventListener("click", o), n.removeEventListener("click", o), i.removeEventListener("click", o), en.removeEventListener("change", o);
		};
	}, [r]), (0, V.useLayoutEffect)(() => {
		if (!e || !p || !a) return;
		p.hidden = !v, v || rn(), r && document.body.classList.toggle("rail-on", v), m && (m.hidden = e.length > 0), un(p, a), an = e;
		let t = e.find((e) => e.active);
		t && Qt(t.sourceSet) ? ae(Zt, () => i("capsule.sharedOnce", { sourceSet: t.sourceSet })) : L(Zt);
		let n = t?.key ?? null, o = w.current && v && n !== T.current && T.current !== null;
		o && rn();
		let s = O.current, c = !!s && (s.key === n || o || !e.some((e) => e.key === s.key));
		c && M(!1), T.current = n, w.current = v, k(o || c);
	}, [
		e,
		t,
		n,
		p,
		a,
		m
	]), (0, V.useLayoutEffect)(() => {
		j.current(D.current.sliding);
	}, [b.length]);
	let F = _.map((e) => ({
		tab: e,
		leaving: !1
	}));
	for (let e of b) {
		let t = C.current.slice(0, Math.max(0, C.current.indexOf(e.key))).reverse().find((e) => F.some((t) => t.tab.key === e));
		F.splice(t ? F.findIndex((e) => e.tab.key === t) + 1 : 0, 0, {
			tab: e,
			leaving: !0
		});
	}
	let te = F.map((e) => e.tab.key);
	(0, V.useLayoutEffect)(() => {
		C.current = te;
	});
	let I = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("div", {
		className: "rail-glider instant",
		id: "railGlider",
		ref: h,
		hidden: !0
	}), F.map(({ tab: e, leaving: t }) => /* @__PURE__ */ (0, K.jsx)(dn, {
		tab: e,
		leaving: t,
		enter: E,
		onGone: S,
		observe: ee,
		onPress: N
	}, e.key))] });
	return r ? /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [c(I, () => null), /* @__PURE__ */ (0, K.jsx)(Ut, { host: r.open })] }) : /* @__PURE__ */ (0, K.jsxs)("nav", {
		className: "rail",
		id: "rail",
		ref: u,
		"aria-label": i("rail.title"),
		children: [
			/* @__PURE__ */ (0, K.jsx)(Ut, {}),
			/* @__PURE__ */ (0, K.jsx)("h4", {
				className: "rail-h",
				children: i("rail.title")
			}),
			c(I, (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
				className: "rail-list",
				id: "railList",
				ref: e,
				role: "tablist",
				"aria-orientation": "vertical",
				children: t
			})),
			/* @__PURE__ */ (0, K.jsx)("p", {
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
var pn = n(), mn = 8, hn = (e) => [...e].reduce((e, t) => e * 31 + t.codePointAt(0) >>> 0, 7) % mn + 1, gn = () => !1, _n = () => gn();
function vn({ header: e, tabs: t, app: n, iconUrl: r = "/app-icon.png", host: i, brand: a }) {
	let { phrase: c } = s(), { element: l, place: u } = o(i), [d, f] = (0, V.useState)(!1), [p, m] = (0, V.useState)({
		open: !1,
		left: 0,
		top: 0
	}), h = (0, V.useRef)({
		open: !1,
		byKey: !1
	}), g = (0, V.useRef)(null), _ = (0, V.useRef)(null), v = (0, V.useRef)(null), y = e ? n?.name || e.repoLeaf : "";
	(0, V.useLayoutEffect)(() => {
		a && n?.prevue && (a.dataset.tip = `Prevue ${n.prevue}`);
	}, [a, n]), (0, V.useLayoutEffect)(() => {
		v.current?.style.setProperty("background", e ? `var(--avatar-${hn(y)})` : "");
	}, [e, y]), (0, V.useLayoutEffect)(() => {
		if (!e || !i) return;
		let n = t.find((e) => e.active);
		document.title = n ? `${n.name} — ${y}` : y;
	}, [
		e,
		i,
		t,
		y
	]), (0, V.useEffect)(() => {
		gn = () => {
			if (!h.current.open) return !1;
			h.current.open = !1;
			let e = document.activeElement;
			return e && _.current?.contains(e) && (h.current.byKey ? g.current?.focus({ preventScroll: !0 }) : e.blur()), m((e) => ({
				...e,
				open: !1
			})), !0;
		};
		let e = (e) => {
			!_.current?.contains(e.target) && e.target !== g.current && gn();
		};
		return addEventListener("pointerdown", e), () => {
			removeEventListener("pointerdown", e), gn = () => !1;
		};
	}, []), (0, V.useEffect)(() => {
		p.open && h.current.byKey && _.current?.querySelector("button:not([hidden])")?.focus({ preventScroll: !0 });
	}, [p.open]);
	let b = (e, t) => {
		navigator.clipboard.writeText(e).then(() => I(c("header.copied", {
			what: t,
			text: e
		})), () => I(e));
	}, x = (e) => {
		if (gn()) return;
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
		e.sourceSet && /* @__PURE__ */ (0, K.jsx)("span", {
			"data-tip": c("header.sourceSet", { variant: e.variant }),
			children: e.sourceSet
		}, "ss"),
		e.variant
	].filter(Boolean).flatMap((e, t) => [t ? " · " : "", /* @__PURE__ */ (0, K.jsx)(V.Fragment, { children: e }, t)]) : [], C = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)("span", {
			className: "app-tile",
			id: "appTile",
			ref: v,
			"aria-hidden": "true",
			hidden: d,
			children: [...y][0] || ""
		}),
		/* @__PURE__ */ (0, K.jsx)("img", {
			className: "app-icon",
			id: "appIcon",
			alt: "",
			hidden: !d,
			src: n?.icon ? r : void 0,
			onLoad: () => f(!0)
		}),
		/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "app-t",
			children: [/* @__PURE__ */ (0, K.jsx)("div", {
				className: "app-name",
				id: "appName",
				children: y
			}), /* @__PURE__ */ (0, K.jsxs)("div", {
				className: "proj",
				id: "proj",
				children: [
					/* @__PURE__ */ (0, K.jsx)("button", {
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
					/* @__PURE__ */ (0, K.jsxs)("button", {
						className: "pj pj-br",
						id: "pjBr",
						type: "button",
						"data-tip": c("brand.copyBranch"),
						hidden: !e?.branch,
						onClick: () => b(e?.branch || "", c("header.copy.branch")),
						children: [/* @__PURE__ */ (0, K.jsxs)("svg", {
							viewBox: "0 0 16 16",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.5",
							strokeLinecap: "round",
							"aria-hidden": "true",
							children: [
								/* @__PURE__ */ (0, K.jsx)("circle", {
									cx: "5",
									cy: "3.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, K.jsx)("circle", {
									cx: "5",
									cy: "12.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, K.jsx)("circle", {
									cx: "11",
									cy: "5.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, K.jsx)("path", { d: "M5 5v6M11 7c0 2.5-6 2-6 4" })
							]
						}), /* @__PURE__ */ (0, K.jsx)("span", {
							id: "pjBrName",
							children: e?.branch || ""
						})]
					}),
					/* @__PURE__ */ (0, K.jsx)("span", {
						className: "pj-rest",
						id: "pjRest",
						children: S
					})
				]
			})]
		})
	] }), w = /* @__PURE__ */ (0, K.jsx)(K.Fragment, { children: /* @__PURE__ */ (0, K.jsxs)("div", {
		className: `pop dir-pop${p.open ? " on" : ""}`,
		id: "dirPop",
		ref: _,
		role: "dialog",
		"aria-label": c("header.dir"),
		style: {
			left: `${p.left}px`,
			top: `${p.top}px`
		},
		children: [/* @__PURE__ */ (0, K.jsx)("div", {
			className: "dir-path",
			id: "dirPath",
			children: (e?.repo || "").split(/(?<=\/)/).flatMap((e, t) => [e, /* @__PURE__ */ (0, K.jsx)("wbr", {}, t)])
		}), /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "dir-act",
			children: [/* @__PURE__ */ (0, K.jsx)("button", {
				type: "button",
				id: "dirCopy",
				onClick: () => {
					b(e?.repo || "", c("header.copy.path")), gn();
				},
				children: c("header.dir.copy")
			}), /* @__PURE__ */ (0, K.jsx)("button", {
				type: "button",
				id: "dirReveal",
				hidden: n ? !n.reveal : !1,
				onClick: () => {
					N("/viewer/reveal"), gn();
				},
				children: c("header.dir.reveal")
			})]
		})]
	}) });
	return /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [u(C, (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
		className: "app",
		id: "app",
		ref: e,
		children: t
	})), typeof document < "u" && (0, pn.createPortal)(w, document.body)] });
}
// src/preparation/PreparationScreen.ts
function yn() {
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
		o = !1, p++, g.abort(), f.forEach(clearTimeout), _.forEach((e) => e()), _.clear(), n.destroy(), x(!1), document.documentElement.classList.remove("preparation-cover"), document.removeEventListener("keydown", w, !0), document.removeEventListener("pointerdown", T, !0), document.removeEventListener("wheel", T, !0);
		let e = new URL(location.href);
		[
			"prepare",
			"started",
			"id",
			"file",
			"phase",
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
		let t = R("--duration-extra-long2"), r = R("--motion-stagger"), i = getComputedStyle(document.documentElement).getPropertyValue("--motion-enter-shift").trim() || "0px";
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
	function O(e) {
		o && !s && (m = !0, h = l?.board?.gen ?? 0, p++, c = null, n.fail(e));
	}
	async function k() {
		if (o && !s && /^http:\/\/127\.0\.0\.1:\d+\/preparation\/[a-f0-9]{32}$/.test(t.preparationStatus || "")) {
			try {
				let e = await (await fetch(t.preparationStatus, { signal: g.signal })).json();
				if (e.id !== t.id) return;
				if (e.phase === "failure") {
					O(e.errorKey ? D(e.errorKey) : e.error);
					return;
				}
				if (e.finished) return;
			} catch {
				if (!o || s) return;
			}
			b(k, 300);
		}
	}
	function A(e, t) {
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
	async function j(e, r) {
		if (await v(), await v(), !o || r !== p) return;
		let i = A(e, !0);
		if (!i) {
			O(D("prep.image.missing"));
			return;
		}
		let c = new Image();
		c.src = i.card.imageUrl;
		try {
			await c.decode();
		} catch {
			o && r === p && O(D("prep.image.unreadable"));
			return;
		}
		if (!o || r !== p || y(l) !== y(e)) return;
		u = i, n.image.src = c.src, n.image.dataset.index = String(i.card.index), n.image.alt = i.card.title, n.fit(i.card.widthDp && i.card.heightDp ? {
			width: i.card.widthDp,
			height: i.card.heightDp,
			unit: "dp"
		} : {
			width: c.naturalWidth,
			height: c.naturalHeight,
			unit: "px"
		});
		let d = Date.now() - Number(t.started) < 1500;
		n.host.dataset.tempo = d ? "fast" : "normal", n.reveal(d), s = !0, x(!1), b(() => {
			o && (n.host.dataset.boardArrival = "presenting", b(() => C(), d ? 800 : 2500));
		}, n.reduced.matches ? 0 : a(d));
	}
	return x(!0), document.documentElement.classList.add("preparation-cover"), document.addEventListener("keydown", w, !0), document.addEventListener("pointerdown", T, !0), document.addEventListener("wheel", T, {
		capture: !0,
		passive: !0
	}), k(), {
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
				O(E(e.error));
				return;
			}
			if (!t.file && e.header.repo && e.screen === "empty" || e.screen === "focus" && e.focus?.imageUrl && !e.busy) {
				S();
				return;
			}
			if (!e.board) return;
			n.setPhase("render");
			let i = A(e, !1);
			i?.card.widthDp && i.card.heightDp && !s && n.fit({
				width: i.card.widthDp,
				height: i.card.heightDp,
				unit: "dp"
			});
			let a = e.board.groups.flatMap((e) => e.cards);
			if (e.busy || !a.length || a.some((e) => !e.rendered || e.stale)) return;
			let u = a.find((e) => e.ok === !1);
			if (u) {
				O(E(u.failure) || D("prep.render.failed"));
				return;
			}
			if (r === c) return;
			c = r;
			let d = ++p;
			j(e, d).catch((e) => {
				o && d === p && O(e.message);
			});
		},
		fail: O
	};
}
// src/components/ShortcutHelp.tsx
var bn = !1, xn = null, Sn = null, Cn = null, wn = () => bn;
function Tn(e = !bn, t = !1) {
	if (!Sn) return;
	let { scrim: n, sheet: r } = Sn;
	if (e && !bn && (xn = t && document.activeElement !== document.body ? document.activeElement : null), bn = e, e) n.open || n.showModal(), requestAnimationFrame(() => {
		bn && (n.classList.add("on"), r.focus({ preventScroll: !0 }));
	});
	else {
		n.classList.remove("on");
		let e = xn;
		n.contains(document.activeElement) && document.activeElement.blur(), e && e.isConnected && e.focus({ preventScroll: !0 }), xn = null, setTimeout(() => {
			if (bn || !n.open) return;
			let t = document.activeElement;
			n.close(), !e && document.activeElement !== t && document.activeElement instanceof HTMLElement && document.activeElement.blur();
		}, R("--duration-medium2"));
	}
	Cn?.setAttribute("aria-expanded", String(e));
}
var En = (0, V.memo)(function({ table: e, logo: t = "prevue.svg", host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = (0, V.useRef)(null);
	return (0, V.useLayoutEffect)(() => {
		if (!(i instanceof HTMLDialogElement) || !c.current) return;
		i.setAttribute("aria-labelledby", "helpTitle"), Sn = {
			scrim: i,
			sheet: c.current
		};
		let e = (e) => {
			e.target === i && Tn(!1);
		}, t = (e) => {
			e.preventDefault(), Tn(!1);
		};
		return i.addEventListener("click", e), i.addEventListener("cancel", t), () => {
			i.removeEventListener("click", e), i.removeEventListener("cancel", t), Sn = null;
		};
	}, [i]), a(/* @__PURE__ */ (0, K.jsxs)("div", {
		className: "sheet",
		ref: c,
		tabIndex: -1,
		children: [
			/* @__PURE__ */ (0, K.jsxs)("div", {
				className: "sheet-brand",
				children: [/* @__PURE__ */ (0, K.jsx)("img", {
					src: t,
					alt: ""
				}), "Prevue"]
			}),
			/* @__PURE__ */ (0, K.jsx)("h2", {
				id: "helpTitle",
				children: r("help.title")
			}),
			/* @__PURE__ */ (0, K.jsx)("div", {
				className: "sheet-body",
				children: e.map((e) => [/* @__PURE__ */ (0, K.jsx)("h3", { children: e.group }, `h${e.group}`), /* @__PURE__ */ (0, K.jsx)("dl", { children: e.rows.map((e, t) => [/* @__PURE__ */ (0, K.jsx)("dt", { children: e.cap.map((t, n) => [n && e.combo ? /* @__PURE__ */ (0, K.jsx)("span", {
					className: "plus",
					children: "+"
				}, `p${n}`) : null, /* @__PURE__ */ (0, K.jsx)("kbd", { children: t }, `k${n}`)]) }, `t${t}`), /* @__PURE__ */ (0, K.jsx)("dd", { children: e.label }, `d${t}`)]) }, `l${e.group}`)])
			})
		]
	}), (e, t) => /* @__PURE__ */ (0, K.jsx)("dialog", {
		className: "scrim",
		id: "help",
		ref: e,
		children: t
	}));
}), Dn = (0, V.memo)(function({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e);
	return (0, V.useLayoutEffect)(() => {
		if (!n) return;
		Cn = n, n.dataset.tip = t("header.help.tip"), n.setAttribute("aria-label", t("header.help"));
		let e = (e) => Tn(!bn, e.detail === 0);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), Cn = null;
		};
	}, [n, t]), r("?", (e, t) => /* @__PURE__ */ (0, K.jsx)("button", {
		className: "icon-btn",
		id: "helpBtn",
		ref: e,
		type: "button",
		"aria-haspopup": "dialog",
		"aria-expanded": "false",
		children: t
	}));
}), On = (e) => (e.tabs || []).find((e) => e.active)?.key ?? null;
function kn(e, t) {
	if (!e) return { kind: "draw" };
	let n = On(e), r = On(t);
	if (n && r && n !== r) {
		let t = e.tabs.findIndex((e) => e.key === r), i = e.tabs.findIndex((e) => e.key === n), a = t < 0 ? e.tabs.length : t;
		return {
			kind: "tab",
			direction: Math.sign(a - i)
		};
	}
	return e.screen === "board" && t.screen === "focus" ? { kind: "morph-in" } : e.screen === "focus" && t.screen === "board" ? { kind: "morph-out" } : e.screen === "focus" && t.screen === "focus" && e.board && t.board && e.board.focus !== t.board.focus ? { kind: "crossfade" } : { kind: "draw" };
}
function An(e, t) {
	let n = kn(e, t);
	return {
		transition: n,
		clearPick: e !== null && (e.screen !== t.screen || n.kind === "tab" || n.kind === "crossfade")
	};
}
var jn = (e) => e?.screen === "focus" && e.focus?.interactive ? `${On(e)} ${e.board?.focus ?? ""} ${e.focus.previewId}` : null;
function Mn(e, t) {
	return jn(e) !== jn(t);
}
function Nn(e, t) {
	return !e?.interactive || !t?.interactive || e.previewId !== t.previewId || JSON.stringify(e.size) === JSON.stringify(t.size) ? null : {
		id: t.previewId,
		stream: e.streamUrl,
		image: e.imageUrl
	};
}
function Pn(e, t) {
	return !t || e.error || e.screen !== "focus" || e.focus?.previewId !== t.id ? !1 : e.busy || !e.focus.streamUrl || e.focus.streamUrl === t.stream && e.focus.imageUrl === t.image;
}
function Fn(e, t, n) {
	return n ? e.boot === t ? "ignore" : !e.busy && !(e.board?.groups || []).some((e) => e.cards.some((e) => !e.rendered)) ? "reattach-reload" : "reattach-wait" : t && e.boot !== t ? "reload" : "apply";
}
// src/workspace/wheel-queue.ts
function In(e) {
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
var Ln = Promise.resolve();
async function Rn(e, t, n) {
	let r = await N("/viewer/touch", {
		x: t,
		y: n,
		type: e
	});
	r.ok || I(D("input.touch.failed", { status: r.status }));
}
function zn(e, t, n) {
	Yn.seal(), Ln = Ln.then(() => Rn(e, t, n)).catch(() => {});
}
var J = null, Bn = () => !!J;
function Vn(e, t) {
	Wn(), J = [e, t], zn("press", e, t);
}
function Hn(e, t) {
	J && Math.abs(e - J[0]) + Math.abs(t - J[1]) > 6 && (J = [e, t], Jn(e, t));
}
function Un(e, t) {
	J && (J = null, zn("release", e, t));
}
function Wn() {
	J && Un(...J);
}
function Gn() {
	J = null, Kn = null;
}
var Kn = null, qn = !1;
function Jn(e, t) {
	Kn = [e, t], qn || (qn = !0, Yn.seal(), Ln = Ln.then(() => {
		qn = !1;
		let e = Kn;
		return Kn = null, e ? Rn("drag", e[0], e[1]) : null;
	}).catch(() => {}));
}
var Yn = In((e) => {
	Ln = Ln.then(() => {
		let t = e();
		return t ? N("/viewer/wheel", t) : null;
	}).catch(() => {});
});
function Xn(e, t, n, r) {
	Yn.push(e, t, n, r);
}
// src/workspace/card.ts
var Zn = (e) => ({
	id: String(e.id),
	name: e.name || `${e.fileName}:${e.lineNumber}`
});
function Qn(e, t) {
	let n = new Map(e.map((e) => [e.id, e])), r = (e) => {
		for (let t = e.ups.length - 1; t >= 0; t--) if (n.has(e.ups[t])) return e.ups[t];
		return null;
	}, i = r(t), a = e.filter((e) => r(e) === i).sort((e, t) => e.id - t.id);
	return {
		ups: t.ups.filter((e) => n.has(e)).map((e) => Zn(n.get(e))),
		here: Zn(t),
		before: a.filter((e) => e.id < t.id).map(Zn),
		after: a.filter((e) => e.id > t.id).map(Zn),
		downs: e.filter((e) => r(e) === t.id).sort((e, t) => e.id - t.id).map(Zn)
	};
}
function $n(e, t) {
	let [n, r, i, a] = e.bounds, o = t ?? 1;
	return {
		width: (i - n) * o,
		height: (a - r) * o,
		unit: t ? "dp" : "px",
		padded: !!e.mods?.some((e) => e.name === "padding")
	};
}
function er(e) {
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
function tr(e, t) {
	if (e.origin === "compose" || e.origin === "library") return e.origin;
	if (e.origin !== "project" || !t || !e.name) return null;
	let n = t.modules.get(e.name);
	return n ? { module: n } : null;
}
function nr(e, t, n) {
	return !t || !e ? [] : (t.callers.get(e) || []).filter((e) => e.file !== n.file || e.fn !== n.fn);
}
// src/workspace/view.ts
var rr = ve({
	pct: 100,
	real: !1,
	atFit: !0,
	menu: !1,
	disabled: !1
}), ir = ve({
	on: !1,
	failed: !1
}), ar = ve({
	host: null,
	shot: null,
	card: null
}), or = ve({ on: !1 }), sr = (e, t) => e.every((e, n) => e === t[n]);
function cr(e) {
	if (e.modifiers) return e.modifiers;
	for (let t of e.children || []) if (sr(t.bounds, e.bounds)) {
		let e = cr(t);
		if (e) return e;
	}
	return null;
}
function lr(e) {
	let t = z.projectFiles.size ? (e) => z.projectFiles.has(e.fileName) : () => !0, n = [], r = (e, i, a, o) => {
		for (let s of e) {
			let { children: e, modifiers: c, ...l } = s, [u, d, f, p] = s.bounds, m = i.concat(s.name ? [s.name] : []), h = s.name && t(s) ? a.concat([s.name]) : a, g = o;
			if (f > u && p > d && s.lineNumber > 0) {
				let e = n.length;
				n.push({
					...l,
					id: e,
					ups: o,
					mods: cr(s),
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
var ur = (e, t) => e.area - t.area || t.chain.length - e.chain.length;
function dr(e) {
	return z.projectFiles.size ? e.filter((e) => z.projectFiles.has(e.fileName)) : e;
}
function fr(e, t, n) {
	return e.find((e) => {
		let [r, i, a, o] = e.bounds;
		return t >= r && t < a && n >= i && n < o;
	});
}
var pr = (e) => +(e.dataset.fullW ?? 0) || e.naturalWidth, mr = (e) => +(e.dataset.fullH ?? 0) || e.naturalHeight;
function hr(e, t, n) {
	let r = pr(n), i = mr(n);
	return !r || !i ? 0 : Math.min(e / r, t / i);
}
function gr(e) {
	let t = e.getBoundingClientRect();
	return hr(t.width, t.height, e) || 1;
}
function _r(e, t) {
	let n = t.getBoundingClientRect(), r = gr(t) || 1;
	return [Math.round((e.clientX - n.left) / r), Math.round((e.clientY - n.top) / r)];
}
function vr(e, t, n) {
	let [r, i, a, o] = t.bounds;
	e.style.left = r * n + "px", e.style.top = i * n + "px", e.style.width = (a - r) * n + "px", e.style.height = (o - i) * n + "px";
}
function yr(e, t, n) {
	e.hidden = !1, vr(e, t, n);
}
function br(e, t, n) {
	t ? (vr(e, t, n), e.classList.add("on")) : e.classList.remove("on");
}
function xr(e, t) {
	t.classList.remove("over"), t.classList.contains("peek") || br(e, null, 1);
}
var Sr = /* @__PURE__ */ new WeakMap();
function Cr(e, t, n) {
	let r = Sr.get(e);
	r && r.list === t && r.s === n || (Sr.set(e, {
		list: t,
		s: n
	}), z.projectFiles.size ? e.replaceChildren(...t.map((e) => {
		let t = document.createElement("div");
		return t.className = "ol", vr(t, e, n), t;
	})) : e.replaceChildren());
}
async function wr(e, t, n) {
	let r = ++Tr;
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
		if (r !== Tr) return;
		i.ref ? Dr(i.ref, n, i.file) : i.needChoice || n(E(i.message ?? null) || `${e.fileName}:${e.lineNumber}`);
	} catch (e) {
		if (r === Tr) {
			let t = e.message;
			n(D("point.failed", { why: t })), I(D("point.failed", { why: t }));
		}
	}
}
var Tr = 0, Er = (e) => navigator.clipboard ? navigator.clipboard.writeText(e) : Promise.reject(Error(D("point.noClipboard")));
function Dr(e, t, n) {
	let r = ++Tr, i = () => {
		r === Tr && t(D("point.copied", { ref: e }), e, !0, n);
	}, a = () => {
		Er(e).then(i, () => {
			r === Tr && t(D("point.copyBlocked", { ref: e }), e, !1, n);
		});
	};
	Er(e).then(i, () => {
		r === Tr && t(D("point.copyRetry", { ref: e }), e, !1, n, a);
	});
}
var Or = (e) => {
	e && I(e);
}, kr = Or, Ar = null, jr = null, Mr = 0;
function Nr() {
	Ar = null, jr = null, Mr++;
}
function Pr() {
	if (Ar) return Promise.resolve(Ar);
	let e = Mr;
	return jr ??= A().then((t) => e === Mr ? (jr = null, t.ready ? Ar = er(t) : null) : null, () => (e === Mr && (jr = null), null));
}
var Y = null, Fr = /* @__PURE__ */ new WeakMap();
function Ir(e) {
	let t = Fr.get(e);
	return t || Fr.set(e, t = () => e.isConnected ? e.getBoundingClientRect() : null), t;
}
var Lr = () => Y?.img ?? null;
function Rr(e, t) {
	for (let t of document.querySelectorAll(".box.pick")) t !== e.pick && (t.hidden = !0);
	Y && Y.hover !== e.hover && br(Y.hover, null, 1), yr(e.pick, t, e.scale()), e.pick.style.animation = "none", e.pick.offsetWidth, e.pick.style.animation = "", Y = {
		...e,
		hit: t,
		shot: Ir(e.img)
	};
	let n = zr(t);
	kr = n, wr(t, e.previewId, n);
}
function zr(e) {
	let t = Y, n = z.projectFiles.size ? Qn(t.list, e) : null, r = {
		msg: null,
		ref: `${e.fileName}:${e.lineNumber}`
	}, i = () => ({
		node: e,
		say: r,
		box: $n(e, t.dpPerPx),
		tree: n,
		modifiers: e.mods,
		previews: nr(e.name, Ar, t.seen),
		origin: tr(e, Ar)
	}), a = () => {
		Y?.hit === e && ar.set({
			host: t.host,
			shot: t.shot,
			card: i()
		});
	};
	return a(), Ar || Pr().then((e) => {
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
function Br(e) {
	let t = Y?.list.find((t) => String(t.id) === e.id);
	Y && t && Rr(Y, t);
}
function Vr(e) {
	if (!Y) return;
	let t = e ? Y.list.find((t) => String(t.id) === e.id) ?? null : null;
	br(Y.hover, t, Y.scale()), t && Cr(Y.marks, Y.list, Y.scale()), Y.marks.classList.toggle("peek", !!t);
}
async function Hr(e) {
	X();
	let t = z.st;
	if (y(e.file, e.fn), e.file === U(t)) {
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
	n.ok || (f(), I(E(n.message ?? null) || D("open.cannot")));
}
function X() {
	for (let e of document.querySelectorAll(".box.pick")) e.hidden = !0;
	Y && (br(Y.hover, null, 1), Y.marks.classList.remove("peek")), Y = null, ar.set({
		host: null,
		shot: null,
		card: null
	}), kr = Or, Tr++;
}
function Ur() {
	return Y ? (X(), !0) : !1;
}
function Wr() {
	addEventListener("pointerdown", (e) => {
		if (!Y || e.button !== 0) return;
		let t = e.target;
		t?.closest && t.closest("main") && !t.closest(".point-card, .cstage, #stage") && X();
	}, !0);
}
async function Gr(e) {
	let t = await N("/viewer/choose", { path: e }).then((e) => e.json()).catch(() => ({}));
	t.ref && Dr(t.ref, kr, t.file);
}
function Kr() {
	N("/viewer/cancel");
}
var qr = 8, Jr = 16;
function Yr(e) {
	let t = document.documentElement, n = t.clientWidth, r = t.clientHeight, i = e.offsetWidth, a = e.offsetHeight, o = document.querySelector(".pc-float:not([data-leaving]) .pc-head"), s = o && o.getClientRects().length && getComputedStyle(o).visibility !== "hidden" ? o.getBoundingClientRect() : null, c, l, u = !1;
	s ? (c = s.left, l = s.bottom + qr, l + a > r - Jr && s.top - qr - a >= Jr && (l = s.top - qr - a, u = !0)) : (c = (n - i) / 2, l = document.getElementById("bar").getBoundingClientRect().bottom + Jr), c = Math.max(Jr, Math.min(c, n - i - Jr)), l = Math.max(Jr, Math.min(l, r - a - Jr));
	let d = Math.round(c) + "px", f = Math.round(l) + "px";
	e.style.left !== d && (e.style.left = d), e.style.top !== f && (e.style.top = f), e.classList.toggle("up", u);
}
var Xr = !1;
function Zr(e) {
	if (Yr(e), Xr) return;
	Xr = !0;
	let t = () => {
		e.classList.contains("on") ? (Yr(e), requestAnimationFrame(t)) : Xr = !1;
	};
	requestAnimationFrame(t);
}
function Qr(e, { stage: t, img: n, box: r, pick: i, marks: a }, o) {
	let s = null, c = !1, l = async () => {
		let t = Fe(z.st?.board, e);
		if (!t || !t.ok || !t.treeUrl) return null;
		let n = T.get(t.treeUrl);
		if (n) return s = n, s;
		try {
			s = dr(lr((await M(t.treeUrl).then((e) => e.json())).composeViewInfo || []).sort(ur)), T.set(t.treeUrl, s);
		} catch {
			s = null;
		}
		return s;
	};
	t.addEventListener("mouseenter", () => {
		s = null, c = !0, a.classList.add("over"), l().then((e) => {
			e && c && Cr(a, e, gr(n));
		});
	}, { signal: o }), t.addEventListener("mouseleave", () => {
		c = !1, xr(r, a);
	}, { signal: o }), n.addEventListener("mousemove", (e) => {
		s && br(r, fr(s, ..._r(e, n)) ?? null, gr(n));
	}, { signal: o }), n.addEventListener("load", () => {
		s = null, Y?.img === n && X();
	}, { signal: o }), o.addEventListener("abort", () => {
		Y?.img === n && X();
	}), n.addEventListener("click", async (o) => {
		x(e);
		let c = s || await l();
		if (!c) return;
		let u = fr(c, ..._r(o, n));
		if (!u) {
			Y?.img === n && X();
			return;
		}
		let d = Fe(z.st?.board, e), f = pr(n);
		Rr({
			list: c,
			img: n,
			hover: r,
			pick: i,
			marks: a,
			host: document.getElementById("boardView"),
			scale: () => gr(n),
			previewId: d.previewId,
			dpPerPx: d.widthDp && f ? d.widthDp / f : null,
			seen: {
				file: z.st?.board?.file ?? null,
				fn: t.closest(".card")?.dataset.fn ?? null
			}
		}, u);
	}, { signal: o });
}
// src/workspace/insets.ts
var $r = [
	"statusBars",
	"navigationBars",
	"captionBar",
	"displayCutout",
	"systemOverlays"
], ei = [
	"top",
	"right",
	"bottom",
	"left"
];
function ti(e, t) {
	let n = t === "top" || t === "bottom";
	return e === "displayCutout" ? n ? "left" : "top" : n ? "right" : "bottom";
}
var ni = (e) => !!e && $r.some((t) => ei.some((n) => ti(t, n) === "bottom" && e.values[t][n] > 0));
// src/workspace/resize-request.ts
function ri(e) {
	let { sel: t } = e;
	if (e.kind === "size") return { size: t.startsWith("custom:") ? t.slice(7) : t };
	let [n, r] = t.split(":"), i = e.kind === "device-right" ? "landscape-right" : e.dimensions.w > e.dimensions.h ? "landscape-left" : "portrait";
	return {
		device: n,
		folded: r === "cover",
		orientation: i
	};
}
function ii(e) {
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
function ai(e, t, n) {
	return e ? 1 / e : t && n ? 1 / (t * n) : null;
}
function oi({ z: e }, t) {
	return {
		pct: Math.round((t ? e / t : e) * 100),
		real: !!t,
		atFit: e === 1
	};
}
function si(e, t) {
	let n = t || 1;
	return Math.min(Math.max(8, n * 4), Math.max(Math.min(1, n), e));
}
function ci({ z: e, x: t, y: n }, { stage: r, wrap: i }) {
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
function li(e, t, n) {
	return ci({
		...e,
		z: si(e.z, t)
	}, n);
}
function ui(e, t, n, r, i, a) {
	let o = si(t, i), s = r.x - e.x, c = r.y - e.y, l = (n.x - r.x) / e.z, u = (n.y - r.y) / e.z;
	return ci({
		z: o,
		x: n.x - s - l * o,
		y: n.y - c - u * o
	}, a);
}
function di({ cx: e, w: t, y: n }) {
	return {
		x: e - t / 2,
		y: n
	};
}
function fi(e, t, n) {
	if (!t || e.z === 1) return e;
	let r = di(t), i = di(n);
	return {
		z: e.z,
		x: e.x + (1 - e.z) * (r.x - i.x),
		y: e.y + (1 - e.z) * (r.y - i.y)
	};
}
function pi(e, t) {
	return `translate(${t ? e.x + (1 - e.z) * t.x : e.x}px, ${t ? e.y + (1 - e.z) * t.y : e.y}px) scale(${e.z})`;
}
function mi({ deltaMode: e, deltaX: t, deltaY: n }, [r, i], a, o, s, c) {
	let l = e === 1 ? 16 : e === 2 ? o : 1, u = s * c || 1;
	return {
		x: Math.max(0, Math.min(a.w, r)),
		y: Math.max(0, Math.min(a.h, i)),
		dx: t * l / u,
		dy: n * l / u
	};
}
// src/workspace/resize.ts
var hi = (e) => e ? e.kind === "device" ? `${e.device}:${e.folded ? "cover" : "open"}${e.landscape ? ":rot" : ""}${e.orientation === "landscape-right" ? ":right" : ""}` : e.preset || `custom:${e.widthDp}x${e.heightDp}` : "original";
function gi(e, t, n) {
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
function _i({ root: e, geometry: t, shot: n, stage: r, wrap: i, layout: a, dimensions: o, originalSize: s, getZoom: c, preparation: l, firstFrame: u }) {
	let d = null, f = !1, p = null, m = null, h = null, g = null, _ = null, v = 0, y = null, b = !1, x = !1, S = !1, C = null, w = /* @__PURE__ */ new Map(), T = /* @__PURE__ */ new Map(), E = ii(async (e) => {
		try {
			let t = await N("/viewer/resize", e);
			if (!t.ok) throw Error(`HTTP ${t.status}`);
		} catch (e) {
			throw I(D("resize.failed", { why: e.message })), e;
		}
	}), O = (e) => (T.has(e.src) || T.set(e.src, gi(e, e.naturalWidth, e.naturalHeight)), T.get(e.src)), k = xe(e, {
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
			return E(ri(r)).then((e) => e !== "failed");
		},
		insetOn: () => or.get().on,
		insetBelow: () => ni(m?.deviceInsets),
		layout: (t, n) => {
			if (!f) return;
			let i = d;
			d = t, a(t, i), ae(), r.classList.toggle("resize-hidden", n || !b && !S), e.classList.toggle("await-live", !b);
		}
	});
	or.subscribe(() => {
		f && k.relayout(!0);
	});
	function A(t, r = !1) {
		S = t, e.classList.toggle("preparing", t), n.setAttribute("aria-busy", String(t && !r)), ir.set({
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
				edge: gi(e, e.width, e.height)
			});
		} catch {}
	}
	function P(e) {
		if (!w.has(e)) {
			let t = new Image();
			t.src = e, w.set(e, t.decode().then(() => t).catch((t) => {
				throw w.delete(e), t;
			}));
		}
		return w.get(e);
	}
	function F(e) {
		let t = /* @__PURE__ */ new Set([e.imageUrl, ...(e.postures || []).map((e) => e.imageUrl)]);
		for (let e of w.keys()) t.has(e) || w.delete(e);
		let n = new Set([...t].map((e) => new URL(e, location.href).href));
		for (let e of T.keys()) n.has(e) || T.delete(e);
	}
	function te(e, t) {
		let n = t.pxPerDp || 2.625, r = {
			w: e.naturalWidth / n,
			h: e.naturalHeight / n,
			img: j(e, null)
		}, i = y?.w !== r.w || y.h !== r.h;
		return y = r, k.setOriginal(y.w, y.h, y.img), i;
	}
	function L(e, t, n, r) {
		!t.size && (te(e, t) || r) && k.update(ne(t), r), k.image(n, j(e, t.size)), o(e.naturalWidth, e.naturalHeight);
	}
	function ne(e) {
		let t = e.size;
		return {
			sel: hi(t),
			w: t?.widthDp || y?.w || 411,
			h: t?.heightDp || y?.h || 891
		};
	}
	function re(a, c) {
		if (!a?.interactive) return ie(), !1;
		let l = p !== a.previewId;
		if (l && ie(), f = !0, r.parentElement !== t && t.append(r), document.body.classList.add("resizing-ui"), i.classList.add("resize-wrap"), l || !p) {
			p = a.previewId, A(!0), n.removeAttribute("src"), n.dataset.url = "";
			let t = s(), r = o(), i = a.pxPerDp || 2.625, c = !!(t?.w && t?.h || r.w && r.h);
			y = {
				w: t?.w || r.w / i || 411,
				h: t?.h || r.h / i || 891,
				img: null
			}, e.classList.toggle("measuring", !a.size && !c), k.setOriginal(y.w, y.h, null), k.enable(!0);
		}
		let d = hi(a.size), w = !!m && d !== h;
		w && (M(), x = !0, b = !1, r.classList.add("resize-hidden"));
		let T = m;
		m = a, h = d;
		let E = !w && !!T && ni(T.deviceInsets) !== ni(a.deviceInsets);
		if (T && !w && a.imageUrl !== T.imageUrl) {
			k.clearImages();
			let e = v, t = a.imageUrl;
			P(t).then((n) => {
				f && e === v && h === d && m?.imageUrl === t && L(n, a, d, !1);
			}).catch(() => {});
		}
		for (let e of a.postures || []) {
			let t = v;
			P(e.imageUrl).then((n) => {
				f && t === v && m?.postures?.some((t) => t.imageUrl === e.imageUrl) && k.image(hi(e.size), j(n, e.size));
			}).catch(() => {});
		}
		if (y && k.update(ne(a), !T), E && or.get().on && k.relayout(!0), c) return b = !1, _ = g = null, n.onload = null, n.removeAttribute("src"), A(!0, !0), r.classList.remove("resize-hidden"), !0;
		if (S && A(!0, !!c), !c && !document.hidden && a.streamUrl && (!x || a.streamUrl !== g || a.imageUrl !== T?.imageUrl) && (a.streamUrl !== g || !b || w)) {
			let t = `${v}:${d}:${a.streamUrl}:${a.imageUrl}`;
			if (_ !== t) {
				_ = t;
				let i = v;
				P(a.imageUrl).then((o) => {
					f && !document.hidden && i === v && _ === t && h === d && (L(o, a, d, S), g = a.streamUrl, x = !1, n.onload = () => {
						if (n.onload = null, !f || document.hidden || i !== v || h !== d || g !== a.streamUrl) return;
						b = !0;
						let t = S;
						A(!1), e.classList.remove("await-live", "measuring"), r.classList.toggle("resize-hidden", k.moving()), n.dataset.still = a.imageUrl, n.src = n.dataset.url = ee(a.streamUrl), t && !u() && !me.matches && (C = n.animate([{ opacity: 0 }, { opacity: 1 }], {
							duration: R("--duration-short3"),
							easing: fe("--easing-decelerate")
						}));
					}, n.src = a.imageUrl, n.dataset.url = a.imageUrl);
				}).catch((e) => {
					i === v && (_ = null, S && A(!0, !0), I(D("resize.image.failed", { why: e.message })));
				});
			}
		}
		return F(a), !0;
	}
	function ie() {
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
	function ae() {
		d && (t.style.transform = pi(c(), di(d)));
	}
	return {
		update: re,
		disable: ie,
		dock: k.dock,
		preparing: () => S,
		suspend() {
			v++, g = _ = null, n.onload = null;
		},
		zoom(e) {
			return f ? (t.classList.toggle("zoom-anim", !!e), ae(), !0) : !1;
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
function vi() {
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
function yi({ focusView: e, wrap: t, stage: n, shot: r, box: i, pickBox: a, marks: o, scene: s, insetMarks: c, geometry: l, panel: u, header: d }) {
	let f = [], p = [], m = !1;
	function h() {
		m && (p = dr(f));
	}
	function g() {
		if (e.hidden) return;
		let n = getComputedStyle(document.documentElement), r = parseFloat(getComputedStyle(document.body).getPropertyValue("--scene-below")) || 0, i = document.body.classList.contains("resizing-ui"), a = window.innerHeight - t.getBoundingClientRect().top - (i ? 0 : r), o = parseInt(n.getPropertyValue("--stage-min-h")) || 260, s = Math.max(o, Math.round(a));
		document.documentElement.style.setProperty("--view-h", s + "px");
		let c = getComputedStyle(t), l = s - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom);
		document.documentElement.style.setProperty("--stage-max-h", l + "px"), G.relayout(), t.classList.contains("resize-wrap") || x(l - 2), Me(), T();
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
			if (G.moving()) {
				T();
				return;
			}
			let e = Math.round(r.offsetWidth * devicePixelRatio * B.z);
			e && e !== C && (C = e, P(e).catch(() => {}));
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
			f = lr(t.composeViewInfo || []).sort(ur), p = dr(f), ie(z.projectFiles.size ? "" : D("focus.noIndex", { n: f.length })), m = !0, br(i, null, 1), a.hidden = !0, Lr() === r && X();
		} catch (e) {
			re(D("focus.tree.failed", { why: e.message }), "error");
		}
	}
	function j(e) {
		let t = !!(e && e.interactive);
		if (t || Gn(), u.hidden = !e, e || ze(), n.classList.toggle("live", t), H = e && e.pxPerDp || null, e && e.previewId === Te || (G.disable(), Te = e ? e.previewId : null, _ = v = 0, delete r.dataset.fullW, delete r.dataset.fullH, r.style.width = "", Ae(1, 0, 0, !1)), !e) {
			F?.entering && ne(), G.disable(), r.hasAttribute("src") && (r.removeAttribute("src"), r.dataset.url = "");
			for (let e of n.querySelectorAll("img.ghost")) e.remove();
			return;
		}
		let i = z.st;
		if (n.style.cursor = t ? "pointer" : "crosshair", e.treeUrl !== E && k(e.treeUrl), G.update(e, i.error)) return;
		Ae(B.z, B.x, B.y, !1);
		let a = t ? e.streamUrl ? ee(e.streamUrl) : Fe(i.board, i.board?.focus)?.imageUrl || "" : e.imageUrl;
		r.dataset.url !== a && (a.startsWith("/stream") && (C = 0), he(r, a));
	}
	let F = null, te = (e, t) => e > 0 && t > 0 && Math.abs(e / t - 1) < .01, L = (e, t) => {
		for (let n of [
			s,
			u,
			...d
		]) n.style.setProperty("--deco-dur", t + "ms"), n.classList.toggle("deco-off", !e);
	};
	function ne() {
		if (!F) return;
		let t = F;
		F = null, clearTimeout(t.lead), clearTimeout(t.giveUp), t.m.cancel();
		for (let e of t.hidden) e.classList.remove("morph-target");
		e.classList.remove("morph-hold"), L(!0, 0);
	}
	function ae(t) {
		F === t && (F = null, clearTimeout(t.lead), clearTimeout(t.giveUp), e.classList.remove("morph-hold"), L(!0, R("--duration-short4")), t.m.finish(t.same ? 150 : 0));
	}
	function oe(r) {
		if (ne(), !r || me.matches || document.hidden || e.hidden || !t.classList.contains("resize-wrap")) return;
		let i = n.getBoundingClientRect();
		if (!i.width || !i.height) return;
		let a = te(r.ratio, i.width / i.height), o = getComputedStyle(n);
		e.classList.add("morph-hold"), L(!1, 0);
		let s = le({
			from: r.rect,
			to: () => n.getBoundingClientRect(),
			radius: [r.radius, pe(o)],
			shadow: [r.shadow, o.boxShadow],
			a: r.url,
			b: a ? null : "",
			swapAt: 0,
			swapMs: 250
		}), c = F = {
			m: s,
			same: a,
			hidden: [],
			entering: !0,
			ready: !G.preparing(),
			landed: !1
		};
		c.lead = window.setTimeout(() => {
			F === c && L(!0, R("--duration-short4"));
		}, ce), s.landed.then(() => requestAnimationFrame(() => {
			F === c && (c.landed = !0, !c.same || c.ready ? ae(c) : c.giveUp = window.setTimeout(() => ae(c), 5e3));
		}));
	}
	function se() {
		F?.entering && ae(F);
	}
	function fe() {
		let e = F;
		return !e || !e.entering || !e.same ? !1 : (e.ready = !0, e.landed && ae(e), !0);
	}
	function _e(t, i, a, o = () => {}, s = () => !0) {
		ne();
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
		G.suspend(), L(!1, R("--duration-short2"));
		let u = y() && r.naturalWidth ? ue(r) : null;
		Promise.all([u, new Promise((e) => setTimeout(e, R("--duration-short2")))]).then(() => {
			n.style.setProperty("--z", "1");
			let e = Ci(n);
			n.style.removeProperty("--z"), l(), s() ? ge(() => {
				t(), L(!0, 0);
				let n = a(), r = n && Ci(n);
				if (!n || !r || !r.rect.width || !e.url) {
					o();
					return;
				}
				let i = te(e.ratio, r.ratio);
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
				}), l = F = {
					m: c,
					same: i,
					hidden: [n]
				};
				c.landed.then(() => requestAnimationFrame(() => {
					if (F === l) {
						F = null;
						for (let e of l.hidden) e.classList.remove("morph-target");
						c.finish(0);
					}
				}));
			}, i, { workspace: !0 }) : (L(!0, 0), t(), i());
		});
	}
	let ve = !1, ye = () => !!(history.state && history.state.prevueWs);
	function be(e) {
		let t = !!(e && e.screen === "focus" && e.focus);
		t && !ye() ? (history.scrollRestoration = "manual", history.pushState({ prevueWs: !0 }, "")) : !t && ye() && !ve && (ve = !0, history.back());
	}
	addEventListener("popstate", () => {
		ve ? ve = !1 : z.st && z.st.screen === "focus" && z.st.focus && N("/viewer/exit");
	});
	let xe = (e) => _r(e, r), Se = () => !!(z.st && z.st.focus && z.st.focus.interactive), Ce = () => {
		Lr() === r && X();
	}, we = (e) => !Se() || e.altKey;
	n.addEventListener("mousemove", (e) => {
		let t = m && we(e);
		o.classList.toggle("over", t), t && Cr(o, p, De()), br(i, t ? fr(p, ...xe(e)) ?? null : null, De());
	}), n.addEventListener("mouseleave", () => xr(i, o)), n.addEventListener("mousedown", (e) => {
		e.button !== 0 || G.moving() || (Ee || !Se() && B.z > 1 && !e.altKey ? Ue(e) : Se() && !e.altKey && (e.preventDefault(), Ce(), Vn(...xe(e))));
	}), window.addEventListener("mousemove", (e) => {
		Bn() && Hn(...xe(e));
	}), window.addEventListener("mouseup", (e) => {
		Bn() && Un(...xe(e));
	}), n.addEventListener("click", async (t) => {
		if (G.moving()) return;
		if (V) {
			V = !1;
			return;
		}
		if (Se() && !t.altKey || !m || !z.st || !z.st.focus) return;
		if (Se()) try {
			await k((await N("/viewer/catchup").then((e) => e.json())).treeUrl || E);
		} catch (e) {
			I(D("point.sync.failed", { why: e.message }));
			return;
		}
		await O;
		let n = fr(p, ...xe(t));
		if (!n) {
			Lr() === r && X();
			return;
		}
		let s = z.st, c = s.focus, l = s.board;
		Rr({
			list: p,
			img: r,
			hover: i,
			pick: a,
			marks: o,
			host: e,
			scale: De,
			previewId: c.previewId,
			dpPerPx: c.pxPerDp ? 1 / c.pxPerDp : null,
			seen: {
				file: l?.file ?? null,
				fn: l?.groups.find((e) => e.cards.some((e) => e.index === l.focus))?.name ?? null
			}
		}, n);
	});
	let B = {
		z: 1,
		x: 0,
		y: 0
	}, Te = null, Ee = !1, V = !1, H = null;
	function De() {
		return hr(r.offsetWidth, r.offsetHeight, r) || 1;
	}
	function Oe() {
		let e = G.pxPerDp();
		return ai(e, !e && H && (_ || r.naturalWidth) ? De() : null, H);
	}
	function ke() {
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
	function Ae(e, t, n, r) {
		G.preparing() || je(li({
			z: e,
			x: t,
			y: n
		}, Oe(), ke()), r);
	}
	function je(e, r) {
		B = e, n.classList.toggle("zoom-anim", !!r), n.style.transform = G.zoom(r) || B.z === 1 ? "" : pi(B), t.style.setProperty("--z", String(B.z)), n.classList.toggle("zoomed", B.z > 1), Me(), T();
	}
	function Me() {
		rr.set(oi(B, Oe()));
	}
	function Ne(e, t, r, i) {
		if (G.preparing()) return;
		let { left: a, top: o } = n.getBoundingClientRect();
		je(ui(B, e, {
			x: t,
			y: r
		}, {
			x: a,
			y: o
		}, Oe(), ke()), i);
	}
	function Pe(e) {
		let n = t.getBoundingClientRect();
		Ne(e, n.left + n.width / 2, n.top + n.height / 2, !0);
	}
	let U = (e) => Pe(B.z * e), Ie = () => U(1.25), Le = () => U(1 / 1.25), W = () => Ae(1, 0, 0, !0), Re = !1;
	function ze() {
		if (!rr.get().menu) return !1;
		rr.set({ menu: !1 });
		let e = document.getElementById("zoomMenu"), t = document.activeElement;
		return e && t && e.contains(t) && (Re ? document.getElementById("zoomPct")?.focus({ preventScroll: !0 }) : t.blur()), !0;
	}
	function Be(e) {
		let t = !rr.get().menu;
		t && (Re = e), rr.set({ menu: t });
	}
	function Ve(e) {
		ze(), e === "fit" ? W() : Pe((Oe() || 1) * Number(e));
	}
	addEventListener("pointerdown", (e) => {
		let t = document.getElementById("zoomCtl");
		t && t.contains(e.target) || ze();
	}), addEventListener("resize", () => {
		g(), Ae(B.z, B.x, B.y, !1);
	}), r.addEventListener("load", () => {
		b(), g();
	}), t.addEventListener("wheel", (t) => {
		e.hidden || (t.ctrlKey || t.metaKey ? (t.preventDefault(), Ne(B.z * Math.exp(-t.deltaY * .01), t.clientX, t.clientY, !1)) : Se() ? (t.preventDefault(), G.moving() || (Ce(), He(t))) : B.z > 1 && (t.preventDefault(), Ae(B.z, B.x - t.deltaX, B.y - t.deltaY, !1)));
	}, { passive: !1 });
	function He(e) {
		let n = De(), { x: i, y: a, dx: o, dy: s } = mi(e, xe(e), {
			w: _ || r.naturalWidth,
			h: v || r.naturalHeight
		}, e.deltaMode === 2 ? t.clientHeight : 0, n, B.z);
		Xn(i, a, o, s);
	}
	function Ue(e) {
		e.preventDefault();
		let t = e.clientX, r = e.clientY, i = B.x, a = B.y;
		n.classList.add("panning");
		let o = (e) => {
			Math.abs(e.clientX - t) + Math.abs(e.clientY - r) > 3 && (V = !0), Ae(B.z, i + e.clientX - t, a + e.clientY - r, !1);
		}, s = () => {
			n.classList.remove("panning"), removeEventListener("mousemove", o), removeEventListener("mouseup", s);
		};
		addEventListener("mousemove", o), addEventListener("mouseup", s);
	}
	let We = (e) => !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
	addEventListener("keydown", (t) => {
		let r = t.target;
		t.code !== "Space" || e.hidden || We(r) || r?.closest && r.closest("button, [role=button]") || (t.preventDefault(), Ee || (Ee = !0, n.classList.add("grab")));
	}), addEventListener("keyup", (e) => {
		e.code === "Space" && (Ee = !1, n.classList.remove("grab"));
	}), addEventListener("blur", () => {
		Ee = !1, n.classList.remove("grab"), Wn();
	});
	let G = _i({
		root: s,
		geometry: l,
		shot: r,
		stage: n,
		wrap: t,
		getZoom: () => B,
		preparation(e, t) {
			t && se(), rr.set({ disabled: e }), e && ze();
		},
		firstFrame: fe,
		originalSize() {
			let e = Fe(z.st?.board, z.st?.board?.focus);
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
			B = fi(B, t, e);
			let { x: r, y: i } = di(e);
			n.style.left = r + "px", n.style.top = i + "px", n.style.width = e.w + "px", n.style.height = e.h + "px", n.style.borderRadius = e.radius.map((e) => e + "px").join(" "), Object.assign(c.style, {
				left: n.style.left,
				top: n.style.top,
				width: n.style.width,
				height: n.style.height
			}), c.style.setProperty("--im-bezel", e.bezel + "px"), Me(), T();
		}
	});
	return document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			if (clearTimeout(w), G.suspend(), !y()) return;
			let e = r.getAttribute("src");
			ue(r), r.getAttribute("src") === e && r.removeAttribute("src"), r.dataset.url = "";
		} else z.st?.screen === "focus" && j(z.st.focus);
	}), {
		render: j,
		fitStage: g,
		renarrow: h,
		syncHistory: be,
		morphIn: oe,
		morphOut: _e,
		image: () => r,
		zoomIn: Ie,
		zoomOut: Le,
		zoomFit: W,
		zoomMenuPick: Ve,
		toggleZoomMenu: Be,
		closeZoomMenu: ze,
		closeDeviceMenu: () => G.closeMenu(),
		dock: G.dock
	};
}
var bi = (e) => e && e.naturalWidth ? e.naturalWidth / e.naturalHeight : 0, xi = /* @__PURE__ */ new Map();
function Si(e) {
	let t = e?.dataset.still;
	if (!t) return null;
	if (!xi.has(t)) {
		let e = new Image();
		e.src = t, xi.set(t, e), xi.size > 8 && xi.delete(xi.keys().next().value);
	}
	return xi.get(t);
}
function Ci(e) {
	if (!e) return null;
	let t = e.querySelector("img"), n = getComputedStyle(e), r = t && t.getAttribute("src") || "";
	return {
		el: e,
		rect: e.getBoundingClientRect(),
		radius: pe(n),
		shadow: n.boxShadow,
		url: t ? r.startsWith("/stream") ? t.dataset.still || "" : t.currentSrc || r : "",
		ratio: bi(t) || bi(Si(t))
	};
}
function wi(e) {
	N("/viewer/focus", { index: e }).catch((e) => re(D("focus.enter.failed", { why: e.message }), "error"));
}
function Ti() {
	z.st && z.st.focus && N("/viewer/exit");
}
function Ei(e) {
	N("/viewer/systemUi", { systemUi: e }).catch((e) => I(D("request.failed", { why: e.message })));
}
// src/session.ts
var Di = () => document.getElementById("boardView"), Oi, ki = null, Ai = /* @__PURE__ */ new Map(), ji = null, Mi = {
	wasBoard: !1,
	arrive: !1,
	file: null
};
function Ni(e) {
	let t = !Di().hidden, n = e.board ? e.board.file : null;
	t && ji && (e.screen !== "board" || n !== ji) && Ai.set(ji, scrollY), Mi = {
		wasBoard: t,
		arrive: e.screen === "board" && (!t || n !== ji),
		file: n
	}, ji = n;
}
function Pi(e) {
	let { wasBoard: t, arrive: n, file: r } = Mi;
	Oi.render(e.screen === "focus" ? e.focus : null), Oi.syncHistory(e), ne(E(e.error)), Oi.fitStage(), n ? scrollTo(0, Ai.get(r) || 0) : t && e.screen !== "board" && scrollTo(0, 0), u();
}
var Fi = (e) => {}, Ii = !1;
function Li(e) {
	if (z.st && e.version <= z.st.version) return;
	let t = z.st;
	if (ki = Nn(t?.focus, e.focus) ?? ki, z.st = e, Mn(t, e) && or.set({ on: !1 }), _e()) {
		Ii = !0;
		return;
	}
	let { transition: n, clearPick: r } = An(t, e);
	r && X();
	let i = () => {
		Ii && (Ii = !1, Fi(z.st));
	}, a = () => z.st;
	if (n.kind === "tab") {
		if (se()) Fi(a()), i();
		else {
			let e = document.documentElement;
			e.style.setProperty("--tab-dir", String(n.direction)), e.classList.add("vt-tab"), ge(() => Fi(a()), i), setTimeout(() => e.classList.remove("vt-tab"), 500);
		}
	} else if (n.kind === "morph-in") {
		let t = e.board ? Ci(m(p(e.board.focus))) : null;
		ge(() => {
			Fi(a()), Oi.morphIn(t);
		}, i, { workspace: !0 });
	} else if (n.kind === "morph-out") {
		let e = null;
		Oi.morphOut(() => Fi(a()), i, () => m(e = a().screen === "board" ? v(a().board.focus) : null), () => b(e), () => a().screen === "board");
	} else n.kind === "crossfade" ? ge(() => Fi(a()), i, { workspace: !0 }) : Fi(e);
}
var Ri = 0, zi = () => {
	let e = ++Ri;
	j().then((t) => {
		e === Ri && (z.projectFiles = new Map(Object.entries(t.files || {})), h(), Oi.renarrow());
	}).catch(() => {});
}, Bi = !1, Vi = () => {}, Hi = null, Ui = () => {
	Hi?.fail(D("prep.lost")), re(D("status.lost"), "error"), Vi("lost"), z.st = null;
}, Wi = 6e4, Gi = !1, Ki = 0, qi = 0, Ji = null;
function Yi() {
	Gi = !0, Vi("restarting"), clearTimeout(Ki), Ki = window.setTimeout(Ui, Wi);
}
function Xi(e) {
	let t = Fn(e, Ji, Gi);
	t !== "ignore" && (t === "reattach-wait" || t === "reattach-reload" ? (qi ||= (clearTimeout(Ki), window.setTimeout(() => location.reload(), Wi)), t === "reattach-reload" && location.reload()) : t === "reload" ? location.reload() : (Ji = e.boot, Li(e)));
}
function Zi({ workspace: e, render: t, onConnection: n, onPreviewFiles: r, onGalleryShots: i, onStreamOpen: a, prepared: o = null }) {
	Oi = e, Fi = (e) => {
		Ni(e);
		let n = Pn(e, ki);
		n || (ki = null), t(e, n);
	}, Vi = n, Hi = o, O({
		open: () => {
			Bi && !Gi ? location.reload() : (Bi || zi(), a());
		},
		state: Xi,
		ui: (e) => {
			e.kind === "flash" ? I(E(e.text ?? null)) : e.kind === "previewFiles" ? r() : e.kind === "galleryShots" ? i() : e.kind === "projectFiles" ? zi() : e.kind === "restart" && !Hi && Yi();
		},
		error: () => {
			Bi = !0, Gi || Ui();
		}
	});
}
// src/shortcuts.ts
function Qi(e, t) {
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
					run: (e) => (ea(e) === "+" ? t.zoomIn : t.zoomOut)()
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
					run: (e) => t.jumpTab(Number(ea(e)))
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
function $i(e) {
	return e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
}
function ea(e) {
	return e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? "⇧" + e.key : /^Digit[1-9]$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.code === "KeyI" ? "i" : e.code === "Slash" && e.shiftKey ? "?" : e.code === "Equal" ? "+" : e.code === "Minus" ? "-" : e.code === "Digit0" ? "0" : e.key;
}
function ta(e, t, n) {
	let r = (r) => {
		if ((r.metaKey || r.ctrlKey) && !r.altKey && !r.shiftKey && r.code === "KeyK" && t.screen() !== "offline") {
			r.preventDefault(), !n.sheetOpen() && !t.helpOpen() && t.openQuickOpen(document.activeElement);
			return;
		}
		if (r.metaKey || r.ctrlKey || r.altKey || $i(r.target)) return;
		let i = ea(r), a = i === "Enter" && r.target instanceof Element && r.target.closest("button, [role=button]");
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
var na = r();
function ra({ pending: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t);
	return (0, V.useLayoutEffect)(() => {
		r && (r.hidden = !e);
	}, [r, e]), i(n("build.notice"), (e, t) => /* @__PURE__ */ (0, K.jsx)("aside", {
		className: "build-notice",
		id: "buildNotice",
		role: "status",
		ref: e,
		hidden: !0,
		children: t
	}));
}
// src/gallery/queue.ts
var ia = { status: "idle" };
function aa(e) {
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
function oa(e, t = 1) {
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
			r.delete(n), o++, c(n, { status: "loading" }), e(i).then((e) => c(n, aa(e)), () => c(n, aa(null))).finally(() => {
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
			!r.get(e)?.urgent && r.delete(e) && c(e, ia);
		},
		lost(e, t, r) {
			a.has(e) || n.get(e)?.status !== "done" || (a.add(e), c(e, ia), u(e, t, r));
		},
		pause(e) {
			s = e, e || l();
		},
		get: (e) => n.get(e) ?? ia,
		subscribe(e) {
			return i.add(e), () => {
				i.delete(e);
			};
		}
	};
}
// src/gallery/cards.ts
var sa = (e) => e.rel.slice(e.rel.lastIndexOf("/") + 1).replace(/\.kts?$/, ""), ca = (e) => e.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split("/") ?? [];
function la(e) {
	let t = e.map(ca).filter((e) => e.length);
	return t.length ? t.reduce((e, t) => {
		let n = 0;
		for (; n < e.length && n < t.length && e[n] === t[n];) n++;
		return e.slice(0, n);
	}) : [];
}
function ua(e, t) {
	let n = ca(e);
	return n.length ? n.slice(t.length).join(".") || n.join(".") : e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
}
var da = (e) => [...e].sort((e, t) => t.mtime - e.mtime || e.rel.localeCompare(t.rel)), fa = (e) => `${e.mtime} ${e.path}`, pa = (e) => e.shots ? aa(e.shots) : null, ma = (e, t) => t?.at != null && e.mtime > t.at, ha = (e) => e.replace(/(?<=.)Previews?$/, "");
function ga(e, t) {
	let n = e.replace(/Preview$/, ""), r = [t, ha(t)].find((e) => n.startsWith(e) && (n.length === e.length || /^[A-Z0-9]/.test(n[e.length])));
	return (r ? n.slice(r.length) : n) || n || e;
}
function _a(e, t) {
	let n = ha(t);
	return [...new Set(e.map((e) => ga(e, t)))].filter((e) => e !== n && e !== t);
}
function va(e, t, n) {
	let r = 1, i = 0;
	for (let a of e.split(" ")) {
		let e = n(a), o = i ? n(" ") : 0;
		i && i + o + e <= t ? i += o + e : (i && r++, r += Math.max(0, Math.ceil(e / t) - 1), i = e > t ? e % t || t : e);
	}
	return r;
}
function ya(e, t) {
	for (let n = e.length; n >= 1; n--) {
		let r = e.slice(0, n).join(", ") + (n < e.length ? ` +${e.length - n}` : "");
		if (t(r)) return r;
	}
	return null;
}
function ba(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n, (t.get(n) ?? 0) + 1);
	for (let [n, r] of t) if (r > e.length / 2) return n;
	return null;
}
function xa(e, t, n, r) {
	if (!e || t === r) return "";
	let i = n.replace(/\./g, "/");
	return i === e || i.startsWith(`${e}/`) ? "" : e;
}
function Sa(e) {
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
// src/gallery/morph.ts
var Ca = 12, wa = {
	out: .5,
	inFrom: .4,
	inTo: .9,
	backFrom: .15,
	backTo: .5
}, Ta = (e) => Math.min(1, Math.max(0, e)), Ea = (e, t, n) => e + (t - e) * n, Da = (e, t, n, r = Ca) => Array.from({ length: r + 1 }, (i, a) => ({
	...n(Ea(e, t, a / r)),
	offset: a / r
})), Oa = (e, t, n) => Ta(Ea(e, t, n ?? 1)), ka = (e) => Ta((e - wa.inFrom) / (wa.inTo - wa.inFrom)), Aa = (e) => 1 - Ta(e / wa.out), ja = (e) => Ta((e - wa.backFrom) / (wa.backTo - wa.backFrom));
function Ma(e, t, n, r) {
	let i = e.width / t.width, a = e.height / n, o = (e) => [Ea(i, 1, e), Ea(a, 1, e)], s = (e) => t.height - (t.height - n) * (1 - e), c = (n) => `translate(${(e.left - t.left) * (1 - n)}px, ${(e.top - t.top) * (1 - n)}px)`;
	return {
		box: (e) => {
			let [n, i] = o(e);
			return {
				transform: `${c(e)} scale(${n}, ${i})`,
				clipPath: `inset(0 0 ${t.height - s(e)}px 0 round ${r / n}px / ${r / i}px)`
			};
		},
		shade: (e) => {
			let [n, i] = o(e), a = i * s(e) / t.height;
			return {
				transform: `${c(e)} scale(${n}, ${a})`,
				borderRadius: `${r / n}px / ${r / a}px`,
				opacity: e
			};
		}
	};
}
function Na(e, t, n) {
	let r = e.width / t.width, i = (e) => Ea(r, 1, e), a = t.height - e.height / r, o = (e) => t.height - a * (1 - e);
	return {
		move: (n) => ({ transform: `translate(${(e.left - t.left) * (1 - n)}px, ${(e.top - t.top) * (1 - n)}px) scale(${i(n)})` }),
		frame: (e) => {
			let t = Ea(...n.top, e) / i(e), r = Ea(...n.bottom, e) / i(e);
			return {
				height: `${o(e)}px`,
				borderRadius: `${t}px ${t}px ${r}px ${r}px`
			};
		},
		shade: (e, n) => (r) => ({ clipPath: `inset(${-n}px ${-n}px ${e ? t.height - o(r) - n * r : -n}px ${-n}px)` }),
		under: (n) => (r) => {
			let a = i(r);
			return {
				transform: `translate(${(e.left - t.left) * (1 - r) + (n.left - t.left) * (a - 1)}px, ${(e.top - t.top) * (1 - r) + (o(r) - t.height) * a + (n.top - t.top) * (a - 1)}px) scale(${a})`,
				opacity: ka(r)
			};
		},
		height: o,
		scale: r
	};
}
function Pa(e, t, n, r) {
	let i = n, a = (e) => Ea(i, 1, e), o = e.top + e.height / 2 - t.height * i / 2 - t.top, s = r ? (n) => Ea(e.width / i, t.width, n) : null;
	return { move: (n) => ({
		transform: `translate(${(e.left - t.left) * (1 - n)}px, ${o * (1 - n)}px) scale(${a(n)})`,
		...s ? { width: `${s(n)}px` } : {}
	}) };
}
function Fa(e, t) {
	return (n) => ({
		transform: `translate(${(t.x - e.left) * n}px, ${(t.y - e.top) * n}px)`,
		opacity: Aa(n)
	});
}
// src/components/GalleryParts.tsx
var Ia = () => /* @__PURE__ */ (0, K.jsxs)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, K.jsx)("path", {
		d: "M8 2.5l6 10.5H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	}), /* @__PURE__ */ (0, K.jsx)("path", {
		d: "M8 6.5v3M8 11.2v.1",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})]
});
function La(e, t, n) {
	(0, V.useLayoutEffect)(() => {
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
function Ra({ title: e, file: t, className: n }) {
	let r = (0, V.useRef)(null), [i, a] = (0, V.useState)(!1);
	return La(r, (e) => a(e.scrollWidth > e.clientWidth), [e]), /* @__PURE__ */ (0, K.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": i || e !== t ? t : void 0,
		children: e
	});
}
function za({ names: e, lines: t = 1, className: n }) {
	let r = (0, V.useRef)(null), i = e.join(", "), [a, o] = (0, V.useState)(i);
	return La(r, (n) => {
		let r = n.clientWidth, i = Yt(n), a = (e) => Jt(e, i), s = ya(e, t > 1 ? (e) => va(e, r, a) <= t : (e) => a(e) <= r), c = e.length > 1 ? ` +${e.length - 1}` : "";
		o(s ?? (t > 1 ? e[0] + c : Xt(e[0], r - a(c), i) + c));
	}, [i, t]), /* @__PURE__ */ (0, K.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": a === i ? void 0 : i,
		children: a
	});
}
// src/components/Veil.tsx
function Ba(e, t) {
	let [n, r] = (0, V.useState)(!1);
	e && !t && !n && r(!0), !e && n && r(!1);
	let i = () => {
		t && n && r(!1);
	};
	return [
		n ? t ? "clear" : "wait" : void 0,
		(e) => {
			e.animationName === "gveil-in" && i();
		},
		i
	];
}
// src/components/GallerySheet.tsx
var Va = 1.5, Ha = 420, Ua = 16, Wa = 10 / 16, Ga = 40, Ka = .6, qa = 1.2, Ja = 3;
function Ya(e) {
	let t = Math.min(innerWidth - 32, (innerHeight * Ka + Ga) / Wa);
	return Math.max(Math.min(Ha, t), Math.min(t, e * Va));
}
function Xa(e, t) {
	return (e.startsWith(t) ? e.slice(t.length) : e).replace(/^Preview/, "").replace(/Preview$/, "").replace(/^_+|_+$/g, "");
}
function Za(e, t) {
	let n = sa(t);
	return e.status === "done" ? e.front.map((e) => ({
		shot: e.image,
		label: e.variant ?? Xa(e.name, n)
	})) : [];
}
var Qa = () => /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, K.jsx)("path", {
		d: "M3 8h10M9 4l4 4-4 4",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})
}), $a = () => /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, K.jsx)("path", {
		d: "M4 4l8 8M12 4l-8 8",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})
}), eo = (e) => e.bottom > 0 && e.top < innerHeight && e.right > 0 && e.left < innerWidth && e.width > 0, Z = (e) => e.getBoundingClientRect(), to = (e) => parseFloat(e) || 0;
function no(e, t, n) {
	let r = document.createElement("div");
	return r.className = "gsheet-fly-item", r.dataset.kind = n, Object.assign(r.style, {
		left: `${t.left}px`,
		top: `${t.top}px`,
		width: `${t.width}px`,
		height: `${t.height}px`
	}), e.append(r), r;
}
function ro(e, t, n, r, i, a, o, s) {
	let c = Z(t), l = Z(n), u = no(e, l, "shot"), d = document.createElement("div"), f = n.cloneNode(!0);
	n.closest("[data-stale]") && (u.dataset.stale = ""), d.className = "gsheet-fly-frame", f.style.height = `${l.height}px`, d.append(f), u.append(d), n.style.visibility = "hidden", o.push(n);
	let p = getComputedStyle(t), m = getComputedStyle(n), h = Na(c, l, {
		top: [to(p.borderTopLeftRadius), to(m.borderTopLeftRadius)],
		bottom: [to(p.borderBottomLeftRadius), to(m.borderBottomLeftRadius)]
	}), g = h.shade(c.top + c.height >= i - 1, a), _ = [[u, (e) => ({
		...h.move(e),
		...g(e),
		...r ? { opacity: ja(e) } : {}
	})], [d, h.frame]], v = f.querySelector(".gsheet-old");
	v && _.push([v, (e) => ({ opacity: ka(e) })]);
	let y = n.parentElement?.querySelector(".gsheet-cap");
	if (y) {
		let t = Z(y), n = no(e, t, "cap");
		n.append(y.cloneNode(!0)), y.style.visibility = "hidden", o.push(y), s.push([n, h.under(t)]);
	}
	return _;
}
function io(e, t, n, r) {
	let i = Z(t), a = Z(n), o = no(e, a, "text");
	return o.append(n.cloneNode(!0)), n.style.visibility = "hidden", r.push(n), [o, Pa(i, a, to(getComputedStyle(t).fontSize) / to(getComputedStyle(n).fontSize), t.scrollWidth > t.clientWidth + 1).move];
}
function ao(e, t, n) {
	let r = Z(t), i = no(e, r, "text");
	return i.append(t.cloneNode(!0)), [i, Fa(r, n)];
}
function oo(e, t, n, r, i) {
	let a = to(fe("--corner-large")), o = to(fe("--space-12")), s = Z(e.querySelector(".gcard-cover")), c = Z(t.querySelector(".gsheet-mediabg")), l = {
		left: t.offsetLeft,
		top: t.offsetTop,
		width: t.offsetWidth,
		height: t.offsetHeight
	};
	Object.assign(r.style, {
		left: `${l.left}px`,
		top: `${l.top}px`,
		width: `${l.width}px`,
		height: `${l.height}px`
	});
	let { box: u, shade: d } = Ma(s, l, c.height, a), f = [[t, u], [r, d]], p = [...t.querySelectorAll(".gsheet-shot")], m = [], h = [
		".gcard-ghost[data-g=\"l\"]",
		".gcard-ghost[data-g=\"r\"]",
		".gcard-shot"
	].map((t) => e.querySelector(t));
	[
		[h[0], p[2]],
		[h[1], p[1]],
		[h[2], p[0]]
	].forEach(([e, t], r) => {
		e && t && f.push(...ro(n, e, t, r < 2, s.top + s.height, o, i, m));
	});
	let g = e.querySelector(".gcard-file"), _ = t.querySelector(".gsheet-file"), v = g ? {
		x: Z(_).left - Z(g).left,
		y: Z(_).top - Z(g).top
	} : {
		x: 0,
		y: 0
	};
	g && f.push(io(n, g, _, i));
	let y = e.querySelector(".gcard-n"), b = t.querySelector(".gsheet-n");
	y && b && f.push(io(n, y, b, i));
	for (let [r, i] of [
		[".gcard-fns", ".gsheet-fns"],
		[".gcard-loc", ".gsheet-loc"],
		[".gcard-old", ""]
	]) {
		let a = e.querySelector(r);
		if (!a) continue;
		let o = i ? t.querySelector(i) : null, s = Z(a);
		f.push(ao(n, a, o ? {
			x: Z(o).left,
			y: Z(o).top
		} : {
			x: s.left + v.x,
			y: s.top + v.y
		}));
	}
	let x = e.querySelector(".gcard-fail");
	if (x) {
		let e = Z(x);
		f.push(ao(n, x, {
			x: c.left + c.width / 2 - e.width / 2,
			y: c.top + c.height / 2 - e.height / 2
		}));
	}
	for (let e of t.querySelectorAll(".gsheet-fns, .gsheet-loc, .gsheet-foot, .gsheet-x, .gsheet-failed")) f.push([e, (e) => ({ opacity: ka(e) })]);
	for (let e of t.querySelectorAll(".gsheet-cap")) i.includes(e) || f.push([e, (e) => ({ opacity: ka(e) })]);
	return m.forEach(([e]) => n.append(e)), [...f, ...m];
}
var so = (e) => ({ opacity: e });
function co(e) {
	if (e.key !== "Tab") return;
	let t = [...e.currentTarget.querySelectorAll("button")], n = t[(t.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + t.length) % t.length];
	n && (e.preventDefault(), n.focus());
}
var lo = (e) => document.querySelector(`#galleryView .gcard-slot[data-path="${CSS.escape(e)}"] .gcard`);
function uo(e, t) {
	let n = lo(e)?.getBoundingClientRect(), r = Ya(n?.width ?? 0), i = `${Math.round(r * Wa - Ga)}px`;
	t.style.width = `${r}px`, t.style.setProperty("--stage-h", i);
	let a = t.offsetHeight, o = n ? n.left + n.width / 2 : innerWidth / 2, s = n ? n.top + n.height / 2 : innerHeight / 2;
	return {
		width: r,
		left: Math.min(Math.max(Ua, o - r / 2), innerWidth - r - Ua),
		top: Math.max(Ua, Math.min(s - a / 2, innerHeight - a - Ua)),
		"--stage-h": i
	};
}
function fo({ file: e, text: t, view: n, closing: r, byKey: i = !1, onClose: a, onClosed: o, onOpen: c, onReopen: l }) {
	let { phrase: u, daemonText: d } = s(), f = (0, V.useRef)(null), p = (0, V.useRef)(null), m = (0, V.useRef)(null), h = (0, V.useRef)(null), g = (0, V.useRef)(null), [_, v] = (0, V.useState)(null), y = Za(n, e), b = y.length && y.every((e) => e.shot.w > e.shot.h * qa) ? "col" : "row", [x, S] = (0, V.useState)(n.status === "done"), C = n.status === "error" || n.status === "done" && x, w = n.status === "done" ? n.sheets : 0, [T, E, D] = Ba(!0, C), [O, k] = (0, V.useState)(!i), [A, j] = (0, V.useState)(!1), M = (0, V.useRef)([]), N = (0, V.useRef)({
		from: 0,
		to: 1
	}), P = (0, V.useRef)([]), ee = (0, V.useRef)(!1), F = (0, V.useRef)(!0), te = (0, V.useRef)(D);
	te.current = D;
	let I = () => {
		g.current?.replaceChildren(), P.current.forEach((e) => {
			e.style.visibility = "";
		}), P.current = [];
	}, L = () => {
		let e = M.current[0]?.effect?.getComputedTiming();
		return e ? Oa(N.current.from, N.current.to, e.progress) : N.current.to;
	}, ne = () => {
		if (!F.current) return;
		let t = lo(e.path);
		f.current.style.visibility = "hidden", f.current.open && f.current.close(), t && (t.style.visibility = "", t.querySelector(".gcard-hit")?.focus({ preventScroll: !0 })), o();
	}, re = (t) => {
		let n = p.current, r = lo(e.path), i = M.current.length ? L() : 1 - t;
		M.current.forEach((e) => e.cancel()), M.current = [], I(), N.current = {
			from: i,
			to: t
		}, j(!1);
		let a = !!r && !me.matches && eo(r.getBoundingClientRect());
		a && (r.style.visibility = "hidden"), n.dataset.morph = "";
		let o = a ? oo(r, n, g.current, h.current, P.current) : [[n, so]];
		o.push([m.current, so]);
		let s = {
			duration: R("--duration-long3"),
			easing: fe("--easing-spring"),
			fill: "both"
		}, c = M.current = o.map(([e, n]) => e.animate(Da(i, t, n), s));
		c[0].finished.then(() => {
			M.current === c && (t ? (c.forEach((e) => e.cancel()), M.current = [], I(), delete n.dataset.morph, te.current(), j(!0)) : ne());
		}, () => void 0);
	};
	(0, V.useLayoutEffect)(() => {
		let t = document.documentElement, n = document.body, r = [
			t.style.overflow,
			n.style.overflow,
			t.style.scrollbarGutter
		];
		t.style.scrollbarGutter = "stable", t.style.overflow = n.style.overflow = "hidden", f.current.open || f.current.showModal(), v(uo(e.path, p.current));
		let i = 0, a = () => {
			cancelAnimationFrame(i), i = requestAnimationFrame(() => {
				p.current && v(uo(e.path, p.current));
			});
		};
		return addEventListener("resize", a), () => {
			F.current = !1, removeEventListener("resize", a), cancelAnimationFrame(i), t.style.overflow = r[0], n.style.overflow = r[1], t.style.scrollbarGutter = r[2];
			let o = lo(e.path);
			o && (o.style.visibility = ""), I();
		};
	}, []), (0, V.useLayoutEffect)(() => {
		_ && (ee.current ? M.current.length && re(N.current.to) : (ee.current = !0, re(1)));
	}, [_]), (0, V.useLayoutEffect)(() => {
		A && p.current?.querySelector(".gsheet-go")?.focus({ preventScroll: !0 });
	}, [A]), (0, V.useLayoutEffect)(() => {
		M.current.length && re(N.current.to);
	}, [C, y.length]), (0, V.useLayoutEffect)(() => {
		ee.current && (r && p.current.contains(document.activeElement) && document.activeElement.blur(), re(+!r));
	}, [r]);
	let ie = n.status === "error" ? d(n.failure) : "";
	return (0, pn.createPortal)(/* @__PURE__ */ (0, K.jsxs)("dialog", {
		ref: f,
		className: "gsheet-layer",
		"aria-label": t.file,
		onCancel: (e) => {
			e.preventDefault(), a();
		},
		children: [
			/* @__PURE__ */ (0, K.jsx)("div", {
				ref: m,
				className: "gsheet-scrim",
				onClick: a
			}),
			/* @__PURE__ */ (0, K.jsx)("span", {
				ref: h,
				className: "gsheet-shade"
			}),
			/* @__PURE__ */ (0, K.jsxs)("section", {
				ref: p,
				className: r ? "gsheet closing" : "gsheet",
				onPointerDown: r ? (e) => {
					e.preventDefault(), l();
				} : void 0,
				"data-cap": y.some((e) => e.label) || void 0,
				"data-ready": A || void 0,
				"data-veil": T,
				"data-pointer": O || void 0,
				onAnimationEnd: E,
				style: _ ?? { visibility: "hidden" },
				onKeyDown: (e) => {
					k(!1), co(e);
				},
				children: [
					/* @__PURE__ */ (0, K.jsx)("span", { className: "gsheet-shell" }),
					/* @__PURE__ */ (0, K.jsx)("span", { className: "gsheet-mediabg" }),
					n.status === "error" && /* @__PURE__ */ (0, K.jsxs)("span", {
						className: "gsheet-failed",
						children: [
							/* @__PURE__ */ (0, K.jsx)(Ia, {}),
							/* @__PURE__ */ (0, K.jsx)("span", {
								className: "gsheet-failed-t",
								children: u("gallery.failed")
							}),
							ie && /* @__PURE__ */ (0, K.jsx)("span", {
								className: "gsheet-failed-why",
								children: ie
							})
						]
					}),
					/* @__PURE__ */ (0, K.jsx)("div", {
						className: "gsheet-stage",
						"data-flow": b,
						style: { "--k": y.length },
						children: y.map((t, n) => {
							let r = ma(e, t.shot);
							return /* @__PURE__ */ (0, K.jsxs)("span", {
								className: "gsheet-fig",
								"data-stale": r || void 0,
								style: { zIndex: y.length - n },
								children: [/* @__PURE__ */ (0, K.jsxs)("span", {
									className: "gsheet-shot",
									children: [r && /* @__PURE__ */ (0, K.jsx)("span", {
										className: "gsheet-old",
										"data-tip": u("gallery.stale.why"),
										children: u("gallery.stale")
									}), /* @__PURE__ */ (0, K.jsx)("img", {
										src: t.shot.url,
										width: t.shot.w,
										height: t.shot.h,
										alt: "",
										onLoad: n ? void 0 : () => S(!0),
										onError: n ? void 0 : () => S(!0)
									})]
								}), t.label && /* @__PURE__ */ (0, K.jsx)("span", {
									className: "gsheet-cap",
									children: t.label
								})]
							}, n);
						})
					}),
					/* @__PURE__ */ (0, K.jsxs)("div", {
						className: "gsheet-body",
						inert: !A,
						children: [
							/* @__PURE__ */ (0, K.jsxs)("span", {
								className: "gsheet-head",
								children: [/* @__PURE__ */ (0, K.jsx)(Ra, {
									className: "gsheet-file",
									title: t.title,
									file: t.file
								}), w > 1 && /* @__PURE__ */ (0, K.jsx)("span", {
									className: "gsheet-n",
									children: u("board.count", { n: w })
								})]
							}),
							t.names.length > 0 && /* @__PURE__ */ (0, K.jsx)(za, {
								className: "gsheet-fns",
								names: t.names,
								lines: Ja
							}),
							t.pkg && /* @__PURE__ */ (0, K.jsxs)("span", {
								className: "gsheet-loc",
								children: [t.mod && /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("b", {
									className: "gsheet-mod",
									children: t.mod
								}), " "] }), t.pkg]
							}),
							/* @__PURE__ */ (0, K.jsx)("span", {
								className: "gsheet-foot",
								children: /* @__PURE__ */ (0, K.jsxs)("button", {
									className: "gsheet-go",
									type: "button",
									onClick: c,
									children: [/* @__PURE__ */ (0, K.jsx)("span", { children: u("gallery.sheet.open") }), /* @__PURE__ */ (0, K.jsx)(Qa, {})]
								})
							})
						]
					}),
					/* @__PURE__ */ (0, K.jsx)("button", {
						className: "icon-btn gsheet-x",
						type: "button",
						inert: !A,
						onClick: a,
						"aria-label": u("gallery.sheet.close"),
						"data-tip": u("gallery.sheet.close"),
						children: /* @__PURE__ */ (0, K.jsx)($a, {})
					})
				]
			}),
			/* @__PURE__ */ (0, K.jsx)("div", {
				ref: g,
				className: "gsheet-fly",
				"aria-hidden": "true"
			})
		]
	}), document.body);
}
// src/components/Gallery.tsx
var po = oa(k);
function mo(e) {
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
var ho = mo("0px"), go = mo("200% 0px"), _o = [], vo = (0, V.memo)(function({ text: e, view: t, stale: n = !1, near: r = !0, shown: i = !0, onOpen: a, onLost: o }) {
	let c = t.status === "done" ? [t.front[1]?.image ?? null, t.front[2]?.image ?? null] : _o, { phrase: l, daemonText: u } = s(), d = t.status === "done" ? "done" : t.status === "error" ? "failed" : "loading", [f, p] = (0, V.useState)(!1), [m, h] = Ba(i, t.status === "error" || t.status === "done" && f), g = t.status !== "done" || t.image.w <= t.image.h, _ = t.status === "done" ? t.sheets : 0, v = t.status === "error" ? u(t.failure) : "";
	return /* @__PURE__ */ (0, K.jsx)("article", {
		className: "gcard",
		"data-state": d,
		"data-stale": n || void 0,
		"aria-busy": d === "loading",
		children: /* @__PURE__ */ (0, K.jsxs)("button", {
			className: "gcard-hit",
			type: "button",
			"aria-haspopup": "dialog",
			onClick: (e) => a?.(e.detail === 0),
			children: [/* @__PURE__ */ (0, K.jsx)("span", {
				className: "gcard-cover",
				"data-veil": m,
				onAnimationEnd: h,
				children: t.status === "error" ? /* @__PURE__ */ (0, K.jsxs)("span", {
					className: "gcard-fail",
					children: [
						/* @__PURE__ */ (0, K.jsx)(Ia, {}),
						/* @__PURE__ */ (0, K.jsx)("span", {
							className: "gcard-fail-t",
							children: l("gallery.failed")
						}),
						v && /* @__PURE__ */ (0, K.jsx)("span", {
							className: "gcard-fail-why",
							children: v
						})
					]
				}) : t.status === "done" && /* @__PURE__ */ (0, K.jsxs)("span", {
					className: "gcard-stack",
					"data-o": g ? "tall" : "wide",
					children: [["r", "l"].slice(0, c.filter(Boolean).length).map((e) => {
						let t = i ? c[e === "r" ? 0 : 1] : null;
						return /* @__PURE__ */ (0, K.jsx)("span", {
							className: "gcard-ghost",
							"data-g": e,
							children: t && /* @__PURE__ */ (0, K.jsx)("img", {
								src: t.url,
								width: t.w,
								height: t.h,
								alt: "",
								decoding: "async"
							})
						}, e);
					}), /* @__PURE__ */ (0, K.jsx)("span", {
						className: "gcard-shot",
						children: r && /* @__PURE__ */ (0, K.jsx)("img", {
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
			}), /* @__PURE__ */ (0, K.jsxs)("span", {
				className: "gcard-body",
				children: [
					/* @__PURE__ */ (0, K.jsxs)("span", {
						className: "gcard-head",
						children: [
							/* @__PURE__ */ (0, K.jsx)(Ra, {
								className: "gcard-file",
								title: e.title,
								file: e.file
							}),
							_ > 1 && /* @__PURE__ */ (0, K.jsx)("span", {
								className: "gcard-n",
								children: l("board.count", { n: _ })
							}),
							n && /* @__PURE__ */ (0, K.jsx)("span", {
								className: "gcard-old",
								"data-tip": l("gallery.stale.why"),
								children: l("gallery.stale")
							})
						]
					}),
					e.names.length > 0 && /* @__PURE__ */ (0, K.jsx)(za, {
						className: "gcard-fns",
						names: e.names
					}),
					e.pkg != null && /* @__PURE__ */ (0, K.jsxs)("span", {
						className: "gcard-loc",
						children: [e.mod && /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("b", {
							className: "gcard-mod",
							children: e.mod
						}), " "] }), /* @__PURE__ */ (0, K.jsx)("span", {
							className: "gcard-pkg",
							children: e.pkg
						})]
					})
				]
			})]
		})
	});
}), yo = (0, V.memo)(function({ f: e, order: t, text: n, cards: r, onOpen: i }) {
	let a = (0, V.useRef)(null), o = fa(e), s = (0, V.useSyncExternalStore)(r.subscribe, () => r.get(o)), [c, l] = (0, V.useState)(!1), u = (0, V.useMemo)(() => c ? null : pa(e), [c, e]), d = !!u, f = u ?? s, [p, m] = (0, V.useState)(!1), [h, g] = (0, V.useState)(!1);
	(0, V.useEffect)(() => {
		let n = a.current, i = ho().add(n, (n) => {
			g(n), n ? d || r.want(o, e.path, t) : r.drop(o);
		}), s = go().add(n, m);
		return () => {
			i(), s(), r.drop(o);
		};
	}, [
		o,
		t,
		r,
		d
	]);
	let _ = (0, V.useCallback)((t) => i(e, t), [i, e]), v = (0, V.useCallback)(() => d ? l(!0) : r.lost(o, e.path, t), [
		d,
		r,
		o,
		e,
		t
	]), y = f.status === "done" && ma(e, f.image);
	return /* @__PURE__ */ (0, K.jsx)("div", {
		ref: a,
		className: "gcard-slot",
		"data-path": e.path,
		children: /* @__PURE__ */ (0, K.jsx)(vo, {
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
function bo(e) {
	let t = la(e), n = ba(e.map((e) => e.module)), r = Sa(da(e).map((e) => ({
		f: e,
		pkg: ua(e, t)
	}))), i = 0;
	return r.map((e) => ({
		name: e.name,
		rows: e.items.map(({ f: t, pkg: r }) => {
			let a = sa(t), o = Pe(t.module);
			return {
				f: t,
				order: i++,
				text: {
					title: ha(a),
					file: a,
					names: _a(t.functions, a),
					mod: e.name == null ? xa(o, t.module, r, n) : "",
					pkg: e.name == null ? r : null
				}
			};
		})
	}));
}
async function xo(e, { phrase: t, daemonText: n }) {
	if (e.path === U(z.st)) {
		Ke();
		return;
	}
	let r = await N("/viewer/open", { file: e.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	r.ok || I(n(r.message) || t("open.cannot"));
}
var So = (0, V.memo)(function({ files: e, ready: t, cards: n, onOpen: r }) {
	let { phrase: i } = s(), a = (0, V.useMemo)(() => e ? bo(e) : null, [e]);
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "gallery-in",
		children: [/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "gallery-head",
			children: [
				/* @__PURE__ */ (0, K.jsx)("h1", {
					className: "gallery-title",
					children: i("gallery.title")
				}),
				e && /* @__PURE__ */ (0, K.jsx)("span", {
					className: "gallery-n",
					children: e.length
				}),
				/* @__PURE__ */ (0, K.jsx)("span", {
					className: "gallery-sort",
					children: i("gallery.sort")
				})
			]
		}), !a || !t && !a.length ? /* @__PURE__ */ (0, K.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.loading")
		}) : a.length ? a.map((e) => /* @__PURE__ */ (0, K.jsxs)("section", {
			className: "gallery-group",
			children: [/* @__PURE__ */ (0, K.jsxs)("h2", {
				className: "gallery-ghead",
				children: [e.name ?? i("gallery.other"), /* @__PURE__ */ (0, K.jsx)("span", { children: e.rows.length })]
			}), /* @__PURE__ */ (0, K.jsx)("div", {
				className: "gallery-grid",
				children: e.rows.map((e) => /* @__PURE__ */ (0, K.jsx)(yo, {
					f: e.f,
					order: e.order,
					text: e.text,
					cards: n,
					onOpen: r
				}, e.f.path))
			})]
		}, e.name ?? "")) : /* @__PURE__ */ (0, K.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.none")
		})]
	});
});
function Co({ shown: e, state: t, draw: n, host: r }) {
	let i = s(), a = Be(), { element: c, place: l } = o(r), u = (0, V.useRef)({
		gallery: 0,
		board: 0,
		over: !1
	});
	(0, V.useLayoutEffect)(() => {
		if (!t) return;
		let e = Ve();
		e.open && (t.screen === "focus" || U(t) !== e.openedOver) && Ke();
	}, [n]), (0, V.useLayoutEffect)(() => {
		if (!c) return;
		let n = We();
		if (G(e), c.hidden = !e, e === n) return;
		let r = t?.screen === "board" || t?.screen === "vacant";
		if (e) {
			Qe(), r && (u.current.board = scrollY), u.current.over = r;
			let e = u.current.gallery;
			queueMicrotask(() => scrollTo(0, e));
		} else if (u.current.gallery = scrollY, u.current.over && r && U(t) === Ve().openedOver) {
			let e = u.current.board;
			queueMicrotask(() => scrollTo(0, e));
		}
	}, [e, c]), (0, V.useLayoutEffect)(() => {
		po.pause(!e || !!a.sheet);
	}, [e, a.sheet]), (0, V.useEffect)(() => {
		a.sheet && (!e || a.files && !a.files.some((e) => e.path === a.sheet.path)) && Xe();
	}, [
		e,
		a.files,
		a.sheet
	]);
	let d = (0, V.useRef)(i);
	d.current = i;
	let f = (0, V.useCallback)((e, t) => qe(e.path, t), []), p = e && a.sheet ? a.files?.find((e) => e.path === a.sheet.path) ?? null : null;
	return l(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)(So, {
		files: a.files,
		ready: a.ready,
		cards: po,
		onOpen: f
	}), p && /* @__PURE__ */ (0, K.jsx)(To, {
		f: p,
		files: a.files,
		closing: a.sheet.closing,
		byKey: a.sheet.byKey,
		onOpen: () => xo(p, d.current)
	}, p.path)] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("section", {
		id: "galleryView",
		className: "gallery",
		ref: e,
		children: t
	}));
}
function wo(e, t) {
	let n = sa(e), r = Pe(e.module);
	return {
		title: ha(n),
		file: n,
		names: _a(e.functions, n),
		pkg: ua(e, []),
		mod: xa(r, e.module, ua(e, la(t)), ba(t.map((e) => e.module)))
	};
}
function To({ f: e, files: t, closing: n, byKey: r, onOpen: i }) {
	let a = fa(e), o = (0, V.useSyncExternalStore)(po.subscribe, () => po.get(a)), s = (0, V.useMemo)(() => pa(e), [e]), c = s ?? o;
	(0, V.useEffect)(() => {
		s || po.urgent(a, e.path);
	}, [a]);
	let l = (0, V.useMemo)(() => wo(e, t), [e, t]);
	return /* @__PURE__ */ (0, K.jsx)(fo, {
		file: e,
		text: l,
		view: c,
		closing: n,
		byKey: r,
		onClose: Je,
		onClosed: Xe,
		onOpen: i,
		onReopen: Ye
	});
}
function Eo({ on: e, count: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n);
	return (0, V.useLayoutEffect)(() => {
		i && (i.classList.toggle("on", e), e ? i.setAttribute("aria-current", "page") : i.removeAttribute("aria-current"));
	}, [i, e]), (0, V.useLayoutEffect)(() => {
		if (!i) return;
		let t = () => {
			e || Ge();
		};
		return i.addEventListener("click", t), () => i.removeEventListener("click", t);
	}, [i, e]), a(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)(rt, {}),
		/* @__PURE__ */ (0, K.jsx)("span", {
			className: "rail-open-t",
			children: r("rail.all")
		}),
		t != null && /* @__PURE__ */ (0, K.jsx)("span", {
			className: "rail-all-n",
			children: t
		})
	] }), (t, n) => /* @__PURE__ */ (0, K.jsx)("button", {
		className: e ? "rail-all on" : "rail-all",
		id: "railAll",
		ref: t,
		type: "button",
		children: n
	}));
}
// src/components/NotificationCapsule.tsx
var Do = (0, V.memo)(function({ content: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = (0, V.useSyncExternalStore)(oe, F), { error: c, log: l, once: u } = e ?? a, d = !!(c.trim() || l.trim()) || !!u;
	(0, V.useLayoutEffect)(() => {
		r?.classList.toggle("on", d);
	}, [r, d]);
	let [f, ...p] = u ? u.text.split(/(?<=[.。])\s+/) : [];
	return i(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsxs)("div", {
		className: "cap-once",
		id: "capOnce",
		hidden: !u,
		children: [/* @__PURE__ */ (0, K.jsx)("span", {
			id: "capOnceText",
			children: u && /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("b", { children: f }), p.length ? " " + p.join(" ") : null] })
		}), /* @__PURE__ */ (0, K.jsx)("button", {
			className: "cap-x",
			id: "capOnceX",
			type: "button",
			"data-tip": n("capsule.dismiss"),
			"aria-label": n("capsule.dismiss"),
			onClick: te,
			children: /* @__PURE__ */ (0, K.jsx)("svg", {
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.6",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, K.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
			})
		})]
	}), /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "cap-main",
		children: [/* @__PURE__ */ (0, K.jsx)("div", {
			id: "sel",
			className: c ? "error" : "",
			children: c
		}), /* @__PURE__ */ (0, K.jsx)("div", {
			className: "log",
			id: "log",
			children: l
		})]
	})] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
		className: "capsule",
		id: "strip",
		ref: e,
		role: "status",
		children: t
	}));
}), Oo = 300 / 360, ko = .25, Ao = .5, jo = .85, Mo = (e) => e.kind + "|" + JSON.stringify(e.text), No = (e) => e.replace(/Previews?$/, "") || e;
function Po(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.cards) for (let n of e.specs) {
		if (n.kind !== "size") continue;
		let e = Mo(n);
		t.set(e, (t.get(e) ?? 0) + 1);
	}
	let n = [...t].sort((e, t) => t[1] - e[1])[0];
	return n && n[1] >= 2 ? n[0] : null;
}
function Fo(e) {
	let t = Math.max(...e);
	return t < 120 ? 1 : Math.min(Oo, Math.max(Ao, 480 / t));
}
var Io = (e, t) => e * t > 480.5;
function Lo(e, t, n, r) {
	let i = (t) => e.reduce((e, n) => e + Math.max(n * t, 100), 0) + n * (e.length - 1);
	if (i(r) <= t) return {
		s: r,
		w: i(r),
		wrap: !1
	};
	if (i(.25) > t) return {
		s: Math.min(r, ...e.map((e) => e * .25 >= 100 ? ko : 100 / e)),
		w: t,
		wrap: !0
	};
	let a = ko, o = r;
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
function Ro(e, t, n) {
	let r = e.reduce((e, n) => e + Math.max(n * t, 100), 0) + n * Math.max(0, e.length - 1);
	return Math.max(160, r);
}
function zo(e, t, n, r) {
	let i = (e, t) => e.reduce((e, n) => e + Ro(n.ws, n.cap * t, r), 0) + n * Math.max(0, e.length - 1), a = (e) => {
		if (e.length === 1) {
			let { s: n, w: i, wrap: a } = Lo(e[0].ws, t, r, e[0].cap);
			return [{
				s: n,
				w: a ? t : Math.max(160, i),
				wrap: a
			}];
		}
		if (i(e, 1) <= t) return e.map((e) => ({
			s: e.cap,
			w: Ro(e.ws, e.cap, r),
			wrap: !1
		}));
		let n = jo, a = 1;
		for (let r = 0; r < 24; r++) {
			let r = (n + a) / 2;
			i(e, r) <= t ? n = r : a = r;
		}
		return e.map((e) => {
			let t = e.cap * n;
			return {
				s: t,
				w: Ro(e.ws, t, r),
				wrap: !1
			};
		});
	}, o = [], s = [];
	for (let n of e) {
		if (s.length > 0) {
			let e = [...s, n];
			if (i(e, 1) > t) {
				if (i(e, .85) <= t && e.every((e) => e.cap * .85 >= .25)) {
					o.push(...a(e)), s = [];
					continue;
				}
				o.push(...a(s)), s = [n];
				continue;
			}
		}
		s.push(n);
	}
	return s.length > 0 && o.push(...a(s)), o;
}
// src/components/PreviewBoard.tsx
var Bo = {
	cursor: null,
	returned: null
}, Vo = (e, t) => e.groups.flatMap((e) => e.cards).find((e) => e.index === t), Ho = 360, Uo = 640, Wo = 120, Go = /* @__PURE__ */ new Map();
function Ko(e, t) {
	let n = t.cards.map((t) => {
		let n = e + "|" + t.previewId, r = Go.get(n);
		return t.widthDp && t.heightDp && Go.set(n, [t.widthDp, t.heightDp]), [t.widthDp || r?.[0], t.heightDp || r?.[1]];
	}), r = n.filter(([e, t]) => e && t).sort((e, t) => t[0] - e[0])[0];
	return n.map(([e, n], i) => {
		let a = t.cards[i].failure && r;
		return [e || (a ? r[0] : Ho), n || (a ? r[1] : Uo)];
	});
}
function qo(e, t, n) {
	let r = Math.floor(e.getBoundingClientRect().width) || e.clientWidth;
	if (!r) return 0;
	let i = e.querySelectorAll(":scope > .group"), a = i[0]?.querySelector(".board"), o = parseFloat(getComputedStyle(e).columnGap) || 40, s = a && parseFloat(getComputedStyle(a).columnGap) || 24, c = t.groups.map((e) => Ko(t.file, e)), l = zo(c.map((e) => ({
		ws: e.map((e) => e[0]),
		cap: Fo(e.map((e) => e[1]))
	})), r, o, s);
	return t.groups.forEach((t, r) => {
		let a = i[r];
		if (!a) return;
		let o = c[r], { s, w: u, wrap: d } = l[r];
		a.style.width = d ? "100%" : u + "px", a.querySelector(".board").classList.toggle("spill", d);
		let f = a.querySelector(".gn"), p = t.cards.some((e) => e.dpGuess);
		f.dataset.tip = t.name + "\n" + (p ? "≈" : "") + Math.round(s * 100) + "% — " + n("zoom.tip.real") + (p ? "\n" + n("board.scale.guess") : ""), t.cards.forEach((t, n) => {
			let r = e.querySelector(`.card[data-i="${t.index}"]`);
			if (!r) return;
			let [i, a] = o[n], c = Math.max(i * s, 100), l = Io(a, s);
			r.style.width = c + "px", r.querySelector(".cstage").classList.toggle("clip", l);
			let u = r.querySelector(".cstage img");
			u.style.width = i * s + "px", u.style.aspectRatio = `auto ${i} / ${a}`;
			let d = r.querySelector(".ph"), f = l ? 480 : Math.max(Wo, a * s);
			d.style.width = c + "px", d.style.height = f + "px";
		});
	}), r;
}
var Jo = (e) => /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 12 12",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.1",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: e
}), Yo = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("rect", {
	x: "3.25",
	y: "1.25",
	width: "5.5",
	height: "9.5",
	rx: "1.2"
}), /* @__PURE__ */ (0, K.jsx)("path", { d: "M5.25 9h1.5" })] }), Xo = {
	portrait: Jo(Yo),
	landscape: Jo(/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "1.25",
		y: "3",
		width: "9.5",
		height: "6",
		rx: "1.2"
	})),
	device: Jo(Yo),
	dark: Jo(/* @__PURE__ */ (0, K.jsx)("path", { d: "M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" })),
	font: /* @__PURE__ */ (0, K.jsx)("span", {
		className: "aa",
		children: "Aa"
	}),
	locale: Jo(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("circle", {
		cx: "6",
		cy: "6",
		r: "4.75"
	}), /* @__PURE__ */ (0, K.jsx)("path", { d: "M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" })] })),
	api: Jo(/* @__PURE__ */ (0, K.jsx)("path", { d: "M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" })),
	systemUi: Jo(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "3.25",
		y: "1.25",
		width: "5.5",
		height: "9.5",
		rx: "1.2"
	}), /* @__PURE__ */ (0, K.jsx)("path", { d: "M3.5 3.25h5" })] }))
}, Zo = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "currentColor",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" })
});
function Qo({ specs: e, dim: t }) {
	let { daemonText: n } = s();
	return /* @__PURE__ */ (0, K.jsx)(K.Fragment, { children: e.map((e, r) => {
		let i = n(e.text), [a, o] = e.kind === "size" ? i.split("×").map(Number) : [], s = e.kind === "size" ? a > o ? "landscape" : "portrait" : e.kind;
		return /* @__PURE__ */ (0, K.jsxs)("span", {
			className: t && Mo(e) === t ? "spec dim" : "spec",
			children: [Xo[s] ?? null, /* @__PURE__ */ (0, K.jsxs)("span", { children: [i, e.kind === "size" && /* @__PURE__ */ (0, K.jsx)("span", {
				className: "unit",
				children: "dp"
			})] })]
		}, r);
	}) });
}
function $o({ text: e }) {
	let { phrase: t } = s(), [n, r] = (0, V.useState)(!1), i = (0, V.useRef)(void 0);
	return (0, V.useEffect)(() => () => clearTimeout(i.current), []), /* @__PURE__ */ (0, K.jsxs)("button", {
		className: "copy",
		type: "button",
		"aria-label": t(n ? "card.copied" : "card.copyError"),
		onClick: () => {
			navigator.clipboard?.writeText(e).catch(() => {}), r(!0), clearTimeout(i.current), i.current = setTimeout(() => r(!1), 1500);
		},
		children: [/* @__PURE__ */ (0, K.jsxs)("span", {
			className: "copy-l",
			children: [/* @__PURE__ */ (0, K.jsx)("span", {
				"aria-hidden": "true",
				"data-on": !n || void 0,
				children: t("card.copyError")
			}), /* @__PURE__ */ (0, K.jsx)("span", {
				"aria-hidden": "true",
				"data-on": n || void 0,
				children: t("card.copied")
			})]
		}), /* @__PURE__ */ (0, K.jsx)("span", {
			className: "sr-only",
			"aria-live": "polite",
			children: n ? t("card.copied") : ""
		})]
	});
}
var es = (0, V.memo)(function({ card: e, fn: t, specs: n = e.specs, common: r = null, cursor: i = !1, returned: a = !1, actions: o }) {
	let { phrase: c, daemonText: l } = s(), u = (0, V.useRef)(null), d = (0, V.useRef)(null), f = (0, V.useRef)(null), p = (0, V.useRef)(null), m = (0, V.useRef)(null), [h, g] = (0, V.useState)(!1), _ = !!(e.ok && e.imageUrl);
	(0, V.useLayoutEffect)(() => {
		if (!o) return;
		let t = new AbortController();
		return o.point(e.index, {
			stage: u.current,
			img: d.current,
			box: f.current,
			pick: p.current,
			marks: m.current
		}, t.signal), () => t.abort();
	}, [o, e.index]), (0, V.useLayoutEffect)(() => {
		let t = d.current;
		if (_) {
			if (t.dataset.url !== e.imageUrl) {
				let n = !!(t.getAttribute("src") && !t.hidden && t.naturalWidth);
				he(t, e.imageUrl), f.current.classList.remove("on"), p.current.hidden = !0, n || (t.complete && t.naturalWidth ? (t.style.transition = "none", g(!0), requestAnimationFrame(() => {
					t.style.transition = "";
				})) : g(!1));
			} else t.complete && t.naturalWidth && g(!0);
			t.hidden = !1;
		} else t.hidden = !0, g(!1);
	}, [_, e.imageUrl]);
	let v = !_ && e.failure ? l(e.failure) : null, y = e.isFocus && !i;
	return /* @__PURE__ */ (0, K.jsxs)("article", {
		"data-i": e.index,
		"data-fn": t,
		className: [
			"card",
			e.isFocus && "focus",
			e.stale && "stale",
			i && "cursor",
			a && "returned"
		].filter(Boolean).join(" "),
		children: [/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "cstage",
			ref: u,
			children: [
				/* @__PURE__ */ (0, K.jsx)("img", {
					alt: "",
					hidden: !0,
					ref: d,
					className: h ? "in" : void 0,
					onLoad: () => g(!0)
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "marks",
					"aria-hidden": "true",
					ref: m
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "box",
					ref: f
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "box pick",
					hidden: !0,
					ref: p
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: v ? "ph bad" : "ph",
					hidden: _,
					"data-tip": v ?? "",
					children: v ? /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
						/* @__PURE__ */ (0, K.jsx)(Ia, {}),
						/* @__PURE__ */ (0, K.jsx)("span", {
							className: "t",
							children: c("gallery.failed")
						}),
						/* @__PURE__ */ (0, K.jsx)("span", {
							className: "why",
							children: v
						}),
						/* @__PURE__ */ (0, K.jsx)($o, { text: v })
					] }) : /* @__PURE__ */ (0, K.jsx)("span", { children: c("card.waiting") })
				})
			]
		}), /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "cap",
			children: [/* @__PURE__ */ (0, K.jsxs)("div", {
				className: "cap1",
				children: [
					y && /* @__PURE__ */ (0, K.jsx)("i", { className: "dot" }),
					e.label ? /* @__PURE__ */ (0, K.jsx)("span", {
						className: "fn",
						"data-tip": e.label + "\n" + e.title,
						children: e.label
					}) : /* @__PURE__ */ (0, K.jsx)("span", {
						className: "specs lead",
						"data-tip": e.title,
						children: /* @__PURE__ */ (0, K.jsx)(Qo, {
							specs: n,
							dim: r
						})
					}),
					e.stale && /* @__PURE__ */ (0, K.jsx)("span", {
						className: "old",
						"data-tip": c("gallery.stale.why"),
						children: c("gallery.stale")
					}),
					/* @__PURE__ */ (0, K.jsxs)("button", {
						className: "go",
						type: "button",
						"data-tip": c("card.go.tip"),
						onClick: () => {
							x(e.index), o?.open(e.index);
						},
						children: [Zo, /* @__PURE__ */ (0, K.jsx)("span", {
							className: "go-t",
							children: c("card.go")
						})]
					})
				]
			}), e.label && n.length > 0 && /* @__PURE__ */ (0, K.jsx)("span", {
				className: "specs",
				"data-tip": e.args,
				children: /* @__PURE__ */ (0, K.jsx)(Qo, {
					specs: n,
					dim: r
				})
			})]
		})]
	});
});
function ts({ group: e, common: t = null, marks: n = Bo, actions: r }) {
	let { phrase: i } = s(), a = e.cards.length, o = a === 1, c = (0, V.useMemo)(() => o ? [] : e.cards[0].specs.filter((t) => e.cards.every((e) => e.specs.some((e) => Mo(e) === Mo(t)))), [e.cards, o]), l = (0, V.useMemo)(() => new Set(c.map(Mo)), [c]);
	return /* @__PURE__ */ (0, K.jsxs)("section", {
		className: "group",
		"data-fn": e.name,
		children: [/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "ghead",
			children: [/* @__PURE__ */ (0, K.jsx)("span", {
				className: "gn",
				"data-tip": e.name,
				children: No(e.name)
			}), /* @__PURE__ */ (0, K.jsxs)("span", {
				className: "m",
				children: [
					!o && /* @__PURE__ */ (0, K.jsx)("span", { children: i("board.count", { n: a }) }),
					!o && c.length > 0 && /* @__PURE__ */ (0, K.jsx)(Qo, { specs: c }),
					e.failed > 0 && /* @__PURE__ */ (0, K.jsx)("span", {
						className: "bad",
						children: i("board.failed", { n: e.failed })
					})
				]
			})]
		}), /* @__PURE__ */ (0, K.jsx)("div", {
			className: "gbody",
			children: /* @__PURE__ */ (0, K.jsx)("div", {
				className: "board",
				children: e.cards.map((i) => {
					let a = o ? i.specs : i.specs.filter((e) => !l.has(Mo(e)));
					return /* @__PURE__ */ (0, K.jsx)(es, {
						card: i,
						fn: e.name,
						specs: a,
						common: t,
						cursor: n.cursor === i.index,
						returned: n.returned === i.index,
						actions: r
					}, i.index);
				})
			})
		})]
	});
}
function ns({ board: e, screen: t, hosts: n, actions: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n?.cards), [l, u] = (0, V.useState)(null), f = n?.view ?? l, p = (0, V.useSyncExternalStore)(C, d), m = (0, V.useRef)({
		board: null,
		live: null
	}), g = (0, V.useMemo)(() => {
		let n = m.current;
		if (t === "focus" && e) return n.live = Vo(e, e.focus)?.imageUrl ?? null, n.board;
		let r = e && Vo(e, e.focus);
		return e && n.board?.file === e.file && n.live && r?.imageUrl === n.live ? {
			...n.board,
			focus: e.focus
		} : (n.board = e, n.live = null, e);
	}, [e, t]), v = g ? g.file + "|" + g.groups.map((e) => e.cards.map((e) => e.previewId).join(",")).join("|") : "";
	(0, V.useLayoutEffect)(() => {
		h();
	}, [v]);
	let y = (0, V.useRef)(g), b = (0, V.useRef)(i), x = (0, V.useRef)(0);
	y.current = g, b.current = i, (0, V.useLayoutEffect)(() => {
		f && (t !== null && (f.hidden = t !== "board"), t !== "focus" && (w(g), g && a && (x.current = qo(a, g, i) || x.current)));
	}, [
		g,
		t,
		f,
		a
	]), (0, V.useEffect)(() => {
		if (!a) return;
		let e = () => {
			y.current && (x.current = qo(a, y.current, b.current) || x.current);
		}, t = new ResizeObserver(() => {
			let t = Math.floor(a.getBoundingClientRect().width) || a.clientWidth;
			t && t !== x.current && e();
		});
		return t.observe(a), _(e), () => {
			t.disconnect(), _(() => {});
		};
	}, [a]);
	let S = (0, V.useMemo)(() => g ? Po(g.groups) : null, [g]), T = g && /* @__PURE__ */ (0, K.jsx)(V.Fragment, { children: g.groups.map((e, t) => /* @__PURE__ */ (0, K.jsx)(ts, {
		group: e,
		common: S,
		marks: p,
		actions: r
	}, t)) }, v);
	return n ? c(T, () => null) : /* @__PURE__ */ (0, K.jsx)("section", {
		id: "boardView",
		ref: u,
		children: c(T, (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
			className: "board",
			id: "cards",
			ref: e,
			children: t
		}))
	});
}
// src/components/StaleBanner.tsx
function rs({ rows: e, host: t }) {
	let { daemonText: n } = s(), { element: r, place: i } = o(t), a = (0, V.useRef)([]);
	e?.length && (a.current = e);
	let c = !!e?.length;
	return (0, V.useLayoutEffect)(() => {
		r && e && (r.classList.toggle("on", c), t && document.body.classList.toggle("stale", c));
	}, [
		r,
		t,
		e,
		c
	]), i(/* @__PURE__ */ (0, K.jsx)("div", {
		className: "in",
		children: /* @__PURE__ */ (0, K.jsx)("div", {
			className: "rows",
			id: "staleRows",
			children: a.current.map((e, t) => /* @__PURE__ */ (0, K.jsxs)("div", {
				className: "row",
				children: [/* @__PURE__ */ (0, K.jsx)("span", {
					className: "head",
					children: n(e.head)
				}), /* @__PURE__ */ (0, K.jsx)("span", {
					className: "why",
					children: e.why.map(n).join(" · ")
				})]
			}, t))
		})
	}), (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
		className: "stalebar",
		id: "staleBar",
		ref: e,
		children: t
	}));
}
// src/components/StatusPill.tsx
function is({ state: e, connection: t = null, host: n, bar: r }) {
	let { phrase: i, daemonText: a } = s(), { element: c, place: l } = o(n), u = e?.timing.find((e) => e.head), d = !!e?.timing.some((e) => e.over), f = !!e && (!!e.error || e.stale.length > 0 || !!e.board?.groups.some((e) => e.failed)), p = e ? e.busy ? "busy" : f ? "error" : d ? "over" : u ? "idle" : "none" : "none", m = e ? e.busy ? a(e.boardNote) : u ? u.text : "" : "";
	t === "restarting" && (p = "busy", m = i("status.restarting")), t === "lost" && (p = "error", m = i("status.lost.short"));
	let h = t === "restarting" || t !== "lost" && !!e?.busy;
	return (0, V.useLayoutEffect)(() => {
		c && (e || t) && (c.dataset.state = p);
	}, [
		c,
		e,
		t,
		p
	]), (0, V.useLayoutEffect)(() => {
		r && (e || t) && r.classList.toggle("busy", h);
	}, [
		r,
		e,
		t,
		h
	]), l(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)("span", {
			className: "st-dot",
			"aria-hidden": "true"
		}),
		/* @__PURE__ */ (0, K.jsx)("span", {
			className: "st-text",
			id: "statusText",
			children: m
		}),
		/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "pop",
			role: "tooltip",
			children: [
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "note",
					id: "note",
					children: a(e?.boardNote ?? null)
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "who",
					id: "who",
					children: a(e?.who ?? null)
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "settle",
					id: "settle",
					children: a(e?.settle ?? null)
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "timing",
					id: "timing",
					children: e?.timing.flatMap((e, t) => [/* @__PURE__ */ (0, K.jsx)("span", {
						className: e.over ? "over" : void 0,
						children: a(e.label)
					}, `k${t}`), /* @__PURE__ */ (0, K.jsx)("b", {
						className: e.over ? "over" : void 0,
						children: e.text
					}, `v${t}`)])
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "where",
					id: "where",
					children: e ? location.host : ""
				})
			]
		})
	] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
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
function as(e, t, n) {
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
var os = "[data-tip], [data-tip-card]", ss = 6, cs = 8, ls = (e) => e.hasAttribute("data-tip-card") ? "card" : "tip";
function us(e) {
	let t = e instanceof Element ? e.closest(os) : null;
	return t && (ls(t) === "card" || t.dataset.tip) ? t : null;
}
function ds(e = document.body) {
	let t = e.ownerDocument, n = t.defaultView, r = t.documentElement;
	if (r.hasAttribute("data-tip-layer")) return () => {};
	r.setAttribute("data-tip-layer", "");
	let i = t.createElement("div");
	i.className = "tip", i.setAttribute("aria-hidden", "true");
	let a = t.createElement("div");
	a.id = "pvTipText", a.hidden = !0, e.append(i, a);
	let o = null, s = null, c = 0, l = null, u = (e) => {
		let t = e.getBoundingClientRect(), n = i.offsetWidth, a = i.offsetHeight, o = t.bottom + ss + a <= r.clientHeight - cs || t.top - ss - a < cs, s = o ? t.bottom + ss : t.top - ss - a, c = Math.max(cs, Math.min(t.left + t.width / 2 - n / 2, r.clientWidth - cs - n));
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
	}, m = (e) => parseFloat(n.getComputedStyle(r).getPropertyValue(e)) || 0, h = as({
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
			let n = us(e.target);
			n && h.hover(n, ls(n));
		}],
		["pointerout", (e) => {
			let n = us(e.target);
			n && v(n, e.relatedTarget) && (ls(n) === "card" && n.contains(t.activeElement) || h.unhover(n));
		}],
		["focusin", (e) => {
			let t = us(e.target);
			if (!t) return;
			if (ls(t) === "card") return h.hover(t, "card");
			g(t);
			let n = l != null && t.contains(l);
			t === e.target && !n && t.matches(":focus-visible") && h.hover(t, "tip");
		}],
		["focusout", (e) => {
			let t = us(e.target);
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
function fs() {
	return (0, V.useEffect)(() => ds(), []), null;
}
// src/components/PointOverlay.tsx
var ps = {
	choose() {},
	cancel() {},
	follow() {},
	pick() {},
	peek() {},
	jump() {},
	close() {}
}, Q = (e) => /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), ms = Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })), hs = Q(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
	/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "2",
		y: "3",
		width: "12",
		height: "10",
		rx: "1.5"
	}),
	/* @__PURE__ */ (0, K.jsx)("path", { d: "M2.5 11.5L6 8l2.5 2.5 2-2 3 3" }),
	/* @__PURE__ */ (0, K.jsx)("circle", {
		cx: "10.5",
		cy: "6",
		r: "0.75",
		fill: "currentColor",
		stroke: "none"
	})
] })), gs = {
	width: Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5" })),
	height: Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" })),
	size: Q(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("path", { d: "M2.5 6V2.5H6M10 13.5h3.5V10" }), /* @__PURE__ */ (0, K.jsx)("path", { d: "M2.5 2.5l11 11" })] })),
	padding: Q(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "2.5",
		y: "2.5",
		width: "11",
		height: "11",
		rx: "1.5"
	}), /* @__PURE__ */ (0, K.jsx)("rect", {
		x: "5.5",
		y: "5.5",
		width: "5",
		height: "5",
		rx: "0.5",
		strokeDasharray: "1.5 1.5"
	})] })),
	click: Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M5 2.5l7.5 4.8-3.4.9 2 3.4-1.6.9-2-3.4L5 11.5z" })),
	text: Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M3.5 3.5h9M8 3.5v9M6 12.5h4" })),
	color: Q(/* @__PURE__ */ (0, K.jsx)("path", { d: "M8 2.5S4 7 4 9.75a4 4 0 0 0 8 0C12 7 8 2.5 8 2.5z" }))
};
function _s(e) {
	let t = /#L(\d+)$/.exec(e), n = e.replace(/^@/, "").replace(/#L\d+$/, "");
	return t ? `${n.slice(n.lastIndexOf("/") + 1)}:${t[1]}` : n;
}
function vs(e, t) {
	let n = t && e.startsWith(t + "/") ? e.slice(t.length + 1) : e, r = n.lastIndexOf("/") + 1, i = n.indexOf("/src/");
	return (i > 0 && i < r ? n.slice(0, i) + "/…/" : n.slice(0, r)) + n.slice(r);
}
function ys(e, t) {
	let n = (e.uchain || e.chain || []).slice(-6).join(" › ");
	return (t.ref ? [
		t.ref,
		e.name,
		n
	] : [t.msg, n]).filter(Boolean).join("\n");
}
var bs = [.5, 3.2], xs = 2, Ss = (e) => String(Math.round(e * 10) / 10), Cs = () => typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, ws = (e) => {
	e.button === 0 && e.target.closest("button") && e.preventDefault();
};
function Ts({ row: e, here: t, actions: n, children: r }) {
	return /* @__PURE__ */ (0, K.jsxs)("li", {
		className: `pc-node${t ? " here" : ""}`,
		"data-id": e.id,
		children: [/* @__PURE__ */ (0, K.jsx)("div", {
			className: "pc-row",
			onMouseEnter: () => n.peek(e),
			onMouseLeave: () => n.peek(null),
			children: /* @__PURE__ */ (0, K.jsx)("button", {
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
function Es({ tree: e, actions: t, settled: n }) {
	let { ups: r, here: i, before: a, after: o, downs: s } = e, [c, l] = (0, V.useState)(null), [u, d] = (0, V.useState)(!1), f = (0, V.useRef)(null);
	(0, V.useLayoutEffect)(() => {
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
	let p = (e) => c?.at === e.id ? /* @__PURE__ */ (0, K.jsx)("div", {
		className: "pc-foldout",
		inert: !0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && (l(null), n());
		},
		children: /* @__PURE__ */ (0, K.jsx)("ul", {
			className: "pc-group",
			children: c.rows.map((e) => /* @__PURE__ */ (0, K.jsx)(Ts, {
				row: e,
				actions: t
			}, e.id))
		})
	}, `fold-${e.id}`) : void 0, m = (e) => /* @__PURE__ */ (0, K.jsx)(Ts, {
		row: e,
		actions: t,
		children: p(e)
	}, e.id), h = s.length ? /* @__PURE__ */ (0, K.jsx)("div", {
		className: u ? "pc-unfold" : void 0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && n();
		},
		children: /* @__PURE__ */ (0, K.jsx)("ul", {
			className: "pc-group",
			children: s.map(m)
		})
	}, `unfold-${i.id}`) : null, g = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		a.map(m),
		/* @__PURE__ */ (0, K.jsx)(Ts, {
			row: i,
			here: !0,
			actions: t,
			children: h
		}, i.id),
		o.map(m)
	] }), _ = Math.max(0, r.length - xs), v = r.slice(_).reduceRight((e, n) => /* @__PURE__ */ (0, K.jsx)(Ts, {
		row: n,
		actions: t,
		children: /* @__PURE__ */ (0, K.jsx)("ul", {
			className: "pc-group",
			children: e
		})
	}, n.id), g);
	return /* @__PURE__ */ (0, K.jsxs)("ul", {
		className: "pc-tree",
		children: [r.slice(0, _).map((e) => /* @__PURE__ */ (0, K.jsx)(Ts, {
			row: e,
			actions: t
		}, e.id)), v]
	});
}
function Ds({ say: e }) {
	let { phrase: t } = s();
	return e.copied === !1 ? e.again ? /* @__PURE__ */ (0, K.jsx)("button", {
		type: "button",
		className: "pc-rescue",
		"data-tip": t("point.card.retry.title", { ref: e.ref ?? "" }),
		onClick: e.again,
		children: t("point.card.retry")
	}) : /* @__PURE__ */ (0, K.jsx)("span", {
		className: "pc-rescue off",
		children: t("point.card.blocked")
	}) : null;
}
var Os = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" })
}), ks = Q(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("path", { d: "M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" }), /* @__PURE__ */ (0, K.jsx)("path", { d: "M8 4.5v9" })] }));
function As({ origin: e }) {
	let { phrase: t } = s();
	return e ? e === "compose" ? /* @__PURE__ */ (0, K.jsxs)("span", {
		className: "pc-chip compose",
		"data-tip": t("point.card.compose.title"),
		children: [Os, t("point.card.compose")]
	}) : e === "library" ? /* @__PURE__ */ (0, K.jsxs)("span", {
		className: "pc-chip library",
		"data-tip": t("point.card.library.title"),
		children: [ks, t("point.card.library")]
	}) : /* @__PURE__ */ (0, K.jsx)("span", {
		className: "pc-chip module",
		"data-tip": t("point.card.module.title", { module: e.module }),
		children: e.module
	}) : null;
}
function js({ box: e }) {
	let t = e.width > 0 && e.height > 0 ? e.width / e.height : 1, n = Math.min(bs[1], Math.max(bs[0], t));
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "pc-size",
		children: [/* @__PURE__ */ (0, K.jsx)("div", {
			className: "pc-glyph",
			children: /* @__PURE__ */ (0, K.jsx)("div", {
				className: `pc-shape${e.padded ? " padded" : ""}`,
				style: { "--ratio": n },
				children: e.padded && /* @__PURE__ */ (0, K.jsx)("i", {})
			})
		}), /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "pc-dims",
			children: [
				Ss(e.width),
				/* @__PURE__ */ (0, K.jsx)("i", { children: "×" }),
				Ss(e.height),
				/* @__PURE__ */ (0, K.jsx)("span", {
					className: "pc-unit",
					children: e.unit
				})
			]
		})]
	});
}
function Ms(e) {
	return e.sizes?.length ? e.sizes.length === 2 ? "size" : e.sizes[0] : e.color ? "color" : {
		padding: "padding",
		clickable: "click",
		text: "text"
	}[e.name] ?? null;
}
function Ns({ modifiers: e }) {
	let { phrase: t } = s();
	return /* @__PURE__ */ (0, K.jsx)("div", {
		className: "pc-mods",
		children: /* @__PURE__ */ (0, K.jsx)("ol", {
			className: "pc-scroll",
			tabIndex: 0,
			"aria-label": t("point.card.modifiers"),
			children: e.map((e, n) => {
				let r = Ms(e);
				return /* @__PURE__ */ (0, K.jsxs)("li", { children: [
					r ? /* @__PURE__ */ (0, K.jsx)("span", {
						className: "pc-kind",
						"data-tip": t(`point.card.kind.${r}`),
						"aria-label": t(`point.card.kind.${r}`),
						children: gs[r]
					}) : /* @__PURE__ */ (0, K.jsx)("span", { className: "pc-kind" }),
					/* @__PURE__ */ (0, K.jsx)("span", {
						className: "pc-mod-name",
						children: e.name
					}),
					(e.value || e.color) && /* @__PURE__ */ (0, K.jsxs)("span", {
						className: "pc-mod-value",
						"data-tip": e.value,
						children: [e.color && /* @__PURE__ */ (0, K.jsx)("i", {
							className: "pc-swatch",
							style: { background: e.color }
						}), /* @__PURE__ */ (0, K.jsx)("span", { children: e.value })]
					})
				] }, `${n}-${e.name}`);
			})
		})
	});
}
function Ps({ card: e, actions: t = ps }) {
	let { phrase: n } = s(), { node: r, say: i, box: a, tree: o, modifiers: c, previews: l, origin: u } = e, d = (0, V.useRef)(null), f = (0, V.useRef)(!1), p = (e) => {
		let t = d.current, n = t?.querySelector(".pc-node.here > .pc-row");
		if (!t || !n) return;
		let r = t.scrollTop + n.getBoundingClientRect().top - t.getBoundingClientRect().top - (t.clientHeight - n.offsetHeight) / 2;
		t.scrollTo({
			top: r,
			behavior: e && !Cs() ? "smooth" : "auto"
		});
	}, m = o?.here.id;
	(0, V.useLayoutEffect)(() => {
		p(f.current), f.current = !0;
	}, [m]);
	let [h, g] = (0, V.useState)(!1);
	(0, V.useEffect)(() => g(!1), [m, r.lineNumber]);
	let _ = i.file ? `${i.file.slice(i.file.lastIndexOf("/") + 1)}:${r.lineNumber}` : i.ref ? _s(i.ref) : "", v = l.length > 1, y = v ? n("point.card.previews", { n: l.length }) : l[0] && n("point.card.jump", { name: l[0].fn }), b = m ?? `${r.name}:${r.lineNumber}`;
	return /* @__PURE__ */ (0, K.jsx)("section", {
		className: "point-card",
		"aria-label": n("point.card.label"),
		onMouseDown: ws,
		children: /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "pc-body",
			children: [
				/* @__PURE__ */ (0, K.jsxs)("header", {
					className: "pc-head",
					children: [
						/* @__PURE__ */ (0, K.jsxs)("div", {
							className: "pc-id pc-swap",
							"data-tip": ys(r, i),
							children: [/* @__PURE__ */ (0, K.jsxs)("span", {
								className: "pc-nameline",
								children: [/* @__PURE__ */ (0, K.jsx)("span", {
									className: "pc-name",
									children: r.name || r.fileName
								}), /* @__PURE__ */ (0, K.jsx)(As, { origin: u })]
							}), i.ref && /* @__PURE__ */ (0, K.jsxs)("span", {
								className: "pc-refline",
								children: [/* @__PURE__ */ (0, K.jsx)("span", {
									className: "pc-ref",
									children: _
								}), /* @__PURE__ */ (0, K.jsx)(Ds, { say: i })]
							})]
						}, `id-${b}`),
						y && /* @__PURE__ */ (0, K.jsxs)("button", {
							type: "button",
							className: "pc-jump",
							"data-tip": y,
							"aria-label": y,
							"aria-expanded": v ? h : void 0,
							onClick: () => v ? g((e) => !e) : t.jump(l[0]),
							children: [hs, v && /* @__PURE__ */ (0, K.jsx)("span", { children: l.length })]
						}),
						/* @__PURE__ */ (0, K.jsx)("button", {
							type: "button",
							className: "pc-close",
							"data-tip": n("point.card.close"),
							"aria-label": n("point.card.close"),
							onClick: t.close,
							children: ms
						})
					]
				}),
				v && /* @__PURE__ */ (0, K.jsx)("div", {
					className: "pc-fold",
					"data-open": h || void 0,
					inert: !h,
					children: /* @__PURE__ */ (0, K.jsx)("ul", {
						className: "pc-previews",
						children: l.map((e) => /* @__PURE__ */ (0, K.jsx)("li", { children: /* @__PURE__ */ (0, K.jsxs)("button", {
							type: "button",
							className: "pc-preview",
							"data-tip": `${e.fn} — ${e.rel}`,
							onClick: () => t.jump(e),
							children: [hs, /* @__PURE__ */ (0, K.jsx)("span", { children: e.fn })]
						}) }, `${e.file}#${e.fn}`))
					})
				}),
				!i.ref && /* @__PURE__ */ (0, K.jsx)("p", {
					className: "pc-msg",
					children: i.msg
				}),
				o && /* @__PURE__ */ (0, K.jsx)("div", {
					className: "pc-panel pc-tree-panel",
					children: /* @__PURE__ */ (0, K.jsx)("div", {
						className: "pc-scroll",
						ref: d,
						children: /* @__PURE__ */ (0, K.jsx)(Es, {
							tree: o,
							actions: t,
							settled: () => p(!0)
						})
					})
				}),
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "pc-panel pc-detail",
					children: /* @__PURE__ */ (0, K.jsxs)("div", {
						className: "pc-detail-in pc-swap",
						children: [/* @__PURE__ */ (0, K.jsx)(js, { box: a }), c && c.length > 0 && /* @__PURE__ */ (0, K.jsx)(Ns, { modifiers: c })]
					}, `detail-${b}`)
				})
			]
		})
	});
}
function Fs({ room: e, shot: t, card: n, space: r }) {
	let i = t.left + t.width + r.gap;
	return {
		left: i + n.width <= e.right - r.edge ? i : Math.max(e.left + r.edge, t.left - r.gap - n.width),
		top: Math.max(r.edge, t.top)
	};
}
var Is = (e, t) => parseFloat(getComputedStyle(e).getPropertyValue(t)) || 0, Ls = (e) => {
	let t = document.getElementById(e);
	return t && !t.hidden && t.offsetWidth ? t.getBoundingClientRect() : null;
};
function Rs({ host: e, shot: t, leaving: n = !1, onLeft: r, children: i }) {
	let a = (0, V.useRef)(null), o = (0, V.useRef)(r);
	o.current = r;
	let [s, c] = (0, V.useState)(0), [l, u] = (0, V.useState)(!1);
	(0, V.useLayoutEffect)(() => {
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
	}, []), (0, V.useLayoutEffect)(() => {
		let n = a.current;
		if (!n) return;
		let r = {
			gap: Is(n, "--space-16"),
			edge: Is(n, "--space-8")
		}, i = 0, o = "", s = () => {
			let a = t(), c = e.getBoundingClientRect(), l = "hidden";
			if (a && a.width) {
				let t = Ls("rail"), i = Fs({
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
	}, [e, t]), (0, V.useEffect)(() => {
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
	return /* @__PURE__ */ (0, K.jsx)("div", {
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
function zs({ host: e, shot: t, card: n, actions: r }) {
	let i = (0, V.useRef)(/* @__PURE__ */ new WeakMap()), a = (0, V.useRef)(0), o = (0, V.useRef)(null), [s, c] = (0, V.useState)(!0), l = !!(e && t && n);
	e && t && n && (o.current = {
		host: e,
		shot: t,
		card: n
	}, s && c(!1));
	let u = o.current;
	return !u || s ? null : (i.current.has(u.shot) || i.current.set(u.shot, ++a.current), (0, pn.createPortal)(/* @__PURE__ */ (0, K.jsx)(Rs, {
		host: u.host,
		shot: u.shot,
		leaving: !l,
		onLeft: () => c(!0),
		children: /* @__PURE__ */ (0, K.jsx)(Ps, {
			card: u.card,
			actions: r
		})
	}, i.current.get(u.shot)), u.host));
}
function Bs({ actions: e }) {
	let { host: t, shot: n, card: r } = (0, V.useSyncExternalStore)(ar.subscribe, ar.get);
	return /* @__PURE__ */ (0, K.jsx)(zs, {
		host: t,
		shot: n,
		card: r,
		actions: e
	});
}
function Vs({ choice: e, repo: t, host: n, actions: r = ps }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), l = (0, V.useRef)(e);
	e && (l.current = e);
	let u = l.current;
	return (0, V.useLayoutEffect)(() => {
		a && (a.classList.toggle("on", !!e), a.setAttribute("aria-hidden", String(!e)), e ? r.follow(a) : a.contains(document.activeElement) && document.activeElement.blur());
	}, [e, a]), c(u && /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)("h2", { children: i("choose.title", {
			file: u.fileName,
			n: u.candidates.length
		}) }),
		/* @__PURE__ */ (0, K.jsx)("p", { children: i("choose.sub") }),
		u.candidates.map((e) => /* @__PURE__ */ (0, K.jsx)("button", {
			type: "button",
			className: "opt",
			"data-tip": e,
			onClick: () => r.choose(e),
			children: vs(e.startsWith(u.repoRoot + "/") ? e.slice(u.repoRoot.length + 1) : e, t)
		}, e)),
		/* @__PURE__ */ (0, K.jsx)("button", {
			type: "button",
			className: "cancel",
			onClick: r.cancel,
			children: i("choose.cancel")
		})
	] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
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
function Hs({ screen: e, vacant: t, host: n }) {
	let { phrase: r, daemonText: i } = s(), { element: a, place: c } = o(n);
	return (0, V.useLayoutEffect)(() => {
		a && e !== null && (a.hidden = e !== "vacant");
	}, [e, a]), c(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("p", {
		className: "vacant-msg",
		id: "vacantMsg",
		children: i(t)
	}), /* @__PURE__ */ (0, K.jsx)("p", {
		className: "vacant-hint",
		children: r("vacant.hint")
	})] }), (e, t) => /* @__PURE__ */ (0, K.jsx)("section", {
		id: "vacantView",
		className: "vacant",
		ref: e,
		children: t
	}));
}
// src/components/WorkspaceShell.tsx
function Us() {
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
var Ws = ({ id: e, hidden: t }) => /* @__PURE__ */ (0, K.jsxs)("div", {
	className: "unit",
	id: e,
	hidden: t,
	children: [
		/* @__PURE__ */ (0, K.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "shell" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "home" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "outline" }),
		/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "stage",
			children: [
				/* @__PURE__ */ (0, K.jsx)("img", {
					className: "ly l0",
					alt: ""
				}),
				/* @__PURE__ */ (0, K.jsx)("div", { className: "veil" }),
				/* @__PURE__ */ (0, K.jsx)("img", {
					className: "ly l1",
					alt: ""
				}),
				/* @__PURE__ */ (0, K.jsx)("div", { className: "crease" }),
				/* @__PURE__ */ (0, K.jsx)("div", { className: "cam" })
			]
		}),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "tick t-top" }),
		/* @__PURE__ */ (0, K.jsx)("div", { className: "tick t-bot" })
	]
});
function Gs() {
	let e = Us();
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "ruler",
		id: "ruler",
		hidden: !0,
		children: [
			/* @__PURE__ */ (0, K.jsxs)("svg", {
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, K.jsx)("path", {
					className: "ext",
					id: "rlExt"
				}), /* @__PURE__ */ (0, K.jsx)("path", {
					className: "dim",
					id: "rlDim"
				})]
			}),
			/* @__PURE__ */ (0, K.jsx)("input", {
				className: "rl-badge",
				id: "rlW",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.w.label"),
				...e.tip("size.w.tip")
			}),
			/* @__PURE__ */ (0, K.jsx)("input", {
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
function Ks({ marks: e = Ys() }) {
	return /* @__PURE__ */ (0, K.jsx)("div", {
		className: "resize-scene",
		id: "resizeScene",
		hidden: !0,
		children: /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "resize-geometry",
			id: "resizeGeometry",
			children: [
				/* @__PURE__ */ (0, K.jsx)(Ws, { id: "ua" }),
				/* @__PURE__ */ (0, K.jsx)(Ws, {
					id: "ub",
					hidden: !0
				}),
				/* @__PURE__ */ (0, K.jsx)(Gs, {}),
				e,
				/* @__PURE__ */ (0, K.jsx)("div", {
					className: "rig",
					id: "rig",
					hidden: !0,
					children: /* @__PURE__ */ (0, K.jsx)("div", {
						className: "lift",
						children: /* @__PURE__ */ (0, K.jsxs)("div", {
							className: "space",
							children: [
								/* @__PURE__ */ (0, K.jsx)("div", { className: "plate" }),
								/* @__PURE__ */ (0, K.jsxs)("div", {
									className: "slab base",
									children: [/* @__PURE__ */ (0, K.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, K.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "cast" }),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, K.jsx)("div", {
										className: "face rear",
										children: /* @__PURE__ */ (0, K.jsx)("div", { className: "lit" })
									})]
								}),
								/* @__PURE__ */ (0, K.jsxs)("div", {
									className: "slab leaf",
									children: [/* @__PURE__ */ (0, K.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, K.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, K.jsxs)("div", {
										className: "face rear",
										children: [
											/* @__PURE__ */ (0, K.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, K.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, K.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, K.jsx)("div", { className: "edge ring" })
										]
									})]
								}),
								/* @__PURE__ */ (0, K.jsx)("div", { className: "spine" }),
								/* @__PURE__ */ (0, K.jsx)("div", { className: "crease" }),
								/* @__PURE__ */ (0, K.jsx)("div", { className: "tick r-top" }),
								/* @__PURE__ */ (0, K.jsx)("div", { className: "tick r-bot" })
							]
						})
					})
				})
			]
		})
	});
}
var qs = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "workspace-loading",
	id: "workspaceLoading",
	role: "status",
	hidden: !0,
	ref: e,
	children: t
}), Js = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "inset-overlay",
	id: "insetOverlay",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), Ys = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "inset-marks",
	id: "insetMarks",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), Xs = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "sys-ui",
	id: "sysUiCtl",
	role: "group",
	"data-t-aria-label": "systemUi.label",
	hidden: !0,
	ref: e,
	children: t
}), Zs = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "zoom at-fit",
	id: "zoomCtl",
	role: "group",
	"data-t-aria-label": "zoom.label",
	ref: e,
	children: t
});
function Qs({ loading: e = qs(), inset: t = Js() }) {
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "stage",
		id: "stage",
		children: [
			/* @__PURE__ */ (0, K.jsx)("img", {
				id: "shot",
				alt: "preview"
			}),
			e,
			t,
			/* @__PURE__ */ (0, K.jsx)("div", {
				className: "marks",
				id: "marks",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, K.jsx)("div", {
				className: "box",
				id: "box"
			}),
			/* @__PURE__ */ (0, K.jsx)("div", {
				className: "box pick",
				id: "pickBox",
				hidden: !0
			})
		]
	});
}
function $s({ loading: e, inset: t, marks: n }) {
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "wrap",
		children: [/* @__PURE__ */ (0, K.jsx)(Ks, { marks: n }), /* @__PURE__ */ (0, K.jsx)(Qs, {
			loading: e,
			inset: t
		})]
	});
}
var ec = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "pn-fold",
	id: "pnFold",
	ref: e,
	children: t
}), tc = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "dock-seg",
	id: "devCtl",
	role: "group",
	"data-t-aria-label": "posture.label",
	hidden: !0,
	ref: e,
	children: t
}), nc = (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
	className: "pn-sl",
	id: "pnSl",
	role: "group",
	"data-t-aria-label": "size.custom.label",
	hidden: !0,
	ref: e,
	children: t
});
function rc({ menu: e = ec(), posture: t = tc(), sliders: n = nc(), systemUi: r = Xs(), zoom: i = Zs() }) {
	return /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		e,
		t,
		n,
		r,
		i
	] });
}
// src/components/Dock.tsx
var ic = (e) => (addEventListener("resize", e), () => removeEventListener("resize", e)), ac = () => getComputedStyle(document.documentElement).getPropertyValue("--dock-side").trim() === "1", oc = () => (0, V.useSyncExternalStore)(ic, ac, () => !1), $ = (e, t) => (0, V.useSyncExternalStore)(e.view.subscribe, () => e.view.get()[t]), sc = (e) => /* @__PURE__ */ (0, K.jsx)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), cc = sc(/* @__PURE__ */ (0, K.jsxs)("g", {
	className: "turn",
	children: [/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "6.5",
		y: "3",
		width: "7",
		height: "14",
		rx: "1.6"
	}), /* @__PURE__ */ (0, K.jsx)("circle", {
		cx: "10",
		cy: "5.8",
		r: ".6",
		fill: "currentColor"
	})]
})), lc = sc(/* @__PURE__ */ (0, K.jsxs)("g", {
	className: "fold-ic",
	children: [/* @__PURE__ */ (0, K.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, K.jsx)("path", { d: "M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" })]
})), uc = sc(/* @__PURE__ */ (0, K.jsxs)("g", {
	className: "unfold-ic",
	children: [/* @__PURE__ */ (0, K.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, K.jsx)("path", { d: "M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" })]
})), dc = sc(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("rect", {
	x: "3.5",
	y: "4",
	width: "13",
	height: "12",
	rx: "1.5"
}), /* @__PURE__ */ (0, K.jsx)("path", {
	d: "M10 4v12",
	strokeDasharray: "1.6 1.6"
})] })), fc = /* @__PURE__ */ (0, K.jsx)("svg", {
	className: "tb-chev",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "m4.5 6.5 3.5 3.5 3.5-3.5" })
}), pc = ({ dev: e }) => /* @__PURE__ */ (0, K.jsx)("svg", {
	className: "pn-sil",
	viewBox: "0 0 20 20",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: Ce(Te[e]) }
}), mc = [
	"portrait",
	"landscape-left",
	"landscape-right"
];
function hc(e, t, n) {
	return [
		"ArrowDown",
		"ArrowUp",
		"Home",
		"End"
	].includes(e.key) ? (e.preventDefault(), e.stopPropagation(), e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : (n + (e.key === "ArrowUp" ? -1 : 1) + t.length) % t.length) : -1;
}
function gc({ dock: e }) {
	let { phrase: t } = s(), n = $(e, "checked"), r = $(e, "rows"), i = $(e, "locked"), a = (0, V.useRef)(null), o = (t, n = !1) => {
		e.pick(t, n);
		let r = document.activeElement;
		r instanceof HTMLElement && r.matches("#pnSl [role=\"slider\"]") && r.blur();
	}, c = (a, s, c = !1) => {
		let l = Te[a];
		return /* @__PURE__ */ (0, K.jsxs)("button", {
			className: c ? "pn-it mono" : "pn-it",
			type: "button",
			role: "radio",
			"data-sel": a,
			"aria-checked": a === n,
			"data-tip": [l ? l.name : s && t(s), r[a]].filter(Boolean).join(" · "),
			disabled: i,
			onClick: () => {
				o(a), e.setMenu(!1);
			},
			children: [
				l && /* @__PURE__ */ (0, K.jsx)(pc, { dev: a }),
				/* @__PURE__ */ (0, K.jsx)("span", {
					className: "nm",
					children: Se(a)
				}),
				/* @__PURE__ */ (0, K.jsx)("span", {
					className: "d",
					children: r[a] ?? ""
				})
			]
		}, a);
	};
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "pn-pick",
		id: "pnPick",
		role: "radiogroup",
		"aria-label": t("panel.pick"),
		ref: a,
		onKeyDown: (e) => {
			let t = [...a.current.querySelectorAll("[data-sel]")], n = t.indexOf(e.target);
			if (n < 0) return;
			let r = hc(e, t, n);
			r < 0 || (t[r].focus(), o(t[r].dataset.sel, !0));
		},
		onPointerDown: e.cancelRuler,
		children: [/* @__PURE__ */ (0, K.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, K.jsx)("h4", {
				className: "pn-h",
				children: t("panel.size")
			}), /* @__PURE__ */ (0, K.jsxs)("div", {
				className: "pn-list",
				children: [
					c("original", "size.original.tip", !0),
					c("narrow", "size.narrow.tip"),
					c("foldable", "size.foldable.tip"),
					c("custom", "size.custom.tip")
				]
			})]
		}), /* @__PURE__ */ (0, K.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, K.jsx)("h4", {
				className: "pn-h",
				children: t("panel.device")
			}), /* @__PURE__ */ (0, K.jsx)("div", {
				className: "pn-list",
				children: Ee.map(({ group: e, ids: t }) => /* @__PURE__ */ (0, K.jsxs)(V.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("h5", {
					className: "pn-g",
					children: e
				}), t.map((e) => c(e))] }, e))
			})]
		})]
	});
}
function _c({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "menu"), c = $(e, "locked"), l = $(e, "checked"), u = $(e, "sumTitle"), d = oc(), f = (0, V.useRef)(null), p = (0, V.useRef)(null);
	return (0, V.useLayoutEffect)(() => {
		r?.classList.toggle("open", a), !a && p.current?.contains(document.activeElement) && f.current?.focus({ preventScroll: !0 });
	}, [r, a]), i(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsxs)("button", {
		className: l === "original" ? "tb-btn pn-sum mono" : "tb-btn pn-sum",
		id: "pnSum",
		type: "button",
		"aria-haspopup": "true",
		"aria-expanded": a,
		"aria-controls": "pnBody",
		"data-tip": u || n("panel.pick"),
		disabled: c,
		ref: f,
		onClick: () => e.setMenu(!a),
		children: [
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "pn-sum-sil",
				children: Te[l] && /* @__PURE__ */ (0, K.jsx)(pc, { dev: l })
			}),
			/* @__PURE__ */ (0, K.jsx)("span", {
				className: "nm",
				children: l && Se(l)
			}),
			fc
		]
	}), /* @__PURE__ */ (0, K.jsx)("div", {
		className: "pn-body",
		id: "pnBody",
		inert: !a && !d,
		ref: p,
		children: /* @__PURE__ */ (0, K.jsx)(gc, { dock: e })
	})] }), ec);
}
function vc({ dock: e, host: t }) {
	let { phrase: n } = s(), { element: r, place: i } = o(t), a = $(e, "posture"), c = $(e, "locked"), l = $(e, "orientMenu"), u = $(e, "foldable"), d = $(e, "folded"), f = $(e, "orientFixed"), p = $(e, "orientation"), m = $(e, "hinge"), h = (0, V.useRef)(null), g = (0, V.useRef)(null);
	(0, V.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), (0, V.useLayoutEffect)(() => {
		let e = [...g.current?.querySelectorAll("[data-orientation]") ?? []];
		l ? (e.find((e) => e.getAttribute("aria-checked") === "true") ?? e[0])?.focus() : g.current?.contains(document.activeElement) && h.current?.focus({ preventScroll: !0 });
	}, [l]);
	let _ = (t) => {
		if (t.key === "Tab") {
			e.setOrientMenu(!1);
			return;
		}
		let n = [...g.current.querySelectorAll("[data-orientation]")], r = hc(t, n, n.indexOf(document.activeElement));
		r >= 0 && n[r].focus();
	}, v = n("posture.orientation.tip", { orientation: n(`posture.${p}`) }), y = n(d ? "posture.unfold" : "posture.fold");
	return i(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "orientation-pick",
			id: "dcOrientation",
			hidden: f,
			children: [/* @__PURE__ */ (0, K.jsxs)("button", {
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
				children: [cc, fc]
			}), /* @__PURE__ */ (0, K.jsx)("div", {
				className: l ? "zoom-menu on" : "zoom-menu",
				id: "dcOrientMenu",
				role: "menu",
				"aria-label": n("posture.orientation"),
				inert: !l,
				ref: g,
				onKeyDown: _,
				children: mc.map((t) => /* @__PURE__ */ (0, K.jsx)("button", {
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
		/* @__PURE__ */ (0, K.jsxs)("button", {
			className: "tb-btn",
			id: "dcFold",
			type: "button",
			"data-folded": d,
			"data-tip": y,
			"aria-label": y,
			hidden: !u,
			disabled: c,
			onClick: e.fold,
			children: [lc, uc]
		}),
		/* @__PURE__ */ (0, K.jsx)("button", {
			className: "tb-btn",
			id: "dcHinge",
			type: "button",
			"aria-pressed": m,
			"data-tip": n(m ? "posture.hinge.hide" : "posture.hinge.show"),
			"aria-label": n("posture.hinge"),
			hidden: !u,
			disabled: c,
			onClick: e.hinge,
			children: dc
		})
	] }), tc);
}
var yc = {
	ArrowRight: (e, t) => e + t,
	ArrowUp: (e, t) => e + t,
	ArrowLeft: (e, t) => e - t,
	ArrowDown: (e, t) => e - t,
	Home: () => be,
	End: () => ye
};
function bc({ dock: e, axis: t, label: n, ticks: r }) {
	let { phrase: i } = s(), a = $(e, t === "w" ? "slW" : "slH"), o = $(e, "locked"), c = (0, V.useRef)(null), l = t === "w" ? "slWLb" : "slHLb", u = we(a), d = (e, t) => {
		let n = e.getBoundingClientRect();
		return be + Math.min(1, Math.max(0, (t - n.left) / n.width)) * (ye - be);
	};
	return /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "sl",
		"data-axis": t,
		children: [/* @__PURE__ */ (0, K.jsxs)("div", {
			className: "sl-h",
			children: [/* @__PURE__ */ (0, K.jsx)("span", {
				id: l,
				children: i(n)
			}), /* @__PURE__ */ (0, K.jsxs)("span", {
				className: "v",
				children: [/* @__PURE__ */ (0, K.jsx)("b", { children: a }), /* @__PURE__ */ (0, K.jsx)("small", { children: "dp" })]
			})]
		}), /* @__PURE__ */ (0, K.jsxs)("div", {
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
				/* @__PURE__ */ (0, K.jsx)("span", {
					className: "fill",
					style: { width: u }
				}),
				r.map((e) => /* @__PURE__ */ (0, K.jsxs)("span", {
					className: e <= a ? "tick on" : "tick",
					"data-v": e,
					style: { left: we(e) },
					children: [/* @__PURE__ */ (0, K.jsx)("i", {}), /* @__PURE__ */ (0, K.jsx)("em", { children: e })]
				}, e)),
				/* @__PURE__ */ (0, K.jsx)("span", {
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
						let r = yc[n.key]?.(a, B(n.nativeEvent));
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
function xc({ dock: e, host: t }) {
	let { element: n, place: r } = o(t), i = $(e, "sliders"), a = $(e, "locked");
	return (0, V.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("off", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)(bc, {
		dock: e,
		axis: "w",
		label: "size.w",
		ticks: [600, 840]
	}), /* @__PURE__ */ (0, K.jsx)(bc, {
		dock: e,
		axis: "h",
		label: "size.h",
		ticks: [480, 900]
	})] }), nc);
}
// src/components/InsetOverlay.tsx
function Sc(e, t, n) {
	if (!e || !t || n?.kind !== "device") return null;
	let r = n.widthDp, i = n.heightDp, a = Object.fromEntries(ei.map((e) => [e, Math.max(0, ...$r.map((n) => t.values[n][e]))]));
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
function Cc(e, t) {
	let { on: n } = (0, V.useSyncExternalStore)(or.subscribe, or.get);
	return Sc(n, e, t);
}
function wc(e, t, n, r) {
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
function Tc({ deviceInsets: e, size: t, host: n }) {
	let { element: r, place: i } = o(n), a = Cc(e, t);
	if ((0, V.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), !a) return i(null, Js);
	let { w: s, h: c, safe: l } = a;
	return i(/* @__PURE__ */ (0, K.jsxs)("svg", {
		viewBox: `0 0 ${s} ${c}`,
		preserveAspectRatio: "none",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, K.jsx)("rect", {
			className: "io-safe",
			"data-kind": "safeDrawing",
			x: l.x,
			y: l.y,
			width: l.w,
			height: l.h
		}), $r.map((e) => /* @__PURE__ */ (0, K.jsx)("g", {
			className: "io-band",
			"data-kind": e,
			children: ei.filter((t) => a.insets.values[e][t] > 0).map((t) => {
				let { fill: n, line: r } = wc(t, a.insets.values[e][t], s, c);
				return /* @__PURE__ */ (0, K.jsxs)("g", {
					"data-edge": t,
					children: [/* @__PURE__ */ (0, K.jsx)("rect", {
						className: "io-fill",
						x: n.x,
						y: n.y,
						width: n.w,
						height: n.h
					}), /* @__PURE__ */ (0, K.jsx)("line", {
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
	}), Js);
}
var Ec = (e) => String(Math.round(e * 100) / 100);
function Dc({ w: e, h: t, insets: n, widest: r }) {
	return ei.flatMap((i) => {
		let a = i === "top" || i === "bottom" ? t : e, o = $r.filter((e) => e !== "displayCutout").reduce((e, t) => n.values[t][i] > n.values[e][i] ? t : e);
		return [[o, ti(o, i)], ["displayCutout", ti("displayCutout", i)]].flatMap(([e, t]) => {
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
var Oc = (e) => `${e * 100}%`;
function kc({ deviceInsets: e, size: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = Cc(e, t);
	if ((0, V.useLayoutEffect)(() => {
		i && (i.hidden = !c);
	}, [i, c]), !c) return a(null, Ys);
	let { w: l, h: u, safe: d } = c;
	return a(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [Dc(c).map((e) => {
		let t = e.side === "right" || e.side === "left" ? {
			top: Oc(e.from),
			height: Oc(e.to - e.from)
		} : {
			left: Oc(e.from),
			width: Oc(e.to - e.from)
		};
		return /* @__PURE__ */ (0, K.jsxs)("div", {
			className: "im-dim",
			"data-kind": e.kind,
			"data-edge": e.edge,
			"data-side": e.side,
			"data-bold": e.bold,
			style: t,
			children: [
				/* @__PURE__ */ (0, K.jsx)("i", { className: "im-ext im-from" }),
				/* @__PURE__ */ (0, K.jsx)("i", { className: "im-ext im-to" }),
				/* @__PURE__ */ (0, K.jsxs)("span", {
					className: "im-badge",
					children: [/* @__PURE__ */ (0, K.jsx)("em", {
						className: "im-label",
						children: r(`insetOverlay.kind.${e.kind}`)
					}), /* @__PURE__ */ (0, K.jsx)("span", {
						className: "im-val",
						children: Ec(e.value)
					})]
				})
			]
		}, `${e.kind} ${e.edge}`);
	}), /* @__PURE__ */ (0, K.jsxs)("div", {
		className: "im-safe",
		"data-kind": "safeDrawing",
		style: {
			left: Oc((d.x + d.w / 2) / l),
			top: Oc((d.y + d.h / 2) / u)
		},
		children: [/* @__PURE__ */ (0, K.jsx)("b", { children: r("insetOverlay.safeArea") }), /* @__PURE__ */ (0, K.jsxs)("span", { children: [
			Ec(d.w),
			" × ",
			Ec(d.h)
		] })]
	})] }), Ys);
}
var Ac = /* @__PURE__ */ (0, K.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "4.5",
		y: "2.5",
		width: "11",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, K.jsx)("rect", {
		x: "7",
		y: "5.5",
		width: "6",
		height: "9",
		strokeDasharray: "1.6 1.6"
	})]
});
function jc() {
	let { phrase: e } = s(), { on: t } = (0, V.useSyncExternalStore)(or.subscribe, or.get), { on: n } = (0, V.useSyncExternalStore)(ir.subscribe, ir.get), r = e("insetOverlay.now", { value: e(t ? "systemUi.on" : "systemUi.off") });
	return /* @__PURE__ */ (0, K.jsx)("button", {
		type: "button",
		id: "insetBtn",
		className: "tb-btn",
		"aria-pressed": t,
		"aria-label": r,
		"data-tip": r,
		disabled: n,
		onClick: () => or.set({ on: !t }),
		children: Ac
	});
}
// src/components/Workspace.tsx
var Mc = {
	exit() {},
	zoomIn() {},
	zoomOut() {},
	zoomFit() {},
	zoomMenuPick() {},
	toggleZoomMenu() {},
	pickSystemUi() {}
};
function Nc({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e), { on: i, failed: a } = (0, V.useSyncExternalStore)(ir.subscribe, ir.get);
	return (0, V.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("failed", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsxs)("svg", {
		className: "workspace-spinner",
		viewBox: "0 0 14 14",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, K.jsx)("circle", {
			className: "track",
			cx: "7",
			cy: "7",
			r: "5"
		}), /* @__PURE__ */ (0, K.jsx)("circle", {
			className: "arc",
			cx: "7",
			cy: "7",
			r: "5"
		})]
	}), /* @__PURE__ */ (0, K.jsx)("span", {
		id: "workspaceLoadingText",
		children: t(a ? "workspace.loading.failed" : "workspace.loading")
	})] }), qs);
}
var Pc = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M4 8h8" })
}), Fc = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M4 8h8M8 4v8" })
}), Ic = (e) => (0, V.useSyncExternalStore)(rr.subscribe, () => rr.get()[e]);
function Lc({ real: e, menu: t, disabled: n, actions: r }) {
	let { phrase: i } = s(), a = Ic("pct");
	return /* @__PURE__ */ (0, K.jsxs)("button", {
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
var Rc = (0, V.memo)(function({ host: e, actions: t = Mc }) {
	let { phrase: n } = s(), { element: r, place: i } = o(e), a = Ic("real"), c = Ic("atFit"), l = Ic("menu"), u = Ic("disabled");
	return (0, V.useLayoutEffect)(() => {
		r?.classList.toggle("at-fit", c);
	}, [r, c]), i(/* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)("button", {
			type: "button",
			id: "zoomOutBtn",
			"aria-label": n("zoom.out"),
			"data-tip": n("zoom.out.tip"),
			disabled: u,
			onClick: t.zoomOut,
			children: Pc
		}),
		/* @__PURE__ */ (0, K.jsx)(Lc, {
			real: a,
			menu: l,
			disabled: u,
			actions: t
		}),
		/* @__PURE__ */ (0, K.jsx)("button", {
			type: "button",
			id: "zoomInBtn",
			"aria-label": n("zoom.in"),
			"data-tip": n("zoom.in.tip"),
			disabled: u,
			onClick: t.zoomIn,
			children: Fc
		}),
		/* @__PURE__ */ (0, K.jsx)("button", {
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
		/* @__PURE__ */ (0, K.jsxs)("div", {
			className: l ? "zoom-menu on" : "zoom-menu",
			id: "zoomMenu",
			role: "menu",
			children: [
				/* @__PURE__ */ (0, K.jsxs)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "fit",
					disabled: u,
					onClick: () => t.zoomMenuPick("fit"),
					children: [/* @__PURE__ */ (0, K.jsx)("span", { children: n("zoom.fit") }), /* @__PURE__ */ (0, K.jsx)("kbd", { children: "0" })]
				}),
				/* @__PURE__ */ (0, K.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "1",
					hidden: !a,
					disabled: u,
					onClick: () => t.zoomMenuPick("1"),
					children: n("zoom.real")
				}),
				/* @__PURE__ */ (0, K.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "2",
					disabled: u,
					onClick: () => t.zoomMenuPick("2"),
					children: "200%"
				})
			]
		})
	] }), Zs);
}), zc = /* @__PURE__ */ (0, K.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, K.jsx)("rect", {
		x: "5.5",
		y: "2.5",
		width: "9",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, K.jsx)("path", { d: "M5.5 5.5h9M8.5 15h3" })]
});
function Bc({ systemUi: e, deviceInsets: t = null, host: n, actions: r = Mc }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), { on: l } = (0, V.useSyncExternalStore)(ir.subscribe, ir.get), u = !e && !t;
	(0, V.useLayoutEffect)(() => {
		a && (a.hidden = u);
	}, [a, u]);
	let d = !!e?.shown, f = i(t ? "insetOverlay.label" : "systemUi.label");
	if ((0, V.useLayoutEffect)(() => {
		a?.setAttribute("aria-label", f);
	}, [a, f]), t) return c(/* @__PURE__ */ (0, K.jsx)(jc, {}), Xs);
	let p = d ? e?.bars?.insets : null, m = [
		i("systemUi.now", { value: i(d ? "systemUi.on" : "systemUi.off") }),
		p && i("systemUi.tip.device", {
			status: p.statusDp,
			nav: p.navDp,
			source: `${p.source} (${p.kind})`
		}),
		i("systemUi.tip")
	].filter(Boolean).join("\n");
	return c(/* @__PURE__ */ (0, K.jsx)("button", {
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
		children: zc
	}), Xs);
}
var Vc = 12, Hc = 48;
function Uc(e, t) {
	let n = e.querySelector("#backName"), r = t.querySelector("#wsName"), i = t.querySelector("#wsFn"), a = e.parentElement, o = document.getElementById("barR");
	if (!n || !r || !i || !a || !o || (n.style.maxWidth = "", n.style.display = "", t.hidden || !(t.offsetParent instanceof HTMLElement))) return;
	if (getComputedStyle(t).position !== "absolute") {
		t.style.removeProperty("--ws-left"), t.style.removeProperty("--ws-max");
		return;
	}
	let s = t.offsetParent.clientWidth, c = o.offsetLeft - Vc, l = getComputedStyle(t), u = parseFloat(l.paddingLeft) + parseFloat(l.paddingRight), d = Math.min(Math.max(r.scrollWidth, i.hidden ? 0 : i.scrollWidth) + 1 + u, s * .34), f = Math.min(s / 2 - d / 2, c - d), p = () => {
		let e = 0;
		for (let t of a.children) t instanceof HTMLElement && t.offsetParent && (e = Math.max(e, a.offsetLeft + t.offsetLeft + t.offsetWidth));
		return e + Vc;
	}, m = p();
	if (m > f && !e.hidden) {
		let e = n.offsetWidth - (m - f);
		e < Hc ? n.style.display = "none" : n.style.maxWidth = `${e}px`, m = p();
	}
	let h = Math.max(f, m), g = Math.max(0, Math.min(d, c - h));
	t.style.setProperty("--ws-left", `${h + g / 2}px`), t.style.setProperty("--ws-max", `${g}px`);
}
var Wc = /* @__PURE__ */ (0, K.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.8",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, K.jsx)("path", { d: "M10 3.5 5.5 8l4.5 4.5" })
});
function Gc({ state: e, hosts: t, actions: n = Mc }) {
	let { phrase: r } = s(), i = o(t?.back), a = o(t?.title), c = e?.screen === "focus" ? e.focus : null, l = c ? (e.tabs || []).find((e) => e.active) : void 0, u = c ? Fe(e?.board, e?.board?.focus) : null;
	(0, V.useLayoutEffect)(() => {
		document.body.classList.toggle("ws", !!c), i.element && (i.element.hidden = !c), a.element && (a.element.hidden = !c, a.element.dataset.tip = c ? u ? u.title : l ? l.title : c.previewId : ""), i.element && a.element && Uc(i.element, a.element);
	}), (0, V.useLayoutEffect)(() => () => document.body.classList.remove("ws"), []), (0, V.useLayoutEffect)(() => {
		let e = i.element, t = a.element, n = e?.parentElement?.parentElement, r = document.getElementById("barR");
		if (!e || !t) return;
		let o = new ResizeObserver(() => Uc(e, t));
		for (let e of [n, r]) e && o.observe(e);
		return () => o.disconnect();
	}, [i.element, a.element]);
	let d = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [Wc, /* @__PURE__ */ (0, K.jsx)("span", {
		id: "backName",
		children: l ? l.name : r("nav.board")
	})] }), f = /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("span", {
		className: "ws-name",
		id: "wsName",
		children: c ? c.name || c.fn || c.previewId : ""
	}), /* @__PURE__ */ (0, K.jsx)("span", {
		className: "ws-fn",
		id: "wsFn",
		hidden: !c?.name,
		children: c?.name ? c.fn : ""
	})] });
	return (0, V.useLayoutEffect)(() => {
		let e = i.element;
		if (!e) return;
		let t = () => n.exit();
		return e.addEventListener("click", t), () => e.removeEventListener("click", t);
	}, [i.element, n]), /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [i.place(d, (e, t) => /* @__PURE__ */ (0, K.jsx)("button", {
		className: "back",
		id: "back",
		type: "button",
		ref: e,
		children: t
	})), a.place(f, (e, t) => /* @__PURE__ */ (0, K.jsx)("div", {
		className: "ws-title",
		id: "wsTitle",
		ref: e,
		children: t
	}))] });
}
function Kc({ screen: e, systemUi: t = null, deviceInsets: n = null, size: r = null, hosts: i, actions: a = Mc, dock: o }) {
	let { phrase: c } = s(), [l, u] = (0, V.useState)(null), d = i?.view ?? l;
	return (0, V.useLayoutEffect)(() => {
		d && e !== null && (d.hidden = e !== "focus");
	}, [e, d]), i ? /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		o && /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
			/* @__PURE__ */ (0, K.jsx)(_c, {
				dock: o,
				host: i.menu
			}),
			/* @__PURE__ */ (0, K.jsx)(vc, {
				dock: o,
				host: i.posture
			}),
			/* @__PURE__ */ (0, K.jsx)(xc, {
				dock: o,
				host: i.sliders
			})
		] }),
		/* @__PURE__ */ (0, K.jsx)(Nc, { host: i.loading }),
		/* @__PURE__ */ (0, K.jsx)(Tc, {
			deviceInsets: n,
			size: r,
			host: i.inset
		}),
		/* @__PURE__ */ (0, K.jsx)(kc, {
			deviceInsets: n,
			size: r,
			host: i.insetMarks
		}),
		/* @__PURE__ */ (0, K.jsx)(Bc, {
			systemUi: t,
			deviceInsets: n,
			host: i.systemUi,
			actions: a
		}),
		/* @__PURE__ */ (0, K.jsx)(Rc, {
			host: i.zoom,
			actions: a
		})
	] }) : /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [/* @__PURE__ */ (0, K.jsx)("section", {
		id: "focusView",
		ref: u,
		children: /* @__PURE__ */ (0, K.jsx)($s, {
			loading: /* @__PURE__ */ (0, K.jsx)(Nc, {}),
			inset: /* @__PURE__ */ (0, K.jsx)(Tc, {
				deviceInsets: n,
				size: r
			}),
			marks: /* @__PURE__ */ (0, K.jsx)(kc, {
				deviceInsets: n,
				size: r
			})
		})
	}), /* @__PURE__ */ (0, K.jsx)("div", {
		className: "panel",
		id: "panel",
		role: "toolbar",
		"aria-label": c("panel.label"),
		children: /* @__PURE__ */ (0, K.jsx)(rc, {
			...o && {
				menu: /* @__PURE__ */ (0, K.jsx)(_c, { dock: o }),
				posture: /* @__PURE__ */ (0, K.jsx)(vc, { dock: o }),
				sliders: /* @__PURE__ */ (0, K.jsx)(xc, { dock: o })
			},
			systemUi: /* @__PURE__ */ (0, K.jsx)(Bc, {
				systemUi: t,
				deviceInsets: n,
				actions: a
			}),
			zoom: /* @__PURE__ */ (0, K.jsx)(Rc, { actions: a })
		})
	})] });
}
// src/ViewerRoot.tsx
function qc() {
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
function Jc({ state: e, draw: t = 0, statusState: n = e, connection: r = null, app: i = null, shortcuts: a = [], hosts: o, board: s, workspace: c, dock: l, point: u, afterCommit: d }) {
	(0, V.useLayoutEffect)(() => {
		e && d(e);
	}, [t]);
	let f = et(e, r), { files: p, ready: m } = Be(), h = f ? "gallery" : e?.screen ?? null;
	return o ? /* @__PURE__ */ (0, K.jsxs)(K.Fragment, { children: [
		/* @__PURE__ */ (0, K.jsx)(vn, {
			header: e?.header ?? null,
			tabs: e?.tabs ?? [],
			app: i,
			host: o.app,
			brand: o.brand
		}),
		/* @__PURE__ */ (0, K.jsx)(is, {
			state: n,
			connection: r,
			host: o.status,
			bar: o.bar
		}),
		/* @__PURE__ */ (0, K.jsx)(Dn, { host: o.helpButton }),
		/* @__PURE__ */ (0, K.jsx)(fn, {
			tabs: e?.tabs ?? null,
			screen: e?.screen ?? null,
			gallery: f,
			hosts: o.rail
		}),
		/* @__PURE__ */ (0, K.jsx)(Eo, {
			on: f,
			count: m ? p?.length ?? null : null,
			host: o.railAll
		}),
		/* @__PURE__ */ (0, K.jsx)(rs, {
			rows: e?.stale ?? null,
			host: o.stale
		}),
		/* @__PURE__ */ (0, K.jsx)(ra, {
			pending: !!e?.buildPending,
			host: o.buildNotice
		}),
		/* @__PURE__ */ (0, K.jsx)(Co, {
			shown: f,
			state: e,
			draw: t,
			host: o.gallery
		}),
		/* @__PURE__ */ (0, K.jsx)(ns, {
			board: e?.board ?? null,
			screen: h,
			hosts: o.board,
			actions: s
		}),
		/* @__PURE__ */ (0, K.jsx)(Wt, {
			state: e,
			draw: t,
			connection: r,
			hosts: o.quickOpen
		}),
		/* @__PURE__ */ (0, K.jsx)(Hs, {
			screen: h,
			vacant: e?.vacant ?? null,
			host: o.vacant
		}),
		/* @__PURE__ */ (0, K.jsx)(Kc, {
			screen: e?.screen ?? null,
			systemUi: e?.focus?.systemUi ?? null,
			deviceInsets: e?.focus?.deviceInsets ?? null,
			size: e?.focus?.size ?? null,
			hosts: o.workspace,
			actions: c,
			dock: l
		}),
		/* @__PURE__ */ (0, K.jsx)(Gc, {
			state: e,
			hosts: o.workspaceHeader,
			actions: c
		}),
		/* @__PURE__ */ (0, K.jsx)(Bs, { actions: u }),
		/* @__PURE__ */ (0, K.jsx)(Vs, {
			choice: e?.choice ?? null,
			repo: e?.header?.repo,
			host: o.chooser,
			actions: u
		}),
		/* @__PURE__ */ (0, K.jsx)(Do, { host: o.capsule }),
		/* @__PURE__ */ (0, K.jsx)(En, {
			table: a,
			host: o.help
		}),
		/* @__PURE__ */ (0, K.jsx)(fs, {})
	] }) : null;
}
function Yc({ afterCommit: e, messages: t, hosts: n, shortcuts: r, board: i, workspace: a, dock: o, point: s }) {
	let c = document.createElement("div");
	c.hidden = !0, document.body.append(c);
	let u = (0, na.createRoot)(c), d = null, f = null, p = null, m = null, h = 0, g = () => u.render(/* @__PURE__ */ (0, K.jsx)(l.Provider, {
		value: t,
		children: /* @__PURE__ */ (0, K.jsx)(Jc, {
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
	return (0, pn.flushSync)(g), M("/app.json").then((e) => e.json()).then((e) => {
		m = e, g();
	}).catch(() => {
		m = {}, g();
	}), {
		apply(e, t = !1) {
			d = e, t && f || (f = e), h++, (0, pn.flushSync)(g);
		},
		connection(e) {
			p = e, (0, pn.flushSync)(g);
		},
		dispose() {
			u.unmount(), c.remove();
		}
	};
}
// src/main.tsx
var Xc = yn(), Zc = yi(vi()), Qc = (e) => {
	Pi(e), Xc?.update(e);
}, $c = () => {
	let { cursor: e } = d();
	e != null && wi(e);
}, el = {
	exit: Ti,
	zoomIn: Zc.zoomIn,
	zoomOut: Zc.zoomOut,
	zoomFit: Zc.zoomFit,
	zoomMenuPick: Zc.zoomMenuPick,
	toggleZoomMenu: Zc.toggleZoomMenu,
	pickSystemUi: Ei
}, tl = {
	choose: Gr,
	cancel: Kr,
	follow: Zr,
	pick: Br,
	peek: Vr,
	jump: Hr,
	close: X
};
Wr();
var nl = {
	screen: () => z.st ? We() ? "gallery" : z.st.screen : "offline",
	tabCount: cn,
	moveCursor: g,
	openCursor: $c,
	exitFocus: Ti,
	openGallery: Ge,
	stepTab: on,
	jumpTab: sn,
	openQuickOpen: Nt,
	helpOpen: wn,
	toggleHelp: Tn,
	zoomIn: el.zoomIn,
	zoomOut: el.zoomOut,
	zoomFit: el.zoomFit
}, rl = Qi(D, nl);
ta(rl, nl, {
	chooserOpen: () => !!document.getElementById("chooser")?.classList.contains("on"),
	cancelChoice: Kr,
	closeZoomMenu: Zc.closeZoomMenu,
	closeDeviceMenu: Zc.closeDeviceMenu,
	closeDirPop: _n,
	closeRailDrawer: rn,
	closeCard: Ur,
	closeSheet: Je,
	sheetOpen: Ze,
	openSheetFile: () => {
		document.querySelector(".gsheet[data-ready] .gsheet-go")?.click();
	}
});
var il = Yc({
	afterCommit: Qc,
	messages: {
		phrase: D,
		daemonText: E
	},
	hosts: qc(),
	shortcuts: rl,
	board: {
		open: wi,
		point: Qr
	},
	workspace: el,
	dock: Zc.dock,
	point: tl
});
Zi({
	workspace: Zc,
	render: il.apply,
	onConnection: il.connection,
	onPreviewFiles: () => {
		Ft(), Qe(), Nr();
	},
	onGalleryShots: $e,
	onStreamOpen: Qe,
	prepared: Xc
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
