import { i as e, n as t, r as n, t as r } from "./react.js";
import { createScene as i, i as a, n as o, r as s, t as c } from "./preparation-scene.js";
import { applyReveal as l, boardMarks as u, cancelReveal as d, cardAt as f, cardStage as p, clearTrees as m, moveCursor as h, onRelayout as g, returnCard as _, reveal as v, ringCard as y, setCursor as b, stuckHead as x, subscribeBoard as S, syncBoard as C, trees as w } from "./board.js";
import { daemonText as T, phrase as E } from "./strings.js";
import { connect as D, fetchGalleryCard as O, fetchPreviewFiles as k, fetchProjectFiles as A, get as j, post as M, reportStreamWidth as N, viewerStream as ee } from "./api.js";
import { capsuleContent as P, dismissOnce as F, flash as I, hideOnce as L, renderError as te, setStatus as ne, setSummary as re, showOnce as R, subscribeCapsule as ie } from "./capsule.js";
import { lastInputWasKey as ae } from "./input.js";
import { MORPH_LEAD as oe, frameMorph as se, freeze as ce, hold as le, motionMs as z, motionToken as ue, radiiOf as de, reduced as fe, swapImage as pe, transition as me, transitioning as he } from "./motion.js";
import { createStore as ge, store as B } from "./store.js";
import { DP_MAX as _e, DP_MIN as ve, createResizeScene as ye, itemName as be, silhouette as xe, slAt as Se, stepOf as Ce } from "./resize-scene.js";
import { DEVICES as we, DEVICE_MENU as V } from "./devices.js";
// src/match.ts
var H = e(), U = -1e9, Te = /[/._\-\s]/, Ee = (e) => e !== e.toLowerCase();
function De(e, t) {
	if (t === 0) return !0;
	let n = e[t - 1], r = e[t];
	return Te.test(n) || Ee(r) && !Ee(n) || /\d/.test(r) && !/\d/.test(n);
}
function Oe(e, t) {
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
	let o = Array.from({ length: n }, () => new Float64Array(r).fill(U)), s = Array.from({ length: n }, () => new Int32Array(r).fill(-1));
	for (let e = 0; e < r; e++) a[e] === i[0] && (o[0][e] = 1 + (De(t, e) ? 8 : 0) + (e === 0 ? 4 : 0) - e * .02);
	for (let e = 1; e < n; e++) {
		let n = U, c = -1;
		for (let l = e; l < r; l++) {
			if (l >= 2 && o[e - 1][l - 2] > n && (n = o[e - 1][l - 2], c = l - 2), a[l] !== i[e]) continue;
			let r = De(t, l) ? 8 : 0, u = o[e - 1][l - 1] > U ? o[e - 1][l - 1] + 1 + 5 + r : U, d = n > U ? n + 1 + r - 3 : U;
			u >= d && u > U ? (o[e][l] = u, s[e][l] = l - 1) : d > U && (o[e][l] = d, s[e][l] = c);
		}
	}
	let c = U, l = -1;
	for (let e = 0; e < r; e++) o[n - 1][e] > c && (c = o[n - 1][e], l = e);
	if (l < 0) return null;
	let u = Array(n);
	for (let e = n - 1; e >= 0; e--) u[e] = l, l = s[e][l];
	return {
		score: c,
		idx: u
	};
}
var ke = (e) => e.dir ??= e.rel.slice(0, e.rel.length - e.name.length).toLowerCase(), W = {
	name: 30,
	fn: 15,
	path: 0
};
function Ae(e, t) {
	let n = 0, r = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Map();
	for (let a of e) {
		let e = null, o = Oe(a, t.name);
		o && (e = {
			s: o.score + W.name,
			kind: "name",
			idx: o.idx
		});
		for (let n of t.functions) {
			let t = Oe(a, n);
			t && (!e || t.score + W.fn > e.s) && (e = {
				s: t.score + W.fn,
				kind: "fn",
				fn: n,
				idx: t.idx
			});
		}
		if (!e && ke(t).includes(a.toLowerCase()) && (e = {
			s: 10 + W.path,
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
function je(e) {
	let t = (e || "").split(":").filter(Boolean);
	for (; t.length > 1 && (t.at(-1) === "impl" || t.at(-1) === "api");) t.pop();
	return t.join("/");
}
// src/state.ts
var G = (e) => {
	let t = (e?.tabs || []).find((e) => e.active);
	return t ? t.key : e?.board?.file ?? null;
};
function Me(e, t) {
	if (!e || t == null) return null;
	for (let n of e.groups) for (let e of n.cards) if (e.index === t) return e;
	return null;
}
// src/gallery/layer.ts
var K = {
	open: !1,
	openedOver: null,
	files: null,
	ready: !1,
	sheet: null
}, Ne = /* @__PURE__ */ new Set();
function Pe(e) {
	if (!Object.keys(e).every((t) => K[t] === e[t])) {
		K = {
			...K,
			...e
		};
		for (let e of Ne) e();
	}
}
var Fe = (e) => (Ne.add(e), () => {
	Ne.delete(e);
}), Ie = () => K, Le = () => (0, H.useSyncExternalStore)(Fe, Ie), Re = () => K, ze = !1, Be = 0, Ve = () => ze;
function He(e) {
	ze = e;
}
function Ue() {
	Pe({
		open: !0,
		openedOver: G(B.st)
	});
}
function q() {
	Pe({
		open: !1,
		sheet: null
	});
}
function We(e, t) {
	Pe({ sheet: {
		path: e,
		closing: !1,
		byKey: t
	} });
}
function Ge() {
	let e = K.sheet;
	return !e || !ze ? !1 : (e.closing || Pe({ sheet: {
		...e,
		closing: !0
	} }), !0);
}
function Ke() {
	let e = K.sheet;
	e?.closing && ze && Pe({ sheet: {
		...e,
		closing: !1
	} });
}
function qe() {
	Pe({ sheet: null });
}
var Je = () => ze && !!K.sheet;
async function Ye() {
	let e = ++Be, t = await k().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Be && Pe(t);
}
function Xe() {
	ze && Ye();
}
addEventListener("visibilitychange", () => {
	ze && document.visibilityState === "visible" && Ye();
});
function Ze(e, t) {
	let n = Le();
	return t === "lost" || !e?.header.repo ? !1 : e.screen === "empty" || n.open && e.screen !== "focus" && G(e) === n.openedOver;
}
// src/components/FileIcon.tsx
var J = t(), Qe = {
	file: /* @__PURE__ */ (0, J.jsx)("path", { d: "M4 2h5.5L12 4.5V14H4z" }),
	kmp: /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("path", { d: "M7 13H2.5V1.5h5L10 4V7" }), /* @__PURE__ */ (0, J.jsx)("path", {
		className: "mk-kmp",
		fill: "currentColor",
		stroke: "none",
		transform: "translate(7.2 7.2) scale(.18333)",
		d: "M0 22.5629V0.0835311L22.4794 22.5629H0ZM0 25.4372V48H0.0572568L22.6201 25.4372H0ZM25.9906 22.0094L48 0H3.98128L25.9906 22.0094ZM26.0193 26.1028L4.1221 48H47.9164L26.0193 26.1028Z"
	})] })
};
function $e({ shared: e }) {
	return /* @__PURE__ */ (0, J.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.4",
		strokeLinejoin: "round",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: Qe[e ? "kmp" : "file"]
	});
}
function et() {
	return /* @__PURE__ */ (0, J.jsx)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z" })
	});
}
function tt() {
	return /* @__PURE__ */ (0, J.jsxs)("svg", {
		className: "rt-ic",
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.25",
		strokeLinecap: "round",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, J.jsx)("circle", {
			cx: "7",
			cy: "7",
			r: "4.25"
		}), /* @__PURE__ */ (0, J.jsx)("path", { d: "m10.25 10.25 3.25 3.25" })]
	});
}
// src/components/QuickOpen.tsx
var nt = 8, rt = 5, it = [], at = (e) => e.map((e) => ({
	...e,
	name: e.rel.split("/").pop()
}));
function ot(e) {
	if (!e || !e.fns.size) return null;
	let t = null;
	for (let [n, r] of e.fns) (!t || r.size > t[1].size) && (t = [n, r]);
	return {
		fn: t[0],
		idx: t[1],
		more: e.fns.size - 1
	};
}
function st(e, t, n) {
	let r = t.trim().split(/\s+/).filter(Boolean);
	if (!e) return {
		sections: [],
		more: 0,
		empty: !r.length,
		loading: !0
	};
	if (!r.length) {
		let t = new Map(e.map((e) => [e.path, e])), r = e.slice(0, rt), i = new Set(r.map((e) => e.path)), a = n.map((e) => t.get(e)).filter((e) => !!e && !i.has(e.path)), o = nt - r.length, s = a.length < o ? e.slice(rt).filter((e) => !a.includes(e)).slice(0, o - a.length) : [], c = [{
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
		let e = Ae(r, t);
		e && i.push({
			f: t,
			m: e
		});
	}
	i.sort((e, t) => t.m.score - e.m.score || t.f.mtime - e.f.mtime);
	let a = i.slice(0, nt).map((e) => ({
		...e,
		fn: ot(e.m)
	}));
	return {
		sections: a.length ? [{ rows: a }] : [],
		more: Math.max(0, i.length - nt),
		empty: !1,
		loading: !1
	};
}
function ct({ text: e, idx: t }) {
	if (!t?.size) return e;
	let n = [];
	return [...e].forEach((e, r) => {
		let i = t.has(r), a = n[n.length - 1];
		a && a[1] === i ? a[0] += e : n.push([e, i]);
	}), n.map(([e, t], n) => t ? /* @__PURE__ */ (0, J.jsx)("b", { children: e }, n) : e);
}
var lt = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.4",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M3 8h10M9 4l4 4-4 4" })
}), ut = -1, dt = -1, ft = !1;
addEventListener("mousemove", (e) => {
	ft = e.screenX !== ut || e.screenY !== dt, ut = e.screenX, dt = e.screenY;
}, !0);
var pt = (0, H.memo)(function({ files: e, ready: t, query: n, sel: r, recent: i = it, fieldRef: a, onQuery: c, onSelect: l, onPick: u, onEscape: d, onLeave: f }) {
	let { phrase: p } = o(), m = (0, H.useRef)(null), h = (0, H.useRef)(null), [g, _] = (0, H.useState)(null), v = (0, H.useRef)({
		fieldRef: a,
		onQuery: c
	});
	v.current = {
		fieldRef: a,
		onQuery: c
	};
	let y = (0, H.useCallback)((e) => {
		_(e), v.current.fieldRef?.(e);
	}, []), b = (0, H.useMemo)(() => e && at(e), [e]), { sections: x, more: S, empty: C, loading: w } = (0, H.useMemo)(() => st(b, n, i), [
		b,
		n,
		i
	]), T = (0, H.useMemo)(() => x.flatMap((e) => e.rows), [x]), E = Math.min(r, T.length - 1);
	(0, H.useLayoutEffect)(() => {
		r > E && l(E);
	}, [r, E]), (0, H.useLayoutEffect)(() => {
		if (!g) return;
		let e = () => v.current.onQuery(g.value, g.value.trim() ? 0 : -1);
		return g.addEventListener("input", e), () => g.removeEventListener("input", e);
	}, [g]), (0, H.useLayoutEffect)(() => {
		s(m.current), m.current.querySelectorAll("*").forEach(s), E >= 0 && h.current.querySelector(`.qo-row[data-i="${E}"]`)?.scrollIntoView({ block: "nearest" });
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
			} else e.key === "Escape" && (e.preventDefault(), e.currentTarget.value ? (e.currentTarget.value = "", c("", -1)) : d?.());
		}
	}, O = (e, t) => /* @__PURE__ */ (0, J.jsxs)("div", {
		className: t === E ? "qo-row sel" : "qo-row",
		role: "option",
		"aria-selected": t === E,
		"data-i": t,
		"data-tip": e.f.rel,
		onMouseDown: (e) => e.preventDefault(),
		onMouseMove: () => {
			ft && E !== t && l(t);
		},
		onClick: () => u?.(e),
		children: [
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "qo-arrow",
				children: lt
			}),
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "qo-name",
				children: /* @__PURE__ */ (0, J.jsx)(ct, {
					text: e.f.name,
					idx: e.m?.name
				})
			}),
			e.fn && /* @__PURE__ */ (0, J.jsxs)("span", {
				className: "qo-fn",
				children: [
					"› ",
					/* @__PURE__ */ (0, J.jsx)(ct, {
						text: e.fn.fn,
						idx: e.fn.idx
					}),
					e.fn.more ? /* @__PURE__ */ (0, J.jsx)("span", {
						className: "qo-fn-more",
						children: ` +${e.fn.more}`
					}) : null
				]
			}),
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "qo-mod",
				children: je(e.f.module)
			})
		]
	}, e.f.path), k = null;
	w || !t && !T.length ? k = /* @__PURE__ */ (0, J.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.loading")
	}) : T.length || (k = C ? /* @__PURE__ */ (0, J.jsx)("div", {
		className: "qo-none",
		children: p("quickopen.none")
	}) : /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "qo-none",
		children: [p("quickopen.noMatch", { q: n.trim() }), /* @__PURE__ */ (0, J.jsx)("div", {
			className: "qo-why",
			children: p("quickopen.noMatch.why")
		})]
	}));
	let A = 0;
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "qo-col",
		ref: m,
		onMouseDown: (e) => {
			e.target !== g && e.preventDefault();
		},
		children: [
			/* @__PURE__ */ (0, J.jsxs)("label", {
				className: "qo-field",
				children: [
					/* @__PURE__ */ (0, J.jsxs)("svg", {
						viewBox: "0 0 16 16",
						fill: "none",
						stroke: "currentColor",
						strokeWidth: "1.6",
						strokeLinecap: "round",
						"aria-hidden": "true",
						children: [/* @__PURE__ */ (0, J.jsx)("circle", {
							cx: "7",
							cy: "7",
							r: "4.5"
						}), /* @__PURE__ */ (0, J.jsx)("path", { d: "m10.5 10.5 3 3" })]
					}),
					/* @__PURE__ */ (0, J.jsx)("input", {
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
					/* @__PURE__ */ (0, J.jsx)("kbd", {
						className: "qo-esc",
						"aria-hidden": "true",
						children: "esc"
					})
				]
			}),
			/* @__PURE__ */ (0, J.jsxs)("div", {
				className: "qo-in",
				id: "qoIn",
				role: "listbox",
				"aria-label": p("quickopen.list"),
				ref: h,
				children: [
					k,
					x.map((e, t) => [e.title ? /* @__PURE__ */ (0, J.jsx)("div", {
						className: "qo-h",
						children: p(e.title)
					}, `h${t}`) : null, ...e.rows.map((e) => O(e, A++))]),
					S ? /* @__PURE__ */ (0, J.jsx)("div", {
						className: "qo-foot",
						children: p("quickopen.more", { n: S })
					}) : null
				]
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "qo-hint",
				children: /* @__PURE__ */ (0, J.jsxs)("span", {
					className: "qo-keys",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, J.jsx)("span", { children: p("quickopen.keys.move") }),
						/* @__PURE__ */ (0, J.jsx)("span", { children: p("quickopen.keys.open") }),
						/* @__PURE__ */ (0, J.jsx)("span", { children: p("quickopen.keys.close") })
					]
				})
			})
		]
	});
});
function mt({ hosts: e, children: t }) {
	let { place: n } = a(e?.sheet);
	return n(t, (e, t) => /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("div", {
		className: "qo-curtain",
		id: "qoCurtain"
	}), /* @__PURE__ */ (0, J.jsx)("div", {
		className: "qo-sheet",
		id: "qoSheet",
		ref: e,
		children: t
	})] }));
}
var ht = {
	open: !1,
	files: null,
	ready: !1,
	query: "",
	sel: -1,
	recent: []
}, gt = /* @__PURE__ */ new Set();
function _t(e, t = !1) {
	if (!Object.keys(e).every((t) => ht[t] === e[t]) && (ht = {
		...ht,
		...e
	}, !t)) for (let e of gt) e();
}
var vt = (e) => (gt.add(e), () => {
	gt.delete(e);
}), yt = () => ht, bt = null, xt = null, St = null, Ct = null, wt = 0, Tt = null, Et = 0, Dt = () => "prevue.recent:" + (B.st?.header.repo || "");
function Ot() {
	try {
		return JSON.parse(localStorage.getItem(Dt()) || "[]");
	} catch {
		return [];
	}
}
function kt(e, t = !1) {
	if (!e) return;
	let n = [e, ...Ot().filter((t) => t !== e)].slice(0, 20);
	try {
		localStorage.setItem(Dt(), JSON.stringify(n));
	} catch {}
	_t({ recent: n }, t);
}
async function At() {
	let e = ++Et, t = await k().then((e) => ({
		ready: e.ready,
		files: e.files
	}), () => ({
		files: [],
		ready: !0
	}));
	e === Et && _t(t);
}
function jt(e = null) {
	if (bt) {
		if (!ht.open) {
			let { sheet: t, curtain: n } = bt;
			Ct = e && e !== document.body ? e : null, St?.setAttribute("aria-expanded", "true"), t.hidden = !1, n.hidden = !1, _t({
				open: !0,
				query: "",
				sel: -1,
				recent: Ot()
			}), At();
		}
		xt?.focus({ preventScroll: !0 }), xt?.select();
	}
}
function Mt(e = !1) {
	if (wt = 0, !ht.open || !bt) return;
	let { sheet: t, curtain: n } = bt;
	xt && (xt.value = "", xt.blur()), e && Ct?.isConnected && Ct.focus({ preventScroll: !0 }), Ct = null, _t({ open: !1 }), St?.setAttribute("aria-expanded", "false"), t.hidden = !0, n.hidden = !0;
}
function Nt() {
	ht.open && At();
}
function Pt() {
	let e = wt = performance.now();
	setTimeout(() => {
		wt === e && Mt();
	}, 1500);
}
async function Ft(e, { phrase: t, daemonText: n }) {
	let r = e.f, i = B.st, a = e.fn ? e.fn.fn : null;
	if (kt(r.path, !0), r.path === G(i)) {
		q(), v(r.path, a), i?.screen === "focus" && i.focus ? (Pt(), M("/viewer/exit")) : (Mt(), l());
		return;
	}
	v(r.path, a), Pt();
	let o = await M("/viewer/open", { file: r.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	o.ok || (wt = 0, d(), I(n(o.message) || t("open.cannot")));
}
var It = (e) => {
	e ? xt = e : xt && !xt.isConnected && (xt = null);
}, Lt = (e, t) => _t({
	query: e,
	sel: t
}), Rt = (e) => _t({ sel: e }), zt = () => Mt(!0), Bt = (e) => {
	ht.open && bt && e && !bt.sheet.contains(e) && e !== St && Mt();
}, Vt = (0, H.memo)(function({ host: e }) {
	let { phrase: t } = o(), { element: n, place: r } = a(e);
	return (0, H.useLayoutEffect)(() => {
		if (!n) return;
		St = n, n.dataset.tip = t("rail.open.tip"), n.setAttribute("aria-label", t("rail.open.label"));
		let e = (e) => ht.open ? Mt(!0) : jt(e.detail === 0 ? n : null);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), St = null;
		};
	}, [n, t]), r(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)(tt, {}),
		/* @__PURE__ */ (0, J.jsx)("span", {
			className: "rail-open-t",
			children: t("rail.open")
		}),
		/* @__PURE__ */ (0, J.jsx)("kbd", { children: "⌘K" })
	] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("button", {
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
function Ht({ state: e, draw: t, connection: n, hosts: r }) {
	let i = o(), a = (0, H.useSyncExternalStore)(vt, yt);
	(0, H.useLayoutEffect)(() => {
		bt = r;
		let e = (e) => {
			let t = e.target;
			ht.open && !r.sheet.contains(t) && !r.curtain.contains(t) && !St?.contains(t) && Mt();
		}, t = () => Mt(!0);
		return document.addEventListener("pointerdown", e, !0), r.curtain.addEventListener("click", t), () => {
			document.removeEventListener("pointerdown", e, !0), r.curtain.removeEventListener("click", t), bt = null;
		};
	}, [r]), (0, H.useLayoutEffect)(() => {
		if (!e) return;
		let t = G(e);
		t && t !== Tt && (Tt = t, kt(t)), wt && e.screen !== "empty" && Mt();
	}, [t]), (0, H.useLayoutEffect)(() => {
		n === "lost" && Mt();
	}, [n]);
	let s = (0, H.useCallback)((e) => Ft(e, i), [i]), c = /* @__PURE__ */ (0, J.jsx)(pt, {
		files: a.files,
		ready: a.ready,
		query: a.query,
		sel: a.sel,
		recent: a.recent,
		fieldRef: It,
		onQuery: Lt,
		onSelect: Rt,
		onPick: s,
		onEscape: zt,
		onLeave: Bt
	});
	return /* @__PURE__ */ (0, J.jsx)(mt, {
		hosts: r,
		children: c
	});
}
// src/components/fit.ts
var Ut = /[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])|./g;
function Wt(e) {
	let t = e.match(Ut) || [e], n = "";
	for (let e = t.length - 1; e > 0 && !(n && (t[e] + n).length > 12); e--) n = t[e] + n;
	return n.length >= e.length - 2 ? "" : n;
}
var Gt = null, Kt = (e, t) => (Gt ??= document.createElement("canvas").getContext("2d"), Gt.font = t.font, Gt.letterSpacing = t.spacing, Gt.measureText(e).width), qt = (e) => {
	let t = getComputedStyle(e);
	return {
		font: `${t.fontWeight} ${t.fontSize} ${t.fontFamily}`,
		spacing: t.letterSpacing === "normal" ? "0px" : t.letterSpacing
	};
};
function Jt(e, t, n) {
	if (Kt(e, n) <= t) return e;
	let r = Wt(e), i = r.match(Ut) || [], a = i.map((e, t) => i.slice(t).join(""));
	for (let [r, i] of [...a.map((e) => [e, 3]), [a[a.length - 1] || "", 1]]) for (let a = e.length - r.length - 1; a >= i; a--) {
		let i = e.slice(0, a) + "…" + r;
		if (Kt(i, n) <= t) return i;
	}
	for (let i = 1; i < r.length; i++) {
		let a = e[0] + "…" + r.slice(i);
		if (Kt(a, n) <= t) return a;
	}
	return e[0] + "…";
}
// src/components/FileRail.tsx
var Yt = "prevue.sharedOnce", Xt = (e) => !(!e || e.startsWith("android")), Zt = [], Qt = matchMedia("(max-width: 640px)"), $t = (e) => {}, en = () => document.body.classList.contains("rail-drawer"), tn = () => en() ? ($t(!1), !0) : !1, nn = [];
function rn(e) {
	let t = nn.findIndex((e) => e.active), n = nn[Math.max(0, Math.min(nn.length - 1, t + e))];
	n && (n.active ? q() : M("/viewer/tab", { key: n.key }));
}
function an(e) {
	let t = nn[e - 1];
	t && (t.active ? q() : M("/viewer/tab", { key: t.key }));
}
var on = () => nn.length, sn = 56;
function cn(e, t, n = !1) {
	let r = [...t.querySelectorAll(".rt:not(.leaving)")];
	if (!r.length || e.hidden) return;
	let i = (e, t) => e.querySelector(t), a = qt(i(r[0], ".rt-name")), o = qt(i(r[0], ".rt-mod")), s = parseFloat(getComputedStyle(r[0]).columnGap) || 0, c = (t) => t.dataset.name + "|" + i(t, ".rt-mod").textContent + "|" + e.clientWidth, l = r.filter((e) => n || e.dataset.fitted !== c(e));
	if (!l.length) return;
	for (let e of l) i(e, ".rt-mod").style.maxWidth = "0px";
	let u = l.map((e) => i(e, ".rt-name").clientWidth + (i(e, ".rt-mod").textContent ? s : 0));
	l.forEach((e, t) => {
		let n = i(e, ".rt-name"), r = i(e, ".rt-mod"), l = u[t], d = l;
		if (r.textContent) {
			let t = Math.min(Math.ceil(Kt(r.textContent, o)), Math.max(l - s - Math.ceil(Kt(e.dataset.name, a)), sn));
			r.style.maxWidth = t + "px", d = l - s - t;
		} else r.style.maxWidth = "";
		n.textContent = Jt(e.dataset.name, d, a), e.dataset.fitted = c(e);
	});
}
function ln({ tab: e, leaving: t, enter: n, onGone: r, observe: i, onPress: a }) {
	let { phrase: c } = o(), l = (0, H.useRef)(null), [u, d] = (0, H.useState)(n);
	(0, H.useLayoutEffect)(() => {
		let e = l.current;
		s(e), i(e, !0);
		let t = 0;
		return u && (t = requestAnimationFrame(() => {
			t = requestAnimationFrame(() => d(!1));
		})), () => {
			cancelAnimationFrame(t), i(e, !1);
		};
	}, []), (0, H.useLayoutEffect)(() => {
		if (!t) return;
		let n = l.current;
		if (fe.matches || document.hidden) {
			r(e.key);
			return;
		}
		let i = (t) => {
			(!t || t.target === n && t.propertyName === "height") && r(e.key);
		};
		n.addEventListener("transitionend", i);
		let a = setTimeout(i, z("--duration-medium1") + 200);
		return () => {
			n.removeEventListener("transitionend", i), clearTimeout(a);
		};
	}, [t]);
	let f = Xt(e.sourceSet), p = () => M("/viewer/close", { key: e.key });
	return /* @__PURE__ */ (0, J.jsxs)("div", {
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
		"data-tip": f ? e.title + "\n" + c("tabs.sharedTip") : e.title,
		onPointerDown: (t) => {
			t.button === 0 && !t.target.closest(".rt-x") && a(e.key, t.currentTarget);
		},
		onClick: () => {
			e.active ? (tn(), q()) : M("/viewer/tab", { key: e.key });
		},
		onAuxClick: (e) => {
			e.button === 1 && (e.preventDefault(), p());
		},
		children: [
			/* @__PURE__ */ (0, J.jsx)($e, { shared: f }),
			/* @__PURE__ */ (0, J.jsx)("span", { className: "rt-name" }),
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "rt-mod",
				children: ((e.dim || "") + (e.module ? " · " + e.module : "")).replace(/^\s*·\s*/, "")
			}),
			/* @__PURE__ */ (0, J.jsx)("button", {
				type: "button",
				className: "rt-x",
				tabIndex: -1,
				"aria-label": c("tabs.close"),
				onClick: (e) => {
					e.stopPropagation(), p();
				},
				children: /* @__PURE__ */ (0, J.jsx)("svg", {
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.6",
					strokeLinecap: "round",
					children: /* @__PURE__ */ (0, J.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
				})
			})
		]
	});
}
function un({ tabs: e, screen: t, gallery: n = !1, hosts: r }) {
	let { phrase: i } = o(), { element: s, place: c } = a(r?.list), [l, u] = (0, H.useState)(null), [d, f] = (0, H.useState)(null), p = r?.rail ?? l, m = r?.empty ?? d, h = (0, H.useRef)(null), g = (0, H.useRef)(null);
	g.current = s;
	let _ = e ?? Zt, v = t !== "focus", y = (0, H.useRef)(_), [b, x] = (0, H.useState)([]);
	if (y.current !== _) {
		let e = new Set(_.map((e) => e.key)), t = y.current.filter((t) => !e.has(t.key) && !b.some((e) => e.key === t.key));
		(t.length || b.some((t) => e.has(t.key))) && x([...b.filter((t) => !e.has(t.key)), ...t]), y.current = _;
	}
	let S = (e) => x((t) => t.filter((t) => t.key !== e)), C = (0, H.useRef)([]), w = (0, H.useRef)(!1), T = (0, H.useRef)(null), E = w.current && v && !fe.matches && !document.hidden, D = (0, H.useRef)({
		y: 0,
		stretch: null,
		sliding: !1
	}), O = (0, H.useRef)(null), k = (e) => {
		let t = h.current, n = D.current;
		if (!t || !s) return;
		let r = O.current?.key, i = A.current ? null : r && s.querySelector(`.rt[data-key="${CSS.escape(r)}"]:not(.leaving)`) || s.querySelector(".rt.active:not(.leaving)");
		if (t.hidden = !i, !i) return;
		let a = i.offsetTop, o = !1;
		for (let e of s.querySelectorAll(".rt.leaving")) e.offsetTop >= i.offsetTop || (a -= e.offsetHeight + (parseFloat(getComputedStyle(s).rowGap) || 0) + (parseFloat(getComputedStyle(e).marginBottom) || 0), o = !0);
		if (ae() && !O.current && (e = !1), (e || o) && !fe.matches && a !== n.y) {
			let r = n.stretch ? new DOMMatrix(getComputedStyle(t).transform).m42 : n.y;
			n.stretch?.cancel(), n.sliding = !0, (n.stretch = t.animate([{ transform: `translateY(${r}px)` }, { transform: `translateY(${a}px)` }], o && !e ? {
				duration: z("--duration-medium1"),
				easing: ue("--easing-standard")
			} : {
				duration: z("--duration-medium1"),
				easing: ue("--easing-spring")
			})).finished.then(() => {
				n.stretch = null, n.sliding = !1;
			}, () => {});
		} else n.stretch && !e && !o && (n.stretch.cancel(), n.stretch = null, n.sliding = !1);
		n.y = a, t.style.transform = `translateY(${a}px)`;
	}, A = (0, H.useRef)(n);
	A.current = n;
	let j = (0, H.useRef)(k);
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
	(0, H.useEffect)(() => () => M(!1), []);
	let [ee] = (0, H.useState)(() => new ResizeObserver(() => {
		g.current?.querySelector(".rt.leaving") || j.current(D.current.sliding);
	})), P = (e, t) => {
		e && (t ? ee.observe(e) : ee.unobserve(e));
	};
	(0, H.useEffect)(() => () => ee.disconnect(), [ee]), (0, H.useEffect)(() => {
		if (!p || !s || !document.fonts) return;
		let e = () => cn(p, s, !0);
		return document.fonts.ready.then(e), document.fonts.addEventListener("loadingdone", e), () => document.fonts.removeEventListener("loadingdone", e);
	}, [p, s]), (0, H.useEffect)(() => {
		if (!r) return;
		let { toggle: e, scrim: t, open: n, all: i } = r;
		$t = (t) => {
			document.body.classList.toggle("rail-drawer", t), e.setAttribute("aria-expanded", String(t));
		};
		let a = () => $t(!en()), o = () => $t(!1);
		return e.addEventListener("click", a), t.addEventListener("click", o), n.addEventListener("click", o), i.addEventListener("click", o), Qt.addEventListener("change", o), () => {
			e.removeEventListener("click", a), t.removeEventListener("click", o), n.removeEventListener("click", o), i.removeEventListener("click", o), Qt.removeEventListener("change", o);
		};
	}, [r]), (0, H.useLayoutEffect)(() => {
		if (!e || !p || !s) return;
		p.hidden = !v, v || tn(), r && document.body.classList.toggle("rail-on", v), m && (m.hidden = e.length > 0), cn(p, s), nn = e;
		let t = e.find((e) => e.active);
		t && Xt(t.sourceSet) ? R(Yt, () => i("capsule.sharedOnce", { sourceSet: t.sourceSet })) : L(Yt);
		let n = t?.key ?? null, a = w.current && v && n !== T.current && T.current !== null;
		a && tn();
		let o = O.current, c = !!o && (o.key === n || a || !e.some((e) => e.key === o.key));
		c && M(!1), T.current = n, w.current = v, k(a || c);
	}, [
		e,
		t,
		n,
		p,
		s,
		m
	]), (0, H.useLayoutEffect)(() => {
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
	let I = F.map((e) => e.tab.key);
	(0, H.useLayoutEffect)(() => {
		C.current = I;
	});
	let te = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("div", {
		className: "rail-glider instant",
		id: "railGlider",
		ref: h,
		hidden: !0
	}), F.map(({ tab: e, leaving: t }) => /* @__PURE__ */ (0, J.jsx)(ln, {
		tab: e,
		leaving: t,
		enter: E,
		onGone: S,
		observe: P,
		onPress: N
	}, e.key))] });
	return r ? /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [c(te, () => null), /* @__PURE__ */ (0, J.jsx)(Vt, { host: r.open })] }) : /* @__PURE__ */ (0, J.jsxs)("nav", {
		className: "rail",
		id: "rail",
		ref: u,
		"aria-label": i("rail.title"),
		children: [
			/* @__PURE__ */ (0, J.jsx)(Vt, {}),
			/* @__PURE__ */ (0, J.jsx)("h4", {
				className: "rail-h",
				children: i("rail.title")
			}),
			c(te, (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
				className: "rail-list",
				id: "railList",
				ref: e,
				role: "tablist",
				"aria-orientation": "vertical",
				children: t
			})),
			/* @__PURE__ */ (0, J.jsx)("p", {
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
var dn = n(), fn = 8, pn = (e) => [...e].reduce((e, t) => e * 31 + t.codePointAt(0) >>> 0, 7) % fn + 1, mn = () => !1, hn = () => mn();
function gn({ header: e, tabs: t, app: n, iconUrl: r = "/app-icon.png", host: i, brand: s }) {
	let { phrase: c } = o(), { element: l, place: u } = a(i), [d, f] = (0, H.useState)(!1), [p, m] = (0, H.useState)({
		open: !1,
		left: 0,
		top: 0
	}), h = (0, H.useRef)({
		open: !1,
		byKey: !1
	}), g = (0, H.useRef)(null), _ = (0, H.useRef)(null), v = (0, H.useRef)(null), y = e ? n?.name || e.repoLeaf : "";
	(0, H.useLayoutEffect)(() => {
		s && n?.prevue && (s.dataset.tip = `Prevue ${n.prevue}`);
	}, [s, n]), (0, H.useLayoutEffect)(() => {
		v.current?.style.setProperty("background", e ? `var(--avatar-${pn(y)})` : "");
	}, [e, y]), (0, H.useLayoutEffect)(() => {
		if (!e || !i) return;
		let n = t.find((e) => e.active);
		document.title = n ? `${n.name} — ${y}` : y;
	}, [
		e,
		i,
		t,
		y
	]), (0, H.useEffect)(() => {
		mn = () => {
			if (!h.current.open) return !1;
			h.current.open = !1;
			let e = document.activeElement;
			return e && _.current?.contains(e) && (h.current.byKey ? g.current?.focus({ preventScroll: !0 }) : e.blur()), m((e) => ({
				...e,
				open: !1
			})), !0;
		};
		let e = (e) => {
			!_.current?.contains(e.target) && e.target !== g.current && mn();
		};
		return addEventListener("pointerdown", e), () => {
			removeEventListener("pointerdown", e), mn = () => !1;
		};
	}, []), (0, H.useEffect)(() => {
		p.open && h.current.byKey && _.current?.querySelector("button:not([hidden])")?.focus({ preventScroll: !0 });
	}, [p.open]);
	let b = (e, t) => {
		navigator.clipboard.writeText(e).then(() => I(c("header.copied", {
			what: t,
			text: e
		})), () => I(e));
	}, x = (e) => {
		if (mn()) return;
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
		e.sourceSet && /* @__PURE__ */ (0, J.jsx)("span", {
			"data-tip": c("header.sourceSet", { variant: e.variant }),
			children: e.sourceSet
		}, "ss"),
		e.variant
	].filter(Boolean).flatMap((e, t) => [t ? " · " : "", /* @__PURE__ */ (0, J.jsx)(H.Fragment, { children: e }, t)]) : [], C = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)("span", {
			className: "app-tile",
			id: "appTile",
			ref: v,
			"aria-hidden": "true",
			hidden: d,
			children: [...y][0] || ""
		}),
		/* @__PURE__ */ (0, J.jsx)("img", {
			className: "app-icon",
			id: "appIcon",
			alt: "",
			hidden: !d,
			src: n?.icon ? r : void 0,
			onLoad: () => f(!0)
		}),
		/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "app-t",
			children: [/* @__PURE__ */ (0, J.jsx)("div", {
				className: "app-name",
				id: "appName",
				children: y
			}), /* @__PURE__ */ (0, J.jsxs)("div", {
				className: "proj",
				id: "proj",
				children: [
					/* @__PURE__ */ (0, J.jsx)("button", {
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
					/* @__PURE__ */ (0, J.jsxs)("button", {
						className: "pj pj-br",
						id: "pjBr",
						type: "button",
						"data-tip": c("brand.copyBranch"),
						hidden: !e?.branch,
						onClick: () => b(e?.branch || "", c("header.copy.branch")),
						children: [/* @__PURE__ */ (0, J.jsxs)("svg", {
							viewBox: "0 0 16 16",
							fill: "none",
							stroke: "currentColor",
							strokeWidth: "1.5",
							strokeLinecap: "round",
							"aria-hidden": "true",
							children: [
								/* @__PURE__ */ (0, J.jsx)("circle", {
									cx: "5",
									cy: "3.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, J.jsx)("circle", {
									cx: "5",
									cy: "12.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, J.jsx)("circle", {
									cx: "11",
									cy: "5.5",
									r: "1.5"
								}),
								/* @__PURE__ */ (0, J.jsx)("path", { d: "M5 5v6M11 7c0 2.5-6 2-6 4" })
							]
						}), /* @__PURE__ */ (0, J.jsx)("span", {
							id: "pjBrName",
							children: e?.branch || ""
						})]
					}),
					/* @__PURE__ */ (0, J.jsx)("span", {
						className: "pj-rest",
						id: "pjRest",
						children: S
					})
				]
			})]
		})
	] }), w = /* @__PURE__ */ (0, J.jsx)(J.Fragment, { children: /* @__PURE__ */ (0, J.jsxs)("div", {
		className: `pop dir-pop${p.open ? " on" : ""}`,
		id: "dirPop",
		ref: _,
		role: "dialog",
		"aria-label": c("header.dir"),
		style: {
			left: `${p.left}px`,
			top: `${p.top}px`
		},
		children: [/* @__PURE__ */ (0, J.jsx)("div", {
			className: "dir-path",
			id: "dirPath",
			children: (e?.repo || "").split(/(?<=\/)/).flatMap((e, t) => [e, /* @__PURE__ */ (0, J.jsx)("wbr", {}, t)])
		}), /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "dir-act",
			children: [/* @__PURE__ */ (0, J.jsx)("button", {
				type: "button",
				id: "dirCopy",
				onClick: () => {
					b(e?.repo || "", c("header.copy.path")), mn();
				},
				children: c("header.dir.copy")
			}), /* @__PURE__ */ (0, J.jsx)("button", {
				type: "button",
				id: "dirReveal",
				hidden: n ? !n.reveal : !1,
				onClick: () => {
					M("/viewer/reveal"), mn();
				},
				children: c("header.dir.reveal")
			})]
		})]
	}) });
	return /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [u(C, (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
		className: "app",
		id: "app",
		ref: e,
		children: t
	})), typeof document < "u" && (0, dn.createPortal)(w, document.body)] });
}
// src/preparation/landing-math.ts
function _n(e) {
	let t = /^cubic-bezier\(([^)]+)\)$/.exec(e.trim())?.[1].split(",").map(Number);
	return t?.length === 4 && t.every(Number.isFinite) ? [
		t[0],
		t[1],
		t[2],
		t[3]
	] : null;
}
function vn([e, t, n, r], i) {
	if (i <= 0) return 0;
	if (i >= 1) return 1;
	let a = (e, t, n) => 3 * e * n * (1 - n) ** 2 + 3 * t * n ** 2 * (1 - n) + n ** 3, o = 0, s = 1, c = i;
	for (let t = 0; t < 24; t++) c = (o + s) / 2, a(e, n, c) < i ? o = c : s = c;
	return a(t, r, c);
}
function yn({ from: e, to: t, visible: n, radius: [r, i], spread: a }, o, s = 16) {
	let c = t.width / e.width, l = t.left - e.left, u = t.top - e.top, d = Math.max(0, t.height - n) / c, f = (e) => `${Math.round(e * 1e3) / 1e3 || 0}px`;
	return Array.from({ length: s + 1 }, (e, t) => {
		let n = vn(o, t / s), p = 1 + (c - 1) * n, m = (r + (i - r) * n) / p, h = -a * Math.max(0, 1 - n * 2.5) / p;
		return {
			offset: t / s,
			transform: `translate(${f(l * n)}, ${f(u * n)}) scale(${Math.round(p * 1e4) / 1e4})`,
			borderRadius: f(m),
			clipPath: `inset(${f(h)} ${f(h)} ${f(h + d * n)} ${f(h)} round ${f(m)})`
		};
	});
}
function bn(e, t) {
	return Math.min(t ? 8 : 15, Math.sqrt(e) * (t ? .3 : .55));
}
// src/preparation/landing.ts
var xn = [
	.32,
	.72,
	0,
	1
];
function Sn(e, t, { fast: n, reduced: r }) {
	let { host: i, image: a } = e, o = i.querySelector(".prep-frame"), s = t.closest(".card");
	t.scrollIntoView({
		block: "center",
		behavior: "instant"
	});
	let c = t.querySelector("img:not([hidden]):not(.ghost)") ?? t, l = o.getBoundingClientRect(), u = c.getBoundingClientRect(), d = t.getBoundingClientRect(), f = r ? 0 : z(n ? "--duration-medium2" : "--duration-long3"), p = z("--duration-medium1"), m = f * .2, h = z("--motion-stagger"), g = ue("--easing-standard") || "ease", _ = ue("--motion-enter-shift") || "0px", v = [], y = [], b = (t, n, r, i) => {
		let a = t === y ? e.animate(n, r, i) : n.animate(r, i);
		return t.push(a), a;
	}, x = (e) => {
		let t = e.getBoundingClientRect();
		return t.bottom > 0 && t.top < innerHeight && t.right > 0 && t.left < innerWidth;
	}, S = u.left + u.width / 2, C = u.top + Math.min(u.height, d.height) / 2, w = (e) => {
		if (e === s) return Math.max(0, f - m);
		let t = e.getBoundingClientRect();
		return f * .5 + bn(Math.hypot(t.left + t.width / 2 - S, t.top + t.height / 2 - C), n) * h;
	}, T = (e, t) => b(v, e, [{
		opacity: 0,
		transform: r ? "none" : `translateY(${_}) scale(.97)`
	}, {
		opacity: 1,
		transform: "none"
	}], {
		duration: r ? p : z("--duration-medium2"),
		delay: r ? 0 : t,
		easing: g,
		fill: "backwards"
	}), E = [...document.querySelectorAll(".card")].filter(x);
	E.filter((e) => e !== s).forEach((e) => T(e, w(e))), document.querySelectorAll(".group").forEach((e) => {
		let t = e.querySelector(".ghead"), n = E.filter((t) => e.contains(t));
		t && n.length && x(t) && T(t, Math.min(...n.map(w)));
	}), r ? T(s, 0) : b(v, s, [{
		opacity: 0,
		filter: "blur(2px)"
	}, {
		opacity: 1,
		filter: "blur(0px)"
	}], {
		duration: Math.max(1, m),
		delay: w(s),
		easing: g,
		fill: "backwards"
	});
	let D = {
		duration: p,
		easing: g,
		fill: "forwards"
	};
	if (i.querySelectorAll(".loading-copy, .prep-pill, .prep-mark").forEach((e) => b(y, e, [{ opacity: 1 }, { opacity: 0 }], D)), b(y, i, [{ backgroundColor: getComputedStyle(i).backgroundColor }, { backgroundColor: "transparent" }], D), r) b(y, o, [{ opacity: 1 }, { opacity: 0 }], D);
	else {
		b(y, a, [{ boxShadow: getComputedStyle(a).boxShadow }, { boxShadow: "0 0 0 0 transparent, 0 0 0 0 transparent" }], {
			duration: f,
			easing: g,
			fill: "forwards"
		});
		let e = [parseFloat(getComputedStyle(o).borderTopLeftRadius) || 0, parseFloat(getComputedStyle(t).borderTopLeftRadius) || 0], n = yn({
			from: l,
			to: u,
			visible: d.height,
			radius: e,
			spread: l.height
		}, _n(ue("--easing-drawer")) ?? xn);
		o.style.transformOrigin = "0 0", b(y, o, n, {
			duration: f,
			easing: "linear",
			fill: "forwards"
		}), b(y, o, [{
			opacity: 1,
			filter: "blur(0px)"
		}, {
			opacity: 0,
			filter: "blur(2px)"
		}], {
			duration: Math.max(1, m),
			delay: f - m,
			easing: g,
			fill: "forwards"
		});
	}
	return {
		finished: Promise.all([...v, ...y].map((e) => e.finished.catch(() => {}))).then(() => {}),
		cancel: () => v.forEach((e) => e.cancel())
	};
}
// src/preparation/PreparationScreen.ts
function Cn() {
	let e = new URL(location.href).searchParams;
	if (!e.has("prepare")) return null;
	let t = Object.fromEntries(e), n = i(t), r = [...document.querySelectorAll("body > header, #rail, body > main, #staleBar")], a = !0, o = !1, s = null, c = null, l = null, u = !1, d = [], f = 0, p = !1, m = 0, h = !1, g = null, _ = new AbortController(), v = /* @__PURE__ */ new Set(), y = () => new Promise((e) => {
		v.add(e), requestAnimationFrame(() => {
			v.delete(e), e();
		});
	}), b = (e) => e?.board ? JSON.stringify([
		e.board.file,
		e.board.gen,
		e.board.groups.flatMap((e) => e.cards.map((e) => [e.previewId, e.imageUrl]))
	]) : null, x = (e, t) => {
		d.push(window.setTimeout(e, t));
	};
	function S(e) {
		document.body.classList.toggle("preparing", e), r.forEach((t) => {
			t.inert = e, e ? t.setAttribute("aria-hidden", "true") : t.removeAttribute("aria-hidden");
		});
	}
	function C() {
		if (!a) return;
		a = !1, f++, _.abort(), d.forEach(clearTimeout), g?.(), g = null, v.forEach((e) => e()), v.clear(), n.destroy(), S(!1), document.documentElement.classList.remove("preparation-cover"), document.removeEventListener("keydown", D, !0), document.removeEventListener("pointerdown", O, !0), document.removeEventListener("wheel", O, !0);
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
	function w(e = !1) {
		if (!a || !o) return;
		if (e || !l) {
			C();
			return;
		}
		if (u) return;
		u = !0, d.forEach(clearTimeout), d = [], document.documentElement.classList.remove("preparation-cover");
		let t = Sn(n, l.stage, {
			fast: h,
			reduced: n.reduced.matches
		});
		g = t.cancel, t.finished.then(C, C);
	}
	function D(e) {
		o && ["Enter", " "].includes(e.key) && (e.preventDefault(), e.stopImmediatePropagation(), w(!0));
	}
	function O() {
		o && w(!0);
	}
	function k(e) {
		a && !o && (p = !0, m = c?.board?.gen ?? 0, f++, s = null, n.fail(e));
	}
	async function A() {
		if (a && !o && /^http:\/\/127\.0\.0\.1:\d+\/preparation\/[a-f0-9]{32}$/.test(t.preparationStatus || "")) {
			try {
				let e = await (await fetch(t.preparationStatus, { signal: _.signal })).json();
				if (e.id !== t.id) return;
				if (e.phase === "failure") {
					k(e.errorKey ? E(e.errorKey) : e.error);
					return;
				}
				if (e.finished) return;
			} catch {
				if (!a || o) return;
			}
			x(A, 300);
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
		if (await y(), await y(), !a || r !== f) return;
		let i = j(e, !0);
		if (!i) {
			k(E("prep.image.missing"));
			return;
		}
		let s = new Image();
		s.src = i.card.imageUrl;
		try {
			await s.decode();
		} catch {
			a && r === f && k(E("prep.image.unreadable"));
			return;
		}
		if (!a || r !== f || b(c) !== b(e)) return;
		l = i, n.image.src = s.src, n.image.dataset.index = String(i.card.index), n.image.alt = i.card.title, n.fit(i.card.widthDp && i.card.heightDp ? {
			width: i.card.widthDp,
			height: i.card.heightDp,
			unit: "dp"
		} : {
			width: s.naturalWidth,
			height: s.naturalHeight,
			unit: "px"
		}), h = Date.now() - Number(t.started) < 1500, n.host.dataset.tempo = h ? "fast" : "normal";
		let u = n.reduced.matches, d = n.reveal(h, u);
		o = !0, S(!1), x(() => w(), d + (h || u ? 0 : z("--duration-medium1")));
	}
	return S(!0), document.documentElement.classList.add("preparation-cover"), document.addEventListener("keydown", D, !0), document.addEventListener("pointerdown", O, !0), document.addEventListener("wheel", O, {
		capture: !0,
		passive: !0
	}), A(), {
		update(e) {
			if (!a) return;
			if (c = e, t.file && e.board && e.board.file !== t.file || p && e.board && e.board.gen !== m) {
				C();
				return;
			}
			if (p) return;
			let r = b(e);
			if (o && (r !== s || e.screen !== "board")) {
				C();
				return;
			}
			if (o) return;
			if (e.error) {
				k(T(e.error));
				return;
			}
			if (!t.file && e.header.repo && e.screen === "empty" || e.screen === "focus" && e.focus?.imageUrl && !e.busy) {
				C();
				return;
			}
			if (!e.board) return;
			n.setPhase("render");
			let i = j(e, !1);
			i?.card.widthDp && i.card.heightDp && !o && n.fit({
				width: i.card.widthDp,
				height: i.card.heightDp,
				unit: "dp"
			});
			let l = e.board.groups.flatMap((e) => e.cards);
			if (e.busy || !l.length || l.some((e) => !e.rendered || e.stale)) return;
			let u = l.find((e) => e.ok === !1);
			if (u) {
				k(T(u.failure) || E("prep.render.failed"));
				return;
			}
			if (r === s) return;
			s = r;
			let d = ++f;
			M(e, d).catch((e) => {
				a && d === f && k(e.message);
			});
		},
		fail: k
	};
}
// src/components/ShortcutHelp.tsx
var wn = !1, Tn = null, En = null, Dn = null, On = () => wn;
function kn(e = !wn, t = !1) {
	if (!En) return;
	let { scrim: n, sheet: r } = En;
	if (e && !wn && (Tn = t && document.activeElement !== document.body ? document.activeElement : null), wn = e, e) n.open || n.showModal(), requestAnimationFrame(() => {
		wn && (n.classList.add("on"), r.focus({ preventScroll: !0 }));
	});
	else {
		n.classList.remove("on");
		let e = Tn;
		n.contains(document.activeElement) && document.activeElement.blur(), e && e.isConnected && e.focus({ preventScroll: !0 }), Tn = null, setTimeout(() => {
			if (wn || !n.open) return;
			let t = document.activeElement;
			n.close(), !e && document.activeElement !== t && document.activeElement instanceof HTMLElement && document.activeElement.blur();
		}, z("--duration-medium2"));
	}
	Dn?.setAttribute("aria-expanded", String(e));
}
var An = (0, H.memo)(function({ table: e, logo: t = "prevue.svg", host: n }) {
	let { phrase: r } = o(), { element: i, place: s } = a(n), c = (0, H.useRef)(null);
	return (0, H.useLayoutEffect)(() => {
		if (!(i instanceof HTMLDialogElement) || !c.current) return;
		i.setAttribute("aria-labelledby", "helpTitle"), En = {
			scrim: i,
			sheet: c.current
		};
		let e = (e) => {
			e.target === i && kn(!1);
		}, t = (e) => {
			e.preventDefault(), kn(!1);
		};
		return i.addEventListener("click", e), i.addEventListener("cancel", t), () => {
			i.removeEventListener("click", e), i.removeEventListener("cancel", t), En = null;
		};
	}, [i]), s(/* @__PURE__ */ (0, J.jsxs)("div", {
		className: "sheet",
		ref: c,
		tabIndex: -1,
		children: [
			/* @__PURE__ */ (0, J.jsxs)("div", {
				className: "sheet-brand",
				children: [/* @__PURE__ */ (0, J.jsx)("img", {
					src: t,
					alt: ""
				}), "Prevue"]
			}),
			/* @__PURE__ */ (0, J.jsx)("h2", {
				id: "helpTitle",
				children: r("help.title")
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "sheet-body",
				children: e.map((e) => [/* @__PURE__ */ (0, J.jsx)("h3", { children: e.group }, `h${e.group}`), /* @__PURE__ */ (0, J.jsx)("dl", { children: e.rows.map((e, t) => [/* @__PURE__ */ (0, J.jsx)("dt", { children: e.cap.map((t, n) => [n && e.combo ? /* @__PURE__ */ (0, J.jsx)("span", {
					className: "plus",
					children: "+"
				}, `p${n}`) : null, /* @__PURE__ */ (0, J.jsx)("kbd", { children: t }, `k${n}`)]) }, `t${t}`), /* @__PURE__ */ (0, J.jsx)("dd", { children: e.label }, `d${t}`)]) }, `l${e.group}`)])
			})
		]
	}), (e, t) => /* @__PURE__ */ (0, J.jsx)("dialog", {
		className: "scrim",
		id: "help",
		ref: e,
		children: t
	}));
}), jn = (0, H.memo)(function({ host: e }) {
	let { phrase: t } = o(), { element: n, place: r } = a(e);
	return (0, H.useLayoutEffect)(() => {
		if (!n) return;
		Dn = n, n.dataset.tip = t("header.help.tip"), n.setAttribute("aria-label", t("header.help"));
		let e = (e) => kn(!wn, e.detail === 0);
		return n.addEventListener("click", e), () => {
			n.removeEventListener("click", e), Dn = null;
		};
	}, [n, t]), r("?", (e, t) => /* @__PURE__ */ (0, J.jsx)("button", {
		className: "icon-btn",
		id: "helpBtn",
		ref: e,
		type: "button",
		"aria-haspopup": "dialog",
		"aria-expanded": "false",
		children: t
	}));
}), Mn = (e) => (e.tabs || []).find((e) => e.active)?.key ?? null;
function Nn(e, t) {
	if (!e) return { kind: "draw" };
	let n = Mn(e), r = Mn(t);
	if (n && r && n !== r) {
		let t = e.tabs.findIndex((e) => e.key === r), i = e.tabs.findIndex((e) => e.key === n), a = t < 0 ? e.tabs.length : t;
		return {
			kind: "tab",
			direction: Math.sign(a - i)
		};
	}
	return e.screen === "board" && t.screen === "focus" ? { kind: "morph-in" } : e.screen === "focus" && t.screen === "board" ? { kind: "morph-out" } : e.screen === "focus" && t.screen === "focus" && e.board && t.board && e.board.focus !== t.board.focus ? { kind: "crossfade" } : { kind: "draw" };
}
function Pn(e, t) {
	let n = Nn(e, t);
	return {
		transition: n,
		clearPick: e !== null && (e.screen !== t.screen || n.kind === "tab" || n.kind === "crossfade")
	};
}
var Fn = (e) => e?.screen === "focus" && e.focus?.interactive ? `${Mn(e)} ${e.board?.focus ?? ""} ${e.focus.previewId}` : null;
function In(e, t) {
	return Fn(e) !== Fn(t);
}
function Ln(e, t) {
	return !e?.interactive || !t?.interactive || e.previewId !== t.previewId || JSON.stringify(e.size) === JSON.stringify(t.size) ? null : {
		id: t.previewId,
		stream: e.streamUrl,
		image: e.imageUrl
	};
}
function Rn(e, t) {
	return !t || e.error || e.screen !== "focus" || e.focus?.previewId !== t.id ? !1 : e.busy || !e.focus.streamUrl || e.focus.streamUrl === t.stream && e.focus.imageUrl === t.image;
}
function zn(e, t, n) {
	return n ? e.boot === t ? "ignore" : !e.busy && !(e.board?.groups || []).some((e) => e.cards.some((e) => !e.rendered)) ? "reattach-reload" : "reattach-wait" : t && e.boot !== t ? "reload" : "apply";
}
// src/workspace/stream-scale.ts
var Bn = .95;
function Vn(e, t) {
	let n = e / t;
	return n >= Bn ? 1 : n;
}
function Hn(e, t, n) {
	return e / (t * n);
}
function Un(e, t, n) {
	return n < 1 && e.w === t.w && e.h === t.h;
}
// src/workspace/wheel-queue.ts
function Wn(e) {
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
var Gn = Promise.resolve();
async function Kn(e, t, n) {
	let r = await M("/viewer/touch", {
		x: t,
		y: n,
		type: e
	});
	r.ok || I(E("input.touch.failed", { status: r.status }));
}
function qn(e, t, n) {
	rr.seal(), Gn = Gn.then(() => Kn(e, t, n)).catch(() => {});
}
var Y = null, Jn = () => !!Y;
function Yn(e, t) {
	Qn(), Y = [e, t], qn("press", e, t);
}
function Xn(e, t) {
	Y && Math.abs(e - Y[0]) + Math.abs(t - Y[1]) > 6 && (Y = [e, t], nr(e, t));
}
function Zn(e, t) {
	Y && (Y = null, qn("release", e, t));
}
function Qn() {
	Y && Zn(...Y);
}
function $n() {
	Y = null, er = null;
}
var er = null, tr = !1;
function nr(e, t) {
	er = [e, t], tr || (tr = !0, rr.seal(), Gn = Gn.then(() => {
		tr = !1;
		let e = er;
		return er = null, e ? Kn("drag", e[0], e[1]) : null;
	}).catch(() => {}));
}
var rr = Wn((e) => {
	Gn = Gn.then(() => {
		let t = e();
		return t ? M("/viewer/wheel", t) : null;
	}).catch(() => {});
});
function ir(e, t, n, r) {
	rr.push(e, t, n, r);
}
// src/workspace/card.ts
var ar = (e) => ({
	id: String(e.id),
	name: e.name || `${e.fileName}:${e.lineNumber}`
});
function or(e, t) {
	let n = new Map(e.map((e) => [e.id, e])), r = (e) => {
		for (let t = e.ups.length - 1; t >= 0; t--) if (n.has(e.ups[t])) return e.ups[t];
		return null;
	}, i = r(t), a = e.filter((e) => r(e) === i).sort((e, t) => e.id - t.id);
	return {
		ups: t.ups.filter((e) => n.has(e)).map((e) => ar(n.get(e))),
		here: ar(t),
		before: a.filter((e) => e.id < t.id).map(ar),
		after: a.filter((e) => e.id > t.id).map(ar),
		downs: e.filter((e) => r(e) === t.id).sort((e, t) => e.id - t.id).map(ar)
	};
}
function sr(e, t) {
	let [n, r, i, a] = e.bounds, o = t ?? 1;
	return {
		width: (i - n) * o,
		height: (a - r) * o,
		unit: t ? "dp" : "px",
		padded: !!e.mods?.some((e) => e.name === "padding")
	};
}
function cr(e) {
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
function lr(e, t) {
	if (e.origin === "compose" || e.origin === "library") return e.origin;
	if (e.origin !== "project" || !t || !e.name) return null;
	let n = t.modules.get(e.name);
	return n ? { module: n } : null;
}
function ur(e, t, n) {
	return !t || !e ? [] : (t.callers.get(e) || []).filter((e) => e.file !== n.file || e.fn !== n.fn);
}
// src/workspace/view.ts
var dr = ge({
	pct: 100,
	real: !1,
	atFit: !0,
	menu: !1,
	disabled: !1
}), fr = ge({
	on: !1,
	failed: !1
}), pr = ge({
	host: null,
	shot: null,
	card: null
}), mr = ge({ on: !1 }), hr = (e, t) => e.every((e, n) => e === t[n]);
function gr(e) {
	if (e.modifiers) return e.modifiers;
	for (let t of e.children || []) if (hr(t.bounds, e.bounds)) {
		let e = gr(t);
		if (e) return e;
	}
	return null;
}
function _r(e) {
	let t = B.projectFiles.size ? (e) => B.projectFiles.has(e.fileName) : () => !0, n = [], r = (e, i, a, o) => {
		for (let s of e) {
			let { children: e, modifiers: c, ...l } = s, [u, d, f, p] = s.bounds, m = i.concat(s.name ? [s.name] : []), h = s.name && t(s) ? a.concat([s.name]) : a, g = o;
			if (f > u && p > d && s.lineNumber > 0) {
				let e = n.length;
				n.push({
					...l,
					id: e,
					ups: o,
					mods: gr(s),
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
var vr = (e, t) => e.area - t.area || t.chain.length - e.chain.length;
function yr(e) {
	return B.projectFiles.size ? e.filter((e) => B.projectFiles.has(e.fileName)) : e;
}
function br(e, t, n) {
	return e.find((e) => {
		let [r, i, a, o] = e.bounds;
		return t >= r && t < a && n >= i && n < o;
	});
}
var xr = (e) => +(e.dataset.fullW ?? 0) || e.naturalWidth, Sr = (e) => +(e.dataset.fullH ?? 0) || e.naturalHeight;
function Cr(e, t, n) {
	let r = xr(n), i = Sr(n);
	return !r || !i ? 0 : Math.min(e / r, t / i);
}
function wr(e) {
	let t = e.getBoundingClientRect();
	return Cr(t.width, t.height, e) || 1;
}
function Tr(e, t) {
	let n = t.getBoundingClientRect(), r = wr(t) || 1;
	return [Math.round((e.clientX - n.left) / r), Math.round((e.clientY - n.top) / r)];
}
function Er(e, t, n) {
	let [r, i, a, o] = t.bounds;
	e.style.translate = `${r * n}px ${i * n}px`, e.style.width = (a - r) * n + "px", e.style.height = (o - i) * n + "px";
}
function Dr(e, t, n) {
	e.hidden = !1, Er(e, t, n);
}
function Or(e, t, n) {
	t ? (Er(e, t, n), e.classList.add("on")) : e.classList.remove("on");
}
function kr(e, t) {
	t.classList.remove("over"), t.classList.contains("peek") || Or(e, null, 1);
}
var Ar = /* @__PURE__ */ new WeakMap();
function jr(e, t, n) {
	let r = Ar.get(e);
	r && r.list === t && r.s === n || (Ar.set(e, {
		list: t,
		s: n
	}), B.projectFiles.size ? e.replaceChildren(...t.map((e) => {
		let t = document.createElement("div");
		return t.className = "ol", Er(t, e, n), t;
	})) : e.replaceChildren());
}
async function Mr(e, t, n) {
	let r = ++Nr;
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
		if (r !== Nr) return;
		i.ref ? Fr(i.ref, n, i.file) : i.needChoice || n(T(i.message ?? null) || `${e.fileName}:${e.lineNumber}`);
	} catch (e) {
		if (r === Nr) {
			let t = e.message;
			n(E("point.failed", { why: t })), I(E("point.failed", { why: t }));
		}
	}
}
var Nr = 0, Pr = (e) => navigator.clipboard ? navigator.clipboard.writeText(e) : Promise.reject(Error(E("point.noClipboard")));
function Fr(e, t, n) {
	let r = ++Nr, i = () => {
		r === Nr && t(E("point.copied", { ref: e }), e, !0, n);
	}, a = () => {
		Pr(e).then(i, () => {
			r === Nr && t(E("point.copyBlocked", { ref: e }), e, !1, n);
		});
	};
	Pr(e).then(i, () => {
		r === Nr && t(E("point.copyRetry", { ref: e }), e, !1, n, a);
	});
}
var Ir = (e) => {
	e && I(e);
}, Lr = Ir, Rr = null, zr = null, Br = 0;
function Vr() {
	Rr = null, zr = null, Br++;
}
function Hr() {
	if (Rr) return Promise.resolve(Rr);
	let e = Br;
	return zr ??= k().then((t) => e === Br ? (zr = null, t.ready ? Rr = cr(t) : null) : null, () => (e === Br && (zr = null), null));
}
var X = null, Ur = /* @__PURE__ */ new WeakMap();
function Wr(e) {
	let t = Ur.get(e);
	return t || Ur.set(e, t = () => e.isConnected ? e.getBoundingClientRect() : null), t;
}
var Gr = () => X?.img ?? null;
function Kr(e, t) {
	for (let t of document.querySelectorAll(".box.pick")) t !== e.pick && (t.hidden = !0);
	X && X.hover !== e.hover && Or(X.hover, null, 1), Dr(e.pick, t, e.scale()), e.pick.style.animation = "none", e.pick.offsetWidth, e.pick.style.animation = "", X = {
		...e,
		hit: t,
		shot: Wr(e.img)
	};
	let n = qr(t);
	Lr = n, Mr(t, e.previewId, n);
}
function qr(e) {
	let t = X, n = B.projectFiles.size ? or(t.list, e) : null, r = {
		msg: null,
		ref: `${e.fileName}:${e.lineNumber}`
	}, i = () => ({
		node: e,
		say: r,
		box: sr(e, t.dpPerPx),
		tree: n,
		modifiers: e.mods,
		previews: ur(e.name, Rr, t.seen),
		origin: lr(e, Rr)
	}), a = () => {
		X?.hit === e && pr.set({
			host: t.host,
			shot: t.shot,
			card: i()
		});
	};
	return a(), Rr || Hr().then((e) => {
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
function Jr(e) {
	let t = X?.list.find((t) => String(t.id) === e.id);
	X && t && Kr(X, t);
}
function Yr(e) {
	if (!X) return;
	let t = e ? X.list.find((t) => String(t.id) === e.id) ?? null : null;
	Or(X.hover, t, X.scale()), t && jr(X.marks, X.list, X.scale()), X.marks.classList.toggle("peek", !!t);
}
async function Xr(e) {
	Z();
	let t = B.st;
	if (v(e.file, e.fn), e.file === G(t)) {
		t?.screen === "focus" && t.focus ? M("/viewer/exit") : l();
		return;
	}
	let n = await M("/viewer/open", {
		file: e.file,
		fn: e.fn
	}).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: E("open.failed", { why: e.message })
	}));
	n.ok || (d(), I(T(n.message ?? null) || E("open.cannot")));
}
function Z() {
	for (let e of document.querySelectorAll(".box.pick")) e.hidden = !0;
	X && (Or(X.hover, null, 1), X.marks.classList.remove("peek")), X = null, pr.set({
		host: null,
		shot: null,
		card: null
	}), Lr = Ir, Nr++;
}
function Zr() {
	return X ? (Z(), !0) : !1;
}
function Qr() {
	addEventListener("pointerdown", (e) => {
		if (!X || e.button !== 0) return;
		let t = e.target;
		t?.closest && t.closest("main") && !t.closest(".point-card, .cstage, #stage") && Z();
	}, !0);
}
async function $r(e) {
	let t = await M("/viewer/choose", { path: e }).then((e) => e.json()).catch(() => ({}));
	t.ref && Fr(t.ref, Lr, t.file);
}
function ei() {
	M("/viewer/cancel");
}
var ti = 8, ni = 16;
function ri(e) {
	let t = document.documentElement, n = t.clientWidth, r = t.clientHeight, i = e.offsetWidth, a = e.offsetHeight, o = document.querySelector(".pc-float:not([data-leaving]) .pc-head"), s = o && o.getClientRects().length && getComputedStyle(o).visibility !== "hidden" ? o.getBoundingClientRect() : null, c, l, u = !1;
	s ? (c = s.left, l = s.bottom + ti, l + a > r - ni && s.top - ti - a >= ni && (l = s.top - ti - a, u = !0)) : (c = (n - i) / 2, l = document.getElementById("bar").getBoundingClientRect().bottom + ni), c = Math.max(ni, Math.min(c, n - i - ni)), l = Math.max(ni, Math.min(l, r - a - ni));
	let d = Math.round(c) + "px", f = Math.round(l) + "px";
	e.style.left !== d && (e.style.left = d), e.style.top !== f && (e.style.top = f), e.classList.toggle("up", u);
}
var ii = !1;
function ai(e) {
	if (ri(e), ii) return;
	ii = !0;
	let t = () => {
		e.classList.contains("on") ? (ri(e), requestAnimationFrame(t)) : ii = !1;
	};
	requestAnimationFrame(t);
}
function oi(e, { stage: t, img: n, box: r, pick: i, marks: a }, o) {
	let s = null, c = !1, l = async () => {
		let t = Me(B.st?.board, e);
		if (!t || !t.ok || !t.treeUrl) return null;
		let n = w.get(t.treeUrl);
		if (n) return s = n, s;
		try {
			s = yr(_r((await j(t.treeUrl).then((e) => e.json())).composeViewInfo || []).sort(vr)), w.set(t.treeUrl, s);
		} catch {
			s = null;
		}
		return s;
	};
	t.addEventListener("mouseenter", () => {
		s = null, c = !0, a.classList.add("over"), l().then((e) => {
			e && c && jr(a, e, wr(n));
		});
	}, { signal: o }), t.addEventListener("mouseleave", () => {
		c = !1, kr(r, a);
	}, { signal: o }), n.addEventListener("mousemove", (e) => {
		s && Or(r, br(s, ...Tr(e, n)) ?? null, wr(n));
	}, { signal: o }), n.addEventListener("load", () => {
		s = null, X?.img === n && Z();
	}, { signal: o }), o.addEventListener("abort", () => {
		X?.img === n && Z();
	}), n.addEventListener("click", async (o) => {
		b(e);
		let c = s || await l();
		if (!c) return;
		let u = br(c, ...Tr(o, n));
		if (!u) {
			X?.img === n && Z();
			return;
		}
		let d = Me(B.st?.board, e), f = xr(n);
		Kr({
			list: c,
			img: n,
			hover: r,
			pick: i,
			marks: a,
			host: document.getElementById("boardView"),
			scale: () => wr(n),
			previewId: d.previewId,
			dpPerPx: d.widthDp && f ? d.widthDp / f : null,
			seen: {
				file: B.st?.board?.file ?? null,
				fn: t.closest(".card")?.dataset.fn ?? null
			}
		}, u);
	}, { signal: o });
}
// src/workspace/insets.ts
var si = [
	"statusBars",
	"navigationBars",
	"captionBar",
	"displayCutout",
	"systemOverlays"
], ci = [
	"top",
	"right",
	"bottom",
	"left"
];
function li(e, t) {
	let n = t === "top" || t === "bottom";
	return e === "displayCutout" ? n ? "left" : "top" : n ? "right" : "bottom";
}
var ui = (e) => !!e && si.some((t) => ci.some((n) => li(t, n) === "bottom" && e.values[t][n] > 0));
// src/workspace/resize-request.ts
function di(e) {
	let { sel: t } = e;
	if (e.kind === "size") return { size: t.startsWith("custom:") ? t.slice(7) : t };
	let [n, r] = t.split(":"), i = e.kind === "device-right" ? "landscape-right" : e.dimensions.w > e.dimensions.h ? "landscape-left" : "portrait";
	return {
		device: n,
		folded: r === "cover",
		orientation: i
	};
}
function fi(e) {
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
function pi(e, t, n) {
	return e ? 1 / e : t && n ? 1 / (t * n) : null;
}
function mi({ z: e }, t) {
	return {
		pct: Math.round((t ? e / t : e) * 100),
		real: !!t,
		atFit: e === 1
	};
}
function hi(e, t) {
	let n = t || 1;
	return Math.min(Math.max(8, n * 4), Math.max(Math.min(1, n), e));
}
function gi({ z: e, x: t, y: n }, { stage: r, wrap: i }) {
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
function _i(e, t, n) {
	return gi({
		...e,
		z: hi(e.z, t)
	}, n);
}
function vi(e, t, n, r, i, a) {
	let o = hi(t, i), s = r.x - e.x, c = r.y - e.y, l = (n.x - r.x) / e.z, u = (n.y - r.y) / e.z;
	return gi({
		z: o,
		x: n.x - s - l * o,
		y: n.y - c - u * o
	}, a);
}
function yi({ cx: e, w: t, y: n }) {
	return {
		x: e - t / 2,
		y: n
	};
}
function bi(e, t, n) {
	if (!t || e.z === 1) return e;
	let r = yi(t), i = yi(n);
	return {
		z: e.z,
		x: e.x + (1 - e.z) * (r.x - i.x),
		y: e.y + (1 - e.z) * (r.y - i.y)
	};
}
function xi(e, t) {
	return `translate(${t ? e.x + (1 - e.z) * t.x : e.x}px, ${t ? e.y + (1 - e.z) * t.y : e.y}px) scale(${e.z})`;
}
function Si({ deltaMode: e, deltaX: t, deltaY: n }, [r, i], a, o, s, c) {
	let l = e === 1 ? 16 : e === 2 ? o : 1, u = s * c || 1;
	return {
		x: Math.max(0, Math.min(a.w, r)),
		y: Math.max(0, Math.min(a.h, i)),
		dx: t * l / u,
		dy: n * l / u
	};
}
// src/workspace/resize.ts
var Ci = (e) => e ? e.kind === "device" ? `${e.device}:${e.folded ? "cover" : "open"}${e.landscape ? ":rot" : ""}${e.orientation === "landscape-right" ? ":right" : ""}` : e.preset || `custom:${e.widthDp}x${e.heightDp}` : "original";
function wi(e, t, n) {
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
function Ti({ root: e, geometry: t, shot: n, stage: r, wrap: i, layout: a, dimensions: o, originalSize: s, getZoom: c, preparation: l, firstFrame: u, holdStreamScale: d }) {
	let f = null, p = !1, m = null, h = null, g = null, _ = null, v = null, y = 0, b = null, x = !1, S = !1, C = !1, w = null, T = null;
	function D(e, t) {
		t && T === null ? (T = d(!0), T !== null && n.naturalWidth && (r.style.backgroundColor = wi(n, n.naturalWidth, n.naturalHeight))) : !t && T !== null && (d(!1), T = null, r.style.backgroundColor = "");
		let i = o(), a = T !== null && !!h && !Un({
			w: n.naturalWidth,
			h: n.naturalHeight
		}, i, T);
		r.classList.toggle("true-scale", a), a && r.style.setProperty("--shot-k", String(Hn(e.s, h.pxPerDp || 2.625, T)));
	}
	let O = /* @__PURE__ */ new Map(), k = /* @__PURE__ */ new Map(), A = fi(async (e) => {
		try {
			let t = await M("/viewer/resize", e);
			if (!t.ok) throw Error(`HTTP ${t.status}`);
		} catch (e) {
			throw I(E("resize.failed", { why: e.message })), e;
		}
	}), j = (e) => (k.has(e.src) || k.set(e.src, wi(e, e.naturalWidth, e.naturalHeight)), k.get(e.src)), N = ye(e, {
		request: (e) => {
			if (C) return Promise.resolve(!1);
			let [t, , ...n] = e.split(":"), r;
			if (!N.devices.has(t)) r = {
				kind: "size",
				sel: e
			};
			else if (n.includes("right")) r = {
				kind: "device-right",
				sel: e
			};
			else {
				let t = N.sizeOf(e);
				if (!t) throw Error(`Invalid device selection: ${e}`);
				r = {
					kind: "device",
					sel: e,
					dimensions: t
				};
			}
			return A(di(r)).then((e) => e !== "failed");
		},
		insetOn: () => mr.get().on,
		insetBelow: () => ui(h?.deviceInsets),
		inPlace: () => !!h?.inPlace,
		layout: (t, n, i) => {
			if (!p) return;
			D(t, i);
			let o = f;
			f = t, a(t, o), se(), r.classList.toggle("resize-hidden", n || !x && !C), e.classList.toggle("await-live", !x);
		}
	});
	mr.subscribe(() => {
		p && N.relayout(!0);
	});
	function P(t, r = !1) {
		C = t, e.classList.toggle("preparing", t), n.setAttribute("aria-busy", String(t && !r)), fr.set({
			on: t,
			failed: r
		});
		for (let n of e.querySelectorAll("input")) n.disabled = t;
		N.dock.lock(t), l(t, r);
	}
	function F(e, t) {
		let n = h?.pxPerDp || 2.625;
		return {
			url: e.src,
			dpW: t?.widthDp || e.naturalWidth / n,
			dpH: t?.heightDp || e.naturalHeight / n,
			edge: j(e)
		};
	}
	function L() {
		if (n.naturalWidth && h && x) try {
			let e = document.createElement("canvas");
			e.width = n.naturalWidth, e.height = n.naturalHeight, e.getContext("2d").drawImage(n, 0, 0);
			let t = o(), r = h.pxPerDp || 2.625;
			N.image(g, {
				url: e.toDataURL("image/jpeg", .92),
				dpW: h.size?.widthDp || t.w / r,
				dpH: h.size?.heightDp || t.h / r,
				edge: wi(e, e.width, e.height)
			});
		} catch {
			return;
		}
	}
	function te(e) {
		if (!O.has(e)) {
			let t = new Image();
			t.src = e, O.set(e, t.decode().then(() => t).catch((t) => {
				throw O.delete(e), t;
			}));
		}
		return O.get(e);
	}
	function ne(e) {
		let t = /* @__PURE__ */ new Set([e.imageUrl, ...(e.postures || []).map((e) => e.imageUrl)]);
		for (let e of O.keys()) t.has(e) || O.delete(e);
		let n = new Set([...t].map((e) => new URL(e, location.href).href));
		for (let e of k.keys()) n.has(e) || k.delete(e);
	}
	function re(e, t) {
		let n = t.pxPerDp || 2.625, r = {
			w: e.naturalWidth / n,
			h: e.naturalHeight / n,
			img: F(e, null)
		}, i = b?.w !== r.w || b.h !== r.h;
		return b = r, N.setOriginal(b.w, b.h, b.img), i;
	}
	function R(e, t, n, r) {
		!t.size && (re(e, t) || r) && N.update(ie(t), r), N.image(n, F(e, t.size)), o(e.naturalWidth, e.naturalHeight);
	}
	function ie(e) {
		let t = e.size;
		return {
			sel: Ci(t),
			w: t?.widthDp || b?.w || 411,
			h: t?.heightDp || b?.h || 891
		};
	}
	function ae(a, c) {
		if (!a?.interactive) return oe(), !1;
		let l = m !== a.previewId;
		if (l && oe(), p = !0, r.parentElement !== t && t.append(r), document.body.classList.add("resizing-ui"), i.classList.add("resize-wrap"), l || !m) {
			m = a.previewId, P(!0), n.removeAttribute("src"), n.dataset.url = "";
			let t = s(), r = o(), i = a.pxPerDp || 2.625, c = !!(t?.w && t?.h || r.w && r.h);
			b = {
				w: t?.w || r.w / i || 411,
				h: t?.h || r.h / i || 891,
				img: null
			}, e.classList.toggle("measuring", !a.size && !c), N.setOriginal(b.w, b.h, null), N.enable(!0);
		}
		let d = Ci(a.size), f = !!h?.inPlace && d !== g && !!a.size && a.size.kind !== "device" && x && a.streamUrl === _, T = !!h && d !== g && !f;
		if (T && (L(), S = !0, x = !1, r.classList.add("resize-hidden")), f && a.size) {
			let e = a.pxPerDp || 2.625;
			o(Math.round(a.size.widthDp * e), Math.round(a.size.heightDp * e));
		}
		let D = h;
		h = a, g = d;
		let O = !T && !!D && ui(D.deviceInsets) !== ui(a.deviceInsets);
		if (D && !T && a.imageUrl !== D.imageUrl) {
			N.clearImages();
			let e = y, t = a.imageUrl;
			te(t).then((n) => {
				p && e === y && g === d && h?.imageUrl === t && R(n, a, d, !1);
			}).catch(() => {});
		}
		for (let e of a.postures || []) {
			let t = y;
			te(e.imageUrl).then((n) => {
				p && t === y && h?.postures?.some((t) => t.imageUrl === e.imageUrl) && N.image(Ci(e.size), F(n, e.size));
			}).catch(() => {});
		}
		if (b && N.update(ie(a), !D, f), O && mr.get().on && N.relayout(!0), c) return x = !1, v = _ = null, n.onload = null, n.removeAttribute("src"), P(!0, !0), r.classList.remove("resize-hidden"), !0;
		if (C && P(!0, !!c), !c && !document.hidden && a.streamUrl && (!S || a.streamUrl !== _ || a.imageUrl !== D?.imageUrl) && (a.streamUrl !== _ || !x || T)) {
			let t = `${y}:${d}:${a.streamUrl}:${a.imageUrl}`;
			if (v !== t) {
				v = t;
				let i = y;
				te(a.imageUrl).then((o) => {
					p && !document.hidden && i === y && v === t && g === d && (R(o, a, d, C), _ = a.streamUrl, S = !1, n.onload = () => {
						if (n.onload = null, !p || document.hidden || i !== y || g !== d || _ !== a.streamUrl) return;
						x = !0;
						let t = C;
						P(!1), e.classList.remove("await-live", "measuring"), r.classList.toggle("resize-hidden", N.moving()), n.dataset.still = a.imageUrl, n.src = n.dataset.url = ee(a.streamUrl), t && !u() && !fe.matches && (w = n.animate([{ opacity: 0 }, { opacity: 1 }], {
							duration: z("--duration-short3"),
							easing: ue("--easing-decelerate")
						}));
					}, n.src = a.imageUrl, n.dataset.url = a.imageUrl);
				}).catch((e) => {
					i === y && (v = null, C && P(!0, !0), I(E("resize.image.failed", { why: e.message })));
				});
			}
		}
		return ne(a), !0;
	}
	function oe() {
		if (p || m) {
			y++, p = !1, m = g = _ = v = null, h = null, b = null, x = S = !1, w?.cancel(), w = null, P(!1), i.append(r), N.enable(!1), O.clear(), k.clear(), e.classList.remove("measuring"), t.style.transform = "", document.body.classList.remove("resizing-ui"), i.classList.remove("resize-wrap"), r.classList.remove("resize-hidden"), n.onload = null;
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
		f && (t.style.transform = xi(c(), yi(f)));
	}
	return {
		update: ae,
		disable: oe,
		dock: N.dock,
		preparing: () => C,
		suspend() {
			y++, _ = v = null, n.onload = null;
		},
		zoom(e) {
			return p ? (t.classList.toggle("zoom-anim", !!e), se(), !0) : !1;
		},
		relayout: () => {
			p && N.relayout();
		},
		closeMenu: () => N.closeMenu(),
		pxPerDp: () => p && f ? f.s : null,
		moving: () => p && (!x || N.moving())
	};
}
// src/workspace/focus.ts
function Ei() {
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
function Di({ focusView: e, wrap: t, stage: n, shot: r, box: i, pickBox: a, marks: o, scene: s, insetMarks: c, geometry: l, panel: u, header: d }) {
	let f = [], p = [], m = !1;
	function h() {
		m && (p = yr(f));
	}
	function g() {
		if (e.hidden) return;
		let n = getComputedStyle(document.documentElement), r = parseFloat(getComputedStyle(document.body).getPropertyValue("--scene-below")) || 0, i = document.body.classList.contains("resizing-ui"), a = window.innerHeight - t.getBoundingClientRect().top - (i ? 0 : r), o = parseInt(n.getPropertyValue("--stage-min-h")) || 260, s = Math.max(o, Math.round(a));
		document.documentElement.style.setProperty("--view-h", s + "px");
		let c = getComputedStyle(t), l = s - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom);
		document.documentElement.style.setProperty("--stage-max-h", l + "px"), q.relayout(), t.classList.contains("resize-wrap") || S(l - 2), je(), D();
	}
	let _ = 0, v = 0, y = () => (r.getAttribute("src") || "").startsWith("/stream");
	function b() {
		t.classList.contains("resize-wrap") || y() || (r.getAttribute("src") || "").startsWith("data:") || r.naturalWidth && (_ = r.naturalWidth, v = r.naturalHeight, r.dataset.fullW = String(_), r.dataset.fullH = String(v));
	}
	function S(e) {
		r.style.width = _ ? Math.min(_, e * _ / v) + "px" : "";
	}
	let C = 0, w = 0, T = null;
	function D() {
		!document.hidden && y() && !e.hidden && _ && (clearTimeout(w), w = window.setTimeout(() => {
			if (q.moving()) {
				D();
				return;
			}
			let e = Math.round(r.offsetWidth * devicePixelRatio * V.z);
			e && e !== C && (C = e, T = {
				w: e,
				full: _
			}, N(e).catch(() => {}));
		}, 120));
	}
	let O = null, k = Promise.resolve();
	function A(e) {
		return e === O ? k : (O = e, k = P(e));
	}
	async function P(e) {
		try {
			let t = await j(e).then((e) => {
				if (!e.ok) throw Error(E("focus.tree.http", { status: e.status }));
				return e.json();
			});
			if (e !== O) return;
			if (t.failure) {
				m = !1;
				return;
			}
			f = _r(t.composeViewInfo || []).sort(vr), p = yr(f), re(B.projectFiles.size ? "" : E("focus.noIndex", { n: f.length })), m = !0, Or(i, null, 1), a.hidden = !0, Gr() === r && Z();
		} catch (e) {
			ne(E("focus.tree.failed", { why: e.message }), "error");
		}
	}
	function F(e) {
		let t = !!(e && e.interactive);
		if (t || $n(), u.hidden = !e, e || Re(), n.classList.toggle("live", t), Ee = e && e.pxPerDp || null, e && e.previewId === H || (q.disable(), H = e ? e.previewId : null, _ = v = 0, delete r.dataset.fullW, delete r.dataset.fullH, r.style.width = "", W(1, 0, 0, !1)), !e) {
			L?.entering && ie(), q.disable(), r.hasAttribute("src") && (r.removeAttribute("src"), r.dataset.url = "");
			for (let e of n.querySelectorAll("img.ghost")) e.remove();
			return;
		}
		let i = B.st;
		if (n.style.cursor = t ? "pointer" : "crosshair", e.treeUrl !== O && A(e.treeUrl), q.update(e, i.error)) return;
		W(V.z, V.x, V.y, !1);
		let a = t ? e.streamUrl ? ee(e.streamUrl) : Me(i.board, i.board?.focus)?.imageUrl || "" : e.imageUrl;
		r.dataset.url !== a && (a.startsWith("/stream") && (C = 0), pe(r, a));
	}
	let L = null, te = (e, t) => e > 0 && t > 0 && Math.abs(e / t - 1) < .01, R = (e, t) => {
		for (let n of [
			s,
			u,
			...d
		]) n.style.setProperty("--deco-dur", t + "ms"), n.classList.toggle("deco-off", !e);
	};
	function ie() {
		if (!L) return;
		let t = L;
		L = null, clearTimeout(t.lead), clearTimeout(t.giveUp), t.m.cancel();
		for (let e of t.hidden) e.classList.remove("morph-target");
		e.classList.remove("morph-hold"), R(!0, 0);
	}
	function ae(t) {
		L === t && (L = null, clearTimeout(t.lead), clearTimeout(t.giveUp), e.classList.remove("morph-hold"), R(!0, z("--duration-short4")), t.m.finish(t.same ? 150 : 0));
	}
	function ue(r) {
		if (ie(), !r || fe.matches || document.hidden || e.hidden || !t.classList.contains("resize-wrap")) return;
		let i = n.getBoundingClientRect();
		if (!i.width || !i.height) return;
		let a = te(r.ratio, i.width / i.height), o = getComputedStyle(n);
		e.classList.add("morph-hold"), R(!1, 0);
		let s = se({
			from: r.rect,
			to: () => n.getBoundingClientRect(),
			radius: [r.radius, de(o)],
			shadow: [r.shadow, o.boxShadow],
			a: r.url,
			b: a ? null : "",
			swapAt: 0,
			swapMs: 250
		}), c = L = {
			m: s,
			same: a,
			hidden: [],
			entering: !0,
			ready: !q.preparing(),
			landed: !1
		};
		c.lead = window.setTimeout(() => {
			L === c && R(!0, z("--duration-short4"));
		}, oe), s.landed.then(() => requestAnimationFrame(() => {
			L === c && (c.landed = !0, !c.same || c.ready ? ae(c) : c.giveUp = window.setTimeout(() => ae(c), 5e3));
		}));
	}
	function he() {
		L?.entering && ae(L);
	}
	function ge() {
		let e = L;
		return !e || !e.entering || !e.same ? !1 : (e.ready = !0, e.landed && ae(e), !0);
	}
	function _e(t, i, a, o = () => {}, s = () => !0) {
		ie();
		let c = () => me(() => {
			t(), a(), o();
		}, i, {
			workspace: !0,
			image: r
		});
		if (fe.matches || document.hidden || e.hidden || !n.offsetWidth) {
			c();
			return;
		}
		let l = le();
		q.suspend(), R(!1, z("--duration-short2"));
		let u = y() && r.naturalWidth ? ce(r) : null;
		Promise.all([u, new Promise((e) => setTimeout(e, z("--duration-short2")))]).then(() => {
			n.style.setProperty("--z", "1");
			let e = ji(n);
			n.style.removeProperty("--z"), l(), s() ? me(() => {
				t(), R(!0, 0);
				let n = a(), r = n && ji(n);
				if (!n || !r || !r.rect.width || !e.url) {
					o();
					return;
				}
				let i = te(e.ratio, r.ratio);
				n.classList.add("morph-target");
				let s = r.rect, c = se({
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
					ceiling: () => x(n)
				}), l = L = {
					m: c,
					same: i,
					hidden: [n]
				};
				c.landed.then(() => requestAnimationFrame(() => {
					if (L === l) {
						L = null;
						for (let e of l.hidden) e.classList.remove("morph-target");
						c.finish(0);
					}
				}));
			}, i, { workspace: !0 }) : (R(!0, 0), t(), i());
		});
	}
	let ve = !1, ye = () => !!(history.state && history.state.prevueWs);
	function be(e) {
		let t = !!(e && e.screen === "focus" && e.focus);
		t && !ye() ? (history.scrollRestoration = "manual", history.pushState({ prevueWs: !0 }, "")) : !t && ye() && !ve && (ve = !0, history.back());
	}
	addEventListener("popstate", () => {
		ve ? ve = !1 : B.st && B.st.screen === "focus" && B.st.focus && M("/viewer/exit");
	});
	let xe = (e) => Tr(e, r), Se = () => !!(B.st && B.st.focus && B.st.focus.interactive), Ce = () => {
		Gr() === r && Z();
	}, we = (e) => !Se() || e.altKey;
	n.addEventListener("mousemove", (e) => {
		let t = m && we(e);
		o.classList.toggle("over", t), t && jr(o, p, De()), Or(i, t ? br(p, ...xe(e)) ?? null : null, De());
	}), n.addEventListener("mouseleave", () => kr(i, o)), n.addEventListener("mousedown", (e) => {
		e.button !== 0 || q.moving() || (U || !Se() && V.z > 1 && !e.altKey ? He(e) : Se() && !e.altKey && (e.preventDefault(), Ce(), Yn(...xe(e))));
	}), window.addEventListener("mousemove", (e) => {
		Jn() && Xn(...xe(e));
	}), window.addEventListener("mouseup", (e) => {
		Jn() && Zn(...xe(e));
	}), n.addEventListener("click", async (t) => {
		if (q.moving()) return;
		if (Te) {
			Te = !1;
			return;
		}
		if (Se() && !t.altKey || !m || !B.st || !B.st.focus) return;
		if (Se()) try {
			await A((await M("/viewer/catchup").then((e) => e.json())).treeUrl || O);
		} catch (e) {
			I(E("point.sync.failed", { why: e.message }));
			return;
		}
		await k;
		let n = br(p, ...xe(t));
		if (!n) {
			Gr() === r && Z();
			return;
		}
		let s = B.st, c = s.focus, l = s.board;
		Kr({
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
	let V = {
		z: 1,
		x: 0,
		y: 0
	}, H = null, U = !1, Te = !1, Ee = null;
	function De() {
		return Cr(r.offsetWidth, r.offsetHeight, r) || 1;
	}
	function Oe() {
		let e = q.pxPerDp();
		return pi(e, !e && Ee && (_ || r.naturalWidth) ? De() : null, Ee);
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
	function W(e, t, n, r) {
		q.preparing() || Ae(_i({
			z: e,
			x: t,
			y: n
		}, Oe(), ke()), r);
	}
	function Ae(e, r) {
		V = e, n.classList.toggle("zoom-anim", !!r), n.style.transform = q.zoom(r) || V.z === 1 ? "" : xi(V), t.style.setProperty("--z", String(V.z)), n.classList.toggle("zoomed", V.z > 1), je(), D();
	}
	function je() {
		dr.set(mi(V, Oe()));
	}
	function G(e, t, r, i) {
		if (q.preparing()) return;
		let { left: a, top: o } = n.getBoundingClientRect();
		Ae(vi(V, e, {
			x: t,
			y: r
		}, {
			x: a,
			y: o
		}, Oe(), ke()), i);
	}
	function K(e) {
		let n = t.getBoundingClientRect();
		G(e, n.left + n.width / 2, n.top + n.height / 2, !0);
	}
	let Ne = (e) => K(V.z * e), Pe = () => Ne(1.25), Fe = () => Ne(1 / 1.25), Ie = () => W(1, 0, 0, !0), Le = !1;
	function Re() {
		if (!dr.get().menu) return !1;
		dr.set({ menu: !1 });
		let e = document.getElementById("zoomMenu"), t = document.activeElement;
		return e && t && e.contains(t) && (Le ? document.getElementById("zoomPct")?.focus({ preventScroll: !0 }) : t.blur()), !0;
	}
	function ze(e) {
		let t = !dr.get().menu;
		t && (Le = e), dr.set({ menu: t });
	}
	function Be(e) {
		Re(), e === "fit" ? Ie() : K((Oe() || 1) * Number(e));
	}
	addEventListener("pointerdown", (e) => {
		let t = document.getElementById("zoomCtl");
		t && t.contains(e.target) || Re();
	}), addEventListener("resize", () => {
		g(), W(V.z, V.x, V.y, !1);
	}), r.addEventListener("load", () => {
		b(), g();
	}), t.addEventListener("wheel", (t) => {
		e.hidden || (t.ctrlKey || t.metaKey ? (t.preventDefault(), G(V.z * Math.exp(-t.deltaY * .01), t.clientX, t.clientY, !1)) : Se() ? (t.preventDefault(), q.moving() || (Ce(), Ve(t))) : V.z > 1 && (t.preventDefault(), W(V.z, V.x - t.deltaX, V.y - t.deltaY, !1)));
	}, { passive: !1 });
	function Ve(e) {
		let n = De(), { x: i, y: a, dx: o, dy: s } = Si(e, xe(e), {
			w: _ || r.naturalWidth,
			h: v || r.naturalHeight
		}, e.deltaMode === 2 ? t.clientHeight : 0, n, V.z);
		ir(i, a, o, s);
	}
	function He(e) {
		e.preventDefault();
		let t = e.clientX, r = e.clientY, i = V.x, a = V.y;
		n.classList.add("panning");
		let o = (e) => {
			Math.abs(e.clientX - t) + Math.abs(e.clientY - r) > 3 && (Te = !0), W(V.z, i + e.clientX - t, a + e.clientY - r, !1);
		}, s = () => {
			n.classList.remove("panning"), removeEventListener("mousemove", o), removeEventListener("mouseup", s);
		};
		addEventListener("mousemove", o), addEventListener("mouseup", s);
	}
	let Ue = (e) => !!e && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
	addEventListener("keydown", (t) => {
		let r = t.target;
		t.code !== "Space" || e.hidden || Ue(r) || r?.closest && r.closest("button, [role=button]") || (t.preventDefault(), U || (U = !0, n.classList.add("grab")));
	}), addEventListener("keyup", (e) => {
		e.code === "Space" && (U = !1, n.classList.remove("grab"));
	}), addEventListener("blur", () => {
		U = !1, n.classList.remove("grab"), Qn();
	});
	let q = Ti({
		root: s,
		geometry: l,
		shot: r,
		stage: n,
		wrap: t,
		getZoom: () => V,
		preparation(e, t) {
			t && he(), dr.set({ disabled: e }), e && Re();
		},
		firstFrame: ge,
		holdStreamScale(e) {
			return T ? (N(T.w, e ? T.full : void 0).catch(() => {}), Vn(T.w, T.full)) : null;
		},
		originalSize() {
			let e = Me(B.st?.board, B.st?.board?.focus);
			return e ? {
				w: e.widthDp,
				h: e.heightDp
			} : null;
		},
		dimensions(e, t) {
			return e && t && (_ = e, v = t, r.dataset.fullW = String(e), r.dataset.fullH = String(t), C = 0, D()), {
				w: _,
				h: v
			};
		},
		layout(e, t) {
			V = bi(V, t, e);
			let { x: r, y: i } = yi(e);
			n.style.left = r + "px", n.style.top = i + "px", n.style.width = e.w + "px", n.style.height = e.h + "px", n.style.borderRadius = e.radius.map((e) => e + "px").join(" "), Object.assign(c.style, {
				left: n.style.left,
				top: n.style.top,
				width: n.style.width,
				height: n.style.height
			}), c.style.setProperty("--im-bezel", e.bezel + "px"), je(), D();
		}
	});
	return document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			if (clearTimeout(w), q.suspend(), !y()) return;
			let e = r.getAttribute("src");
			ce(r), r.getAttribute("src") === e && r.removeAttribute("src"), r.dataset.url = "";
		} else B.st?.screen === "focus" && F(B.st.focus);
	}), {
		render: F,
		fitStage: g,
		renarrow: h,
		syncHistory: be,
		morphIn: ue,
		morphOut: _e,
		image: () => r,
		zoomIn: Pe,
		zoomOut: Fe,
		zoomFit: Ie,
		zoomMenuPick: Be,
		toggleZoomMenu: ze,
		closeZoomMenu: Re,
		closeDeviceMenu: () => q.closeMenu(),
		dock: q.dock
	};
}
var Oi = (e) => e && e.naturalWidth ? e.naturalWidth / e.naturalHeight : 0, ki = /* @__PURE__ */ new Map();
function Ai(e) {
	let t = e?.dataset.still;
	if (!t) return null;
	if (!ki.has(t)) {
		let e = new Image();
		e.src = t, ki.set(t, e), ki.size > 8 && ki.delete(ki.keys().next().value);
	}
	return ki.get(t);
}
function ji(e) {
	if (!e) return null;
	let t = e.querySelector("img"), n = getComputedStyle(e), r = t && t.getAttribute("src") || "";
	return {
		el: e,
		rect: e.getBoundingClientRect(),
		radius: de(n),
		shadow: n.boxShadow,
		url: t ? r.startsWith("/stream") ? t.dataset.still || "" : t.currentSrc || r : "",
		ratio: Oi(t) || Oi(Ai(t))
	};
}
function Mi(e) {
	M("/viewer/focus", { index: e }).catch((e) => ne(E("focus.enter.failed", { why: e.message }), "error"));
}
function Ni() {
	B.st && B.st.focus && M("/viewer/exit");
}
function Pi(e) {
	M("/viewer/systemUi", { systemUi: e }).catch((e) => I(E("request.failed", { why: e.message })));
}
// src/session.ts
var Fi = () => document.getElementById("boardView"), Ii, Li = null, Ri = /* @__PURE__ */ new Map(), zi = null, Bi = {
	wasBoard: !1,
	arrive: !1,
	file: null
};
function Vi(e) {
	let t = !Fi().hidden, n = e.board ? e.board.file : null;
	t && zi && (e.screen !== "board" || n !== zi) && Ri.set(zi, scrollY), Bi = {
		wasBoard: t,
		arrive: e.screen === "board" && (!t || n !== zi),
		file: n
	}, zi = n;
}
function Hi(e) {
	let { wasBoard: t, arrive: n, file: r } = Bi;
	Ii.render(e.screen === "focus" ? e.focus : null), Ii.syncHistory(e), te(T(e.error)), Ii.fitStage(), n ? scrollTo(0, Ri.get(r) || 0) : t && e.screen !== "board" && scrollTo(0, 0), l();
}
var Ui = (e) => {}, Wi = !1;
function Gi(e) {
	if (B.st && e.version <= B.st.version) return;
	let t = B.st;
	if (Li = Ln(t?.focus, e.focus) ?? Li, B.st = e, In(t, e) && mr.set({ on: !1 }), he()) {
		Wi = !0;
		return;
	}
	let { transition: n, clearPick: r } = Pn(t, e);
	r && Z();
	let i = () => {
		Wi && (Wi = !1, Ui(B.st));
	}, a = () => B.st;
	if (n.kind === "tab") {
		if (ae()) Ui(a()), i();
		else {
			let e = document.documentElement;
			e.style.setProperty("--tab-dir", String(n.direction)), e.classList.add("vt-tab"), me(() => Ui(a()), i), setTimeout(() => e.classList.remove("vt-tab"), 500);
		}
	} else if (n.kind === "morph-in") {
		let t = e.board ? ji(p(f(e.board.focus))) : null;
		me(() => {
			Ui(a()), Ii.morphIn(t);
		}, i, { workspace: !0 });
	} else if (n.kind === "morph-out") {
		let e = null;
		Ii.morphOut(() => Ui(a()), i, () => p(e = a().screen === "board" ? _(a().board.focus) : null), () => y(e), () => a().screen === "board");
	} else n.kind === "crossfade" ? me(() => Ui(a()), i, { workspace: !0 }) : Ui(e);
}
var Ki = 0, qi = () => {
	let e = ++Ki;
	A().then((t) => {
		e === Ki && (B.projectFiles = new Map(Object.entries(t.files || {})), m(), Ii.renarrow());
	}).catch(() => {});
}, Ji = !1, Yi = () => {}, Xi = null, Zi = () => {
	Xi?.fail(E("prep.lost")), ne(E("status.lost"), "error"), Yi("lost"), B.st = null;
}, Qi = 6e4, $i = !1, ea = 0, ta = 0, na = null;
function ra() {
	$i = !0, Yi("restarting"), clearTimeout(ea), ea = window.setTimeout(Zi, Qi);
}
function ia(e) {
	let t = zn(e, na, $i);
	t !== "ignore" && (t === "reattach-wait" || t === "reattach-reload" ? (ta ||= (clearTimeout(ea), window.setTimeout(() => location.reload(), Qi)), t === "reattach-reload" && location.reload()) : t === "reload" ? location.reload() : (na = e.boot, Gi(e)));
}
function aa({ workspace: e, render: t, onConnection: n, onPreviewFiles: r, onGalleryShots: i, onStreamOpen: a, prepared: o = null }) {
	Ii = e, Ui = (e) => {
		Vi(e);
		let n = Rn(e, Li);
		n || (Li = null), t(e, n);
	}, Yi = n, Xi = o, D({
		open: () => {
			Ji && !$i ? location.reload() : (Ji || qi(), a());
		},
		state: ia,
		ui: (e) => {
			e.kind === "flash" ? I(T(e.text ?? null)) : e.kind === "previewFiles" ? r() : e.kind === "galleryShots" ? i() : e.kind === "projectFiles" ? qi() : e.kind === "restart" && !Xi && ra();
		},
		error: () => {
			Ji = !0, $i || Zi();
		}
	});
}
// src/shortcuts.ts
function oa(e, t) {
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
					run: (e) => (ca(e) === "+" ? t.zoomIn : t.zoomOut)()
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
					run: (e) => t.jumpTab(Number(ca(e)))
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
function sa(e) {
	return e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
}
function ca(e) {
	return e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? "⇧" + e.key : /^Digit[1-9]$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.code === "KeyI" ? "i" : e.code === "Slash" && e.shiftKey ? "?" : e.code === "Equal" ? "+" : e.code === "Minus" ? "-" : e.code === "Digit0" ? "0" : e.key;
}
function la(e, t, n) {
	let r = (r) => {
		if ((r.metaKey || r.ctrlKey) && !r.altKey && !r.shiftKey && r.code === "KeyK" && t.screen() !== "offline") {
			r.preventDefault(), !n.sheetOpen() && !t.helpOpen() && t.openQuickOpen(document.activeElement);
			return;
		}
		if (r.metaKey || r.ctrlKey || r.altKey || sa(r.target)) return;
		let i = ca(r), a = i === "Enter" && r.target instanceof Element && r.target.closest("button, [role=button]");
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
var ua = r();
function da({ pending: e, host: t }) {
	let { phrase: n } = o(), { element: r, place: i } = a(t);
	return (0, H.useLayoutEffect)(() => {
		r && (r.hidden = !e);
	}, [r, e]), i(n("build.notice"), (e, t) => /* @__PURE__ */ (0, J.jsx)("aside", {
		className: "build-notice",
		id: "buildNotice",
		role: "status",
		ref: e,
		hidden: !0,
		children: t
	}));
}
// src/gallery/queue.ts
var fa = { status: "idle" };
function pa(e) {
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
function ma(e, t = 1) {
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
			r.delete(n), o++, c(n, { status: "loading" }), e(i).then((e) => c(n, pa(e)), () => c(n, pa(null))).finally(() => {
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
			!r.get(e)?.urgent && r.delete(e) && c(e, fa);
		},
		lost(e, t, r) {
			a.has(e) || n.get(e)?.status !== "done" || (a.add(e), c(e, fa), u(e, t, r));
		},
		pause(e) {
			s = e, e || l();
		},
		get: (e) => n.get(e) ?? fa,
		subscribe(e) {
			return i.add(e), () => {
				i.delete(e);
			};
		}
	};
}
// src/gallery/cards.ts
var ha = (e) => e.rel.slice(e.rel.lastIndexOf("/") + 1).replace(/\.kts?$/, ""), ga = (e) => e.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split("/") ?? [];
function _a(e) {
	let t = e.map(ga).filter((e) => e.length);
	return t.length ? t.reduce((e, t) => {
		let n = 0;
		for (; n < e.length && n < t.length && e[n] === t[n];) n++;
		return e.slice(0, n);
	}) : [];
}
function va(e, t) {
	let n = ga(e);
	return n.length ? n.slice(t.length).join(".") || n.join(".") : e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
}
var ya = (e) => [...e].sort((e, t) => t.mtime - e.mtime || e.rel.localeCompare(t.rel)), ba = (e) => `${e.mtime} ${e.path}`, xa = (e) => e.shots ? pa(e.shots) : null, Sa = (e, t) => t?.at != null && e.mtime > t.at, Ca = (e) => e.replace(/(?<=.)Previews?$/, "");
function wa(e, t) {
	let n = e.replace(/Preview$/, ""), r = [t, Ca(t)].find((e) => n.startsWith(e) && (n.length === e.length || /^[A-Z0-9]/.test(n[e.length])));
	return (r ? n.slice(r.length) : n) || n || e;
}
function Ta(e, t) {
	let n = Ca(t);
	return [...new Set(e.map((e) => wa(e, t)))].filter((e) => e !== n && e !== t);
}
function Ea(e, t, n) {
	let r = 1, i = 0;
	for (let a of e.split(" ")) {
		let e = n(a), o = i ? n(" ") : 0;
		i && i + o + e <= t ? i += o + e : (i && r++, r += Math.max(0, Math.ceil(e / t) - 1), i = e > t ? e % t || t : e);
	}
	return r;
}
function Da(e, t) {
	for (let n = e.length; n >= 1; n--) {
		let r = e.slice(0, n).join(", ") + (n < e.length ? ` +${e.length - n}` : "");
		if (t(r)) return r;
	}
	return null;
}
function Oa(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) t.set(n, (t.get(n) ?? 0) + 1);
	for (let [n, r] of t) if (r > e.length / 2) return n;
	return null;
}
function ka(e, t, n, r) {
	if (!e || t === r) return "";
	let i = n.replace(/\./g, "/");
	return i === e || i.startsWith(`${e}/`) ? "" : e;
}
function Aa(e) {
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
var ja = 12, Ma = {
	out: .5,
	inFrom: .4,
	inTo: .9,
	backFrom: .15,
	backTo: .5
}, Na = (e) => Math.min(1, Math.max(0, e)), Pa = (e, t, n) => e + (t - e) * n, Fa = (e, t, n, r = ja) => Array.from({ length: r + 1 }, (i, a) => ({
	...n(Pa(e, t, a / r)),
	offset: a / r
})), Ia = (e, t, n) => Na(Pa(e, t, n ?? 1)), La = (e) => Na((e - Ma.inFrom) / (Ma.inTo - Ma.inFrom)), Ra = (e) => 1 - Na(e / Ma.out), za = (e) => Na((e - Ma.backFrom) / (Ma.backTo - Ma.backFrom));
function Ba(e, t, n, r) {
	let i = e.width / t.width, a = e.height / n, o = (e) => [Pa(i, 1, e), Pa(a, 1, e)], s = (e) => t.height - (t.height - n) * (1 - e), c = (n) => `translate(${(e.left - t.left) * (1 - n)}px, ${(e.top - t.top) * (1 - n)}px)`;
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
function Va(e, t, n) {
	let r = e.width / t.width, i = (e) => Pa(r, 1, e), a = t.height - e.height / r, o = (e) => t.height - a * (1 - e);
	return {
		move: (n) => ({ transform: `translate(${(e.left - t.left) * (1 - n)}px, ${(e.top - t.top) * (1 - n)}px) scale(${i(n)})` }),
		frame: (e) => {
			let t = Pa(...n.top, e) / i(e), r = Pa(...n.bottom, e) / i(e);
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
				opacity: La(r)
			};
		},
		height: o,
		scale: r
	};
}
function Ha(e, t, n, r) {
	let i = n, a = (e) => Pa(i, 1, e), o = e.top + e.height / 2 - t.height * i / 2 - t.top, s = r ? (n) => Pa(e.width / i, t.width, n) : null;
	return { move: (n) => ({
		transform: `translate(${(e.left - t.left) * (1 - n)}px, ${o * (1 - n)}px) scale(${a(n)})`,
		...s ? { width: `${s(n)}px` } : {}
	}) };
}
function Ua(e, t) {
	return (n) => ({
		transform: `translate(${(t.x - e.left) * n}px, ${(t.y - e.top) * n}px)`,
		opacity: Ra(n)
	});
}
// src/components/GalleryParts.tsx
var Wa = () => /* @__PURE__ */ (0, J.jsxs)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, J.jsx)("path", {
		d: "M8 2.5l6 10.5H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	}), /* @__PURE__ */ (0, J.jsx)("path", {
		d: "M8 6.5v3M8 11.2v.1",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})]
});
function Ga(e, t, n) {
	(0, H.useLayoutEffect)(() => {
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
function Ka({ title: e, file: t, className: n }) {
	let r = (0, H.useRef)(null), [i, a] = (0, H.useState)(!1);
	return Ga(r, (e) => a(e.scrollWidth > e.clientWidth), [e]), /* @__PURE__ */ (0, J.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": i || e !== t ? t : void 0,
		children: e
	});
}
function qa({ names: e, lines: t = 1, className: n }) {
	let r = (0, H.useRef)(null), i = e.join(", "), [a, o] = (0, H.useState)(i);
	return Ga(r, (n) => {
		let r = n.clientWidth, i = qt(n), a = (e) => Kt(e, i), s = Da(e, t > 1 ? (e) => Ea(e, r, a) <= t : (e) => a(e) <= r), c = e.length > 1 ? ` +${e.length - 1}` : "";
		o(s ?? (t > 1 ? e[0] + c : Jt(e[0], r - a(c), i) + c));
	}, [i, t]), /* @__PURE__ */ (0, J.jsx)("span", {
		ref: r,
		className: n,
		"data-tip": a === i ? void 0 : i,
		children: a
	});
}
// src/components/Veil.tsx
function Ja(e, t) {
	let [n, r] = (0, H.useState)(!1);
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
var Ya = 1.5, Xa = 420, Za = 16, Qa = 10 / 16, $a = 40, eo = .6, to = 1.2, no = 3;
function ro(e) {
	let t = Math.min(innerWidth - 32, (innerHeight * eo + $a) / Qa);
	return Math.max(Math.min(Xa, t), Math.min(t, e * Ya));
}
function io(e, t) {
	return (e.startsWith(t) ? e.slice(t.length) : e).replace(/^Preview/, "").replace(/Preview$/, "").replace(/^_+|_+$/g, "");
}
function ao(e, t) {
	let n = ha(t);
	return e.status === "done" ? e.front.map((e) => ({
		shot: e.image,
		label: e.variant ?? io(e.name, n)
	})) : [];
}
var oo = () => /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, J.jsx)("path", {
		d: "M3 8h10M9 4l4 4-4 4",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round",
		strokeLinejoin: "round"
	})
}), so = () => /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, J.jsx)("path", {
		d: "M4 4l8 8M12 4l-8 8",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinecap: "round"
	})
}), co = (e) => e.bottom > 0 && e.top < innerHeight && e.right > 0 && e.left < innerWidth && e.width > 0, Q = (e) => e.getBoundingClientRect(), lo = (e) => parseFloat(e) || 0;
function uo(e, t, n) {
	let r = document.createElement("div");
	return r.className = "gsheet-fly-item", r.dataset.kind = n, Object.assign(r.style, {
		left: `${t.left}px`,
		top: `${t.top}px`,
		width: `${t.width}px`,
		height: `${t.height}px`
	}), e.append(r), r;
}
function fo(e, t, n, r, i, a, o, s) {
	let c = Q(t), l = Q(n), u = uo(e, l, "shot"), d = document.createElement("div"), f = n.cloneNode(!0);
	n.closest("[data-stale]") && (u.dataset.stale = ""), d.className = "gsheet-fly-frame", f.style.height = `${l.height}px`, d.append(f), u.append(d), n.style.visibility = "hidden", o.push(n);
	let p = getComputedStyle(t), m = getComputedStyle(n), h = Va(c, l, {
		top: [lo(p.borderTopLeftRadius), lo(m.borderTopLeftRadius)],
		bottom: [lo(p.borderBottomLeftRadius), lo(m.borderBottomLeftRadius)]
	}), g = h.shade(c.top + c.height >= i - 1, a), _ = [[u, (e) => ({
		...h.move(e),
		...g(e),
		...r ? { opacity: za(e) } : {}
	})], [d, h.frame]], v = f.querySelector(".gsheet-old");
	v && _.push([v, (e) => ({ opacity: La(e) })]);
	let y = n.parentElement?.querySelector(".gsheet-cap");
	if (y) {
		let t = Q(y), n = uo(e, t, "cap");
		n.append(y.cloneNode(!0)), y.style.visibility = "hidden", o.push(y), s.push([n, h.under(t)]);
	}
	return _;
}
function po(e, t, n, r) {
	let i = Q(t), a = Q(n), o = uo(e, a, "text");
	return o.append(n.cloneNode(!0)), n.style.visibility = "hidden", r.push(n), [o, Ha(i, a, lo(getComputedStyle(t).fontSize) / lo(getComputedStyle(n).fontSize), t.scrollWidth > t.clientWidth + 1).move];
}
function mo(e, t, n) {
	let r = Q(t), i = uo(e, r, "text");
	return i.append(t.cloneNode(!0)), [i, Ua(r, n)];
}
function ho(e, t, n, r, i) {
	let a = lo(ue("--corner-large")), o = lo(ue("--space-12")), s = Q(e.querySelector(".gcard-cover")), c = Q(t.querySelector(".gsheet-mediabg")), l = {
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
	let { box: u, shade: d } = Ba(s, l, c.height, a), f = [[t, u], [r, d]], p = [...t.querySelectorAll(".gsheet-shot")], m = [], h = [
		".gcard-ghost[data-g=\"l\"]",
		".gcard-ghost[data-g=\"r\"]",
		".gcard-shot"
	].map((t) => e.querySelector(t));
	[
		[h[0], p[2]],
		[h[1], p[1]],
		[h[2], p[0]]
	].forEach(([e, t], r) => {
		e && t && f.push(...fo(n, e, t, r < 2, s.top + s.height, o, i, m));
	});
	let g = e.querySelector(".gcard-file"), _ = t.querySelector(".gsheet-file"), v = g ? {
		x: Q(_).left - Q(g).left,
		y: Q(_).top - Q(g).top
	} : {
		x: 0,
		y: 0
	};
	g && f.push(po(n, g, _, i));
	let y = e.querySelector(".gcard-n"), b = t.querySelector(".gsheet-n");
	y && b && f.push(po(n, y, b, i));
	for (let [r, i] of [
		[".gcard-fns", ".gsheet-fns"],
		[".gcard-loc", ".gsheet-loc"],
		[".gcard-old", ""]
	]) {
		let a = e.querySelector(r);
		if (!a) continue;
		let o = i ? t.querySelector(i) : null, s = Q(a);
		f.push(mo(n, a, o ? {
			x: Q(o).left,
			y: Q(o).top
		} : {
			x: s.left + v.x,
			y: s.top + v.y
		}));
	}
	let x = e.querySelector(".gcard-fail");
	if (x) {
		let e = Q(x);
		f.push(mo(n, x, {
			x: c.left + c.width / 2 - e.width / 2,
			y: c.top + c.height / 2 - e.height / 2
		}));
	}
	for (let e of t.querySelectorAll(".gsheet-fns, .gsheet-loc, .gsheet-foot, .gsheet-x, .gsheet-failed")) f.push([e, (e) => ({ opacity: La(e) })]);
	for (let e of t.querySelectorAll(".gsheet-cap")) i.includes(e) || f.push([e, (e) => ({ opacity: La(e) })]);
	return m.forEach(([e]) => n.append(e)), [...f, ...m];
}
var go = (e) => ({ opacity: e });
function _o(e) {
	if (e.key !== "Tab") return;
	let t = [...e.currentTarget.querySelectorAll("button")], n = t[(t.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + t.length) % t.length];
	n && (e.preventDefault(), n.focus());
}
var vo = (e) => document.querySelector(`#galleryView .gcard-slot[data-path="${CSS.escape(e)}"] .gcard`);
function yo(e, t) {
	let n = vo(e)?.getBoundingClientRect(), r = ro(n?.width ?? 0), i = `${Math.round(r * Qa - $a)}px`;
	t.style.width = `${r}px`, t.style.setProperty("--stage-h", i);
	let a = t.offsetHeight, o = n ? n.left + n.width / 2 : innerWidth / 2, s = n ? n.top + n.height / 2 : innerHeight / 2;
	return {
		width: r,
		left: Math.min(Math.max(Za, o - r / 2), innerWidth - r - Za),
		top: Math.max(Za, Math.min(s - a / 2, innerHeight - a - Za)),
		"--stage-h": i
	};
}
function bo({ file: e, text: t, view: n, closing: r, byKey: i = !1, onClose: a, onClosed: s, onOpen: c, onReopen: l }) {
	let { phrase: u, daemonText: d } = o(), f = (0, H.useRef)(null), p = (0, H.useRef)(null), m = (0, H.useRef)(null), h = (0, H.useRef)(null), g = (0, H.useRef)(null), [_, v] = (0, H.useState)(null), y = ao(n, e), b = y.length && y.every((e) => e.shot.w > e.shot.h * to) ? "col" : "row", [x, S] = (0, H.useState)(n.status === "done"), C = n.status === "error" || n.status === "done" && x, w = n.status === "done" ? n.sheets : 0, [T, E, D] = Ja(!0, C), [O, k] = (0, H.useState)(!i), [A, j] = (0, H.useState)(!1), M = (0, H.useRef)([]), N = (0, H.useRef)({
		from: 0,
		to: 1
	}), ee = (0, H.useRef)([]), P = (0, H.useRef)(!1), F = (0, H.useRef)(!0), I = (0, H.useRef)(D);
	I.current = D;
	let L = () => {
		g.current?.replaceChildren(), ee.current.forEach((e) => {
			e.style.visibility = "";
		}), ee.current = [];
	}, te = () => {
		let e = M.current[0]?.effect?.getComputedTiming();
		return e ? Ia(N.current.from, N.current.to, e.progress) : N.current.to;
	}, ne = () => {
		if (!F.current) return;
		let t = vo(e.path);
		f.current.style.visibility = "hidden", f.current.open && f.current.close(), t && (t.style.visibility = "", t.querySelector(".gcard-hit")?.focus({ preventScroll: !0 })), s();
	}, re = (t) => {
		let n = p.current, r = vo(e.path), i = M.current.length ? te() : 1 - t;
		M.current.forEach((e) => e.cancel()), M.current = [], L(), N.current = {
			from: i,
			to: t
		}, j(!1);
		let a = !!r && !fe.matches && co(r.getBoundingClientRect());
		a && (r.style.visibility = "hidden"), n.dataset.morph = "";
		let o = a ? ho(r, n, g.current, h.current, ee.current) : [[n, go]];
		o.push([m.current, go]);
		let s = {
			duration: z("--duration-long3"),
			easing: ue("--easing-spring"),
			fill: "both"
		}, c = M.current = o.map(([e, n]) => e.animate(Fa(i, t, n), s));
		c[0].finished.then(() => {
			M.current === c && (t ? (c.forEach((e) => e.cancel()), M.current = [], L(), delete n.dataset.morph, I.current(), j(!0)) : ne());
		}, () => void 0);
	};
	(0, H.useLayoutEffect)(() => {
		let t = document.documentElement, n = document.body, r = [
			t.style.overflow,
			n.style.overflow,
			t.style.scrollbarGutter
		];
		t.style.scrollbarGutter = "stable", t.style.overflow = n.style.overflow = "hidden", f.current.open || f.current.showModal(), v(yo(e.path, p.current));
		let i = 0, a = () => {
			cancelAnimationFrame(i), i = requestAnimationFrame(() => {
				p.current && v(yo(e.path, p.current));
			});
		};
		return addEventListener("resize", a), () => {
			F.current = !1, removeEventListener("resize", a), cancelAnimationFrame(i), t.style.overflow = r[0], n.style.overflow = r[1], t.style.scrollbarGutter = r[2];
			let o = vo(e.path);
			o && (o.style.visibility = ""), L();
		};
	}, []), (0, H.useLayoutEffect)(() => {
		_ && (P.current ? M.current.length && re(N.current.to) : (P.current = !0, re(1)));
	}, [_]), (0, H.useLayoutEffect)(() => {
		A && p.current?.querySelector(".gsheet-go")?.focus({ preventScroll: !0 });
	}, [A]), (0, H.useLayoutEffect)(() => {
		M.current.length && re(N.current.to);
	}, [C, y.length]), (0, H.useLayoutEffect)(() => {
		P.current && (r && p.current.contains(document.activeElement) && document.activeElement.blur(), re(+!r));
	}, [r]);
	let R = n.status === "error" ? d(n.failure) : "";
	return (0, dn.createPortal)(/* @__PURE__ */ (0, J.jsxs)("dialog", {
		ref: f,
		className: "gsheet-layer",
		"aria-label": t.file,
		onCancel: (e) => {
			e.preventDefault(), a();
		},
		children: [
			/* @__PURE__ */ (0, J.jsx)("div", {
				ref: m,
				className: "gsheet-scrim",
				onClick: a
			}),
			/* @__PURE__ */ (0, J.jsx)("span", {
				ref: h,
				className: "gsheet-shade"
			}),
			/* @__PURE__ */ (0, J.jsxs)("section", {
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
					k(!1), _o(e);
				},
				children: [
					/* @__PURE__ */ (0, J.jsx)("span", { className: "gsheet-shell" }),
					/* @__PURE__ */ (0, J.jsx)("span", { className: "gsheet-mediabg" }),
					n.status === "error" && /* @__PURE__ */ (0, J.jsxs)("span", {
						className: "gsheet-failed",
						children: [
							/* @__PURE__ */ (0, J.jsx)(Wa, {}),
							/* @__PURE__ */ (0, J.jsx)("span", {
								className: "gsheet-failed-t",
								children: u("gallery.failed")
							}),
							R && /* @__PURE__ */ (0, J.jsx)("span", {
								className: "gsheet-failed-why",
								children: R
							})
						]
					}),
					/* @__PURE__ */ (0, J.jsx)("div", {
						className: "gsheet-stage",
						"data-flow": b,
						style: { "--k": y.length },
						children: y.map((t, n) => {
							let r = Sa(e, t.shot);
							return /* @__PURE__ */ (0, J.jsxs)("span", {
								className: "gsheet-fig",
								"data-stale": r || void 0,
								style: { zIndex: y.length - n },
								children: [/* @__PURE__ */ (0, J.jsxs)("span", {
									className: "gsheet-shot",
									children: [r && /* @__PURE__ */ (0, J.jsx)("span", {
										className: "gsheet-old",
										"data-tip": u("gallery.stale.why"),
										children: u("gallery.stale")
									}), /* @__PURE__ */ (0, J.jsx)("img", {
										src: t.shot.url,
										width: t.shot.w,
										height: t.shot.h,
										alt: "",
										onLoad: n ? void 0 : () => S(!0),
										onError: n ? void 0 : () => S(!0)
									})]
								}), t.label && /* @__PURE__ */ (0, J.jsx)("span", {
									className: "gsheet-cap",
									children: t.label
								})]
							}, n);
						})
					}),
					/* @__PURE__ */ (0, J.jsxs)("div", {
						className: "gsheet-body",
						inert: !A,
						children: [
							/* @__PURE__ */ (0, J.jsxs)("span", {
								className: "gsheet-head",
								children: [/* @__PURE__ */ (0, J.jsx)(Ka, {
									className: "gsheet-file",
									title: t.title,
									file: t.file
								}), w > 1 && /* @__PURE__ */ (0, J.jsx)("span", {
									className: "gsheet-n",
									children: u("board.count", { n: w })
								})]
							}),
							t.names.length > 0 && /* @__PURE__ */ (0, J.jsx)(qa, {
								className: "gsheet-fns",
								names: t.names,
								lines: no
							}),
							t.pkg && /* @__PURE__ */ (0, J.jsxs)("span", {
								className: "gsheet-loc",
								children: [t.mod && /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("b", {
									className: "gsheet-mod",
									children: t.mod
								}), " "] }), t.pkg]
							}),
							/* @__PURE__ */ (0, J.jsx)("span", {
								className: "gsheet-foot",
								children: /* @__PURE__ */ (0, J.jsxs)("button", {
									className: "gsheet-go",
									type: "button",
									onClick: c,
									children: [/* @__PURE__ */ (0, J.jsx)("span", { children: u("gallery.sheet.open") }), /* @__PURE__ */ (0, J.jsx)(oo, {})]
								})
							})
						]
					}),
					/* @__PURE__ */ (0, J.jsx)("button", {
						className: "icon-btn gsheet-x",
						type: "button",
						inert: !A,
						onClick: a,
						"aria-label": u("gallery.sheet.close"),
						"data-tip": u("gallery.sheet.close"),
						children: /* @__PURE__ */ (0, J.jsx)(so, {})
					})
				]
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				ref: g,
				className: "gsheet-fly",
				"aria-hidden": "true"
			})
		]
	}), document.body);
}
// src/components/Gallery.tsx
var xo = ma(O);
function So(e) {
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
var Co = So("0px"), wo = So("200% 0px"), To = [], Eo = (0, H.memo)(function({ text: e, view: t, stale: n = !1, near: r = !0, shown: i = !0, onOpen: a, onLost: s }) {
	let c = t.status === "done" ? [t.front[1]?.image ?? null, t.front[2]?.image ?? null] : To, { phrase: l, daemonText: u } = o(), d = t.status === "done" ? "done" : t.status === "error" ? "failed" : "loading", [f, p] = (0, H.useState)(!1), [m, h] = Ja(i, t.status === "error" || t.status === "done" && f), g = t.status !== "done" || t.image.w <= t.image.h, _ = t.status === "done" ? t.sheets : 0, v = t.status === "error" ? u(t.failure) : "";
	return /* @__PURE__ */ (0, J.jsx)("article", {
		className: "gcard",
		"data-state": d,
		"data-stale": n || void 0,
		"aria-busy": d === "loading",
		children: /* @__PURE__ */ (0, J.jsxs)("button", {
			className: "gcard-hit",
			type: "button",
			"aria-haspopup": "dialog",
			onClick: (e) => a?.(e.detail === 0),
			children: [/* @__PURE__ */ (0, J.jsx)("span", {
				className: "gcard-cover",
				"data-veil": m,
				onAnimationEnd: h,
				children: t.status === "error" ? /* @__PURE__ */ (0, J.jsxs)("span", {
					className: "gcard-fail",
					children: [
						/* @__PURE__ */ (0, J.jsx)(Wa, {}),
						/* @__PURE__ */ (0, J.jsx)("span", {
							className: "gcard-fail-t",
							children: l("gallery.failed")
						}),
						v && /* @__PURE__ */ (0, J.jsx)("span", {
							className: "gcard-fail-why",
							children: v
						})
					]
				}) : t.status === "done" && /* @__PURE__ */ (0, J.jsxs)("span", {
					className: "gcard-stack",
					"data-o": g ? "tall" : "wide",
					children: [["r", "l"].slice(0, c.filter(Boolean).length).map((e) => {
						let t = i ? c[e === "r" ? 0 : 1] : null;
						return /* @__PURE__ */ (0, J.jsx)("span", {
							className: "gcard-ghost",
							"data-g": e,
							children: t && /* @__PURE__ */ (0, J.jsx)("img", {
								src: t.url,
								width: t.w,
								height: t.h,
								alt: "",
								decoding: "async"
							})
						}, e);
					}), /* @__PURE__ */ (0, J.jsx)("span", {
						className: "gcard-shot",
						children: r && /* @__PURE__ */ (0, J.jsx)("img", {
							src: t.image.url,
							width: t.image.w,
							height: t.image.h,
							alt: "",
							decoding: "async",
							onLoad: (e) => {
								e.currentTarget.classList.add("in"), p(!0);
							},
							onError: () => {
								p(!0), s?.();
							}
						})
					})]
				})
			}), /* @__PURE__ */ (0, J.jsxs)("span", {
				className: "gcard-body",
				children: [
					/* @__PURE__ */ (0, J.jsxs)("span", {
						className: "gcard-head",
						children: [
							/* @__PURE__ */ (0, J.jsx)(Ka, {
								className: "gcard-file",
								title: e.title,
								file: e.file
							}),
							_ > 1 && /* @__PURE__ */ (0, J.jsx)("span", {
								className: "gcard-n",
								children: l("board.count", { n: _ })
							}),
							n && /* @__PURE__ */ (0, J.jsx)("span", {
								className: "gcard-old",
								"data-tip": l("gallery.stale.why"),
								children: l("gallery.stale")
							})
						]
					}),
					e.names.length > 0 && /* @__PURE__ */ (0, J.jsx)(qa, {
						className: "gcard-fns",
						names: e.names
					}),
					e.pkg != null && /* @__PURE__ */ (0, J.jsxs)("span", {
						className: "gcard-loc",
						children: [e.mod && /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("b", {
							className: "gcard-mod",
							children: e.mod
						}), " "] }), /* @__PURE__ */ (0, J.jsx)("span", {
							className: "gcard-pkg",
							children: e.pkg
						})]
					})
				]
			})]
		})
	});
}), Do = (0, H.memo)(function({ f: e, order: t, text: n, cards: r, onOpen: i }) {
	let a = (0, H.useRef)(null), o = ba(e), s = (0, H.useSyncExternalStore)(r.subscribe, () => r.get(o)), [c, l] = (0, H.useState)(!1), u = (0, H.useMemo)(() => c ? null : xa(e), [c, e]), d = !!u, f = u ?? s, [p, m] = (0, H.useState)(!1), [h, g] = (0, H.useState)(!1);
	(0, H.useEffect)(() => {
		let n = a.current, i = Co().add(n, (n) => {
			g(n), n ? d || r.want(o, e.path, t) : r.drop(o);
		}), s = wo().add(n, m);
		return () => {
			i(), s(), r.drop(o);
		};
	}, [
		o,
		t,
		r,
		d
	]);
	let _ = (0, H.useCallback)((t) => i(e, t), [i, e]), v = (0, H.useCallback)(() => d ? l(!0) : r.lost(o, e.path, t), [
		d,
		r,
		o,
		e,
		t
	]), y = f.status === "done" && Sa(e, f.image);
	return /* @__PURE__ */ (0, J.jsx)("div", {
		ref: a,
		className: "gcard-slot",
		"data-path": e.path,
		children: /* @__PURE__ */ (0, J.jsx)(Eo, {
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
function Oo(e) {
	let t = _a(e), n = Oa(e.map((e) => e.module)), r = Aa(ya(e).map((e) => ({
		f: e,
		pkg: va(e, t)
	}))), i = 0;
	return r.map((e) => ({
		name: e.name,
		rows: e.items.map(({ f: t, pkg: r }) => {
			let a = ha(t), o = je(t.module);
			return {
				f: t,
				order: i++,
				text: {
					title: Ca(a),
					file: a,
					names: Ta(t.functions, a),
					mod: e.name == null ? ka(o, t.module, r, n) : "",
					pkg: e.name == null ? r : null
				}
			};
		})
	}));
}
async function ko(e, { phrase: t, daemonText: n }) {
	if (e.path === G(B.st)) {
		q();
		return;
	}
	let r = await M("/viewer/open", { file: e.path }).then((e) => e.json()).catch((e) => ({
		ok: !1,
		message: t("open.failed", { why: e.message })
	}));
	r.ok || I(n(r.message) || t("open.cannot"));
}
var Ao = (0, H.memo)(function({ files: e, ready: t, cards: n, onOpen: r }) {
	let { phrase: i } = o(), a = (0, H.useMemo)(() => e ? Oo(e) : null, [e]);
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "gallery-in",
		children: [/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "gallery-head",
			children: [
				/* @__PURE__ */ (0, J.jsx)("h1", {
					className: "gallery-title",
					children: i("gallery.title")
				}),
				e && /* @__PURE__ */ (0, J.jsx)("span", {
					className: "gallery-n",
					children: e.length
				}),
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "gallery-sort",
					children: i("gallery.sort")
				})
			]
		}), !a || !t && !a.length ? /* @__PURE__ */ (0, J.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.loading")
		}) : a.length ? a.map((e) => /* @__PURE__ */ (0, J.jsxs)("section", {
			className: "gallery-group",
			children: [/* @__PURE__ */ (0, J.jsxs)("h2", {
				className: "gallery-ghead",
				children: [e.name ?? i("gallery.other"), /* @__PURE__ */ (0, J.jsx)("span", { children: e.rows.length })]
			}), /* @__PURE__ */ (0, J.jsx)("div", {
				className: "gallery-grid",
				children: e.rows.map((e) => /* @__PURE__ */ (0, J.jsx)(Do, {
					f: e.f,
					order: e.order,
					text: e.text,
					cards: n,
					onOpen: r
				}, e.f.path))
			})]
		}, e.name ?? "")) : /* @__PURE__ */ (0, J.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.none")
		})]
	});
});
function jo({ shown: e, state: t, draw: n, host: r }) {
	let i = o(), s = Le(), { element: c, place: l } = a(r), u = (0, H.useRef)({
		gallery: 0,
		board: 0,
		over: !1
	});
	(0, H.useLayoutEffect)(() => {
		if (!t) return;
		let e = Re();
		e.open && (t.screen === "focus" || G(t) !== e.openedOver) && q();
	}, [n]), (0, H.useLayoutEffect)(() => {
		if (!c) return;
		let n = Ve();
		if (He(e), c.hidden = !e, e === n) return;
		let r = t?.screen === "board" || t?.screen === "vacant";
		if (e) {
			Ye(), r && (u.current.board = scrollY), u.current.over = r;
			let e = u.current.gallery;
			queueMicrotask(() => scrollTo(0, e));
		} else if (u.current.gallery = scrollY, u.current.over && r && G(t) === Re().openedOver) {
			let e = u.current.board;
			queueMicrotask(() => scrollTo(0, e));
		}
	}, [e, c]), (0, H.useLayoutEffect)(() => {
		xo.pause(!e || !!s.sheet);
	}, [e, s.sheet]), (0, H.useEffect)(() => {
		s.sheet && (!e || s.files && !s.files.some((e) => e.path === s.sheet.path)) && qe();
	}, [
		e,
		s.files,
		s.sheet
	]);
	let d = (0, H.useRef)(i);
	d.current = i;
	let f = (0, H.useCallback)((e, t) => We(e.path, t), []), p = e && s.sheet ? s.files?.find((e) => e.path === s.sheet.path) ?? null : null;
	return l(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)(Ao, {
		files: s.files,
		ready: s.ready,
		cards: xo,
		onOpen: f
	}), p && /* @__PURE__ */ (0, J.jsx)(No, {
		f: p,
		files: s.files,
		closing: s.sheet.closing,
		byKey: s.sheet.byKey,
		onOpen: () => ko(p, d.current)
	}, p.path)] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("section", {
		id: "galleryView",
		className: "gallery",
		ref: e,
		children: t
	}));
}
function Mo(e, t) {
	let n = ha(e), r = je(e.module);
	return {
		title: Ca(n),
		file: n,
		names: Ta(e.functions, n),
		pkg: va(e, []),
		mod: ka(r, e.module, va(e, _a(t)), Oa(t.map((e) => e.module)))
	};
}
function No({ f: e, files: t, closing: n, byKey: r, onOpen: i }) {
	let a = ba(e), o = (0, H.useSyncExternalStore)(xo.subscribe, () => xo.get(a)), s = (0, H.useMemo)(() => xa(e), [e]), c = s ?? o;
	(0, H.useEffect)(() => {
		s || xo.urgent(a, e.path);
	}, [a]);
	let l = (0, H.useMemo)(() => Mo(e, t), [e, t]);
	return /* @__PURE__ */ (0, J.jsx)(bo, {
		file: e,
		text: l,
		view: c,
		closing: n,
		byKey: r,
		onClose: Ge,
		onClosed: qe,
		onOpen: i,
		onReopen: Ke
	});
}
function Po({ on: e, count: t, host: n }) {
	let { phrase: r } = o(), { element: i, place: s } = a(n);
	return (0, H.useLayoutEffect)(() => {
		i && (i.classList.toggle("on", e), e ? i.setAttribute("aria-current", "page") : i.removeAttribute("aria-current"));
	}, [i, e]), (0, H.useLayoutEffect)(() => {
		if (!i) return;
		let t = () => {
			e || Ue();
		};
		return i.addEventListener("click", t), () => i.removeEventListener("click", t);
	}, [i, e]), s(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)(et, {}),
		/* @__PURE__ */ (0, J.jsx)("span", {
			className: "rail-open-t",
			children: r("rail.all")
		}),
		t != null && /* @__PURE__ */ (0, J.jsx)("span", {
			className: "rail-all-n",
			children: t
		})
	] }), (t, n) => /* @__PURE__ */ (0, J.jsx)("button", {
		className: e ? "rail-all on" : "rail-all",
		id: "railAll",
		ref: t,
		type: "button",
		children: n
	}));
}
// src/components/NotificationCapsule.tsx
var Fo = (0, H.memo)(function({ content: e, host: t }) {
	let { phrase: n } = o(), { element: r, place: i } = a(t), s = (0, H.useSyncExternalStore)(ie, P), { error: c, log: l, once: u } = e ?? s, d = !!(c.trim() || l.trim()) || !!u;
	(0, H.useLayoutEffect)(() => {
		r?.classList.toggle("on", d);
	}, [r, d]);
	let [f, ...p] = u ? u.text.split(/(?<=[.。])\s+/) : [];
	return i(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsxs)("div", {
		className: "cap-once",
		id: "capOnce",
		hidden: !u,
		children: [/* @__PURE__ */ (0, J.jsx)("span", {
			id: "capOnceText",
			children: u && /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("b", { children: f }), p.length ? " " + p.join(" ") : null] })
		}), /* @__PURE__ */ (0, J.jsx)("button", {
			className: "cap-x",
			id: "capOnceX",
			type: "button",
			"data-tip": n("capsule.dismiss"),
			"aria-label": n("capsule.dismiss"),
			onClick: F,
			children: /* @__PURE__ */ (0, J.jsx)("svg", {
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.6",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, J.jsx)("path", { d: "m5 5 6 6M11 5l-6 6" })
			})
		})]
	}), /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "cap-main",
		children: [/* @__PURE__ */ (0, J.jsx)("div", {
			id: "sel",
			className: c ? "error" : "",
			children: c
		}), /* @__PURE__ */ (0, J.jsx)("div", {
			className: "log",
			id: "log",
			children: l
		})]
	})] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
		className: "capsule",
		id: "strip",
		ref: e,
		role: "status",
		children: t
	}));
}), Io = 300 / 360, Lo = .25, Ro = .5, zo = .85, Bo = (e) => e.kind + "|" + JSON.stringify(e.text), Vo = (e) => e.replace(/Previews?$/, "") || e;
function Ho(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) for (let e of n.cards) for (let n of e.specs) {
		if (n.kind !== "size") continue;
		let e = Bo(n);
		t.set(e, (t.get(e) ?? 0) + 1);
	}
	let n = [...t].sort((e, t) => t[1] - e[1])[0];
	return n && n[1] >= 2 ? n[0] : null;
}
function Uo(e) {
	let t = Math.max(...e);
	return t < 120 ? 1 : Math.min(Io, Math.max(Ro, 480 / t));
}
var Wo = (e, t) => e * t > 480.5;
function Go(e, t, n, r) {
	let i = (t) => e.reduce((e, n) => e + Math.max(n * t, 100), 0) + n * (e.length - 1);
	if (i(r) <= t) return {
		s: r,
		w: i(r),
		wrap: !1
	};
	if (i(.25) > t) return {
		s: Math.min(r, ...e.map((e) => e * .25 >= 100 ? Lo : 100 / e)),
		w: t,
		wrap: !0
	};
	let a = Lo, o = r;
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
function Ko(e, t, n) {
	let r = e.reduce((e, n) => e + Math.max(n * t, 100), 0) + n * Math.max(0, e.length - 1);
	return Math.max(160, r);
}
function qo(e, t, n, r) {
	let i = (e, t) => e.reduce((e, n) => e + Ko(n.ws, n.cap * t, r), 0) + n * Math.max(0, e.length - 1), a = (e) => {
		if (e.length === 1) {
			let { s: n, w: i, wrap: a } = Go(e[0].ws, t, r, e[0].cap);
			return [{
				s: n,
				w: a ? t : Math.max(160, i),
				wrap: a
			}];
		}
		if (i(e, 1) <= t) return e.map((e) => ({
			s: e.cap,
			w: Ko(e.ws, e.cap, r),
			wrap: !1
		}));
		let n = zo, a = 1;
		for (let r = 0; r < 24; r++) {
			let r = (n + a) / 2;
			i(e, r) <= t ? n = r : a = r;
		}
		return e.map((e) => {
			let t = e.cap * n;
			return {
				s: t,
				w: Ko(e.ws, t, r),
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
var Jo = {
	cursor: null,
	returned: null
}, Yo = (e, t) => e.groups.flatMap((e) => e.cards).find((e) => e.index === t), Xo = 360, Zo = 640, Qo = 120, $o = /* @__PURE__ */ new Map();
function es(e, t) {
	let n = t.cards.map((t) => {
		let n = e + "|" + t.previewId, r = $o.get(n);
		return t.widthDp && t.heightDp && $o.set(n, [t.widthDp, t.heightDp]), [t.widthDp || r?.[0], t.heightDp || r?.[1]];
	}), r = n.filter(([e, t]) => e && t).sort((e, t) => t[0] - e[0])[0];
	return n.map(([e, n], i) => {
		let a = t.cards[i].failure && r;
		return [e || (a ? r[0] : Xo), n || (a ? r[1] : Zo)];
	});
}
function ts(e, t, n) {
	let r = Math.floor(e.getBoundingClientRect().width) || e.clientWidth;
	if (!r) return 0;
	let i = e.querySelectorAll(":scope > .group"), a = i[0]?.querySelector(".board"), o = parseFloat(getComputedStyle(e).columnGap) || 40, s = a && parseFloat(getComputedStyle(a).columnGap) || 24, c = t.groups.map((e) => es(t.file, e)), l = qo(c.map((e) => ({
		ws: e.map((e) => e[0]),
		cap: Uo(e.map((e) => e[1]))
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
			let [i, a] = o[n], c = Math.max(i * s, 100), l = Wo(a, s);
			r.style.width = c + "px", r.querySelector(".cstage").classList.toggle("clip", l);
			let u = r.querySelector(".cstage img");
			u.style.width = i * s + "px", u.style.aspectRatio = `auto ${i} / ${a}`;
			let d = r.querySelector(".ph"), f = l ? 480 : Math.max(Qo, a * s);
			d.style.width = c + "px", d.style.height = f + "px";
		});
	}), r;
}
var ns = (e) => /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 12 12",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.1",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: e
}), rs = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("rect", {
	x: "3.25",
	y: "1.25",
	width: "5.5",
	height: "9.5",
	rx: "1.2"
}), /* @__PURE__ */ (0, J.jsx)("path", { d: "M5.25 9h1.5" })] }), is = {
	portrait: ns(rs),
	landscape: ns(/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "1.25",
		y: "3",
		width: "9.5",
		height: "6",
		rx: "1.2"
	})),
	device: ns(rs),
	dark: ns(/* @__PURE__ */ (0, J.jsx)("path", { d: "M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" })),
	font: /* @__PURE__ */ (0, J.jsx)("span", {
		className: "aa",
		children: "Aa"
	}),
	locale: ns(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("circle", {
		cx: "6",
		cy: "6",
		r: "4.75"
	}), /* @__PURE__ */ (0, J.jsx)("path", { d: "M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" })] })),
	api: ns(/* @__PURE__ */ (0, J.jsx)("path", { d: "M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" })),
	systemUi: ns(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "3.25",
		y: "1.25",
		width: "5.5",
		height: "9.5",
		rx: "1.2"
	}), /* @__PURE__ */ (0, J.jsx)("path", { d: "M3.5 3.25h5" })] }))
}, as = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "currentColor",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" })
});
function os({ specs: e, dim: t }) {
	let { daemonText: n } = o();
	return /* @__PURE__ */ (0, J.jsx)(J.Fragment, { children: e.map((e, r) => {
		let i = n(e.text), [a, o] = e.kind === "size" ? i.split("×").map(Number) : [], s = e.kind === "size" ? a > o ? "landscape" : "portrait" : e.kind;
		return /* @__PURE__ */ (0, J.jsxs)("span", {
			className: t && Bo(e) === t ? "spec dim" : "spec",
			children: [is[s] ?? null, /* @__PURE__ */ (0, J.jsxs)("span", { children: [i, e.kind === "size" && /* @__PURE__ */ (0, J.jsx)("span", {
				className: "unit",
				children: "dp"
			})] })]
		}, r);
	}) });
}
function ss({ text: e }) {
	let { phrase: t } = o(), [n, r] = (0, H.useState)(!1), i = (0, H.useRef)(void 0);
	return (0, H.useEffect)(() => () => clearTimeout(i.current), []), /* @__PURE__ */ (0, J.jsxs)("button", {
		className: "copy",
		type: "button",
		"aria-label": t(n ? "card.copied" : "card.copyError"),
		onClick: () => {
			navigator.clipboard?.writeText(e).catch(() => {}), r(!0), clearTimeout(i.current), i.current = setTimeout(() => r(!1), 1500);
		},
		children: [/* @__PURE__ */ (0, J.jsxs)("span", {
			className: "copy-l",
			children: [/* @__PURE__ */ (0, J.jsx)("span", {
				"aria-hidden": "true",
				"data-on": !n || void 0,
				children: t("card.copyError")
			}), /* @__PURE__ */ (0, J.jsx)("span", {
				"aria-hidden": "true",
				"data-on": n || void 0,
				children: t("card.copied")
			})]
		}), /* @__PURE__ */ (0, J.jsx)("span", {
			className: "sr-only",
			"aria-live": "polite",
			children: n ? t("card.copied") : ""
		})]
	});
}
var cs = (0, H.memo)(function({ card: e, fn: t, specs: n = e.specs, common: r = null, cursor: i = !1, returned: a = !1, actions: s }) {
	let { phrase: c, daemonText: l } = o(), u = (0, H.useRef)(null), d = (0, H.useRef)(null), f = (0, H.useRef)(null), p = (0, H.useRef)(null), m = (0, H.useRef)(null), [h, g] = (0, H.useState)(!1), _ = !!(e.ok && e.imageUrl);
	(0, H.useLayoutEffect)(() => {
		if (!s) return;
		let t = new AbortController();
		return s.point(e.index, {
			stage: u.current,
			img: d.current,
			box: f.current,
			pick: p.current,
			marks: m.current
		}, t.signal), () => t.abort();
	}, [s, e.index]), (0, H.useLayoutEffect)(() => {
		let t = d.current;
		if (_) {
			if (t.dataset.url !== e.imageUrl) {
				let n = !!(t.getAttribute("src") && !t.hidden && t.naturalWidth);
				pe(t, e.imageUrl), f.current.classList.remove("on"), p.current.hidden = !0, n || (t.complete && t.naturalWidth ? (t.style.transition = "none", g(!0), requestAnimationFrame(() => {
					t.style.transition = "";
				})) : g(!1));
			} else t.complete && t.naturalWidth && g(!0);
			t.hidden = !1;
		} else t.hidden = !0, g(!1);
	}, [_, e.imageUrl]);
	let v = !_ && e.failure ? l(e.failure) : null, y = e.isFocus && !i;
	return /* @__PURE__ */ (0, J.jsxs)("article", {
		"data-i": e.index,
		"data-fn": t,
		className: [
			"card",
			e.isFocus && "focus",
			e.stale && "stale",
			i && "cursor",
			a && "returned"
		].filter(Boolean).join(" "),
		children: [/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "cstage",
			ref: u,
			children: [
				/* @__PURE__ */ (0, J.jsx)("img", {
					alt: "",
					hidden: !0,
					ref: d,
					className: h ? "in" : void 0,
					onLoad: () => g(!0)
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "marks",
					"aria-hidden": "true",
					ref: m
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "box",
					ref: f
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "box pick",
					hidden: !0,
					ref: p
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: v ? "ph bad" : "ph",
					hidden: _,
					"data-tip": v ?? "",
					children: v ? /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
						/* @__PURE__ */ (0, J.jsx)(Wa, {}),
						/* @__PURE__ */ (0, J.jsx)("span", {
							className: "t",
							children: c("gallery.failed")
						}),
						/* @__PURE__ */ (0, J.jsx)("span", {
							className: "why",
							children: v
						}),
						/* @__PURE__ */ (0, J.jsx)(ss, { text: v })
					] }) : /* @__PURE__ */ (0, J.jsx)("span", { children: c("card.waiting") })
				})
			]
		}), /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "cap",
			children: [/* @__PURE__ */ (0, J.jsxs)("div", {
				className: "cap1",
				children: [
					y && /* @__PURE__ */ (0, J.jsx)("i", { className: "dot" }),
					e.label ? /* @__PURE__ */ (0, J.jsx)("span", {
						className: "fn",
						"data-tip": e.label + "\n" + e.title,
						children: e.label
					}) : /* @__PURE__ */ (0, J.jsx)("span", {
						className: "specs lead",
						"data-tip": e.title,
						children: /* @__PURE__ */ (0, J.jsx)(os, {
							specs: n,
							dim: r
						})
					}),
					e.stale && /* @__PURE__ */ (0, J.jsx)("span", {
						className: "old",
						"data-tip": c("gallery.stale.why"),
						children: c("gallery.stale")
					}),
					/* @__PURE__ */ (0, J.jsxs)("button", {
						className: "go",
						type: "button",
						"data-tip": c("card.go.tip"),
						onClick: () => {
							b(e.index), s?.open(e.index);
						},
						children: [as, /* @__PURE__ */ (0, J.jsx)("span", {
							className: "go-t",
							children: c("card.go")
						})]
					})
				]
			}), e.label && n.length > 0 && /* @__PURE__ */ (0, J.jsx)("span", {
				className: "specs",
				"data-tip": e.args,
				children: /* @__PURE__ */ (0, J.jsx)(os, {
					specs: n,
					dim: r
				})
			})]
		})]
	});
});
function ls({ group: e, common: t = null, marks: n = Jo, actions: r }) {
	let { phrase: i } = o(), a = e.cards.length, s = a === 1, c = (0, H.useMemo)(() => s ? [] : e.cards[0].specs.filter((t) => e.cards.every((e) => e.specs.some((e) => Bo(e) === Bo(t)))), [e.cards, s]), l = (0, H.useMemo)(() => new Set(c.map(Bo)), [c]);
	return /* @__PURE__ */ (0, J.jsxs)("section", {
		className: "group",
		"data-fn": e.name,
		children: [/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "ghead",
			children: [/* @__PURE__ */ (0, J.jsx)("span", {
				className: "gn",
				"data-tip": e.name,
				children: Vo(e.name)
			}), /* @__PURE__ */ (0, J.jsxs)("span", {
				className: "m",
				children: [
					!s && /* @__PURE__ */ (0, J.jsx)("span", { children: i("board.count", { n: a }) }),
					!s && c.length > 0 && /* @__PURE__ */ (0, J.jsx)(os, { specs: c }),
					e.failed > 0 && /* @__PURE__ */ (0, J.jsx)("span", {
						className: "bad",
						children: i("board.failed", { n: e.failed })
					})
				]
			})]
		}), /* @__PURE__ */ (0, J.jsx)("div", {
			className: "gbody",
			children: /* @__PURE__ */ (0, J.jsx)("div", {
				className: "board",
				children: e.cards.map((i) => {
					let a = s ? i.specs : i.specs.filter((e) => !l.has(Bo(e)));
					return /* @__PURE__ */ (0, J.jsx)(cs, {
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
function us({ board: e, screen: t, hosts: n, actions: r }) {
	let { phrase: i } = o(), { element: s, place: c } = a(n?.cards), [l, d] = (0, H.useState)(null), f = n?.view ?? l, p = (0, H.useSyncExternalStore)(S, u), h = (0, H.useRef)({
		board: null,
		live: null
	}), _ = (0, H.useMemo)(() => {
		let n = h.current;
		if (t === "focus" && e) return n.live = Yo(e, e.focus)?.imageUrl ?? null, n.board;
		let r = e && Yo(e, e.focus);
		return e && n.board?.file === e.file && n.live && r?.imageUrl === n.live ? {
			...n.board,
			focus: e.focus
		} : (n.board = e, n.live = null, e);
	}, [e, t]), v = _ ? _.file + "|" + _.groups.map((e) => e.cards.map((e) => e.previewId).join(",")).join("|") : "";
	(0, H.useLayoutEffect)(() => {
		m();
	}, [v]);
	let y = (0, H.useRef)(_), b = (0, H.useRef)(i), x = (0, H.useRef)(0);
	y.current = _, b.current = i, (0, H.useLayoutEffect)(() => {
		f && (t !== null && (f.hidden = t !== "board"), t !== "focus" && (C(_), _ && s && (x.current = ts(s, _, i) || x.current)));
	}, [
		_,
		t,
		f,
		s
	]), (0, H.useEffect)(() => {
		if (!s) return;
		let e = () => {
			y.current && (x.current = ts(s, y.current, b.current) || x.current);
		}, t = new ResizeObserver(() => {
			let t = Math.floor(s.getBoundingClientRect().width) || s.clientWidth;
			t && t !== x.current && e();
		});
		return t.observe(s), g(e), () => {
			t.disconnect(), g(() => {});
		};
	}, [s]);
	let w = (0, H.useMemo)(() => _ ? Ho(_.groups) : null, [_]), T = _ && /* @__PURE__ */ (0, J.jsx)(H.Fragment, { children: _.groups.map((e, t) => /* @__PURE__ */ (0, J.jsx)(ls, {
		group: e,
		common: w,
		marks: p,
		actions: r
	}, t)) }, v);
	return n ? c(T, () => null) : /* @__PURE__ */ (0, J.jsx)("section", {
		id: "boardView",
		ref: d,
		children: c(T, (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
			className: "board",
			id: "cards",
			ref: e,
			children: t
		}))
	});
}
// src/components/StaleBanner.tsx
function ds({ rows: e, host: t }) {
	let { daemonText: n } = o(), { element: r, place: i } = a(t), s = (0, H.useRef)([]);
	e?.length && (s.current = e);
	let c = !!e?.length;
	return (0, H.useLayoutEffect)(() => {
		r && e && (r.classList.toggle("on", c), t && document.body.classList.toggle("stale", c));
	}, [
		r,
		t,
		e,
		c
	]), i(/* @__PURE__ */ (0, J.jsx)("div", {
		className: "in",
		children: /* @__PURE__ */ (0, J.jsx)("div", {
			className: "rows",
			id: "staleRows",
			children: s.current.map((e, t) => /* @__PURE__ */ (0, J.jsxs)("div", {
				className: "row",
				children: [/* @__PURE__ */ (0, J.jsx)("span", {
					className: "head",
					children: n(e.head)
				}), /* @__PURE__ */ (0, J.jsx)("span", {
					className: "why",
					children: e.why.map(n).join(" · ")
				})]
			}, t))
		})
	}), (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
		className: "stalebar",
		id: "staleBar",
		ref: e,
		children: t
	}));
}
// src/components/StatusPill.tsx
function fs({ state: e, connection: t = null, host: n, bar: r }) {
	let { phrase: i, daemonText: s } = o(), { element: c, place: l } = a(n), u = e?.timing.find((e) => e.head), d = !!e?.timing.some((e) => e.over), f = !!e && (!!e.error || e.stale.length > 0 || !!e.board?.groups.some((e) => e.failed)), p = e ? e.busy ? "busy" : f ? "error" : d ? "over" : u ? "idle" : "none" : "none", m = e ? e.busy ? s(e.boardNote) : u ? u.text : "" : "";
	t === "restarting" && (p = "busy", m = i("status.restarting")), t === "lost" && (p = "error", m = i("status.lost.short"));
	let h = t === "restarting" || t !== "lost" && !!e?.busy;
	return (0, H.useLayoutEffect)(() => {
		c && (e || t) && (c.dataset.state = p);
	}, [
		c,
		e,
		t,
		p
	]), (0, H.useLayoutEffect)(() => {
		r && (e || t) && r.classList.toggle("busy", h);
	}, [
		r,
		e,
		t,
		h
	]), l(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)("span", {
			className: "st-dot",
			"aria-hidden": "true"
		}),
		/* @__PURE__ */ (0, J.jsx)("span", {
			className: "st-text",
			id: "statusText",
			children: m
		}),
		/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "pop",
			role: "tooltip",
			children: [
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "note",
					id: "note",
					children: s(e?.boardNote ?? null)
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "who",
					id: "who",
					children: s(e?.who ?? null)
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "settle",
					id: "settle",
					children: s(e?.settle ?? null)
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "timing",
					id: "timing",
					children: e?.timing.flatMap((e, t) => [/* @__PURE__ */ (0, J.jsx)("span", {
						className: e.over ? "over" : void 0,
						children: s(e.label)
					}, `k${t}`), /* @__PURE__ */ (0, J.jsx)("b", {
						className: e.over ? "over" : void 0,
						children: e.text
					}, `v${t}`)])
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "where",
					id: "where",
					children: e ? location.host : ""
				})
			]
		})
	] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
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
function ps(e, t, n) {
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
var ms = "[data-tip], [data-tip-card]", hs = 6, gs = 8, _s = (e) => e.hasAttribute("data-tip-card") ? "card" : "tip";
function vs(e) {
	let t = e instanceof Element ? e.closest(ms) : null;
	return t && (_s(t) === "card" || t.dataset.tip) ? t : null;
}
function ys(e = document.body) {
	let t = e.ownerDocument, n = t.defaultView, r = t.documentElement;
	if (r.hasAttribute("data-tip-layer")) return () => {};
	r.setAttribute("data-tip-layer", "");
	let i = t.createElement("div");
	i.className = "tip", i.setAttribute("aria-hidden", "true");
	let a = t.createElement("div");
	a.id = "pvTipText", a.hidden = !0, e.append(i, a);
	let o = null, s = null, c = 0, l = null, u = (e) => {
		let t = e.getBoundingClientRect(), n = i.offsetWidth, a = i.offsetHeight, o = t.bottom + hs + a <= r.clientHeight - gs || t.top - hs - a < gs, s = o ? t.bottom + hs : t.top - hs - a, c = Math.max(gs, Math.min(t.left + t.width / 2 - n / 2, r.clientWidth - gs - n));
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
	}, m = (e) => parseFloat(n.getComputedStyle(r).getPropertyValue(e)) || 0, h = ps({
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
			let n = vs(e.target);
			n && h.hover(n, _s(n));
		}],
		["pointerout", (e) => {
			let n = vs(e.target);
			n && v(n, e.relatedTarget) && (_s(n) === "card" && n.contains(t.activeElement) || h.unhover(n));
		}],
		["focusin", (e) => {
			let t = vs(e.target);
			if (!t) return;
			if (_s(t) === "card") return h.hover(t, "card");
			g(t);
			let n = l != null && t.contains(l);
			t === e.target && !n && t.matches(":focus-visible") && h.hover(t, "tip");
		}],
		["focusout", (e) => {
			let t = vs(e.target);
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
function bs() {
	return (0, H.useEffect)(() => ys(), []), null;
}
// src/components/PointOverlay.tsx
var xs = {
	choose() {},
	cancel() {},
	follow() {},
	pick() {},
	peek() {},
	jump() {},
	close() {}
}, Ss = (e) => /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), Cs = Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })), ws = Ss(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
	/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "2",
		y: "3",
		width: "12",
		height: "10",
		rx: "1.5"
	}),
	/* @__PURE__ */ (0, J.jsx)("path", { d: "M2.5 11.5L6 8l2.5 2.5 2-2 3 3" }),
	/* @__PURE__ */ (0, J.jsx)("circle", {
		cx: "10.5",
		cy: "6",
		r: "0.75",
		fill: "currentColor",
		stroke: "none"
	})
] })), Ts = {
	width: Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5" })),
	height: Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" })),
	size: Ss(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("path", { d: "M2.5 6V2.5H6M10 13.5h3.5V10" }), /* @__PURE__ */ (0, J.jsx)("path", { d: "M2.5 2.5l11 11" })] })),
	padding: Ss(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "2.5",
		y: "2.5",
		width: "11",
		height: "11",
		rx: "1.5"
	}), /* @__PURE__ */ (0, J.jsx)("rect", {
		x: "5.5",
		y: "5.5",
		width: "5",
		height: "5",
		rx: "0.5",
		strokeDasharray: "1.5 1.5"
	})] })),
	click: Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M5 2.5l7.5 4.8-3.4.9 2 3.4-1.6.9-2-3.4L5 11.5z" })),
	text: Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M3.5 3.5h9M8 3.5v9M6 12.5h4" })),
	color: Ss(/* @__PURE__ */ (0, J.jsx)("path", { d: "M8 2.5S4 7 4 9.75a4 4 0 0 0 8 0C12 7 8 2.5 8 2.5z" }))
};
function Es(e) {
	let t = /#L(\d+)$/.exec(e), n = e.replace(/^@/, "").replace(/#L\d+$/, "");
	return t ? `${n.slice(n.lastIndexOf("/") + 1)}:${t[1]}` : n;
}
function Ds(e, t) {
	let n = t && e.startsWith(t + "/") ? e.slice(t.length + 1) : e, r = n.lastIndexOf("/") + 1, i = n.indexOf("/src/");
	return (i > 0 && i < r ? n.slice(0, i) + "/…/" : n.slice(0, r)) + n.slice(r);
}
function Os(e, t) {
	let n = (e.uchain || e.chain || []).slice(-6).join(" › ");
	return (t.ref ? [
		t.ref,
		e.name,
		n
	] : [t.msg, n]).filter(Boolean).join("\n");
}
var ks = [.5, 3.2], As = 2, js = (e) => String(Math.round(e * 10) / 10), Ms = () => typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, Ns = (e) => {
	e.button === 0 && e.target.closest("button") && e.preventDefault();
};
function Ps({ row: e, here: t, actions: n, children: r }) {
	return /* @__PURE__ */ (0, J.jsxs)("li", {
		className: `pc-node${t ? " here" : ""}`,
		"data-id": e.id,
		children: [/* @__PURE__ */ (0, J.jsx)("div", {
			className: "pc-row",
			onMouseEnter: () => n.peek(e),
			onMouseLeave: () => n.peek(null),
			children: /* @__PURE__ */ (0, J.jsx)("button", {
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
function Fs({ tree: e, actions: t, settled: n }) {
	let { ups: r, here: i, before: a, after: o, downs: s } = e, [c, l] = (0, H.useState)(null), [u, d] = (0, H.useState)(!1), f = (0, H.useRef)(null);
	(0, H.useLayoutEffect)(() => {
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
	let p = (e) => c?.at === e.id ? /* @__PURE__ */ (0, J.jsx)("div", {
		className: "pc-foldout",
		inert: !0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && (l(null), n());
		},
		children: /* @__PURE__ */ (0, J.jsx)("ul", {
			className: "pc-group",
			children: c.rows.map((e) => /* @__PURE__ */ (0, J.jsx)(Ps, {
				row: e,
				actions: t
			}, e.id))
		})
	}, `fold-${e.id}`) : void 0, m = (e) => /* @__PURE__ */ (0, J.jsx)(Ps, {
		row: e,
		actions: t,
		children: p(e)
	}, e.id), h = s.length ? /* @__PURE__ */ (0, J.jsx)("div", {
		className: u ? "pc-unfold" : void 0,
		onAnimationEnd: (e) => {
			e.target === e.currentTarget && n();
		},
		children: /* @__PURE__ */ (0, J.jsx)("ul", {
			className: "pc-group",
			children: s.map(m)
		})
	}, `unfold-${i.id}`) : null, g = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		a.map(m),
		/* @__PURE__ */ (0, J.jsx)(Ps, {
			row: i,
			here: !0,
			actions: t,
			children: h
		}, i.id),
		o.map(m)
	] }), _ = Math.max(0, r.length - As), v = r.slice(_).reduceRight((e, n) => /* @__PURE__ */ (0, J.jsx)(Ps, {
		row: n,
		actions: t,
		children: /* @__PURE__ */ (0, J.jsx)("ul", {
			className: "pc-group",
			children: e
		})
	}, n.id), g);
	return /* @__PURE__ */ (0, J.jsxs)("ul", {
		className: "pc-tree",
		children: [r.slice(0, _).map((e) => /* @__PURE__ */ (0, J.jsx)(Ps, {
			row: e,
			actions: t
		}, e.id)), v]
	});
}
function Is({ say: e }) {
	let { phrase: t } = o();
	return e.copied === !1 ? e.again ? /* @__PURE__ */ (0, J.jsx)("button", {
		type: "button",
		className: "pc-rescue",
		"data-tip": t("point.card.retry.title", { ref: e.ref ?? "" }),
		onClick: e.again,
		children: t("point.card.retry")
	}) : /* @__PURE__ */ (0, J.jsx)("span", {
		className: "pc-rescue off",
		children: t("point.card.blocked")
	}) : null;
}
var Ls = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" })
}), Rs = Ss(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("path", { d: "M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" }), /* @__PURE__ */ (0, J.jsx)("path", { d: "M8 4.5v9" })] }));
function zs({ origin: e }) {
	let { phrase: t } = o();
	return e ? e === "compose" ? /* @__PURE__ */ (0, J.jsxs)("span", {
		className: "pc-chip compose",
		"data-tip": t("point.card.compose.title"),
		children: [Ls, t("point.card.compose")]
	}) : e === "library" ? /* @__PURE__ */ (0, J.jsxs)("span", {
		className: "pc-chip library",
		"data-tip": t("point.card.library.title"),
		children: [Rs, t("point.card.library")]
	}) : /* @__PURE__ */ (0, J.jsx)("span", {
		className: "pc-chip module",
		"data-tip": t("point.card.module.title", { module: e.module }),
		children: e.module
	}) : null;
}
function Bs({ box: e }) {
	let t = e.width > 0 && e.height > 0 ? e.width / e.height : 1, n = Math.min(ks[1], Math.max(ks[0], t));
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "pc-size",
		children: [/* @__PURE__ */ (0, J.jsx)("div", {
			className: "pc-glyph",
			children: /* @__PURE__ */ (0, J.jsx)("div", {
				className: `pc-shape${e.padded ? " padded" : ""}`,
				style: { "--ratio": n },
				children: e.padded && /* @__PURE__ */ (0, J.jsx)("i", {})
			})
		}), /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "pc-dims",
			children: [
				js(e.width),
				/* @__PURE__ */ (0, J.jsx)("i", { children: "×" }),
				js(e.height),
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "pc-unit",
					children: e.unit
				})
			]
		})]
	});
}
function Vs(e) {
	return e.sizes?.length ? e.sizes.length === 2 ? "size" : e.sizes[0] : e.color ? "color" : {
		padding: "padding",
		clickable: "click",
		text: "text"
	}[e.name] ?? null;
}
function Hs({ modifiers: e }) {
	let { phrase: t } = o();
	return /* @__PURE__ */ (0, J.jsx)("div", {
		className: "pc-mods",
		children: /* @__PURE__ */ (0, J.jsx)("ol", {
			className: "pc-scroll",
			tabIndex: 0,
			"aria-label": t("point.card.modifiers"),
			children: e.map((e, n) => {
				let r = Vs(e);
				return /* @__PURE__ */ (0, J.jsxs)("li", { children: [
					r ? /* @__PURE__ */ (0, J.jsx)("span", {
						className: "pc-kind",
						"data-tip": t(`point.card.kind.${r}`),
						"aria-label": t(`point.card.kind.${r}`),
						children: Ts[r]
					}) : /* @__PURE__ */ (0, J.jsx)("span", { className: "pc-kind" }),
					/* @__PURE__ */ (0, J.jsx)("span", {
						className: "pc-mod-name",
						children: e.name
					}),
					(e.value || e.color) && /* @__PURE__ */ (0, J.jsxs)("span", {
						className: "pc-mod-value",
						"data-tip": e.value,
						children: [e.color && /* @__PURE__ */ (0, J.jsx)("i", {
							className: "pc-swatch",
							style: { background: e.color }
						}), /* @__PURE__ */ (0, J.jsx)("span", { children: e.value })]
					})
				] }, `${n}-${e.name}`);
			})
		})
	});
}
function Us({ card: e, actions: t = xs }) {
	let { phrase: n } = o(), { node: r, say: i, box: a, tree: s, modifiers: c, previews: l, origin: u } = e, d = (0, H.useRef)(null), f = (0, H.useRef)(!1), p = (e) => {
		let t = d.current, n = t?.querySelector(".pc-node.here > .pc-row");
		if (!t || !n) return;
		let r = t.scrollTop + n.getBoundingClientRect().top - t.getBoundingClientRect().top - (t.clientHeight - n.offsetHeight) / 2;
		t.scrollTo({
			top: r,
			behavior: e && !Ms() ? "smooth" : "auto"
		});
	}, m = s?.here.id;
	(0, H.useLayoutEffect)(() => {
		p(f.current), f.current = !0;
	}, [m]);
	let [h, g] = (0, H.useState)(!1);
	(0, H.useEffect)(() => g(!1), [m, r.lineNumber]);
	let _ = i.file ? `${i.file.slice(i.file.lastIndexOf("/") + 1)}:${r.lineNumber}` : i.ref ? Es(i.ref) : "", v = l.length > 1, y = v ? n("point.card.previews", { n: l.length }) : l[0] && n("point.card.jump", { name: l[0].fn }), b = m ?? `${r.name}:${r.lineNumber}`;
	return /* @__PURE__ */ (0, J.jsx)("section", {
		className: "point-card",
		"aria-label": n("point.card.label"),
		onMouseDown: Ns,
		children: /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "pc-body",
			children: [
				/* @__PURE__ */ (0, J.jsxs)("header", {
					className: "pc-head",
					children: [
						/* @__PURE__ */ (0, J.jsxs)("div", {
							className: "pc-id pc-swap",
							"data-tip": Os(r, i),
							children: [/* @__PURE__ */ (0, J.jsxs)("span", {
								className: "pc-nameline",
								children: [/* @__PURE__ */ (0, J.jsx)("span", {
									className: "pc-name",
									children: r.name || r.fileName
								}), /* @__PURE__ */ (0, J.jsx)(zs, { origin: u })]
							}), i.ref && /* @__PURE__ */ (0, J.jsxs)("span", {
								className: "pc-refline",
								children: [/* @__PURE__ */ (0, J.jsx)("span", {
									className: "pc-ref",
									children: _
								}), /* @__PURE__ */ (0, J.jsx)(Is, { say: i })]
							})]
						}, `id-${b}`),
						y && /* @__PURE__ */ (0, J.jsxs)("button", {
							type: "button",
							className: "pc-jump",
							"data-tip": y,
							"aria-label": y,
							"aria-expanded": v ? h : void 0,
							onClick: () => v ? g((e) => !e) : t.jump(l[0]),
							children: [ws, v && /* @__PURE__ */ (0, J.jsx)("span", { children: l.length })]
						}),
						/* @__PURE__ */ (0, J.jsx)("button", {
							type: "button",
							className: "pc-close",
							"data-tip": n("point.card.close"),
							"aria-label": n("point.card.close"),
							onClick: t.close,
							children: Cs
						})
					]
				}),
				v && /* @__PURE__ */ (0, J.jsx)("div", {
					className: "pc-fold",
					"data-open": h || void 0,
					inert: !h,
					children: /* @__PURE__ */ (0, J.jsx)("ul", {
						className: "pc-previews",
						children: l.map((e) => /* @__PURE__ */ (0, J.jsx)("li", { children: /* @__PURE__ */ (0, J.jsxs)("button", {
							type: "button",
							className: "pc-preview",
							"data-tip": `${e.fn} — ${e.rel}`,
							onClick: () => t.jump(e),
							children: [ws, /* @__PURE__ */ (0, J.jsx)("span", { children: e.fn })]
						}) }, `${e.file}#${e.fn}`))
					})
				}),
				!i.ref && /* @__PURE__ */ (0, J.jsx)("p", {
					className: "pc-msg",
					children: i.msg
				}),
				s && /* @__PURE__ */ (0, J.jsx)("div", {
					className: "pc-panel pc-tree-panel",
					children: /* @__PURE__ */ (0, J.jsx)("div", {
						className: "pc-scroll",
						ref: d,
						children: /* @__PURE__ */ (0, J.jsx)(Fs, {
							tree: s,
							actions: t,
							settled: () => p(!0)
						})
					})
				}),
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "pc-panel pc-detail",
					children: /* @__PURE__ */ (0, J.jsxs)("div", {
						className: "pc-detail-in pc-swap",
						children: [/* @__PURE__ */ (0, J.jsx)(Bs, { box: a }), c && c.length > 0 && /* @__PURE__ */ (0, J.jsx)(Hs, { modifiers: c })]
					}, `detail-${b}`)
				})
			]
		})
	});
}
function Ws({ room: e, shot: t, card: n, space: r }) {
	let i = t.left + t.width + r.gap;
	return {
		left: i + n.width <= e.right - r.edge ? i : Math.max(e.left + r.edge, t.left - r.gap - n.width),
		top: Math.max(r.edge, t.top)
	};
}
var Gs = (e, t) => parseFloat(getComputedStyle(e).getPropertyValue(t)) || 0, Ks = (e) => {
	let t = document.getElementById(e);
	return t && !t.hidden && t.offsetWidth ? t.getBoundingClientRect() : null;
};
function qs({ host: e, shot: t, leaving: n = !1, onLeft: r, children: i }) {
	let a = (0, H.useRef)(null), o = (0, H.useRef)(r);
	o.current = r;
	let [s, c] = (0, H.useState)(0), [l, u] = (0, H.useState)(!1);
	(0, H.useLayoutEffect)(() => {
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
	}, []), (0, H.useLayoutEffect)(() => {
		let n = a.current;
		if (!n) return;
		let r = {
			gap: Gs(n, "--space-16"),
			edge: Gs(n, "--space-8")
		}, i = 0, o = "", s = () => {
			let a = t(), c = e.getBoundingClientRect(), l = "hidden";
			if (a && a.width) {
				let t = Ks("rail"), i = Ws({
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
	}, [e, t]), (0, H.useEffect)(() => {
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
	return /* @__PURE__ */ (0, J.jsx)("div", {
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
function Js({ host: e, shot: t, card: n, actions: r }) {
	let i = (0, H.useRef)(/* @__PURE__ */ new WeakMap()), a = (0, H.useRef)(0), o = (0, H.useRef)(null), [s, c] = (0, H.useState)(!0), l = !!(e && t && n);
	e && t && n && (o.current = {
		host: e,
		shot: t,
		card: n
	}, s && c(!1));
	let u = o.current;
	return !u || s ? null : (i.current.has(u.shot) || i.current.set(u.shot, ++a.current), (0, dn.createPortal)(/* @__PURE__ */ (0, J.jsx)(qs, {
		host: u.host,
		shot: u.shot,
		leaving: !l,
		onLeft: () => c(!0),
		children: /* @__PURE__ */ (0, J.jsx)(Us, {
			card: u.card,
			actions: r
		})
	}, i.current.get(u.shot)), u.host));
}
function Ys({ actions: e }) {
	let { host: t, shot: n, card: r } = (0, H.useSyncExternalStore)(pr.subscribe, pr.get);
	return /* @__PURE__ */ (0, J.jsx)(Js, {
		host: t,
		shot: n,
		card: r,
		actions: e
	});
}
function Xs({ choice: e, repo: t, host: n, actions: r = xs }) {
	let { phrase: i } = o(), { element: s, place: c } = a(n), l = (0, H.useRef)(e);
	e && (l.current = e);
	let u = l.current;
	return (0, H.useLayoutEffect)(() => {
		s && (s.classList.toggle("on", !!e), s.setAttribute("aria-hidden", String(!e)), e ? r.follow(s) : s.contains(document.activeElement) && document.activeElement.blur());
	}, [e, s]), c(u && /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)("h2", { children: i("choose.title", {
			file: u.fileName,
			n: u.candidates.length
		}) }),
		/* @__PURE__ */ (0, J.jsx)("p", { children: i("choose.sub") }),
		u.candidates.map((e) => /* @__PURE__ */ (0, J.jsx)("button", {
			type: "button",
			className: "opt",
			"data-tip": e,
			onClick: () => r.choose(e),
			children: Ds(e.startsWith(u.repoRoot + "/") ? e.slice(u.repoRoot.length + 1) : e, t)
		}, e)),
		/* @__PURE__ */ (0, J.jsx)("button", {
			type: "button",
			className: "cancel",
			onClick: r.cancel,
			children: i("choose.cancel")
		})
	] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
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
function Zs({ screen: e, vacant: t, host: n }) {
	let { phrase: r, daemonText: i } = o(), { element: s, place: c } = a(n);
	return (0, H.useLayoutEffect)(() => {
		s && e !== null && (s.hidden = e !== "vacant");
	}, [e, s]), c(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("p", {
		className: "vacant-msg",
		id: "vacantMsg",
		children: i(t)
	}), /* @__PURE__ */ (0, J.jsx)("p", {
		className: "vacant-hint",
		children: r("vacant.hint")
	})] }), (e, t) => /* @__PURE__ */ (0, J.jsx)("section", {
		id: "vacantView",
		className: "vacant",
		ref: e,
		children: t
	}));
}
// src/components/WorkspaceShell.tsx
function Qs() {
	let { phrase: e } = o();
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
var $s = ({ id: e, hidden: t }) => /* @__PURE__ */ (0, J.jsxs)("div", {
	className: "unit",
	id: e,
	hidden: t,
	children: [
		/* @__PURE__ */ (0, J.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "btn" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "shell" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "home" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "outline" }),
		/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "stage",
			children: [
				/* @__PURE__ */ (0, J.jsx)("img", {
					className: "ly l0",
					alt: ""
				}),
				/* @__PURE__ */ (0, J.jsx)("div", { className: "veil" }),
				/* @__PURE__ */ (0, J.jsx)("img", {
					className: "ly l1",
					alt: ""
				}),
				/* @__PURE__ */ (0, J.jsx)("div", { className: "crease" }),
				/* @__PURE__ */ (0, J.jsx)("div", { className: "cam" })
			]
		}),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "tick t-top" }),
		/* @__PURE__ */ (0, J.jsx)("div", { className: "tick t-bot" })
	]
});
function ec() {
	let e = Qs();
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "ruler",
		id: "ruler",
		hidden: !0,
		children: [
			/* @__PURE__ */ (0, J.jsxs)("svg", {
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, J.jsx)("path", {
					className: "ext",
					id: "rlExt"
				}), /* @__PURE__ */ (0, J.jsx)("path", {
					className: "dim",
					id: "rlDim"
				})]
			}),
			/* @__PURE__ */ (0, J.jsx)("input", {
				className: "rl-badge",
				id: "rlW",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.w.label"),
				...e.tip("size.w.tip")
			}),
			/* @__PURE__ */ (0, J.jsx)("input", {
				className: "rl-badge",
				id: "rlH",
				type: "text",
				inputMode: "numeric",
				maxLength: 4,
				...e.label("size.h.label"),
				...e.tip("size.h.tip")
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "rl-grip",
				id: "rlGrip",
				...e.label("size.grip.label"),
				...e.tip("size.grip.tip")
			})
		]
	});
}
function tc({ marks: e = ic() }) {
	return /* @__PURE__ */ (0, J.jsx)("div", {
		className: "resize-scene",
		id: "resizeScene",
		hidden: !0,
		children: /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "resize-geometry",
			id: "resizeGeometry",
			children: [
				/* @__PURE__ */ (0, J.jsx)($s, { id: "ua" }),
				/* @__PURE__ */ (0, J.jsx)($s, {
					id: "ub",
					hidden: !0
				}),
				/* @__PURE__ */ (0, J.jsx)(ec, {}),
				e,
				/* @__PURE__ */ (0, J.jsx)("div", {
					className: "rig",
					id: "rig",
					hidden: !0,
					children: /* @__PURE__ */ (0, J.jsx)("div", {
						className: "lift",
						children: /* @__PURE__ */ (0, J.jsxs)("div", {
							className: "space",
							children: [
								/* @__PURE__ */ (0, J.jsx)("div", { className: "plate" }),
								/* @__PURE__ */ (0, J.jsxs)("div", {
									className: "slab base",
									children: [/* @__PURE__ */ (0, J.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, J.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "cast" }),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, J.jsx)("div", {
										className: "face rear",
										children: /* @__PURE__ */ (0, J.jsx)("div", { className: "lit" })
									})]
								}),
								/* @__PURE__ */ (0, J.jsxs)("div", {
									className: "slab leaf",
									children: [/* @__PURE__ */ (0, J.jsxs)("div", {
										className: "face front",
										children: [
											/* @__PURE__ */ (0, J.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "edge ring" })
										]
									}), /* @__PURE__ */ (0, J.jsxs)("div", {
										className: "face rear",
										children: [
											/* @__PURE__ */ (0, J.jsxs)("div", {
												className: "clip",
												children: [
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly old",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "veil" }),
													/* @__PURE__ */ (0, J.jsx)("img", {
														className: "ly neu",
														alt: ""
													}),
													/* @__PURE__ */ (0, J.jsx)("div", { className: "cam" })
												]
											}),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "lit" }),
											/* @__PURE__ */ (0, J.jsx)("div", { className: "edge ring" })
										]
									})]
								}),
								/* @__PURE__ */ (0, J.jsx)("div", { className: "spine" }),
								/* @__PURE__ */ (0, J.jsx)("div", { className: "crease" }),
								/* @__PURE__ */ (0, J.jsx)("div", { className: "tick r-top" }),
								/* @__PURE__ */ (0, J.jsx)("div", { className: "tick r-bot" })
							]
						})
					})
				})
			]
		})
	});
}
var nc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "workspace-loading",
	id: "workspaceLoading",
	role: "status",
	hidden: !0,
	ref: e,
	children: t
}), rc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "inset-overlay",
	id: "insetOverlay",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), ic = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "inset-marks",
	id: "insetMarks",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), ac = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "sys-ui",
	id: "sysUiCtl",
	role: "group",
	"data-t-aria-label": "systemUi.label",
	hidden: !0,
	ref: e,
	children: t
}), oc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "zoom at-fit",
	id: "zoomCtl",
	role: "group",
	"data-t-aria-label": "zoom.label",
	ref: e,
	children: t
});
function sc({ loading: e = nc(), inset: t = rc() }) {
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "stage",
		id: "stage",
		children: [
			/* @__PURE__ */ (0, J.jsx)("img", {
				id: "shot",
				alt: "preview"
			}),
			e,
			t,
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "marks",
				id: "marks",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "box",
				id: "box"
			}),
			/* @__PURE__ */ (0, J.jsx)("div", {
				className: "box pick",
				id: "pickBox",
				hidden: !0
			})
		]
	});
}
function cc({ loading: e, inset: t, marks: n }) {
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "wrap",
		children: [/* @__PURE__ */ (0, J.jsx)(tc, { marks: n }), /* @__PURE__ */ (0, J.jsx)(sc, {
			loading: e,
			inset: t
		})]
	});
}
var lc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "pn-fold",
	id: "pnFold",
	ref: e,
	children: t
}), uc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "dock-seg",
	id: "devCtl",
	role: "group",
	"data-t-aria-label": "posture.label",
	hidden: !0,
	ref: e,
	children: t
}), dc = (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
	className: "pn-sl",
	id: "pnSl",
	role: "group",
	"data-t-aria-label": "size.custom.label",
	hidden: !0,
	ref: e,
	children: t
});
function fc({ menu: e = lc(), posture: t = uc(), sliders: n = dc(), systemUi: r = ac(), zoom: i = oc() }) {
	return /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		e,
		t,
		n,
		r,
		i
	] });
}
// src/components/Dock.tsx
var pc = (e) => (addEventListener("resize", e), () => removeEventListener("resize", e)), mc = () => getComputedStyle(document.documentElement).getPropertyValue("--dock-side").trim() === "1", hc = () => (0, H.useSyncExternalStore)(pc, mc, () => !1), $ = (e, t) => (0, H.useSyncExternalStore)(e.view.subscribe, () => e.view.get()[t]), gc = (e) => /* @__PURE__ */ (0, J.jsx)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), _c = gc(/* @__PURE__ */ (0, J.jsxs)("g", {
	className: "turn",
	children: [/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "6.5",
		y: "3",
		width: "7",
		height: "14",
		rx: "1.6"
	}), /* @__PURE__ */ (0, J.jsx)("circle", {
		cx: "10",
		cy: "5.8",
		r: ".6",
		fill: "currentColor"
	})]
})), vc = gc(/* @__PURE__ */ (0, J.jsxs)("g", {
	className: "fold-ic",
	children: [/* @__PURE__ */ (0, J.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, J.jsx)("path", { d: "M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" })]
})), yc = gc(/* @__PURE__ */ (0, J.jsxs)("g", {
	className: "unfold-ic",
	children: [/* @__PURE__ */ (0, J.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, J.jsx)("path", { d: "M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" })]
})), bc = gc(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("rect", {
	x: "3.5",
	y: "4",
	width: "13",
	height: "12",
	rx: "1.5"
}), /* @__PURE__ */ (0, J.jsx)("path", {
	d: "M10 4v12",
	strokeDasharray: "1.6 1.6"
})] })), xc = /* @__PURE__ */ (0, J.jsx)("svg", {
	className: "tb-chev",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "m4.5 6.5 3.5 3.5 3.5-3.5" })
}), Sc = ({ dev: e }) => /* @__PURE__ */ (0, J.jsx)("svg", {
	className: "pn-sil",
	viewBox: "0 0 20 20",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: xe(we[e]) }
}), Cc = [
	"portrait",
	"landscape-left",
	"landscape-right"
];
function wc(e, t, n) {
	return [
		"ArrowDown",
		"ArrowUp",
		"Home",
		"End"
	].includes(e.key) ? (e.preventDefault(), e.stopPropagation(), e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : (n + (e.key === "ArrowUp" ? -1 : 1) + t.length) % t.length) : -1;
}
function Tc({ dock: e }) {
	let { phrase: t } = o(), n = $(e, "checked"), r = $(e, "rows"), i = $(e, "locked"), a = (0, H.useRef)(null), s = (t, n = !1) => {
		e.pick(t, n);
		let r = document.activeElement;
		r instanceof HTMLElement && r.matches("#pnSl [role=\"slider\"]") && r.blur();
	}, c = (a, o, c = !1) => {
		let l = we[a];
		return /* @__PURE__ */ (0, J.jsxs)("button", {
			className: c ? "pn-it mono" : "pn-it",
			type: "button",
			role: "radio",
			"data-sel": a,
			"aria-checked": a === n,
			"data-tip": [l ? l.name : o && t(o), r[a]].filter(Boolean).join(" · "),
			disabled: i,
			onClick: () => {
				s(a), e.setMenu(!1);
			},
			children: [
				l && /* @__PURE__ */ (0, J.jsx)(Sc, { dev: a }),
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "nm",
					children: be(a)
				}),
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "d",
					children: r[a] ?? ""
				})
			]
		}, a);
	};
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "pn-pick",
		id: "pnPick",
		role: "radiogroup",
		"aria-label": t("panel.pick"),
		ref: a,
		onKeyDown: (e) => {
			let t = [...a.current.querySelectorAll("[data-sel]")], n = t.indexOf(e.target);
			if (n < 0) return;
			let r = wc(e, t, n);
			r < 0 || (t[r].focus(), s(t[r].dataset.sel, !0));
		},
		onPointerDown: e.cancelRuler,
		children: [/* @__PURE__ */ (0, J.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, J.jsx)("h4", {
				className: "pn-h",
				children: t("panel.size")
			}), /* @__PURE__ */ (0, J.jsxs)("div", {
				className: "pn-list",
				children: [
					c("original", "size.original.tip", !0),
					c("narrow", "size.narrow.tip"),
					c("foldable", "size.foldable.tip"),
					c("custom", "size.custom.tip")
				]
			})]
		}), /* @__PURE__ */ (0, J.jsxs)("section", {
			className: "pn-sec",
			children: [/* @__PURE__ */ (0, J.jsx)("h4", {
				className: "pn-h",
				children: t("panel.device")
			}), /* @__PURE__ */ (0, J.jsx)("div", {
				className: "pn-list",
				children: V.map(({ group: e, ids: t }) => /* @__PURE__ */ (0, J.jsxs)(H.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("h5", {
					className: "pn-g",
					children: e
				}), t.map((e) => c(e))] }, e))
			})]
		})]
	});
}
function Ec({ dock: e, host: t }) {
	let { phrase: n } = o(), { element: r, place: i } = a(t), s = $(e, "menu"), c = $(e, "locked"), l = $(e, "checked"), u = $(e, "sumTitle"), d = hc(), f = (0, H.useRef)(null), p = (0, H.useRef)(null);
	return (0, H.useLayoutEffect)(() => {
		r?.classList.toggle("open", s), !s && p.current?.contains(document.activeElement) && f.current?.focus({ preventScroll: !0 });
	}, [r, s]), i(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsxs)("button", {
		className: l === "original" ? "tb-btn pn-sum mono" : "tb-btn pn-sum",
		id: "pnSum",
		type: "button",
		"aria-haspopup": "true",
		"aria-expanded": s,
		"aria-controls": "pnBody",
		"data-tip": u || n("panel.pick"),
		disabled: c,
		ref: f,
		onClick: () => e.setMenu(!s),
		children: [
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "pn-sum-sil",
				children: we[l] && /* @__PURE__ */ (0, J.jsx)(Sc, { dev: l })
			}),
			/* @__PURE__ */ (0, J.jsx)("span", {
				className: "nm",
				children: l && be(l)
			}),
			xc
		]
	}), /* @__PURE__ */ (0, J.jsx)("div", {
		className: "pn-body",
		id: "pnBody",
		inert: !s && !d,
		ref: p,
		children: /* @__PURE__ */ (0, J.jsx)(Tc, { dock: e })
	})] }), lc);
}
function Dc({ dock: e, host: t }) {
	let { phrase: n } = o(), { element: r, place: i } = a(t), s = $(e, "posture"), c = $(e, "locked"), l = $(e, "orientMenu"), u = $(e, "foldable"), d = $(e, "folded"), f = $(e, "orientFixed"), p = $(e, "orientation"), m = $(e, "hinge"), h = (0, H.useRef)(null), g = (0, H.useRef)(null);
	(0, H.useLayoutEffect)(() => {
		r && (r.hidden = !s);
	}, [r, s]), (0, H.useLayoutEffect)(() => {
		let e = [...g.current?.querySelectorAll("[data-orientation]") ?? []];
		l ? (e.find((e) => e.getAttribute("aria-checked") === "true") ?? e[0])?.focus() : g.current?.contains(document.activeElement) && h.current?.focus({ preventScroll: !0 });
	}, [l]);
	let _ = (t) => {
		if (t.key === "Tab") {
			e.setOrientMenu(!1);
			return;
		}
		let n = [...g.current.querySelectorAll("[data-orientation]")], r = wc(t, n, n.indexOf(document.activeElement));
		r >= 0 && n[r].focus();
	}, v = n("posture.orientation.tip", { orientation: n(`posture.${p}`) }), y = n(d ? "posture.unfold" : "posture.fold");
	return i(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "orientation-pick",
			id: "dcOrientation",
			hidden: f,
			children: [/* @__PURE__ */ (0, J.jsxs)("button", {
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
				children: [_c, xc]
			}), /* @__PURE__ */ (0, J.jsx)("div", {
				className: l ? "zoom-menu on" : "zoom-menu",
				id: "dcOrientMenu",
				role: "menu",
				"aria-label": n("posture.orientation"),
				inert: !l,
				ref: g,
				onKeyDown: _,
				children: Cc.map((t) => /* @__PURE__ */ (0, J.jsx)("button", {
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
		/* @__PURE__ */ (0, J.jsxs)("button", {
			className: "tb-btn",
			id: "dcFold",
			type: "button",
			"data-folded": d,
			"data-tip": y,
			"aria-label": y,
			hidden: !u,
			disabled: c,
			onClick: e.fold,
			children: [vc, yc]
		}),
		/* @__PURE__ */ (0, J.jsx)("button", {
			className: "tb-btn",
			id: "dcHinge",
			type: "button",
			"aria-pressed": m,
			"data-tip": n(m ? "posture.hinge.hide" : "posture.hinge.show"),
			"aria-label": n("posture.hinge"),
			hidden: !u,
			disabled: c,
			onClick: e.hinge,
			children: bc
		})
	] }), uc);
}
var Oc = {
	ArrowRight: (e, t) => e + t,
	ArrowUp: (e, t) => e + t,
	ArrowLeft: (e, t) => e - t,
	ArrowDown: (e, t) => e - t,
	Home: () => ve,
	End: () => _e
};
function kc({ dock: e, axis: t, label: n, ticks: r }) {
	let { phrase: i } = o(), a = $(e, t === "w" ? "slW" : "slH"), s = $(e, "locked"), c = (0, H.useRef)(null), l = t === "w" ? "slWLb" : "slHLb", u = Se(a), d = (e, t) => {
		let n = e.getBoundingClientRect();
		return ve + Math.min(1, Math.max(0, (t - n.left) / n.width)) * (_e - ve);
	};
	return /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "sl",
		"data-axis": t,
		children: [/* @__PURE__ */ (0, J.jsxs)("div", {
			className: "sl-h",
			children: [/* @__PURE__ */ (0, J.jsx)("span", {
				id: l,
				children: i(n)
			}), /* @__PURE__ */ (0, J.jsxs)("span", {
				className: "v",
				children: [/* @__PURE__ */ (0, J.jsx)("b", { children: a }), /* @__PURE__ */ (0, J.jsx)("small", { children: "dp" })]
			})]
		}), /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "sl-track",
			onPointerDown: (n) => {
				n.button !== 0 || s || (n.preventDefault(), c.current.focus({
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
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "fill",
					style: { width: u }
				}),
				r.map((e) => /* @__PURE__ */ (0, J.jsxs)("span", {
					className: e <= a ? "tick on" : "tick",
					"data-v": e,
					style: { left: Se(e) },
					children: [/* @__PURE__ */ (0, J.jsx)("i", {}), /* @__PURE__ */ (0, J.jsx)("em", { children: e })]
				}, e)),
				/* @__PURE__ */ (0, J.jsx)("span", {
					className: "thumb",
					role: "slider",
					tabIndex: s ? -1 : 0,
					"aria-labelledby": l,
					"aria-valuemin": ve,
					"aria-valuemax": _e,
					"aria-valuenow": a,
					"aria-valuetext": `${a}dp`,
					"aria-disabled": s,
					style: { left: u },
					ref: c,
					onKeyDown: (n) => {
						let r = Oc[n.key]?.(a, Ce(n.nativeEvent));
						r === void 0 || s || (n.preventDefault(), n.stopPropagation(), e.step(t, r));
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
function Ac({ dock: e, host: t }) {
	let { element: n, place: r } = a(t), i = $(e, "sliders"), o = $(e, "locked");
	return (0, H.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("off", o));
	}, [
		n,
		i,
		o
	]), r(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)(kc, {
		dock: e,
		axis: "w",
		label: "size.w",
		ticks: [600, 840]
	}), /* @__PURE__ */ (0, J.jsx)(kc, {
		dock: e,
		axis: "h",
		label: "size.h",
		ticks: [480, 900]
	})] }), dc);
}
// src/components/InsetOverlay.tsx
function jc(e, t, n) {
	if (!e || !t || n?.kind !== "device") return null;
	let r = n.widthDp, i = n.heightDp, a = Object.fromEntries(ci.map((e) => [e, Math.max(0, ...si.map((n) => t.values[n][e]))]));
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
function Mc(e, t) {
	let { on: n } = (0, H.useSyncExternalStore)(mr.subscribe, mr.get);
	return jc(n, e, t);
}
function Nc(e, t, n, r) {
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
function Pc({ deviceInsets: e, size: t, host: n }) {
	let { element: r, place: i } = a(n), o = Mc(e, t);
	if ((0, H.useLayoutEffect)(() => {
		r && (r.hidden = !o);
	}, [r, o]), !o) return i(null, rc);
	let { w: s, h: c, safe: l } = o;
	return i(/* @__PURE__ */ (0, J.jsxs)("svg", {
		viewBox: `0 0 ${s} ${c}`,
		preserveAspectRatio: "none",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, J.jsx)("rect", {
			className: "io-safe",
			"data-kind": "safeDrawing",
			x: l.x,
			y: l.y,
			width: l.w,
			height: l.h
		}), si.map((e) => /* @__PURE__ */ (0, J.jsx)("g", {
			className: "io-band",
			"data-kind": e,
			children: ci.filter((t) => o.insets.values[e][t] > 0).map((t) => {
				let { fill: n, line: r } = Nc(t, o.insets.values[e][t], s, c);
				return /* @__PURE__ */ (0, J.jsxs)("g", {
					"data-edge": t,
					children: [/* @__PURE__ */ (0, J.jsx)("rect", {
						className: "io-fill",
						x: n.x,
						y: n.y,
						width: n.w,
						height: n.h
					}), /* @__PURE__ */ (0, J.jsx)("line", {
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
	}), rc);
}
var Fc = (e) => String(Math.round(e * 100) / 100);
function Ic({ w: e, h: t, insets: n, widest: r }) {
	return ci.flatMap((i) => {
		let a = i === "top" || i === "bottom" ? t : e, o = si.filter((e) => e !== "displayCutout").reduce((e, t) => n.values[t][i] > n.values[e][i] ? t : e);
		return [[o, li(o, i)], ["displayCutout", li("displayCutout", i)]].flatMap(([e, t]) => {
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
var Lc = (e) => `${e * 100}%`;
function Rc({ deviceInsets: e, size: t, host: n }) {
	let { phrase: r } = o(), { element: i, place: s } = a(n), c = Mc(e, t);
	if ((0, H.useLayoutEffect)(() => {
		i && (i.hidden = !c);
	}, [i, c]), !c) return s(null, ic);
	let { w: l, h: u, safe: d } = c;
	return s(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [Ic(c).map((e) => {
		let t = e.side === "right" || e.side === "left" ? {
			top: Lc(e.from),
			height: Lc(e.to - e.from)
		} : {
			left: Lc(e.from),
			width: Lc(e.to - e.from)
		};
		return /* @__PURE__ */ (0, J.jsxs)("div", {
			className: "im-dim",
			"data-kind": e.kind,
			"data-edge": e.edge,
			"data-side": e.side,
			"data-bold": e.bold,
			style: t,
			children: [
				/* @__PURE__ */ (0, J.jsx)("i", { className: "im-ext im-from" }),
				/* @__PURE__ */ (0, J.jsx)("i", { className: "im-ext im-to" }),
				/* @__PURE__ */ (0, J.jsxs)("span", {
					className: "im-badge",
					children: [/* @__PURE__ */ (0, J.jsx)("em", {
						className: "im-label",
						children: r(`insetOverlay.kind.${e.kind}`)
					}), /* @__PURE__ */ (0, J.jsx)("span", {
						className: "im-val",
						children: Fc(e.value)
					})]
				})
			]
		}, `${e.kind} ${e.edge}`);
	}), /* @__PURE__ */ (0, J.jsxs)("div", {
		className: "im-safe",
		"data-kind": "safeDrawing",
		style: {
			left: Lc((d.x + d.w / 2) / l),
			top: Lc((d.y + d.h / 2) / u)
		},
		children: [/* @__PURE__ */ (0, J.jsx)("b", { children: r("insetOverlay.safeArea") }), /* @__PURE__ */ (0, J.jsxs)("span", { children: [
			Fc(d.w),
			" × ",
			Fc(d.h)
		] })]
	})] }), ic);
}
var zc = /* @__PURE__ */ (0, J.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "4.5",
		y: "2.5",
		width: "11",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, J.jsx)("rect", {
		x: "7",
		y: "5.5",
		width: "6",
		height: "9",
		strokeDasharray: "1.6 1.6"
	})]
});
function Bc() {
	let { phrase: e } = o(), { on: t } = (0, H.useSyncExternalStore)(mr.subscribe, mr.get), { on: n } = (0, H.useSyncExternalStore)(fr.subscribe, fr.get), r = e("insetOverlay.now", { value: e(t ? "systemUi.on" : "systemUi.off") });
	return /* @__PURE__ */ (0, J.jsx)("button", {
		type: "button",
		id: "insetBtn",
		className: "tb-btn",
		"aria-pressed": t,
		"aria-label": r,
		"data-tip": r,
		disabled: n,
		onClick: () => mr.set({ on: !t }),
		children: zc
	});
}
// src/components/Workspace.tsx
var Vc = {
	exit() {},
	zoomIn() {},
	zoomOut() {},
	zoomFit() {},
	zoomMenuPick() {},
	toggleZoomMenu() {},
	pickSystemUi() {}
};
function Hc({ host: e }) {
	let { phrase: t } = o(), { element: n, place: r } = a(e), { on: i, failed: s } = (0, H.useSyncExternalStore)(fr.subscribe, fr.get);
	return (0, H.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("failed", s));
	}, [
		n,
		i,
		s
	]), r(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsxs)("svg", {
		className: "workspace-spinner",
		viewBox: "0 0 14 14",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, J.jsx)("circle", {
			className: "track",
			cx: "7",
			cy: "7",
			r: "5"
		}), /* @__PURE__ */ (0, J.jsx)("circle", {
			className: "arc",
			cx: "7",
			cy: "7",
			r: "5"
		})]
	}), /* @__PURE__ */ (0, J.jsx)("span", {
		id: "workspaceLoadingText",
		children: t(s ? "workspace.loading.failed" : "workspace.loading")
	})] }), nc);
}
var Uc = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M4 8h8" })
}), Wc = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M4 8h8M8 4v8" })
}), Gc = (e) => (0, H.useSyncExternalStore)(dr.subscribe, () => dr.get()[e]);
function Kc({ real: e, menu: t, disabled: n, actions: r }) {
	let { phrase: i } = o(), a = Gc("pct");
	return /* @__PURE__ */ (0, J.jsxs)("button", {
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
var qc = (0, H.memo)(function({ host: e, actions: t = Vc }) {
	let { phrase: n } = o(), { element: r, place: i } = a(e), s = Gc("real"), c = Gc("atFit"), l = Gc("menu"), u = Gc("disabled");
	return (0, H.useLayoutEffect)(() => {
		r?.classList.toggle("at-fit", c);
	}, [r, c]), i(/* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)("button", {
			type: "button",
			id: "zoomOutBtn",
			"aria-label": n("zoom.out"),
			"data-tip": n("zoom.out.tip"),
			disabled: u,
			onClick: t.zoomOut,
			children: Uc
		}),
		/* @__PURE__ */ (0, J.jsx)(Kc, {
			real: s,
			menu: l,
			disabled: u,
			actions: t
		}),
		/* @__PURE__ */ (0, J.jsx)("button", {
			type: "button",
			id: "zoomInBtn",
			"aria-label": n("zoom.in"),
			"data-tip": n("zoom.in.tip"),
			disabled: u,
			onClick: t.zoomIn,
			children: Wc
		}),
		/* @__PURE__ */ (0, J.jsx)("button", {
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
		/* @__PURE__ */ (0, J.jsxs)("div", {
			className: l ? "zoom-menu on" : "zoom-menu",
			id: "zoomMenu",
			role: "menu",
			children: [
				/* @__PURE__ */ (0, J.jsxs)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "fit",
					disabled: u,
					onClick: () => t.zoomMenuPick("fit"),
					children: [/* @__PURE__ */ (0, J.jsx)("span", { children: n("zoom.fit") }), /* @__PURE__ */ (0, J.jsx)("kbd", { children: "0" })]
				}),
				/* @__PURE__ */ (0, J.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "1",
					hidden: !s,
					disabled: u,
					onClick: () => t.zoomMenuPick("1"),
					children: n("zoom.real")
				}),
				/* @__PURE__ */ (0, J.jsx)("button", {
					type: "button",
					role: "menuitem",
					"data-z": "2",
					disabled: u,
					onClick: () => t.zoomMenuPick("2"),
					children: "200%"
				})
			]
		})
	] }), oc);
}), Jc = /* @__PURE__ */ (0, J.jsxs)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: [/* @__PURE__ */ (0, J.jsx)("rect", {
		x: "5.5",
		y: "2.5",
		width: "9",
		height: "15",
		rx: "1.8"
	}), /* @__PURE__ */ (0, J.jsx)("path", { d: "M5.5 5.5h9M8.5 15h3" })]
});
function Yc({ systemUi: e, deviceInsets: t = null, host: n, actions: r = Vc }) {
	let { phrase: i } = o(), { element: s, place: c } = a(n), { on: l } = (0, H.useSyncExternalStore)(fr.subscribe, fr.get), u = !e && !t;
	(0, H.useLayoutEffect)(() => {
		s && (s.hidden = u);
	}, [s, u]);
	let d = !!e?.shown, f = i(t ? "insetOverlay.label" : "systemUi.label");
	if ((0, H.useLayoutEffect)(() => {
		s?.setAttribute("aria-label", f);
	}, [s, f]), t) return c(/* @__PURE__ */ (0, J.jsx)(Bc, {}), ac);
	let p = d ? e?.bars?.insets : null, m = [
		i("systemUi.now", { value: i(d ? "systemUi.on" : "systemUi.off") }),
		p && i("systemUi.tip.device", {
			status: p.statusDp,
			nav: p.navDp,
			source: `${p.source} (${p.kind})`
		}),
		i("systemUi.tip")
	].filter(Boolean).join("\n");
	return c(/* @__PURE__ */ (0, J.jsx)("button", {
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
		children: Jc
	}), ac);
}
var Xc = 12, Zc = 48;
function Qc(e, t) {
	let n = e.querySelector("#backName"), r = t.querySelector("#wsName"), i = t.querySelector("#wsFn"), a = e.parentElement, o = document.getElementById("barR");
	if (!n || !r || !i || !a || !o || (n.style.maxWidth = "", n.style.display = "", t.hidden || !(t.offsetParent instanceof HTMLElement))) return;
	if (getComputedStyle(t).position !== "absolute") {
		t.style.removeProperty("--ws-left"), t.style.removeProperty("--ws-max");
		return;
	}
	let s = t.offsetParent.clientWidth, c = o.offsetLeft - Xc, l = getComputedStyle(t), u = parseFloat(l.paddingLeft) + parseFloat(l.paddingRight), d = Math.min(Math.max(r.scrollWidth, i.hidden ? 0 : i.scrollWidth) + 1 + u, s * .34), f = Math.min(s / 2 - d / 2, c - d), p = () => {
		let e = 0;
		for (let t of a.children) t instanceof HTMLElement && t.offsetParent && (e = Math.max(e, a.offsetLeft + t.offsetLeft + t.offsetWidth));
		return e + Xc;
	}, m = p();
	if (m > f && !e.hidden) {
		let e = n.offsetWidth - (m - f);
		e < Zc ? n.style.display = "none" : n.style.maxWidth = `${e}px`, m = p();
	}
	let h = Math.max(f, m), g = Math.max(0, Math.min(d, c - h));
	t.style.setProperty("--ws-left", `${h + g / 2}px`), t.style.setProperty("--ws-max", `${g}px`);
}
var $c = /* @__PURE__ */ (0, J.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.8",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, J.jsx)("path", { d: "M10 3.5 5.5 8l4.5 4.5" })
});
function el({ state: e, hosts: t, actions: n = Vc }) {
	let { phrase: r } = o(), i = a(t?.back), s = a(t?.title), c = e?.screen === "focus" ? e.focus : null, l = c ? (e.tabs || []).find((e) => e.active) : void 0, u = c ? Me(e?.board, e?.board?.focus) : null;
	(0, H.useLayoutEffect)(() => {
		document.body.classList.toggle("ws", !!c), i.element && (i.element.hidden = !c), s.element && (s.element.hidden = !c, s.element.dataset.tip = c ? u ? u.title : l ? l.title : c.previewId : ""), i.element && s.element && Qc(i.element, s.element);
	}), (0, H.useLayoutEffect)(() => () => document.body.classList.remove("ws"), []), (0, H.useLayoutEffect)(() => {
		let e = i.element, t = s.element, n = e?.parentElement?.parentElement, r = document.getElementById("barR");
		if (!e || !t) return;
		let a = new ResizeObserver(() => Qc(e, t));
		for (let e of [n, r]) e && a.observe(e);
		return () => a.disconnect();
	}, [i.element, s.element]);
	let d = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [$c, /* @__PURE__ */ (0, J.jsx)("span", {
		id: "backName",
		children: l ? l.name : r("nav.board")
	})] }), f = /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("span", {
		className: "ws-name",
		id: "wsName",
		children: c ? c.name || c.fn || c.previewId : ""
	}), /* @__PURE__ */ (0, J.jsx)("span", {
		className: "ws-fn",
		id: "wsFn",
		hidden: !c?.name,
		children: c?.name ? c.fn : ""
	})] });
	return (0, H.useLayoutEffect)(() => {
		let e = i.element;
		if (!e) return;
		let t = () => n.exit();
		return e.addEventListener("click", t), () => e.removeEventListener("click", t);
	}, [i.element, n]), /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [i.place(d, (e, t) => /* @__PURE__ */ (0, J.jsx)("button", {
		className: "back",
		id: "back",
		type: "button",
		ref: e,
		children: t
	})), s.place(f, (e, t) => /* @__PURE__ */ (0, J.jsx)("div", {
		className: "ws-title",
		id: "wsTitle",
		ref: e,
		children: t
	}))] });
}
function tl({ screen: e, systemUi: t = null, deviceInsets: n = null, size: r = null, hosts: i, actions: a = Vc, dock: s }) {
	let { phrase: c } = o(), [l, u] = (0, H.useState)(null), d = i?.view ?? l;
	return (0, H.useLayoutEffect)(() => {
		d && e !== null && (d.hidden = e !== "focus");
	}, [e, d]), i ? /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		s && /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
			/* @__PURE__ */ (0, J.jsx)(Ec, {
				dock: s,
				host: i.menu
			}),
			/* @__PURE__ */ (0, J.jsx)(Dc, {
				dock: s,
				host: i.posture
			}),
			/* @__PURE__ */ (0, J.jsx)(Ac, {
				dock: s,
				host: i.sliders
			})
		] }),
		/* @__PURE__ */ (0, J.jsx)(Hc, { host: i.loading }),
		/* @__PURE__ */ (0, J.jsx)(Pc, {
			deviceInsets: n,
			size: r,
			host: i.inset
		}),
		/* @__PURE__ */ (0, J.jsx)(Rc, {
			deviceInsets: n,
			size: r,
			host: i.insetMarks
		}),
		/* @__PURE__ */ (0, J.jsx)(Yc, {
			systemUi: t,
			deviceInsets: n,
			host: i.systemUi,
			actions: a
		}),
		/* @__PURE__ */ (0, J.jsx)(qc, {
			host: i.zoom,
			actions: a
		})
	] }) : /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [/* @__PURE__ */ (0, J.jsx)("section", {
		id: "focusView",
		ref: u,
		children: /* @__PURE__ */ (0, J.jsx)(cc, {
			loading: /* @__PURE__ */ (0, J.jsx)(Hc, {}),
			inset: /* @__PURE__ */ (0, J.jsx)(Pc, {
				deviceInsets: n,
				size: r
			}),
			marks: /* @__PURE__ */ (0, J.jsx)(Rc, {
				deviceInsets: n,
				size: r
			})
		})
	}), /* @__PURE__ */ (0, J.jsx)("div", {
		className: "panel",
		id: "panel",
		role: "toolbar",
		"aria-label": c("panel.label"),
		children: /* @__PURE__ */ (0, J.jsx)(fc, {
			...s && {
				menu: /* @__PURE__ */ (0, J.jsx)(Ec, { dock: s }),
				posture: /* @__PURE__ */ (0, J.jsx)(Dc, { dock: s }),
				sliders: /* @__PURE__ */ (0, J.jsx)(Ac, { dock: s })
			},
			systemUi: /* @__PURE__ */ (0, J.jsx)(Yc, {
				systemUi: t,
				deviceInsets: n,
				actions: a
			}),
			zoom: /* @__PURE__ */ (0, J.jsx)(qc, { actions: a })
		})
	})] });
}
// src/ViewerRoot.tsx
function nl() {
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
function rl({ state: e, draw: t = 0, statusState: n = e, connection: r = null, app: i = null, shortcuts: a = [], hosts: o, board: s, workspace: c, dock: l, point: u, afterCommit: d }) {
	(0, H.useLayoutEffect)(() => {
		e && d(e);
	}, [t]);
	let f = Ze(e, r), { files: p, ready: m } = Le(), h = f ? "gallery" : e?.screen ?? null;
	return o ? /* @__PURE__ */ (0, J.jsxs)(J.Fragment, { children: [
		/* @__PURE__ */ (0, J.jsx)(gn, {
			header: e?.header ?? null,
			tabs: e?.tabs ?? [],
			app: i,
			host: o.app,
			brand: o.brand
		}),
		/* @__PURE__ */ (0, J.jsx)(fs, {
			state: n,
			connection: r,
			host: o.status,
			bar: o.bar
		}),
		/* @__PURE__ */ (0, J.jsx)(jn, { host: o.helpButton }),
		/* @__PURE__ */ (0, J.jsx)(un, {
			tabs: e?.tabs ?? null,
			screen: e?.screen ?? null,
			gallery: f,
			hosts: o.rail
		}),
		/* @__PURE__ */ (0, J.jsx)(Po, {
			on: f,
			count: m ? p?.length ?? null : null,
			host: o.railAll
		}),
		/* @__PURE__ */ (0, J.jsx)(ds, {
			rows: e?.stale ?? null,
			host: o.stale
		}),
		/* @__PURE__ */ (0, J.jsx)(da, {
			pending: !!e?.buildPending,
			host: o.buildNotice
		}),
		/* @__PURE__ */ (0, J.jsx)(jo, {
			shown: f,
			state: e,
			draw: t,
			host: o.gallery
		}),
		/* @__PURE__ */ (0, J.jsx)(us, {
			board: e?.board ?? null,
			screen: h,
			hosts: o.board,
			actions: s
		}),
		/* @__PURE__ */ (0, J.jsx)(Ht, {
			state: e,
			draw: t,
			connection: r,
			hosts: o.quickOpen
		}),
		/* @__PURE__ */ (0, J.jsx)(Zs, {
			screen: h,
			vacant: e?.vacant ?? null,
			host: o.vacant
		}),
		/* @__PURE__ */ (0, J.jsx)(tl, {
			screen: e?.screen ?? null,
			systemUi: e?.focus?.systemUi ?? null,
			deviceInsets: e?.focus?.deviceInsets ?? null,
			size: e?.focus?.size ?? null,
			hosts: o.workspace,
			actions: c,
			dock: l
		}),
		/* @__PURE__ */ (0, J.jsx)(el, {
			state: e,
			hosts: o.workspaceHeader,
			actions: c
		}),
		/* @__PURE__ */ (0, J.jsx)(Ys, { actions: u }),
		/* @__PURE__ */ (0, J.jsx)(Xs, {
			choice: e?.choice ?? null,
			repo: e?.header?.repo,
			host: o.chooser,
			actions: u
		}),
		/* @__PURE__ */ (0, J.jsx)(Fo, { host: o.capsule }),
		/* @__PURE__ */ (0, J.jsx)(An, {
			table: a,
			host: o.help
		}),
		/* @__PURE__ */ (0, J.jsx)(bs, {})
	] }) : null;
}
function il({ afterCommit: e, messages: t, hosts: n, shortcuts: r, board: i, workspace: a, dock: o, point: s }) {
	let l = document.createElement("div");
	l.hidden = !0, document.body.append(l);
	let u = (0, ua.createRoot)(l), d = null, f = null, p = null, m = null, h = 0, g = () => u.render(/* @__PURE__ */ (0, J.jsx)(c.Provider, {
		value: t,
		children: /* @__PURE__ */ (0, J.jsx)(rl, {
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
	return (0, dn.flushSync)(g), j("/app.json").then((e) => e.json()).then((e) => {
		m = e, g();
	}).catch(() => {
		m = {}, g();
	}), {
		apply(e, t = !1) {
			d = e, t && f || (f = e), h++, (0, dn.flushSync)(g);
		},
		connection(e) {
			p = e, (0, dn.flushSync)(g);
		},
		dispose() {
			u.unmount(), l.remove();
		}
	};
}
// src/main.tsx
var al = Cn(), ol = Di(Ei()), sl = (e) => {
	Hi(e), al?.update(e);
}, cl = () => {
	let { cursor: e } = u();
	e != null && Mi(e);
}, ll = {
	exit: Ni,
	zoomIn: ol.zoomIn,
	zoomOut: ol.zoomOut,
	zoomFit: ol.zoomFit,
	zoomMenuPick: ol.zoomMenuPick,
	toggleZoomMenu: ol.toggleZoomMenu,
	pickSystemUi: Pi
}, ul = {
	choose: $r,
	cancel: ei,
	follow: ai,
	pick: Jr,
	peek: Yr,
	jump: Xr,
	close: Z
};
Qr();
var dl = {
	screen: () => B.st ? Ve() ? "gallery" : B.st.screen : "offline",
	tabCount: on,
	moveCursor: h,
	openCursor: cl,
	exitFocus: Ni,
	openGallery: Ue,
	stepTab: rn,
	jumpTab: an,
	openQuickOpen: jt,
	helpOpen: On,
	toggleHelp: kn,
	zoomIn: ll.zoomIn,
	zoomOut: ll.zoomOut,
	zoomFit: ll.zoomFit
}, fl = oa(E, dl);
la(fl, dl, {
	chooserOpen: () => !!document.getElementById("chooser")?.classList.contains("on"),
	cancelChoice: ei,
	closeZoomMenu: ol.closeZoomMenu,
	closeDeviceMenu: ol.closeDeviceMenu,
	closeDirPop: hn,
	closeRailDrawer: tn,
	closeCard: Zr,
	closeSheet: Ge,
	sheetOpen: Je,
	openSheetFile: () => {
		document.querySelector(".gsheet[data-ready] .gsheet-go")?.click();
	}
});
var pl = il({
	afterCommit: sl,
	messages: {
		phrase: E,
		daemonText: T
	},
	hosts: nl(),
	shortcuts: fl,
	board: {
		open: Mi,
		point: oi
	},
	workspace: ll,
	dock: ol.dock,
	point: ul
});
aa({
	workspace: ol,
	render: pl.apply,
	onConnection: pl.connection,
	onPreviewFiles: () => {
		Nt(), Ye(), Vr();
	},
	onGalleryShots: Xe,
	onStreamOpen: Ye,
	prepared: al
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
