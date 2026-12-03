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
function Je(e) {
	Re({ sheet: {
		path: e,
		closing: !1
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
		p && a && document.fonts?.ready.then(() => on(p, a, !0));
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
// src/workspace/input.ts
var jn = Promise.resolve();
async function Mn(e, t, n) {
	let r = await M("/viewer/touch", {
		x: t,
		y: n,
		type: e
	});
	r.ok || P(D("input.touch.failed", { status: r.status }));
}
function Nn(e, t, n) {
	jn = jn.then(() => Mn(e, t, n)).catch(() => {});
}
var J = null, Pn = () => !!J;
function Fn(e, t) {
	Rn(), J = [e, t], Nn("press", e, t);
}
function In(e, t) {
	J && Math.abs(e - J[0]) + Math.abs(t - J[1]) > 6 && (J = [e, t], Hn(e, t));
}
function Ln(e, t) {
	J && (J = null, Nn("release", e, t));
}
function Rn() {
	J && Ln(...J);
}
function zn() {
	J = null, Bn = null;
}
var Bn = null, Vn = !1;
function Hn(e, t) {
	Bn = [e, t], Vn || (Vn = !0, jn = jn.then(() => {
		Vn = !1;
		let e = Bn;
		return Bn = null, e ? Mn("drag", e[0], e[1]) : null;
	}).catch(() => {}));
}
var Un = null;
function Wn(e, t, n, r) {
	Un ? (Un.dx += n, Un.dy += r, Un.x = e, Un.y = t) : (Un = {
		x: e,
		y: t,
		dx: n,
		dy: r
	}, jn = jn.then(() => {
		let e = Un;
		return Un = null, M("/viewer/wheel", {
			x: Math.round(e.x),
			y: Math.round(e.y),
			dx: e.dx,
			dy: e.dy
		});
	}).catch(() => {}));
}
// src/workspace/card.ts
var Gn = (e) => ({
	id: String(e.id),
	name: e.name || `${e.fileName}:${e.lineNumber}`
});
function Kn(e, t) {
	let n = new Map(e.map((e) => [e.id, e])), r = (e) => {
		for (let t = e.ups.length - 1; t >= 0; t--) if (n.has(e.ups[t])) return e.ups[t];
		return null;
	}, i = r(t), a = e.filter((e) => r(e) === i).sort((e, t) => e.id - t.id);
	return {
		ups: t.ups.filter((e) => n.has(e)).map((e) => Gn(n.get(e))),
		here: Gn(t),
		before: a.filter((e) => e.id < t.id).map(Gn),
		after: a.filter((e) => e.id > t.id).map(Gn),
		downs: e.filter((e) => r(e) === t.id).sort((e, t) => e.id - t.id).map(Gn)
	};
}
function qn(e, t) {
	let [n, r, i, a] = e.bounds, o = t ?? 1;
	return {
		width: (i - n) * o,
		height: (a - r) * o,
		unit: t ? "dp" : "px",
		padded: !!e.mods?.some((e) => e.name === "padding")
	};
}
function Jn(e) {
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
function Yn(e, t) {
	if (e.origin === "compose" || e.origin === "library") return e.origin;
	if (e.origin !== "project" || !t || !e.name) return null;
	let n = t.modules.get(e.name);
	return n ? { module: n } : null;
}
function Xn(e, t, n) {
	return !t || !e ? [] : (t.callers.get(e) || []).filter((e) => e.file !== n.file || e.fn !== n.fn);
}
// src/workspace/view.ts
var Zn = ye({
	pct: 100,
	real: !1,
	atFit: !0,
	menu: !1,
	disabled: !1
}), Qn = ye({
	on: !1,
	failed: !1
}), $n = ye({
	host: null,
	shot: null,
	card: null
}), er = ye({ on: !1 }), tr = (e, t) => e.every((e, n) => e === t[n]);
function nr(e) {
	if (e.modifiers) return e.modifiers;
	for (let t of e.children || []) if (tr(t.bounds, e.bounds)) {
		let e = nr(t);
		if (e) return e;
	}
	return null;
}
function rr(e) {
	let t = L.projectFiles.size ? (e) => L.projectFiles.has(e.fileName) : () => !0, n = [], r = (e, i, a, o) => {
		for (let s of e) {
			let { children: e, modifiers: c, ...l } = s, [u, d, f, p] = s.bounds, m = i.concat(s.name ? [s.name] : []), h = s.name && t(s) ? a.concat([s.name]) : a, g = o;
			if (f > u && p > d && s.lineNumber > 0) {
				let e = n.length;
				n.push({
					...l,
					id: e,
					ups: o,
					mods: nr(s),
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
var ir = (e, t) => e.area - t.area || t.chain.length - e.chain.length;
function ar(e) {
	return L.projectFiles.size ? e.filter((e) => L.projectFiles.has(e.fileName)) : e;
}
function or(e, t, n) {
	return e.find((e) => {
		let [r, i, a, o] = e.bounds;
		return t >= r && t < a && n >= i && n < o;
	});
}
var sr = (e) => +(e.dataset.fullW ?? 0) || e.naturalWidth, cr = (e) => +(e.dataset.fullH ?? 0) || e.naturalHeight;
function lr(e, t, n) {
	let r = sr(n), i = cr(n);
	return !r || !i ? 0 : Math.min(e / r, t / i);
}
function ur(e) {
	let t = e.getBoundingClientRect();
	return lr(t.width, t.height, e) || 1;
}
function dr(e, t) {
	let n = t.getBoundingClientRect(), r = ur(t) || 1;
	return [Math.round((e.clientX - n.left) / r), Math.round((e.clientY - n.top) / r)];
}
function fr(e, t, n) {
	let [r, i, a, o] = t.bounds;
	e.style.left = r * n + "px", e.style.top = i * n + "px", e.style.width = (a - r) * n + "px", e.style.height = (o - i) * n + "px";
}
function pr(e, t, n) {
	e.hidden = !1, fr(e, t, n);
}
function mr(e, t, n) {
	t ? (fr(e, t, n), e.classList.add("on")) : e.classList.remove("on");
}
function hr(e, t) {
	t.classList.remove("over"), t.classList.contains("peek") || mr(e, null, 1);
}
var gr = /* @__PURE__ */ new WeakMap();
function _r(e, t, n) {
	let r = gr.get(e);
	r && r.list === t && r.s === n || (gr.set(e, {
		list: t,
		s: n
	}), L.projectFiles.size ? e.replaceChildren(...t.map((e) => {
		let t = document.createElement("div");
		return t.className = "ol", fr(t, e, n), t;
	})) : e.replaceChildren());
}
async function vr(e, t, n) {
	let r = ++yr;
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
		if (r !== yr) return;
		i.ref ? xr(i.ref, n, i.file) : i.needChoice || n(E(i.message ?? null) || `${e.fileName}:${e.lineNumber}`);
	} catch (e) {
		if (r === yr) {
			let t = e.message;
			n(D("point.failed", { why: t })), P(D("point.failed", { why: t }));
		}
	}
}
var yr = 0, br = (e) => navigator.clipboard ? navigator.clipboard.writeText(e) : Promise.reject(Error(D("point.noClipboard")));
function xr(e, t, n) {
	let r = ++yr, i = () => {
		r === yr && t(D("point.copied", { ref: e }), e, !0, n);
	}, a = () => {
		br(e).then(i, () => {
			r === yr && t(D("point.copyBlocked", { ref: e }), e, !1, n);
		});
	};
	br(e).then(i, () => {
		r === yr && t(D("point.copyRetry", { ref: e }), e, !1, n, a);
	});
}
var Sr = (e) => {
	e && P(e);
}, Cr = Sr, wr = null, Tr = null, Er = 0;
function Dr() {
	wr = null, Tr = null, Er++;
}
function Or() {
	if (wr) return Promise.resolve(wr);
	let e = Er;
	return Tr ??= A().then((t) => e === Er ? (Tr = null, t.ready ? wr = Jn(t) : null) : null, () => (e === Er && (Tr = null), null));
}
var Y = null, kr = /* @__PURE__ */ new WeakMap();
function Ar(e) {
	let t = kr.get(e);
	return t || kr.set(e, t = () => e.isConnected ? e.getBoundingClientRect() : null), t;
}
var jr = () => Y?.img ?? null;
function Mr(e, t) {
	for (let t of document.querySelectorAll(".box.pick")) t !== e.pick && (t.hidden = !0);
	Y && Y.hover !== e.hover && mr(Y.hover, null, 1), pr(e.pick, t, e.scale()), e.pick.style.animation = "none", e.pick.offsetWidth, e.pick.style.animation = "", Y = {
		...e,
		hit: t,
		shot: Ar(e.img)
	};
	let n = Nr(t);
	Cr = n, vr(t, e.previewId, n);
}
function Nr(e) {
	let t = Y, n = L.projectFiles.size ? Kn(t.list, e) : null, r = {
		msg: null,
		ref: `${e.fileName}:${e.lineNumber}`
	}, i = () => ({
		node: e,
		say: r,
		box: qn(e, t.dpPerPx),
		tree: n,
		modifiers: e.mods,
		previews: Xn(e.name, wr, t.seen),
		origin: Yn(e, wr)
	}), a = () => {
		Y?.hit === e && $n.set({
			host: t.host,
			shot: t.shot,
			card: i()
		});
	};
	return a(), wr || Or().then((e) => {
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
function Pr(e) {
	let t = Y?.list.find((t) => String(t.id) === e.id);
	Y && t && Mr(Y, t);
}
function Fr(e) {
	if (!Y) return;
	let t = e ? Y.list.find((t) => String(t.id) === e.id) ?? null : null;
	mr(Y.hover, t, Y.scale()), t && _r(Y.marks, Y.list, Y.scale()), Y.marks.classList.toggle("peek", !!t);
}
async function Ir(e) {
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
	Y && (mr(Y.hover, null, 1), Y.marks.classList.remove("peek")), Y = null, $n.set({
		host: null,
		shot: null,
		card: null
	}), Cr = Sr, yr++;
}
function Lr() {
	return Y ? (X(), !0) : !1;
}
function Rr() {
	addEventListener("pointerdown", (e) => {
		if (!Y || e.button !== 0) return;
		let t = e.target;
		t?.closest && t.closest("main") && !t.closest(".point-card, .cstage, #stage") && X();
	}, !0);
}
async function zr(e) {
	let t = await M("/viewer/choose", { path: e }).then((e) => e.json()).catch(() => ({}));
	t.ref && xr(t.ref, Cr, t.file);
}
function Br() {
	M("/viewer/cancel");
}
var Vr = 8, Hr = 16;
function Ur(e) {
	let t = document.documentElement, n = t.clientWidth, r = t.clientHeight, i = e.offsetWidth, a = e.offsetHeight, o = document.querySelector(".pc-float:not([data-leaving]) .pc-head"), s = o && o.getClientRects().length && getComputedStyle(o).visibility !== "hidden" ? o.getBoundingClientRect() : null, c, l, u = !1;
	s ? (c = s.left, l = s.bottom + Vr, l + a > r - Hr && s.top - Vr - a >= Hr && (l = s.top - Vr - a, u = !0)) : (c = (n - i) / 2, l = document.getElementById("bar").getBoundingClientRect().bottom + Hr), c = Math.max(Hr, Math.min(c, n - i - Hr)), l = Math.max(Hr, Math.min(l, r - a - Hr));
	let d = Math.round(c) + "px", f = Math.round(l) + "px";
	e.style.left !== d && (e.style.left = d), e.style.top !== f && (e.style.top = f), e.classList.toggle("up", u);
}
var Wr = !1;
function Gr(e) {
	if (Ur(e), Wr) return;
	Wr = !0;
	let t = () => {
		e.classList.contains("on") ? (Ur(e), requestAnimationFrame(t)) : Wr = !1;
	};
	requestAnimationFrame(t);
}
function Kr(e, { stage: t, img: n, box: r, pick: i, marks: a }, o) {
	let s = null, c = !1, l = async () => {
		let t = Ie(L.st?.board, e);
		if (!t || !t.ok || !t.treeUrl) return null;
		let n = T.get(t.treeUrl);
		if (n) return s = n, s;
		try {
			s = ar(rr((await ee(t.treeUrl).then((e) => e.json())).composeViewInfo || []).sort(ir)), T.set(t.treeUrl, s);
		} catch {
			s = null;
		}
		return s;
	};
	t.addEventListener("mouseenter", () => {
		s = null, c = !0, a.classList.add("over"), l().then((e) => {
			e && c && _r(a, e, ur(n));
		});
	}, { signal: o }), t.addEventListener("mouseleave", () => {
		c = !1, hr(r, a);
	}, { signal: o }), n.addEventListener("mousemove", (e) => {
		s && mr(r, or(s, ...dr(e, n)) ?? null, ur(n));
	}, { signal: o }), n.addEventListener("load", () => {
		s = null, Y?.img === n && X();
	}, { signal: o }), o.addEventListener("abort", () => {
		Y?.img === n && X();
	}), n.addEventListener("click", async (o) => {
		x(e);
		let c = s || await l();
		if (!c) return;
		let u = or(c, ...dr(o, n));
		if (!u) {
			Y?.img === n && X();
			return;
		}
		let d = Ie(L.st?.board, e), f = sr(n);
		Mr({
			list: c,
			img: n,
			hover: r,
			pick: i,
			marks: a,
			host: document.getElementById("boardView"),
			scale: () => ur(n),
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
var qr = [
	"statusBars",
	"navigationBars",
	"captionBar",
	"displayCutout",
	"systemOverlays"
], Jr = [
	"top",
	"right",
	"bottom",
	"left"
];
function Yr(e, t) {
	let n = t === "top" || t === "bottom";
	return e === "displayCutout" ? n ? "left" : "top" : n ? "right" : "bottom";
}
var Xr = (e) => !!e && qr.some((t) => Jr.some((n) => Yr(t, n) === "bottom" && e.values[t][n] > 0));
// src/workspace/resize-request.ts
function Zr(e) {
	let { sel: t } = e;
	if (e.kind === "size") return { size: t.startsWith("custom:") ? t.slice(7) : t };
	let [n, r] = t.split(":"), i = e.kind === "device-right" ? "landscape-right" : e.dimensions.w > e.dimensions.h ? "landscape-left" : "portrait";
	return {
		device: n,
		folded: r === "cover",
		orientation: i
	};
}
function Qr(e) {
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
function $r(e, t, n) {
	return e ? 1 / e : t && n ? 1 / (t * n) : null;
}
function ei({ z: e }, t) {
	return {
		pct: Math.round((t ? e / t : e) * 100),
		real: !!t,
		atFit: e === 1
	};
}
function ti(e, t) {
	let n = t || 1;
	return Math.min(Math.max(8, n * 4), Math.max(Math.min(1, n), e));
}
function ni({ z: e, x: t, y: n }, { stage: r, wrap: i }) {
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
function ri(e, t, n) {
	return ni({
		...e,
		z: ti(e.z, t)
	}, n);
}
function ii(e, t, n, r, i, a) {
	let o = ti(t, i), s = r.x - e.x, c = r.y - e.y, l = (n.x - r.x) / e.z, u = (n.y - r.y) / e.z;
	return ni({
		z: o,
		x: n.x - s - l * o,
		y: n.y - c - u * o
	}, a);
}
function ai({ cx: e, w: t, y: n }) {
	return {
		x: e - t / 2,
		y: n
	};
}
function oi(e, t, n) {
	if (!t || e.z === 1) return e;
	let r = ai(t), i = ai(n);
	return {
		z: e.z,
		x: e.x + (1 - e.z) * (r.x - i.x),
		y: e.y + (1 - e.z) * (r.y - i.y)
	};
}
function si(e, t) {
	return `translate(${t ? e.x + (1 - e.z) * t.x : e.x}px, ${t ? e.y + (1 - e.z) * t.y : e.y}px) scale(${e.z})`;
}
function ci({ deltaMode: e, deltaX: t, deltaY: n }, [r, i], a, o, s, c) {
	let l = e === 1 ? 16 : e === 2 ? o : 1, u = s * c || 1;
	return {
		x: Math.max(0, Math.min(a.w, r)),
		y: Math.max(0, Math.min(a.h, i)),
		dx: t * l / u,
		dy: n * l / u
	};
}
// src/workspace/resize.ts
var li = (e) => e ? e.kind === "device" ? `${e.device}:${e.folded ? "cover" : "open"}${e.landscape ? ":rot" : ""}${e.orientation === "landscape-right" ? ":right" : ""}` : e.preset || `custom:${e.widthDp}x${e.heightDp}` : "original";
function ui(e, t, n) {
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
function di({ root: e, geometry: t, shot: n, stage: r, wrap: i, layout: a, dimensions: o, originalSize: s, getZoom: c, preparation: l, firstFrame: u }) {
	let d = null, f = !1, p = null, m = null, h = null, g = null, _ = null, v = 0, y = null, b = !1, x = !1, S = !1, C = null, w = /* @__PURE__ */ new Map(), T = /* @__PURE__ */ new Map(), E = Qr(async (e) => {
		try {
			let t = await M("/viewer/resize", e);
			if (!t.ok) throw Error(`HTTP ${t.status}`);
		} catch (e) {
			throw P(D("resize.failed", { why: e.message })), e;
		}
	}), O = (e) => (T.has(e.src) || T.set(e.src, ui(e, e.naturalWidth, e.naturalHeight)), T.get(e.src)), k = Se(e, {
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
			return E(Zr(r)).then((e) => e !== "failed");
		},
		insetOn: () => er.get().on,
		insetBelow: () => Xr(m?.deviceInsets),
		layout: (t, n) => {
			if (!f) return;
			let i = d;
			d = t, a(t, i), se(), r.classList.toggle("resize-hidden", n || !b && !S), e.classList.toggle("await-live", !b);
		}
	});
	er.subscribe(() => {
		f && k.relayout(!0);
	});
	function A(t, r = !1) {
		S = t, e.classList.toggle("preparing", t), n.setAttribute("aria-busy", String(t && !r)), Qn.set({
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
				edge: ui(e, e.width, e.height)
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
			sel: li(t),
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
		let d = li(a.size), w = !!m && d !== h;
		w && (ee(), x = !0, b = !1, r.classList.add("resize-hidden"));
		let T = m;
		m = a, h = d;
		let E = !w && !!T && Xr(T.deviceInsets) !== Xr(a.deviceInsets);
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
				f && t === v && m?.postures?.some((t) => t.imageUrl === e.imageUrl) && k.image(li(e.size), j(n, e.size));
			}).catch(() => {});
		}
		if (y && k.update(ie(a), !T), E && er.get().on && k.relayout(!0), c) return b = !1, _ = g = null, n.onload = null, n.removeAttribute("src"), A(!0, !0), r.classList.remove("resize-hidden"), !0;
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
		d && (t.style.transform = si(c(), ai(d)));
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
function fi() {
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
function pi({ focusView: e, wrap: t, stage: n, shot: r, box: i, pickBox: a, marks: o, scene: s, insetMarks: c, geometry: l, panel: u, header: d }) {
	let f = [], p = [], m = !1;
	function h() {
		m && (p = ar(f));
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
			f = rr(t.composeViewInfo || []).sort(ir), p = ar(f), oe(L.projectFiles.size ? "" : D("focus.noIndex", { n: f.length })), m = !0, mr(i, null, 1), a.hidden = !0, jr() === r && X();
		} catch (e) {
			ae(D("focus.tree.failed", { why: e.message }), "error");
		}
	}
	function j(e) {
		let t = !!(e && e.interactive);
		if (t || zn(), u.hidden = !e, e || Ve(), n.classList.toggle("live", t), Oe = e && e.pxPerDp || null, e && e.previewId === De || (U.disable(), De = e ? e.previewId : null, _ = v = 0, delete r.dataset.fullW, delete r.dataset.fullH, r.style.width = "", Me(1, 0, 0, !1)), !e) {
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
			let e = _i(n);
			n.style.removeProperty("--z"), l(), s() ? _e(() => {
				t(), F(!0, 0);
				let n = a(), r = n && _i(n);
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
	let Ce = (e) => dr(e, r), we = () => !!(L.st && L.st.focus && L.st.focus.interactive), Te = () => {
		jr() === r && X();
	}, Ee = (e) => !we() || e.altKey;
	n.addEventListener("mousemove", (e) => {
		let t = m && Ee(e);
		o.classList.toggle("over", t), t && _r(o, p, ke()), mr(i, t ? or(p, ...Ce(e)) ?? null : null, ke());
	}), n.addEventListener("mouseleave", () => hr(i, o)), n.addEventListener("mousedown", (e) => {
		e.button !== 0 || U.moving() || (z || !we() && R.z > 1 && !e.altKey ? Ge(e) : we() && !e.altKey && (e.preventDefault(), Te(), Fn(...Ce(e))));
	}), window.addEventListener("mousemove", (e) => {
		Pn() && In(...Ce(e));
	}), window.addEventListener("mouseup", (e) => {
		Pn() && Ln(...Ce(e));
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
		let n = or(p, ...Ce(t));
		if (!n) {
			jr() === r && X();
			return;
		}
		let s = L.st, c = s.focus, l = s.board;
		Mr({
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
		return lr(r.offsetWidth, r.offsetHeight, r) || 1;
	}
	function Ae() {
		let e = U.pxPerDp();
		return $r(e, !e && Oe && (_ || r.naturalWidth) ? ke() : null, Oe);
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
		U.preparing() || Ne(ri({
			z: e,
			x: t,
			y: n
		}, Ae(), je()), r);
	}
	function Ne(e, r) {
		R = e, n.classList.toggle("zoom-anim", !!r), n.style.transform = U.zoom(r) || R.z === 1 ? "" : si(R), t.style.setProperty("--z", String(R.z)), n.classList.toggle("zoomed", R.z > 1), Pe(), T();
	}
	function Pe() {
		Zn.set(ei(R, Ae()));
	}
	function Fe(e, t, r, i) {
		if (U.preparing()) return;
		let { left: a, top: o } = n.getBoundingClientRect();
		Ne(ii(R, e, {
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
		if (!Zn.get().menu) return !1;
		Zn.set({ menu: !1 });
		let e = document.getElementById("zoomMenu"), t = document.activeElement;
		return e && t && e.contains(t) && (Be ? document.getElementById("zoomPct")?.focus({ preventScroll: !0 }) : t.blur()), !0;
	}
	function He(e) {
		let t = !Zn.get().menu;
		t && (Be = e), Zn.set({ menu: t });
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
		let n = ke(), { x: i, y: a, dx: o, dy: s } = ci(e, Ce(e), {
			w: _ || r.naturalWidth,
			h: v || r.naturalHeight
		}, e.deltaMode === 2 ? t.clientHeight : 0, n, R.z);
		Wn(i, a, o, s);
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
		z = !1, n.classList.remove("grab"), Rn();
	});
	let U = di({
		root: s,
		geometry: l,
		shot: r,
		stage: n,
		wrap: t,
		getZoom: () => R,
		preparation(e, t) {
			t && pe(), Zn.set({ disabled: e }), e && Ve();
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
			R = oi(R, t, e);
			let { x: r, y: i } = ai(e);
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
var mi = (e) => e && e.naturalWidth ? e.naturalWidth / e.naturalHeight : 0, hi = /* @__PURE__ */ new Map();
function gi(e) {
	let t = e?.dataset.still;
	if (!t) return null;
	if (!hi.has(t)) {
		let e = new Image();
		e.src = t, hi.set(t, e), hi.size > 8 && hi.delete(hi.keys().next().value);
	}
	return hi.get(t);
}
function _i(e) {
	if (!e) return null;
	let t = e.querySelector("img"), n = getComputedStyle(e), r = t && t.getAttribute("src") || "";
	return {
		el: e,
		rect: e.getBoundingClientRect(),
		radius: me(n),
		shadow: n.boxShadow,
		url: t ? r.startsWith("/stream") ? t.dataset.still || "" : t.currentSrc || r : "",
		ratio: mi(t) || mi(gi(t))
	};
}
function vi(e) {
	M("/viewer/focus", { index: e }).catch((e) => ae(D("focus.enter.failed", { why: e.message }), "error"));
}
function yi() {
	L.st && L.st.focus && M("/viewer/exit");
}
function bi(e) {
	M("/viewer/systemUi", { systemUi: e }).catch((e) => P(D("request.failed", { why: e.message })));
}
// src/session.ts
var xi = () => document.getElementById("boardView"), Si, Ci = null, wi = /* @__PURE__ */ new Map(), Ti = null, Ei = {
	wasBoard: !1,
	arrive: !1,
	file: null
};
function Di(e) {
	let t = !xi().hidden, n = e.board ? e.board.file : null;
	t && Ti && (e.screen !== "board" || n !== Ti) && wi.set(Ti, scrollY), Ei = {
		wasBoard: t,
		arrive: e.screen === "board" && (!t || n !== Ti),
		file: n
	}, Ti = n;
}
function Oi(e) {
	let { wasBoard: t, arrive: n, file: r } = Ei;
	Si.render(e.screen === "focus" ? e.focus : null), Si.syncHistory(e), ie(E(e.error)), Si.fitStage(), n ? scrollTo(0, wi.get(r) || 0) : t && e.screen !== "board" && scrollTo(0, 0), u();
}
var ki = (e) => {}, Ai = !1;
function ji(e) {
	if (L.st && e.version <= L.st.version) return;
	let t = L.st;
	if (Ci = On(t?.focus, e.focus) ?? Ci, L.st = e, Dn(t, e) && er.set({ on: !1 }), ve()) {
		Ai = !0;
		return;
	}
	let { transition: n, clearPick: r } = Tn(t, e);
	r && X();
	let i = () => {
		Ai && (Ai = !1, ki(L.st));
	}, a = () => L.st;
	if (n.kind === "tab") {
		let e = document.documentElement;
		e.style.setProperty("--tab-dir", String(n.direction)), e.classList.add("vt-tab"), _e(() => ki(a()), i), setTimeout(() => e.classList.remove("vt-tab"), 500);
	} else if (n.kind === "morph-in") {
		let t = e.board ? _i(m(p(e.board.focus))) : null;
		_e(() => {
			ki(a()), Si.morphIn(t);
		}, i, { workspace: !0 });
	} else if (n.kind === "morph-out") {
		let e = null;
		Si.morphOut(() => ki(a()), i, () => m(e = a().screen === "board" ? v(a().board.focus) : null), () => b(e), () => a().screen === "board");
	} else n.kind === "crossfade" ? _e(() => ki(a()), i, { workspace: !0 }) : ki(e);
}
var Mi = 0, Ni = () => {
	let e = ++Mi;
	j().then((t) => {
		e === Mi && (L.projectFiles = new Map(Object.entries(t.files || {})), h(), Si.renarrow());
	}).catch(() => {});
}, Pi = !1, Fi = () => {}, Ii = null, Li = () => {
	Ii?.fail(D("prep.lost")), ae(D("status.lost"), "error"), Fi("lost"), L.st = null;
}, Ri = 6e4, zi = !1, Bi = 0, Vi = 0, Hi = null;
function Ui() {
	zi = !0, Fi("restarting"), clearTimeout(Bi), Bi = window.setTimeout(Li, Ri);
}
function Wi(e) {
	let t = An(e, Hi, zi);
	t !== "ignore" && (t === "reattach-wait" || t === "reattach-reload" ? (Vi ||= (clearTimeout(Bi), window.setTimeout(() => location.reload(), Ri)), t === "reattach-reload" && location.reload()) : t === "reload" ? location.reload() : (Hi = e.boot, ji(e)));
}
function Gi({ workspace: e, render: t, onConnection: n, onPreviewFiles: r, onGalleryShots: i, onStreamOpen: a, prepared: o = null }) {
	Si = e, ki = (e) => {
		Di(e);
		let n = kn(e, Ci);
		n || (Ci = null), t(e, n);
	}, Fi = n, Ii = o, O({
		open: () => {
			Pi && !zi ? location.reload() : (Pi || Ni(), a());
		},
		state: Wi,
		ui: (e) => {
			e.kind === "flash" ? P(E(e.text ?? null)) : e.kind === "previewFiles" ? r() : e.kind === "galleryShots" ? i() : e.kind === "projectFiles" ? Ni() : e.kind === "restart" && !Ii && Ui();
		},
		error: () => {
			Pi = !0, zi || Li();
		}
	});
}
// src/shortcuts.ts
function Ki(e, t) {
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
					run: (e) => (Ji(e) === "+" ? t.zoomIn : t.zoomOut)()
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
					run: (e) => t.jumpTab(Number(Ji(e)))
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
function qi(e) {
	return e instanceof HTMLElement && (e.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName));
}
function Ji(e) {
	return e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") ? "⇧" + e.key : /^Digit[1-9]$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.code === "KeyI" ? "i" : e.code === "Slash" && e.shiftKey ? "?" : e.code === "Equal" ? "+" : e.code === "Minus" ? "-" : e.code === "Digit0" ? "0" : e.key;
}
function Yi(e, t, n) {
	let r = (r) => {
		if ((r.metaKey || r.ctrlKey) && !r.altKey && !r.shiftKey && r.code === "KeyK" && t.screen() !== "offline") {
			r.preventDefault(), !n.sheetOpen() && !t.helpOpen() && t.openQuickOpen(document.activeElement);
			return;
		}
		if (r.metaKey || r.ctrlKey || r.altKey || qi(r.target)) return;
		let i = Ji(r), a = i === "Enter" && r.target instanceof Element && r.target.closest("button, [role=button]");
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
var Xi = n(), Zi = r();
function Qi({ pending: e, host: t }) {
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
var $i = { status: "idle" };
function ea(e) {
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
function ta(e, t = 1) {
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
			r.delete(n), o++, c(n, { status: "loading" }), e(i).then((e) => c(n, ea(e)), () => c(n, ea(null))).finally(() => {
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
			!r.get(e)?.urgent && r.delete(e) && c(e, $i);
		},
		lost(e, t, r) {
			a.has(e) || n.get(e)?.status !== "done" || (a.add(e), c(e, $i), u(e, t, r));
		},
		pause(e) {
			s = e, e || l();
		},
		get: (e) => n.get(e) ?? $i,
		subscribe(e) {
			return i.add(e), () => {
				i.delete(e);
			};
		}
	};
}
// src/gallery/cards.ts
var na = (e) => e.rel.slice(e.rel.lastIndexOf("/") + 1).replace(/\.kts?$/, ""), ra = (e) => e.rel.match(/(?:^|\/)src\/[^/]+\/(?:java|kotlin)\/(.+)\/[^/]+$/)?.[1].split("/") ?? [];
function ia(e) {
	let t = e.map(ra).filter((e) => e.length);
	return t.length ? t.reduce((e, t) => {
		let n = 0;
		for (; n < e.length && n < t.length && e[n] === t[n];) n++;
		return e.slice(0, n);
	}) : [];
}
function aa(e, t) {
	let n = ra(e);
	return n.length ? n.slice(t.length).join(".") || n.join(".") : e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
}
var oa = (e) => [...e].sort((e, t) => t.mtime - e.mtime || e.rel.localeCompare(t.rel)), sa = (e) => `${e.mtime} ${e.path}`, ca = (e) => e.shots ? ea(e.shots) : null, la = (e, t) => t?.at != null && e.mtime > t.at;
// src/components/Veil.tsx
function ua({ shown: e = !0, ready: t, className: n }) {
	let [r, i] = (0, z.useState)(!1);
	return e && !t && !r && i(!0), !e && r && i(!1), r ? /* @__PURE__ */ (0, W.jsx)("span", {
		className: n ? `gveil ${n}` : "gveil",
		"data-phase": t ? "clear" : "wait",
		"aria-hidden": "true",
		onAnimationEnd: (e) => {
			t && e.animationName === "gveil-out" && i(!1);
		}
	}) : null;
}
// src/components/GallerySheet.tsx
var da = 1.5, fa = 420, pa = 640, ma = 16, ha = 10 / 16, ga = 40, _a = 1.2;
function va(e, t) {
	return (e.startsWith(t) ? e.slice(t.length) : e).replace(/^Preview/, "").replace(/Preview$/, "").replace(/^_+|_+$/g, "");
}
function ya(e, t) {
	let n = na(t);
	return e.status === "done" ? e.front.map((e) => ({
		shot: e.image,
		label: e.variant ?? va(e.name, n)
	})) : [];
}
var ba = () => /* @__PURE__ */ (0, W.jsx)("svg", {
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
}), xa = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M2 4.5V12.5h12V5.5H8L6.5 4H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	})
}), Sa = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M5 2.5h7.5V12M3.5 4.5h7v9.5h-7z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	})
}), Ca = (e) => e.bottom > 0 && e.top < innerHeight && e.right > 0 && e.left < innerWidth && e.width > 0, Z = (e) => e?.getBoundingClientRect() ?? null, wa = (e, t) => [{
	transformOrigin: "top left",
	transform: `translate(${e.left - t.left}px, ${e.top - t.top}px) scale(${e.width / t.width}, ${e.height / t.height})`
}, {
	transformOrigin: "top left",
	transform: "none"
}], Ta = (e, t) => [{ transform: `translate(${e}px, ${t}px)` }, { transform: "none" }];
function Ea(e, t) {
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
function Da(e, t) {
	let n = (e) => t.querySelector(e), r = Z(e.querySelector(".gcard-hit")), i = Z(e.querySelector(".gcard-cover")), a = Z(n(".gsheet-shell")), o = Z(n(".gsheet-mediabg")), s = [{
		el: n(".gsheet-shell"),
		kf: wa(r, a)
	}, {
		el: n(".gsheet-mediabg"),
		kf: wa(i, o)
	}];
	t.querySelectorAll(".gsheet-failed, .gsheet-veil").forEach((e) => s.push({
		el: e,
		kf: wa(i, Z(e))
	}));
	let c = Z(e.querySelector(".gcard-shot"));
	c && t.querySelectorAll(".gsheet-shot").forEach((e) => s.push({
		el: e,
		kf: Ea(c, Z(e))
	}));
	let l = (t, r) => {
		let i = Z(e.querySelector(r)), a = Z(n(t));
		return i && a ? [i.left - a.left, i.top - a.top] : [0, 0];
	}, u = (r, i) => {
		let a = n(r), o = e.querySelector(i);
		if (!o) return;
		let c = Z(o), l = Z(a), u = o.cloneNode(!0);
		u.classList.add("gsheet-ghost"), Object.assign(u.style, {
			position: "fixed",
			left: `${c.left}px`,
			top: `${c.top}px`,
			width: `${c.width}px`,
			height: `${c.height}px`,
			margin: "0",
			pointerEvents: "none"
		}), t.parentElement.appendChild(u);
		let d = Math.max(0, l.width - c.width), f = Math.max(0, l.height - c.height);
		s.push({
			el: a,
			kf: [{
				transform: `translate(${c.left - l.left}px, ${c.top - l.top}px)`,
				clipPath: `inset(0 ${d}px ${f}px 0)`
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
			el: u,
			kf: [{ transform: "none" }, { transform: `translate(${l.left - c.left}px, ${l.top - c.top}px)` }],
			op: [
				1,
				0,
				0,
				.5
			]
		});
	};
	ka(t), u(".gsheet-file", ".gcard-file"), t.querySelectorAll(".gsheet-cap").forEach((e) => s.push({
		el: e,
		kf: [{}, {}],
		fade: !0
	}));
	let d = t.querySelector(".gcard-count"), f = e.querySelector(".gcard-count");
	d && s.push(f ? {
		el: d,
		kf: Ta(Z(f).left - Z(d).left, Z(f).top - Z(d).top)
	} : {
		el: d,
		kf: [{}, {}],
		fade: !0
	}), u(".gsheet-pkgrow", ".gcard-pkgrow");
	let p = t.querySelector(".gsheet-mod");
	if (p) {
		let [e, t] = l(".gsheet-mod", ".gcard-mod");
		s.push({
			el: p,
			kf: Ta(e, t)
		});
	}
	return s.push({
		el: n(".gsheet-go"),
		kf: Ta(r.right - a.right, r.bottom - a.bottom),
		fade: !0
	}), s;
}
var Oa = (e) => e.getAnimations({ subtree: !0 }).filter((e) => !(e instanceof CSSAnimation || e instanceof CSSTransition)), ka = (e) => e.parentElement?.querySelectorAll(".gsheet-ghost").forEach((e) => e.remove()), Aa = (e) => e.slice().reverse().map((e, t, n) => ({
	...e,
	offset: e.offset == null ? n.length === 1 ? 1 : t / (n.length - 1) : 1 - e.offset
}));
function ja(e) {
	if (e.key !== "Tab") return;
	let t = [...e.currentTarget.querySelectorAll("button")], n = t[(t.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + t.length) % t.length];
	n && (e.preventDefault(), n.focus());
}
var Ma = (e) => document.querySelector(`#galleryView .gcard-slot[data-path="${CSS.escape(e)}"] .gcard`);
function Na({ file: e, text: t, view: n, closing: r, onClose: i, onClosed: a, onOpen: o }) {
	let { phrase: c } = s(), l = (0, z.useRef)(null), u = (0, z.useRef)(null), [d, f] = (0, z.useState)(null), p = ya(n, e), m = p.length && p.every((e) => e.shot.w > e.shot.h * _a) ? "col" : "row", [h, g] = (0, z.useState)(n.status === "done"), _ = n.status === "error" || n.status === "done" && h, v = n.status === "done" ? n.sheets : 0;
	return (0, z.useLayoutEffect)(() => {
		let t = document.documentElement, n = document.body, r = [
			t.style.overflow,
			n.style.overflow,
			t.style.scrollbarGutter
		];
		t.style.scrollbarGutter = "stable", t.style.overflow = n.style.overflow = "hidden", l.current.open || l.current.showModal();
		let i = Ma(e.path)?.getBoundingClientRect(), a = u.current, o = Math.min(pa, Math.max(fa, (i?.width ?? fa) * da), innerWidth - 32), s = `${Math.round(o * ha - ga)}px`;
		a.style.width = `${o}px`, a.style.setProperty("--stage-h", s);
		let c = a.offsetHeight, d = i ? i.left + i.width / 2 : innerWidth / 2, p = i ? i.top + i.height / 2 : innerHeight / 2;
		return f({
			width: o,
			left: Math.min(Math.max(ma, d - o / 2), innerWidth - o - ma),
			top: Math.max(ma, Math.min(p - c / 2, innerHeight - c - ma)),
			"--stage-h": s
		}), () => {
			t.style.overflow = r[0], n.style.overflow = r[1], t.style.scrollbarGutter = r[2];
			let i = Ma(e.path);
			i && (i.style.visibility = ""), u.current && ka(u.current);
		};
	}, []), (0, z.useLayoutEffect)(() => {
		if (!d) return;
		let t = Ma(e.path), n = u.current, r = I("--duration-long3"), i = pe("--easing-spring"), a = I("--duration-medium2");
		if (n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 0 }, { opacity: 1 }], { duration: a }), n.querySelector(".gsheet-go")?.focus({ preventScroll: !0 }), !t || he.matches || !Ca(t.getBoundingClientRect())) {
			n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: a });
			return;
		}
		let o = [];
		for (let e of Da(t, n)) o.push(e.el.animate(e.kf, {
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
			ka(n), Oa(n).forEach((e) => {
				e.effect?.getKeyframes().some((e) => "opacity" in e) && e.cancel();
			});
		}).catch(() => void 0);
	}, [d]), (0, z.useLayoutEffect)(() => {
		if (!r) return;
		let t = Ma(e.path), n = u.current, i = !0, o = () => {
			i && (n.parentElement.style.visibility = "hidden", l.current?.open && l.current.close(), t && (t.style.visibility = "", t.querySelector(".gcard-hit")?.focus({ preventScroll: !0 })), a());
		}, s = I("--duration-long1"), c = pe("--easing-standard"), d = I("--duration-short2");
		Oa(n.parentElement).forEach((e) => e.cancel()), n.contains(document.activeElement) && document.activeElement.blur(), ka(n), n.classList.add("closing");
		let f = [n.parentElement.querySelector(".gsheet-scrim").animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: s,
			easing: c,
			fill: "forwards"
		})];
		if (t && !he.matches && Ca(t.getBoundingClientRect())) for (let e of Da(t, n)) f.push(e.el.animate(Aa(e.kf), {
			duration: s,
			easing: c,
			fill: "forwards"
		})), e.fade && f.push(e.el.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: d,
			fill: "forwards"
		})), e.op && f.push(e.el.animate([{ opacity: e.op[1] }, { opacity: e.op[0] }], {
			delay: s * (1 - e.op[3]),
			duration: s * (e.op[3] - e.op[2]),
			fill: "both"
		}));
		else f.push(n.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: I("--duration-short4"),
			easing: c,
			fill: "forwards"
		}));
		return Promise.all(f.map((e) => e.finished)).then(o).catch(() => void 0), () => {
			i = !1;
		};
	}, [r]), (0, Xi.createPortal)(/* @__PURE__ */ (0, W.jsxs)("dialog", {
		ref: l,
		className: "gsheet-layer",
		"aria-label": t.name,
		onCancel: (e) => {
			e.preventDefault(), i();
		},
		children: [/* @__PURE__ */ (0, W.jsx)("div", {
			className: "gsheet-scrim",
			onClick: i
		}), /* @__PURE__ */ (0, W.jsxs)("section", {
			ref: u,
			className: "gsheet",
			"data-cap": p.some((e) => e.label) || void 0,
			style: d ?? { visibility: "hidden" },
			onKeyDown: ja,
			children: [
				/* @__PURE__ */ (0, W.jsx)("span", { className: "gsheet-shell" }),
				/* @__PURE__ */ (0, W.jsx)("span", { className: "gsheet-mediabg" }),
				n.status === "error" && /* @__PURE__ */ (0, W.jsx)("span", {
					className: "gsheet-failed",
					children: c("gallery.failed")
				}),
				/* @__PURE__ */ (0, W.jsx)(ua, {
					className: "gsheet-veil",
					ready: _
				}),
				/* @__PURE__ */ (0, W.jsxs)("div", {
					className: "gsheet-stage",
					"data-flow": m,
					style: { "--k": p.length },
					children: [p.map((t, n) => {
						let r = la(e, t.shot);
						return /* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-fig",
							"data-stale": r || void 0,
							style: { zIndex: p.length - n },
							children: [/* @__PURE__ */ (0, W.jsxs)("span", {
								className: "gsheet-shot",
								children: [r && /* @__PURE__ */ (0, W.jsx)("span", {
									className: "gsheet-old",
									"data-tip": c("gallery.stale.why"),
									children: c("gallery.stale")
								}), /* @__PURE__ */ (0, W.jsx)("img", {
									src: t.shot.url,
									width: t.shot.w,
									height: t.shot.h,
									alt: "",
									onLoad: n ? void 0 : () => g(!0),
									onError: n ? void 0 : () => g(!0)
								})]
							}), t.label && /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gsheet-cap",
								children: t.label
							})]
						}, n);
					}), v > 1 && /* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-count",
						"aria-label": c("board.count", { n: v }),
						children: [/* @__PURE__ */ (0, W.jsx)(Sa, {}), v]
					})]
				}),
				/* @__PURE__ */ (0, W.jsxs)("div", {
					className: "gsheet-body",
					children: [
						/* @__PURE__ */ (0, W.jsx)("span", {
							className: "gsheet-file",
							children: t.name
						}),
						/* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-pkgrow",
							children: [/* @__PURE__ */ (0, W.jsx)(xa, {}), /* @__PURE__ */ (0, W.jsx)("span", {
								className: "gsheet-pkg",
								children: t.pkg
							})]
						}),
						/* @__PURE__ */ (0, W.jsxs)("span", {
							className: "gsheet-foot",
							children: [/* @__PURE__ */ (0, W.jsx)("span", {
								className: "gsheet-meta",
								children: t.mod && /* @__PURE__ */ (0, W.jsx)("span", {
									className: "gsheet-mod",
									children: t.mod
								})
							}), /* @__PURE__ */ (0, W.jsxs)("button", {
								className: "gsheet-go",
								type: "button",
								onClick: o,
								children: [/* @__PURE__ */ (0, W.jsx)("span", { children: c("gallery.sheet.open") }), /* @__PURE__ */ (0, W.jsx)(ba, {})]
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, W.jsx)("button", {
					className: "gsheet-close",
					type: "button",
					onClick: i,
					children: c("gallery.sheet.close")
				})
			]
		})]
	}), document.body);
}
// src/components/Gallery.tsx
var Pa = ta(k);
function Fa(e) {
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
var Ia = Fa("0px"), La = Fa("200% 0px"), Ra = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M5 2.5h7.5V12M3.5 4.5h7v9.5h-7z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	})
}), za = () => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", {
		d: "M2 4.5V12.5h12V5.5H8L6.5 4H2z",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: "1.3",
		strokeLinejoin: "round"
	})
});
function Ba({ text: e, className: t }) {
	let n = (0, z.useRef)(null), [r, i] = (0, z.useState)(e);
	return (0, z.useLayoutEffect)(() => {
		let t = n.current, r = () => {
			t.clientWidth && i(Kt(e, t.clientWidth, Gt(t)));
		};
		r();
		let a = new ResizeObserver(r);
		return a.observe(t), () => a.disconnect();
	}, [e]), /* @__PURE__ */ (0, W.jsx)("span", {
		ref: n,
		className: t,
		"data-tip": r === e ? void 0 : e,
		children: r
	});
}
var Va = [], Ha = (0, z.memo)(function({ text: e, view: t, stale: n = !1, near: r = !0, shown: i = !0, onOpen: a, onLost: o }) {
	let c = t.status === "done" ? [t.front[1]?.image ?? null, t.front[2]?.image ?? null] : Va, { phrase: l, daemonText: u } = s(), d = t.status === "done" ? "done" : t.status === "error" ? "failed" : "loading", [f, p] = (0, z.useState)(!1), m = t.status === "error" || t.status === "done" && f, h = t.status !== "done" || t.image.w <= t.image.h, g = t.status === "done" ? t.sheets : 0;
	return /* @__PURE__ */ (0, W.jsx)("article", {
		className: "gcard",
		"data-state": d,
		"data-stale": n || void 0,
		"aria-busy": d === "loading",
		children: /* @__PURE__ */ (0, W.jsxs)("button", {
			className: "gcard-hit",
			type: "button",
			"aria-haspopup": "dialog",
			onClick: a,
			children: [/* @__PURE__ */ (0, W.jsxs)("span", {
				className: "gcard-cover",
				children: [
					t.status === "error" ? /* @__PURE__ */ (0, W.jsx)("span", {
						className: "gcard-failed",
						"data-tip": u(t.failure) || void 0,
						children: l("gallery.failed")
					}) : t.status === "done" && /* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-stack",
						"data-o": h ? "tall" : "wide",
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
					}),
					n && /* @__PURE__ */ (0, W.jsx)("span", {
						className: "gcard-old",
						"data-tip": l("gallery.stale.why"),
						children: l("gallery.stale")
					}),
					g > 1 && /* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-count",
						"aria-label": l("board.count", { n: g }),
						children: [/* @__PURE__ */ (0, W.jsx)(Ra, {}), g]
					}),
					/* @__PURE__ */ (0, W.jsx)(ua, {
						shown: i,
						ready: m
					})
				]
			}), /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "gcard-body",
				children: [
					/* @__PURE__ */ (0, W.jsx)(Ba, {
						className: "gcard-file",
						text: e.name
					}),
					/* @__PURE__ */ (0, W.jsxs)("span", {
						className: "gcard-pkgrow",
						children: [/* @__PURE__ */ (0, W.jsx)(za, {}), /* @__PURE__ */ (0, W.jsx)(Ba, {
							className: "gcard-pkg",
							text: e.pkg
						})]
					}),
					/* @__PURE__ */ (0, W.jsx)("span", {
						className: "gcard-foot",
						children: e.mod && /* @__PURE__ */ (0, W.jsx)("span", {
							className: "gcard-mod",
							children: e.mod
						})
					})
				]
			})]
		})
	});
}), Ua = (0, z.memo)(function({ f: e, order: t, name: n, pkg: r, mod: i, cards: a, onOpen: o }) {
	let s = (0, z.useRef)(null), c = sa(e), l = (0, z.useSyncExternalStore)(a.subscribe, () => a.get(c)), [u, d] = (0, z.useState)(!1), f = (0, z.useMemo)(() => u ? null : ca(e), [u, e]), p = !!f, m = f ?? l, [h, g] = (0, z.useState)(!1), [_, v] = (0, z.useState)(!1);
	(0, z.useEffect)(() => {
		let n = s.current, r = Ia().add(n, (n) => {
			v(n), n ? p || a.want(c, e.path, t) : a.drop(c);
		}), i = La().add(n, g);
		return () => {
			r(), i(), a.drop(c);
		};
	}, [
		c,
		t,
		a,
		p
	]);
	let y = (0, z.useMemo)(() => ({
		name: n,
		pkg: r,
		mod: i
	}), [
		n,
		r,
		i
	]), b = (0, z.useCallback)(() => o(e), [o, e]), x = (0, z.useCallback)(() => p ? d(!0) : a.lost(c, e.path, t), [
		p,
		a,
		c,
		e,
		t
	]), S = m.status === "done" && la(e, m.image);
	return /* @__PURE__ */ (0, W.jsx)("div", {
		ref: s,
		className: "gcard-slot",
		"data-path": e.path,
		children: /* @__PURE__ */ (0, W.jsx)(Ha, {
			text: y,
			view: m,
			stale: S,
			near: h,
			shown: _,
			onOpen: b,
			onLost: x
		})
	});
});
async function Wa(e, { phrase: t, daemonText: n }) {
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
var Ga = (0, z.memo)(function({ files: e, ready: t, cards: n, onOpen: r }) {
	let { phrase: i } = s(), a = (0, z.useMemo)(() => e ? oa(e) : null, [e]), o = (0, z.useMemo)(() => e ? ia(e) : [], [e]);
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "gallery-in",
		children: [/* @__PURE__ */ (0, W.jsxs)("div", {
			className: "gallery-head",
			children: [
				/* @__PURE__ */ (0, W.jsx)("h1", {
					className: "gallery-title",
					children: i("gallery.title")
				}),
				a && /* @__PURE__ */ (0, W.jsx)("span", {
					className: "gallery-n",
					children: a.length
				}),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "gallery-sort",
					children: i("gallery.sort")
				})
			]
		}), !a || !t && !a.length ? /* @__PURE__ */ (0, W.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.loading")
		}) : a.length ? /* @__PURE__ */ (0, W.jsx)("div", {
			className: "gallery-grid",
			children: a.map((e, t) => /* @__PURE__ */ (0, W.jsx)(Ua, {
				f: e,
				order: t,
				cards: n,
				onOpen: r,
				name: na(e),
				pkg: aa(e, o),
				mod: Fe(e.module)
			}, e.path))
		}) : /* @__PURE__ */ (0, W.jsx)("p", {
			className: "gallery-note",
			children: i("quickopen.none")
		})]
	});
});
function Ka({ shown: e, state: t, draw: n, host: r }) {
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
		Pa.pause(!e || !!a.sheet);
	}, [e, a.sheet]), (0, z.useEffect)(() => {
		a.sheet && (!e || a.files && !a.files.some((e) => e.path === a.sheet.path)) && Xe();
	}, [
		e,
		a.files,
		a.sheet
	]);
	let d = (0, z.useRef)(i);
	d.current = i;
	let f = (0, z.useCallback)((e) => Je(e.path), []), p = e && a.sheet ? a.files?.find((e) => e.path === a.sheet.path) ?? null : null;
	return l(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)(Ga, {
		files: a.files,
		ready: a.ready,
		cards: Pa,
		onOpen: f
	}), p && /* @__PURE__ */ (0, W.jsx)(qa, {
		f: p,
		closing: a.sheet.closing,
		onOpen: () => Wa(p, d.current)
	}, p.path)] }), (e, t) => /* @__PURE__ */ (0, W.jsx)("section", {
		id: "galleryView",
		className: "gallery",
		ref: e,
		children: t
	}));
}
function qa({ f: e, closing: t, onOpen: n }) {
	let r = sa(e), i = (0, z.useSyncExternalStore)(Pa.subscribe, () => Pa.get(r)), a = (0, z.useMemo)(() => ca(e), [e]), o = a ?? i;
	(0, z.useEffect)(() => {
		a || Pa.urgent(r, e.path);
	}, [r]);
	let s = (0, z.useMemo)(() => ({
		name: na(e),
		pkg: aa(e, []),
		mod: Fe(e.module)
	}), [e]);
	return /* @__PURE__ */ (0, W.jsx)(Na, {
		file: e,
		text: s,
		view: o,
		closing: t,
		onClose: Ye,
		onClosed: Xe,
		onOpen: n
	});
}
function Ja({ on: e, count: t, host: n }) {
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
var Ya = (0, z.memo)(function({ content: e, host: t }) {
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
}), Xa = {
	cursor: null,
	returned: null
}, Za = (e, t) => e.groups.flatMap((e) => e.cards).find((e) => e.index === t), Qa = 300 / 360, $a = .25, eo = 100, to = 160, no = 360, ro = 640, io = 120;
function ao(e, t, n) {
	let r = (t) => e.reduce((e, n) => e + Math.max(n * t, eo), 0) + n * (e.length - 1);
	if (r(Qa) <= t) return {
		s: Qa,
		w: r(Qa),
		wrap: !1
	};
	if (r($a) > t) return {
		s: Math.min(Qa, ...e.map((e) => e * $a >= eo ? $a : eo / e)),
		w: t,
		wrap: !0
	};
	let i = $a, a = Qa;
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
var oo = /* @__PURE__ */ new Map();
function so(e, t) {
	let n = t.cards.map((t) => {
		let n = e + "|" + t.previewId, r = oo.get(n);
		return t.widthDp && t.heightDp && oo.set(n, [t.widthDp, t.heightDp]), [t.widthDp || r?.[0], t.heightDp || r?.[1]];
	}), r = n.filter(([e, t]) => e && t).sort((e, t) => t[0] - e[0])[0];
	return n.map(([e, n], i) => {
		let a = t.cards[i].failure && r;
		return [e || (a ? r[0] : no), n || (a ? r[1] : ro)];
	});
}
function co(e, t, n) {
	let r = e.clientWidth;
	if (!r) return 0;
	let i = e.querySelectorAll(":scope > .group"), a = i[0]?.querySelector(".board"), o = a && parseFloat(getComputedStyle(a).columnGap) || 24;
	return t.groups.forEach((a, s) => {
		let c = i[s];
		if (!c) return;
		let l = so(t.file, a), { s: u, w: d, wrap: f } = ao(l.map((e) => e[0]), r, o);
		c.style.width = f ? "100%" : Math.max(to, d) + "px", c.querySelector(".board").classList.toggle("spill", f);
		let p = c.querySelector(".sc"), m = u < .8333323333333333, h = a.cards.some((e) => e.dpGuess);
		p.hidden = !m, p.textContent = m ? (h ? "≈" : "") + Math.round(u * 100) + "%" : "", p.dataset.tip = n("zoom.tip.real") + (h ? " · " + n("board.scale.guess") : ""), a.cards.forEach((t, n) => {
			let r = e.querySelector(`.card[data-i="${t.index}"]`);
			if (!r) return;
			let [i, a] = l[n], o = Math.max(i * u, eo);
			r.style.width = o + "px";
			let s = r.querySelector(".cstage img");
			s.style.width = i * u + "px", s.style.aspectRatio = `auto ${i} / ${a}`;
			let c = r.querySelector(".ph"), d = Math.max(io, a * u);
			c.style.width = o + "px", c.style.height = d + "px", c.style.setProperty("--lines", String(Math.max(1, Math.floor((d - 55) / 16.7))));
		});
	}), r;
}
var lo = (e) => /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 12 12",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.1",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: e
}), uo = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
	x: "3.25",
	y: "1.25",
	width: "5.5",
	height: "9.5",
	rx: "1.2"
}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M5.25 9h1.5" })] }), fo = {
	portrait: lo(uo),
	landscape: lo(/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "1.25",
		y: "3",
		width: "9.5",
		height: "6",
		rx: "1.2"
	})),
	device: lo(uo),
	dark: lo(/* @__PURE__ */ (0, W.jsx)("path", { d: "M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" })),
	font: /* @__PURE__ */ (0, W.jsx)("span", {
		className: "aa",
		children: "Aa"
	}),
	locale: lo(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("circle", {
		cx: "6",
		cy: "6",
		r: "4.75"
	}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" })] })),
	api: lo(/* @__PURE__ */ (0, W.jsx)("path", { d: "M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" })),
	systemUi: lo(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
		x: "3.25",
		y: "1.25",
		width: "5.5",
		height: "9.5",
		rx: "1.2"
	}), /* @__PURE__ */ (0, W.jsx)("path", { d: "M3.5 3.25h5" })] }))
}, po = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "currentColor",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" })
});
function mo({ card: e }) {
	let { daemonText: t } = s();
	return /* @__PURE__ */ (0, W.jsx)("span", {
		className: "specs",
		"data-tip": e.args,
		children: e.specs.map((e, n) => {
			let r = t(e.text), [i, a] = e.kind === "size" ? r.split("×").map(Number) : [], o = e.kind === "size" ? i > a ? "landscape" : "portrait" : e.kind;
			return /* @__PURE__ */ (0, W.jsxs)("span", {
				className: "spec",
				children: [fo[o] ?? null, /* @__PURE__ */ (0, W.jsxs)("span", { children: [r, e.kind === "size" && /* @__PURE__ */ (0, W.jsx)("span", {
					className: "unit",
					children: "dp"
				})] })]
			}, n);
		})
	});
}
var ho = (0, z.memo)(function({ card: e, fn: t, cursor: n = !1, returned: r = !1, actions: i }) {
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
					children: [po, /* @__PURE__ */ (0, W.jsx)("span", {
						className: "go-t",
						children: a("card.go")
					})]
				}),
				/* @__PURE__ */ (0, W.jsx)("div", {
					className: "sub",
					children: /* @__PURE__ */ (0, W.jsx)(mo, { card: e })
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
function go({ group: e, marks: t = Xa, actions: n }) {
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
				children: e.cards.map((r) => /* @__PURE__ */ (0, W.jsx)(ho, {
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
function _o({ board: e, screen: t, hosts: n, actions: r }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n?.cards), [l, u] = (0, z.useState)(null), f = n?.view ?? l, p = (0, z.useSyncExternalStore)(C, d), m = (0, z.useRef)({
		board: null,
		live: null
	}), g = (0, z.useMemo)(() => {
		let n = m.current;
		if (t === "focus" && e) return n.live = Za(e, e.focus)?.imageUrl ?? null, n.board;
		let r = e && Za(e, e.focus);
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
		f && (t !== null && (f.hidden = t !== "board"), t !== "focus" && (w(g), g && a && (x.current = co(a, g, i) || x.current)));
	}, [
		g,
		t,
		f,
		a
	]), (0, z.useEffect)(() => {
		if (!a) return;
		let e = () => {
			y.current && (x.current = co(a, y.current, b.current) || x.current);
		}, t = new ResizeObserver(() => {
			let t = a.clientWidth;
			t && t !== x.current && e();
		});
		return t.observe(a), _(e), () => {
			t.disconnect(), _(() => {});
		};
	}, [a]);
	let S = g && /* @__PURE__ */ (0, W.jsx)(z.Fragment, { children: g.groups.map((e, t) => /* @__PURE__ */ (0, W.jsx)(go, {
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
function vo({ rows: e, host: t }) {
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
function yo({ state: e, connection: t = null, host: n, bar: r }) {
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
		/* @__PURE__ */ (0, W.jsxs)("span", {
			className: "st-ic",
			"aria-hidden": "true",
			children: [
				/* @__PURE__ */ (0, W.jsx)("svg", {
					className: "i-ok",
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.8",
					strokeLinecap: "round",
					strokeLinejoin: "round",
					children: /* @__PURE__ */ (0, W.jsx)("path", { d: "m3.5 8.5 3 3 6-7" })
				}),
				/* @__PURE__ */ (0, W.jsx)("svg", {
					className: "i-busy",
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.8",
					strokeLinecap: "round",
					children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M8 2.5a5.5 5.5 0 1 1-5.5 5.5" })
				}),
				/* @__PURE__ */ (0, W.jsxs)("svg", {
					className: "i-bad",
					viewBox: "0 0 16 16",
					children: [
						/* @__PURE__ */ (0, W.jsx)("circle", {
							cx: "8",
							cy: "8",
							r: "6.5",
							fill: "currentColor"
						}),
						/* @__PURE__ */ (0, W.jsx)("path", {
							className: "mark",
							d: "M8 4.8v3.8",
							strokeWidth: "1.7",
							strokeLinecap: "round"
						}),
						/* @__PURE__ */ (0, W.jsx)("circle", {
							className: "mark",
							cx: "8",
							cy: "11.2",
							r: ".95"
						})
					]
				})
			]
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
function bo(e, t, n) {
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
var xo = "[data-tip], [data-tip-card]", So = 6, Co = 8, wo = (e) => e.hasAttribute("data-tip-card") ? "card" : "tip";
function To(e) {
	let t = e instanceof Element ? e.closest(xo) : null;
	return t && (wo(t) === "card" || t.dataset.tip) ? t : null;
}
function Eo(e = document.body) {
	let t = e.ownerDocument, n = t.defaultView, r = t.documentElement;
	if (r.hasAttribute("data-tip-layer")) return () => {};
	r.setAttribute("data-tip-layer", "");
	let i = t.createElement("div");
	i.className = "tip", i.setAttribute("aria-hidden", "true");
	let a = t.createElement("div");
	a.id = "pvTipText", a.hidden = !0, e.append(i, a);
	let o = null, s = null, c = 0, l = null, u = (e) => {
		let t = e.getBoundingClientRect(), n = i.offsetWidth, a = i.offsetHeight, o = t.bottom + So + a <= r.clientHeight - Co || t.top - So - a < Co, s = o ? t.bottom + So : t.top - So - a, c = Math.max(Co, Math.min(t.left + t.width / 2 - n / 2, r.clientWidth - Co - n));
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
	}, m = (e) => parseFloat(n.getComputedStyle(r).getPropertyValue(e)) || 0, h = bo({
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
			let n = To(e.target);
			n && h.hover(n, wo(n));
		}],
		["pointerout", (e) => {
			let n = To(e.target);
			n && v(n, e.relatedTarget) && (wo(n) === "card" && n.contains(t.activeElement) || h.unhover(n));
		}],
		["focusin", (e) => {
			let t = To(e.target);
			if (!t) return;
			if (wo(t) === "card") return h.hover(t, "card");
			g(t);
			let n = l != null && t.contains(l);
			t === e.target && !n && t.matches(":focus-visible") && h.hover(t, "tip");
		}],
		["focusout", (e) => {
			let t = To(e.target);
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
function Do() {
	return (0, z.useEffect)(() => Eo(), []), null;
}
// src/components/PointOverlay.tsx
var Oo = {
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
}), ko = Q(/* @__PURE__ */ (0, W.jsx)("path", { d: "M4 4l8 8M12 4l-8 8" })), Ao = Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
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
] })), jo = {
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
function Mo(e) {
	let t = /#L(\d+)$/.exec(e), n = e.replace(/^@/, "").replace(/#L\d+$/, "");
	return t ? `${n.slice(n.lastIndexOf("/") + 1)}:${t[1]}` : n;
}
function No(e, t) {
	let n = t && e.startsWith(t + "/") ? e.slice(t.length + 1) : e, r = n.lastIndexOf("/") + 1, i = n.indexOf("/src/");
	return (i > 0 && i < r ? n.slice(0, i) + "/…/" : n.slice(0, r)) + n.slice(r);
}
function Po(e, t) {
	let n = (e.uchain || e.chain || []).slice(-6).join(" › ");
	return (t.ref ? [
		t.ref,
		e.name,
		n
	] : [t.msg, n]).filter(Boolean).join("\n");
}
var Fo = [.5, 3.2], Io = 2, Lo = (e) => String(Math.round(e * 10) / 10), Ro = () => typeof matchMedia == "function" && matchMedia("(prefers-reduced-motion: reduce)").matches, zo = (e) => {
	e.button === 0 && e.target.closest("button") && e.preventDefault();
};
function Bo({ row: e, here: t, actions: n, children: r }) {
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
function Vo({ tree: e, actions: t, settled: n }) {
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
			children: c.rows.map((e) => /* @__PURE__ */ (0, W.jsx)(Bo, {
				row: e,
				actions: t
			}, e.id))
		})
	}, `fold-${e.id}`) : void 0, m = (e) => /* @__PURE__ */ (0, W.jsx)(Bo, {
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
		/* @__PURE__ */ (0, W.jsx)(Bo, {
			row: i,
			here: !0,
			actions: t,
			children: h
		}, i.id),
		o.map(m)
	] }), _ = Math.max(0, r.length - Io), v = r.slice(_).reduceRight((e, n) => /* @__PURE__ */ (0, W.jsx)(Bo, {
		row: n,
		actions: t,
		children: /* @__PURE__ */ (0, W.jsx)("ul", {
			className: "pc-group",
			children: e
		})
	}, n.id), g);
	return /* @__PURE__ */ (0, W.jsxs)("ul", {
		className: "pc-tree",
		children: [r.slice(0, _).map((e) => /* @__PURE__ */ (0, W.jsx)(Bo, {
			row: e,
			actions: t
		}, e.id)), v]
	});
}
function Ho({ say: e }) {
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
var Uo = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 24 24",
	fill: "currentColor",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" })
}), Wo = Q(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M8 4.5v9" })] }));
function Go({ origin: e }) {
	let { phrase: t } = s();
	return e ? e === "compose" ? /* @__PURE__ */ (0, W.jsxs)("span", {
		className: "pc-chip compose",
		"data-tip": t("point.card.compose.title"),
		children: [Uo, t("point.card.compose")]
	}) : e === "library" ? /* @__PURE__ */ (0, W.jsxs)("span", {
		className: "pc-chip library",
		"data-tip": t("point.card.library.title"),
		children: [Wo, t("point.card.library")]
	}) : /* @__PURE__ */ (0, W.jsx)("span", {
		className: "pc-chip module",
		"data-tip": t("point.card.module.title", { module: e.module }),
		children: e.module
	}) : null;
}
function Ko({ box: e }) {
	let t = e.width > 0 && e.height > 0 ? e.width / e.height : 1, n = Math.min(Fo[1], Math.max(Fo[0], t));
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
				Lo(e.width),
				/* @__PURE__ */ (0, W.jsx)("i", { children: "×" }),
				Lo(e.height),
				/* @__PURE__ */ (0, W.jsx)("span", {
					className: "pc-unit",
					children: e.unit
				})
			]
		})]
	});
}
function qo(e) {
	return e.sizes?.length ? e.sizes.length === 2 ? "size" : e.sizes[0] : e.color ? "color" : {
		padding: "padding",
		clickable: "click",
		text: "text"
	}[e.name] ?? null;
}
function Jo({ modifiers: e }) {
	let { phrase: t } = s();
	return /* @__PURE__ */ (0, W.jsx)("div", {
		className: "pc-mods",
		children: /* @__PURE__ */ (0, W.jsx)("ol", {
			className: "pc-scroll",
			tabIndex: 0,
			"aria-label": t("point.card.modifiers"),
			children: e.map((e, n) => {
				let r = qo(e);
				return /* @__PURE__ */ (0, W.jsxs)("li", { children: [
					r ? /* @__PURE__ */ (0, W.jsx)("span", {
						className: "pc-kind",
						"data-tip": t(`point.card.kind.${r}`),
						"aria-label": t(`point.card.kind.${r}`),
						children: jo[r]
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
function Yo({ card: e, actions: t = Oo }) {
	let { phrase: n } = s(), { node: r, say: i, box: a, tree: o, modifiers: c, previews: l, origin: u } = e, d = (0, z.useRef)(null), f = (0, z.useRef)(!1), p = (e) => {
		let t = d.current, n = t?.querySelector(".pc-node.here > .pc-row");
		if (!t || !n) return;
		let r = t.scrollTop + n.getBoundingClientRect().top - t.getBoundingClientRect().top - (t.clientHeight - n.offsetHeight) / 2;
		t.scrollTo({
			top: r,
			behavior: e && !Ro() ? "smooth" : "auto"
		});
	}, m = o?.here.id;
	(0, z.useLayoutEffect)(() => {
		p(f.current), f.current = !0;
	}, [m]);
	let [h, g] = (0, z.useState)(!1);
	(0, z.useEffect)(() => g(!1), [m, r.lineNumber]);
	let _ = i.file ? `${i.file.slice(i.file.lastIndexOf("/") + 1)}:${r.lineNumber}` : i.ref ? Mo(i.ref) : "", v = l.length > 1, y = v ? n("point.card.previews", { n: l.length }) : l[0] && n("point.card.jump", { name: l[0].fn }), b = m ?? `${r.name}:${r.lineNumber}`;
	return /* @__PURE__ */ (0, W.jsx)("section", {
		className: "point-card",
		"aria-label": n("point.card.label"),
		onMouseDown: zo,
		children: /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "pc-body",
			children: [
				/* @__PURE__ */ (0, W.jsxs)("header", {
					className: "pc-head",
					children: [
						/* @__PURE__ */ (0, W.jsxs)("div", {
							className: "pc-id pc-swap",
							"data-tip": Po(r, i),
							children: [/* @__PURE__ */ (0, W.jsxs)("span", {
								className: "pc-nameline",
								children: [/* @__PURE__ */ (0, W.jsx)("span", {
									className: "pc-name",
									children: r.name || r.fileName
								}), /* @__PURE__ */ (0, W.jsx)(Go, { origin: u })]
							}), i.ref && /* @__PURE__ */ (0, W.jsxs)("span", {
								className: "pc-refline",
								children: [/* @__PURE__ */ (0, W.jsx)("span", {
									className: "pc-ref",
									children: _
								}), /* @__PURE__ */ (0, W.jsx)(Ho, { say: i })]
							})]
						}, `id-${b}`),
						y && /* @__PURE__ */ (0, W.jsxs)("button", {
							type: "button",
							className: "pc-jump",
							"data-tip": y,
							"aria-label": y,
							"aria-expanded": v ? h : void 0,
							onClick: () => v ? g((e) => !e) : t.jump(l[0]),
							children: [Ao, v && /* @__PURE__ */ (0, W.jsx)("span", { children: l.length })]
						}),
						/* @__PURE__ */ (0, W.jsx)("button", {
							type: "button",
							className: "pc-close",
							"data-tip": n("point.card.close"),
							"aria-label": n("point.card.close"),
							onClick: t.close,
							children: ko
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
							children: [Ao, /* @__PURE__ */ (0, W.jsx)("span", { children: e.fn })]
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
						children: /* @__PURE__ */ (0, W.jsx)(Vo, {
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
						children: [/* @__PURE__ */ (0, W.jsx)(Ko, { box: a }), c && c.length > 0 && /* @__PURE__ */ (0, W.jsx)(Jo, { modifiers: c })]
					}, `detail-${b}`)
				})
			]
		})
	});
}
function Xo({ room: e, shot: t, card: n, space: r }) {
	let i = t.left + t.width + r.gap;
	return {
		left: i + n.width <= e.right - r.edge ? i : Math.max(e.left + r.edge, t.left - r.gap - n.width),
		top: Math.max(r.edge, t.top)
	};
}
var Zo = (e, t) => parseFloat(getComputedStyle(e).getPropertyValue(t)) || 0, Qo = (e) => {
	let t = document.getElementById(e);
	return t && !t.hidden && t.offsetWidth ? t.getBoundingClientRect() : null;
};
function $o({ host: e, shot: t, leaving: n = !1, onLeft: r, children: i }) {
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
			gap: Zo(n, "--space-16"),
			edge: Zo(n, "--space-8")
		}, i = 0, o = "", s = () => {
			let a = t(), c = e.getBoundingClientRect(), l = "hidden";
			if (a && a.width) {
				let t = Qo("rail"), i = Xo({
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
function es({ host: e, shot: t, card: n, actions: r }) {
	let i = (0, z.useRef)(/* @__PURE__ */ new WeakMap()), a = (0, z.useRef)(0), o = (0, z.useRef)(null), [s, c] = (0, z.useState)(!0), l = !!(e && t && n);
	e && t && n && (o.current = {
		host: e,
		shot: t,
		card: n
	}, s && c(!1));
	let u = o.current;
	return !u || s ? null : (i.current.has(u.shot) || i.current.set(u.shot, ++a.current), (0, Xi.createPortal)(/* @__PURE__ */ (0, W.jsx)($o, {
		host: u.host,
		shot: u.shot,
		leaving: !l,
		onLeft: () => c(!0),
		children: /* @__PURE__ */ (0, W.jsx)(Yo, {
			card: u.card,
			actions: r
		})
	}, i.current.get(u.shot)), u.host));
}
function ts({ actions: e }) {
	let { host: t, shot: n, card: r } = (0, z.useSyncExternalStore)($n.subscribe, $n.get);
	return /* @__PURE__ */ (0, W.jsx)(es, {
		host: t,
		shot: n,
		card: r,
		actions: e
	});
}
function ns({ choice: e, repo: t, host: n, actions: r = Oo }) {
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
			children: No(e.startsWith(u.repoRoot + "/") ? e.slice(u.repoRoot.length + 1) : e, t)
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
function rs({ screen: e, vacant: t, host: n }) {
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
function is() {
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
var as = ({ id: e, hidden: t }) => /* @__PURE__ */ (0, W.jsxs)("div", {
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
function os() {
	let e = is();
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
function ss({ marks: e = us() }) {
	return /* @__PURE__ */ (0, W.jsx)("div", {
		className: "resize-scene",
		id: "resizeScene",
		hidden: !0,
		children: /* @__PURE__ */ (0, W.jsxs)("div", {
			className: "resize-geometry",
			id: "resizeGeometry",
			children: [
				/* @__PURE__ */ (0, W.jsx)(as, { id: "ua" }),
				/* @__PURE__ */ (0, W.jsx)(as, {
					id: "ub",
					hidden: !0
				}),
				/* @__PURE__ */ (0, W.jsx)(os, {}),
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
var cs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "workspace-loading",
	id: "workspaceLoading",
	role: "status",
	hidden: !0,
	ref: e,
	children: t
}), ls = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "inset-overlay",
	id: "insetOverlay",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), us = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "inset-marks",
	id: "insetMarks",
	"aria-hidden": "true",
	hidden: !0,
	ref: e,
	children: t
}), ds = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "sys-ui",
	id: "sysUiCtl",
	role: "group",
	"data-t-aria-label": "systemUi.label",
	hidden: !0,
	ref: e,
	children: t
}), fs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "zoom at-fit",
	id: "zoomCtl",
	role: "group",
	"data-t-aria-label": "zoom.label",
	ref: e,
	children: t
});
function ps({ loading: e = cs(), inset: t = ls() }) {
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
function ms({ loading: e, inset: t, marks: n }) {
	return /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "wrap",
		children: [/* @__PURE__ */ (0, W.jsx)(ss, { marks: n }), /* @__PURE__ */ (0, W.jsx)(ps, {
			loading: e,
			inset: t
		})]
	});
}
var hs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "pn-fold",
	id: "pnFold",
	ref: e,
	children: t
}), gs = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "dock-seg",
	id: "devCtl",
	role: "group",
	"data-t-aria-label": "posture.label",
	hidden: !0,
	ref: e,
	children: t
}), _s = (e, t) => /* @__PURE__ */ (0, W.jsx)("div", {
	className: "pn-sl",
	id: "pnSl",
	role: "group",
	"data-t-aria-label": "size.custom.label",
	hidden: !0,
	ref: e,
	children: t
});
function vs({ menu: e = hs(), posture: t = gs(), sliders: n = _s(), systemUi: r = ds(), zoom: i = fs() }) {
	return /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		e,
		t,
		n,
		r,
		i
	] });
}
// src/components/Dock.tsx
var $ = (e, t) => (0, z.useSyncExternalStore)(e.view.subscribe, () => e.view.get()[t]), ys = (e) => /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "tb-ic",
	viewBox: "0 0 20 20",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.5",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: e
}), bs = ys(/* @__PURE__ */ (0, W.jsxs)("g", {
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
})), xs = ys(/* @__PURE__ */ (0, W.jsxs)("g", {
	className: "fold-ic",
	children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" })]
})), Ss = ys(/* @__PURE__ */ (0, W.jsxs)("g", {
	className: "unfold-ic",
	children: [/* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5v13" }), /* @__PURE__ */ (0, W.jsx)("path", { d: "M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" })]
})), Cs = ys(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("rect", {
	x: "3.5",
	y: "4",
	width: "13",
	height: "12",
	rx: "1.5"
}), /* @__PURE__ */ (0, W.jsx)("path", {
	d: "M10 4v12",
	strokeDasharray: "1.6 1.6"
})] })), ws = /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "tb-chev",
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	"aria-hidden": "true",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "m4.5 6.5 3.5 3.5 3.5-3.5" })
}), Ts = ({ dev: e }) => /* @__PURE__ */ (0, W.jsx)("svg", {
	className: "pn-sil",
	viewBox: "0 0 20 20",
	"aria-hidden": "true",
	dangerouslySetInnerHTML: { __html: we(R[e]) }
}), Es = [
	"portrait",
	"landscape-left",
	"landscape-right"
];
function Ds(e, t, n) {
	return [
		"ArrowDown",
		"ArrowUp",
		"Home",
		"End"
	].includes(e.key) ? (e.preventDefault(), e.stopPropagation(), e.key === "Home" ? 0 : e.key === "End" ? t.length - 1 : (n + (e.key === "ArrowUp" ? -1 : 1) + t.length) % t.length) : -1;
}
function Os({ dock: e }) {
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
				l && /* @__PURE__ */ (0, W.jsx)(Ts, { dev: a }),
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
			let r = Ds(e, t, n);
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
function ks({ dock: e, host: t }) {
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
				children: R[l] && /* @__PURE__ */ (0, W.jsx)(Ts, { dev: l })
			}),
			/* @__PURE__ */ (0, W.jsx)("span", {
				className: "nm",
				children: l && Ce(l)
			}),
			ws
		]
	}), /* @__PURE__ */ (0, W.jsx)("div", {
		className: "pn-body",
		id: "pnBody",
		inert: !a,
		ref: f,
		children: /* @__PURE__ */ (0, W.jsx)(Os, { dock: e })
	})] }), hs);
}
function As({ dock: e, host: t }) {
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
		let n = [...g.current.querySelectorAll("[data-orientation]")], r = Ds(t, n, n.indexOf(document.activeElement));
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
				children: [bs, ws]
			}), /* @__PURE__ */ (0, W.jsx)("div", {
				className: l ? "zoom-menu on" : "zoom-menu",
				id: "dcOrientMenu",
				role: "menu",
				"aria-label": n("posture.orientation"),
				inert: !l,
				ref: g,
				onKeyDown: _,
				children: Es.map((t) => /* @__PURE__ */ (0, W.jsx)("button", {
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
			children: [xs, Ss]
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
			children: Cs
		})
	] }), gs);
}
var js = {
	ArrowRight: (e, t) => e + t,
	ArrowUp: (e, t) => e + t,
	ArrowLeft: (e, t) => e - t,
	ArrowDown: (e, t) => e - t,
	Home: () => xe,
	End: () => be
};
function Ms({ dock: e, axis: t, label: n, ticks: r }) {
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
					className: "tick",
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
						let r = js[n.key]?.(a, Ee(n.nativeEvent));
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
function Ns({ dock: e, host: t }) {
	let { element: n, place: r } = o(t), i = $(e, "sliders"), a = $(e, "locked");
	return (0, z.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("off", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)(Ms, {
		dock: e,
		axis: "w",
		label: "size.w",
		ticks: [600, 840]
	}), /* @__PURE__ */ (0, W.jsx)(Ms, {
		dock: e,
		axis: "h",
		label: "size.h",
		ticks: [480, 900]
	})] }), _s);
}
// src/components/InsetOverlay.tsx
function Ps(e, t, n) {
	if (!e || !t || n?.kind !== "device") return null;
	let r = n.widthDp, i = n.heightDp, a = Object.fromEntries(Jr.map((e) => [e, Math.max(0, ...qr.map((n) => t.values[n][e]))]));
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
function Fs(e, t) {
	let { on: n } = (0, z.useSyncExternalStore)(er.subscribe, er.get);
	return Ps(n, e, t);
}
function Is(e, t, n, r) {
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
function Ls({ deviceInsets: e, size: t, host: n }) {
	let { element: r, place: i } = o(n), a = Fs(e, t);
	if ((0, z.useLayoutEffect)(() => {
		r && (r.hidden = !a);
	}, [r, a]), !a) return i(null, ls);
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
		}), qr.map((e) => /* @__PURE__ */ (0, W.jsx)("g", {
			className: "io-band",
			"data-kind": e,
			children: Jr.filter((t) => a.insets.values[e][t] > 0).map((t) => {
				let { fill: n, line: r } = Is(t, a.insets.values[e][t], s, c);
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
	}), ls);
}
var Rs = (e) => String(Math.round(e * 100) / 100);
function zs({ w: e, h: t, insets: n, widest: r }) {
	return Jr.flatMap((i) => {
		let a = i === "top" || i === "bottom" ? t : e, o = qr.filter((e) => e !== "displayCutout").reduce((e, t) => n.values[t][i] > n.values[e][i] ? t : e);
		return [[o, Yr(o, i)], ["displayCutout", Yr("displayCutout", i)]].flatMap(([e, t]) => {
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
var Bs = (e) => `${e * 100}%`;
function Vs({ deviceInsets: e, size: t, host: n }) {
	let { phrase: r } = s(), { element: i, place: a } = o(n), c = Fs(e, t);
	if ((0, z.useLayoutEffect)(() => {
		i && (i.hidden = !c);
	}, [i, c]), !c) return a(null, us);
	let { w: l, h: u, safe: d } = c;
	return a(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [zs(c).map((e) => {
		let t = e.side === "right" || e.side === "left" ? {
			top: Bs(e.from),
			height: Bs(e.to - e.from)
		} : {
			left: Bs(e.from),
			width: Bs(e.to - e.from)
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
						children: Rs(e.value)
					})]
				})
			]
		}, `${e.kind} ${e.edge}`);
	}), /* @__PURE__ */ (0, W.jsxs)("div", {
		className: "im-safe",
		"data-kind": "safeDrawing",
		style: {
			left: Bs((d.x + d.w / 2) / l),
			top: Bs((d.y + d.h / 2) / u)
		},
		children: [/* @__PURE__ */ (0, W.jsx)("b", { children: r("insetOverlay.safeArea") }), /* @__PURE__ */ (0, W.jsxs)("span", { children: [
			Rs(d.w),
			" × ",
			Rs(d.h)
		] })]
	})] }), us);
}
var Hs = /* @__PURE__ */ (0, W.jsxs)("svg", {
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
function Us() {
	let { phrase: e } = s(), { on: t } = (0, z.useSyncExternalStore)(er.subscribe, er.get), { on: n } = (0, z.useSyncExternalStore)(Qn.subscribe, Qn.get), r = e("insetOverlay.now", { value: e(t ? "systemUi.on" : "systemUi.off") });
	return /* @__PURE__ */ (0, W.jsx)("button", {
		type: "button",
		id: "insetBtn",
		className: "tb-btn",
		"aria-pressed": t,
		"aria-label": r,
		"data-tip": r,
		disabled: n,
		onClick: () => er.set({ on: !t }),
		children: Hs
	});
}
// src/components/Workspace.tsx
var Ws = {
	exit() {},
	zoomIn() {},
	zoomOut() {},
	zoomFit() {},
	zoomMenuPick() {},
	toggleZoomMenu() {},
	pickSystemUi() {}
};
function Gs({ host: e }) {
	let { phrase: t } = s(), { element: n, place: r } = o(e), { on: i, failed: a } = (0, z.useSyncExternalStore)(Qn.subscribe, Qn.get);
	return (0, z.useLayoutEffect)(() => {
		n && (n.hidden = !i, n.classList.toggle("failed", a));
	}, [
		n,
		i,
		a
	]), r(/* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("span", {
		className: "workspace-spinner",
		"aria-hidden": "true"
	}), /* @__PURE__ */ (0, W.jsx)("span", {
		id: "workspaceLoadingText",
		children: t(a ? "workspace.loading.failed" : "workspace.loading")
	})] }), cs);
}
var Ks = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M4 8h8" })
}), qs = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.7",
	strokeLinecap: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M4 8h8M8 4v8" })
}), Js = (e) => (0, z.useSyncExternalStore)(Zn.subscribe, () => Zn.get()[e]);
function Ys({ real: e, menu: t, disabled: n, actions: r }) {
	let { phrase: i } = s(), a = Js("pct");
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
var Xs = (0, z.memo)(function({ host: e, actions: t = Ws }) {
	let { phrase: n } = s(), { element: r, place: i } = o(e), a = Js("real"), c = Js("atFit"), l = Js("menu"), u = Js("disabled");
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
			children: Ks
		}),
		/* @__PURE__ */ (0, W.jsx)(Ys, {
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
			children: qs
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
	] }), fs);
}), Zs = /* @__PURE__ */ (0, W.jsxs)("svg", {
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
function Qs({ systemUi: e, deviceInsets: t = null, host: n, actions: r = Ws }) {
	let { phrase: i } = s(), { element: a, place: c } = o(n), { on: l } = (0, z.useSyncExternalStore)(Qn.subscribe, Qn.get), u = !e && !t;
	(0, z.useLayoutEffect)(() => {
		a && (a.hidden = u);
	}, [a, u]);
	let d = !!e?.shown, f = i(t ? "insetOverlay.label" : "systemUi.label");
	if ((0, z.useLayoutEffect)(() => {
		a?.setAttribute("aria-label", f);
	}, [a, f]), t) return c(/* @__PURE__ */ (0, W.jsx)(Us, {}), ds);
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
		children: Zs
	}), ds);
}
var $s = 12, ec = 48;
function tc(e, t) {
	let n = e.querySelector("#backName"), r = t.querySelector("#wsName"), i = t.querySelector("#wsFn"), a = e.parentElement, o = document.getElementById("barR");
	if (!n || !r || !i || !a || !o || (n.style.maxWidth = "", n.style.display = "", t.hidden || !(t.offsetParent instanceof HTMLElement))) return;
	if (getComputedStyle(t).position !== "absolute") {
		t.style.removeProperty("--ws-left"), t.style.removeProperty("--ws-max");
		return;
	}
	let s = t.offsetParent.clientWidth, c = o.offsetLeft - $s, l = Math.min(Math.max(r.scrollWidth, i.hidden ? 0 : i.scrollWidth) + 1, s * .34), u = Math.min(s / 2 - l / 2, c - l), d = () => {
		let e = 0;
		for (let t of a.children) t instanceof HTMLElement && t.offsetParent && (e = Math.max(e, a.offsetLeft + t.offsetLeft + t.offsetWidth));
		return e + $s;
	}, f = d();
	if (f > u && !e.hidden) {
		let e = n.offsetWidth - (f - u);
		e < ec ? n.style.display = "none" : n.style.maxWidth = `${e}px`, f = d();
	}
	let p = Math.max(u, f), m = Math.max(0, Math.min(l, c - p));
	t.style.setProperty("--ws-left", `${p + m / 2}px`), t.style.setProperty("--ws-max", `${m}px`);
}
var nc = /* @__PURE__ */ (0, W.jsx)("svg", {
	viewBox: "0 0 16 16",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: "1.8",
	strokeLinecap: "round",
	strokeLinejoin: "round",
	children: /* @__PURE__ */ (0, W.jsx)("path", { d: "M10 3.5 5.5 8l4.5 4.5" })
});
function rc({ state: e, hosts: t, actions: n = Ws }) {
	let { phrase: r } = s(), i = o(t?.back), a = o(t?.title), c = e?.screen === "focus" ? e.focus : null, l = c ? (e.tabs || []).find((e) => e.active) : void 0, u = c ? Ie(e?.board, e?.board?.focus) : null;
	(0, z.useLayoutEffect)(() => {
		document.body.classList.toggle("ws", !!c), i.element && (i.element.hidden = !c), a.element && (a.element.hidden = !c, a.element.dataset.tip = c ? u ? u.title : l ? l.title : c.previewId : ""), i.element && a.element && tc(i.element, a.element);
	}), (0, z.useLayoutEffect)(() => () => document.body.classList.remove("ws"), []), (0, z.useLayoutEffect)(() => {
		let e = i.element, t = a.element, n = e?.parentElement?.parentElement, r = document.getElementById("barR");
		if (!e || !t) return;
		let o = new ResizeObserver(() => tc(e, t));
		for (let e of [n, r]) e && o.observe(e);
		return () => o.disconnect();
	}, [i.element, a.element]);
	let d = /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [nc, /* @__PURE__ */ (0, W.jsx)("span", {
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
function ic({ screen: e, systemUi: t = null, deviceInsets: n = null, size: r = null, hosts: i, actions: a = Ws, dock: o }) {
	let { phrase: c } = s(), [l, u] = (0, z.useState)(null), d = i?.view ?? l;
	return (0, z.useLayoutEffect)(() => {
		d && e !== null && (d.hidden = e !== "focus");
	}, [e, d]), i ? /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
		o && /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [
			/* @__PURE__ */ (0, W.jsx)(ks, {
				dock: o,
				host: i.menu
			}),
			/* @__PURE__ */ (0, W.jsx)(As, {
				dock: o,
				host: i.posture
			}),
			/* @__PURE__ */ (0, W.jsx)(Ns, {
				dock: o,
				host: i.sliders
			})
		] }),
		/* @__PURE__ */ (0, W.jsx)(Gs, { host: i.loading }),
		/* @__PURE__ */ (0, W.jsx)(Ls, {
			deviceInsets: n,
			size: r,
			host: i.inset
		}),
		/* @__PURE__ */ (0, W.jsx)(Vs, {
			deviceInsets: n,
			size: r,
			host: i.insetMarks
		}),
		/* @__PURE__ */ (0, W.jsx)(Qs, {
			systemUi: t,
			deviceInsets: n,
			host: i.systemUi,
			actions: a
		}),
		/* @__PURE__ */ (0, W.jsx)(Xs, {
			host: i.zoom,
			actions: a
		})
	] }) : /* @__PURE__ */ (0, W.jsxs)(W.Fragment, { children: [/* @__PURE__ */ (0, W.jsx)("section", {
		id: "focusView",
		ref: u,
		children: /* @__PURE__ */ (0, W.jsx)(ms, {
			loading: /* @__PURE__ */ (0, W.jsx)(Gs, {}),
			inset: /* @__PURE__ */ (0, W.jsx)(Ls, {
				deviceInsets: n,
				size: r
			}),
			marks: /* @__PURE__ */ (0, W.jsx)(Vs, {
				deviceInsets: n,
				size: r
			})
		})
	}), /* @__PURE__ */ (0, W.jsx)("div", {
		className: "panel",
		id: "panel",
		role: "toolbar",
		"aria-label": c("panel.label"),
		children: /* @__PURE__ */ (0, W.jsx)(vs, {
			...o && {
				menu: /* @__PURE__ */ (0, W.jsx)(ks, { dock: o }),
				posture: /* @__PURE__ */ (0, W.jsx)(As, { dock: o }),
				sliders: /* @__PURE__ */ (0, W.jsx)(Ns, { dock: o })
			},
			systemUi: /* @__PURE__ */ (0, W.jsx)(Qs, {
				systemUi: t,
				deviceInsets: n,
				actions: a
			}),
			zoom: /* @__PURE__ */ (0, W.jsx)(Xs, { actions: a })
		})
	})] });
}
// src/ViewerRoot.tsx
function ac() {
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
function oc({ state: e, draw: t = 0, statusState: n = e, connection: r = null, app: i = null, shortcuts: a = [], hosts: o, board: s, workspace: c, dock: l, point: u, afterCommit: d }) {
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
		/* @__PURE__ */ (0, W.jsx)(yo, {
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
		/* @__PURE__ */ (0, W.jsx)(Ja, {
			on: f,
			count: m ? p?.length ?? null : null,
			host: o.railAll
		}),
		/* @__PURE__ */ (0, W.jsx)(vo, {
			rows: e?.stale ?? null,
			host: o.stale
		}),
		/* @__PURE__ */ (0, W.jsx)(Qi, {
			pending: !!e?.buildPending,
			host: o.buildNotice
		}),
		/* @__PURE__ */ (0, W.jsx)(Ka, {
			shown: f,
			state: e,
			draw: t,
			host: o.gallery
		}),
		/* @__PURE__ */ (0, W.jsx)(_o, {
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
		/* @__PURE__ */ (0, W.jsx)(rs, {
			screen: h,
			vacant: e?.vacant ?? null,
			host: o.vacant
		}),
		/* @__PURE__ */ (0, W.jsx)(ic, {
			screen: e?.screen ?? null,
			systemUi: e?.focus?.systemUi ?? null,
			deviceInsets: e?.focus?.deviceInsets ?? null,
			size: e?.focus?.size ?? null,
			hosts: o.workspace,
			actions: c,
			dock: l
		}),
		/* @__PURE__ */ (0, W.jsx)(rc, {
			state: e,
			hosts: o.workspaceHeader,
			actions: c
		}),
		/* @__PURE__ */ (0, W.jsx)(ts, { actions: u }),
		/* @__PURE__ */ (0, W.jsx)(ns, {
			choice: e?.choice ?? null,
			repo: e?.header?.repo,
			host: o.chooser,
			actions: u
		}),
		/* @__PURE__ */ (0, W.jsx)(Ya, { host: o.capsule }),
		/* @__PURE__ */ (0, W.jsx)(xn, {
			table: a,
			host: o.help
		}),
		/* @__PURE__ */ (0, W.jsx)(Do, {})
	] }) : null;
}
function sc({ afterCommit: e, messages: t, hosts: n, shortcuts: r, board: i, workspace: a, dock: o, point: s }) {
	let c = document.createElement("div");
	c.hidden = !0, document.body.append(c);
	let u = (0, Zi.createRoot)(c), d = null, f = null, p = null, m = null, h = 0, g = () => u.render(/* @__PURE__ */ (0, W.jsx)(l.Provider, {
		value: t,
		children: /* @__PURE__ */ (0, W.jsx)(oc, {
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
	return (0, Xi.flushSync)(g), ee("/app.json").then((e) => e.json()).then((e) => {
		m = e, g();
	}).catch(() => {
		m = {}, g();
	}), {
		apply(e, t = !1) {
			d = e, t && f || (f = e), h++, (0, Xi.flushSync)(g);
		},
		connection(e) {
			p = e, (0, Xi.flushSync)(g);
		},
		dispose() {
			u.unmount(), c.remove();
		}
	};
}
// src/main.tsx
var cc = mn(), lc = pi(fi()), uc = (e) => {
	Oi(e), cc?.update(e);
}, dc = () => {
	let { cursor: e } = d();
	e != null && vi(e);
}, fc = {
	exit: yi,
	zoomIn: lc.zoomIn,
	zoomOut: lc.zoomOut,
	zoomFit: lc.zoomFit,
	zoomMenuPick: lc.zoomMenuPick,
	toggleZoomMenu: lc.toggleZoomMenu,
	pickSystemUi: bi
}, pc = {
	choose: zr,
	cancel: Br,
	follow: Gr,
	pick: Pr,
	peek: Fr,
	jump: Ir,
	close: X
};
Rr();
var mc = {
	screen: () => L.st ? Ge() ? "gallery" : L.st.screen : "offline",
	tabCount: rn,
	moveCursor: g,
	openCursor: dc,
	exitFocus: yi,
	openGallery: U,
	stepTab: tn,
	jumpTab: nn,
	openQuickOpen: At,
	helpOpen: yn,
	toggleHelp: bn,
	zoomIn: fc.zoomIn,
	zoomOut: fc.zoomOut,
	zoomFit: fc.zoomFit
}, hc = Ki(D, mc);
Yi(hc, mc, {
	chooserOpen: () => !!document.getElementById("chooser")?.classList.contains("on"),
	cancelChoice: Br,
	closeZoomMenu: lc.closeZoomMenu,
	closeDeviceMenu: lc.closeDeviceMenu,
	closeDirPop: fn,
	closeRailDrawer: $t,
	closeCard: Lr,
	closeSheet: Ye,
	sheetOpen: Ze,
	openSheetFile: () => {
		He().sheet?.closing || document.querySelector(".gsheet-go")?.click();
	}
});
var gc = sc({
	afterCommit: uc,
	messages: {
		phrase: D,
		daemonText: E
	},
	hosts: ac(),
	shortcuts: hc,
	board: {
		open: vi,
		point: Kr
	},
	workspace: fc,
	dock: lc.dock,
	point: pc
});
Gi({
	workspace: lc,
	render: gc.apply,
	onConnection: gc.connection,
	onPreviewFiles: () => {
		jt(), Qe(), Dr();
	},
	onGalleryShots: $e,
	onStreamOpen: Qe,
	prepared: cc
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
