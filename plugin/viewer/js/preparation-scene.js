import { i as e, n as t, r as n, t as r } from "./react.js";
import { daemonText as i, phrase as a } from "./strings.js";
import { motionMs as o, motionToken as s } from "./motion.js";
import { createMessages as c } from "./messages.js";
// src/host.tsx
var l = e(), u = n();
function d(e) {
	let [t, n] = (0, l.useState)(null);
	return {
		element: e ?? t,
		place: (t, r) => e ? (0, u.createPortal)(t, e) : r(n, t)
	};
}
function f(e) {
	for (let t of Object.keys(e)) t.startsWith("__react") && Object.defineProperty(e, t, { enumerable: !1 });
}
// src/messages.ts
var p = (0, l.createContext)(c({})), m = () => (0, l.useContext)(p), h = r(), g = 600, _ = 480, v = 1.3, y = 120, b = 2, x = {
	width: 64,
	height: 64
}, S = {
	width: 360,
	height: 450
};
function C({ width: e, height: t, unit: n }) {
	let r = e / t;
	return n === "px" ? {
		form: r >= v ? "landscape" : 1 / r >= v ? "phone" : "component",
		flat: !1
	} : Math.min(e, t) >= g ? {
		form: "tablet",
		flat: !1
	} : e >= _ && r >= v ? {
		form: "landscape",
		flat: !1
	} : t >= _ && 1 / r >= v ? {
		form: "phone",
		flat: !1
	} : {
		form: "component",
		flat: t < y
	};
}
function w(e) {
	return {
		width: Math.min(520, e.width - 64),
		height: Math.min(e.height * .5, 440)
	};
}
function T(e, t) {
	let n = e.width / e.height, r = t.height, i = r * n;
	i > t.width && (i = t.width, r = i / n);
	let a = Math.min(b, i / e.width);
	return {
		width: Math.round(e.width * a),
		height: Math.round(e.height * a)
	};
}
var E = {
	neutral: [
		[
			10,
			10,
			80,
			40,
			14
		],
		[
			10,
			58,
			62,
			5,
			6
		],
		[
			10,
			68,
			40,
			5,
			6
		],
		[
			10,
			80,
			80,
			5,
			6
		],
		null,
		null,
		null,
		null
	],
	phone: [
		[
			6,
			11,
			88,
			26,
			16
		],
		[
			6,
			41,
			68,
			3.6,
			6
		],
		[
			6,
			46.5,
			46,
			3.6,
			6
		],
		[
			6,
			53,
			88,
			5,
			99
		],
		[
			6,
			3,
			88,
			5,
			99
		],
		[
			6,
			62,
			42,
			24,
			14
		],
		[
			52,
			62,
			42,
			24,
			14
		],
		[
			76,
			89,
			18,
			7,
			99
		]
	],
	component: [
		[
			8,
			8,
			84,
			52,
			12
		],
		[
			8,
			67,
			62,
			6,
			6
		],
		[
			8,
			77,
			38,
			6,
			6
		],
		null,
		null,
		null,
		null,
		[
			62,
			86,
			30,
			8,
			99
		]
	],
	flat: [
		null,
		[
			12,
			36,
			56,
			28,
			99
		],
		null,
		null,
		null,
		null,
		null,
		null
	],
	tablet: [
		[
			22,
			16,
			74,
			30,
			14
		],
		[
			22,
			86,
			40,
			4,
			6
		],
		[
			22,
			92,
			24,
			4,
			6
		],
		[
			22,
			5,
			74,
			6,
			99
		],
		[
			3,
			5,
			15,
			90,
			14
		],
		[
			22,
			51,
			23,
			30,
			12
		],
		[
			47.5,
			51,
			23,
			30,
			12
		],
		[
			73,
			51,
			23,
			30,
			12
		]
	],
	landscape: [
		[
			49,
			10,
			40,
			8,
			8
		],
		[
			49,
			26,
			46,
			6,
			6
		],
		[
			49,
			37,
			30,
			6,
			6
		],
		null,
		[
			4,
			8,
			40,
			84,
			14
		],
		[
			49,
			52,
			22,
			36,
			12
		],
		[
			74,
			52,
			22,
			36,
			12
		],
		null
	]
};
function D(e) {
	return E[e ? e.flat ? "flat" : e.form : "neutral"].map((e, t) => ({
		box: e ?? E.phone[t],
		off: !e
	}));
}
// src/preparation/PreparationProgress.tsx
var O = t();
function k() {
	let { phrase: e } = m();
	return /* @__PURE__ */ (0, O.jsxs)("section", {
		className: "loading-copy",
		children: [
			/* @__PURE__ */ (0, O.jsx)("h1", {
				id: "headline",
				role: "status",
				"aria-live": "polite",
				children: e("prep.phase.project")
			}),
			/* @__PURE__ */ (0, O.jsx)("p", {
				id: "detail",
				children: e("prep.detail")
			}),
			/* @__PURE__ */ (0, O.jsxs)("p", {
				className: "prep-pill",
				children: [
					/* @__PURE__ */ (0, O.jsxs)("svg", {
						className: "prep-spinner",
						viewBox: "0 0 14 14",
						"aria-hidden": "true",
						children: [/* @__PURE__ */ (0, O.jsx)("circle", {
							className: "prep-track",
							cx: "7",
							cy: "7",
							r: "5"
						}), /* @__PURE__ */ (0, O.jsx)("circle", {
							className: "prep-arc",
							cx: "7",
							cy: "7",
							r: "5"
						})]
					}),
					/* @__PURE__ */ (0, O.jsx)("span", { id: "now" }),
					/* @__PURE__ */ (0, O.jsx)("span", {
						className: "prep-clock",
						id: "clock"
					}),
					/* @__PURE__ */ (0, O.jsxs)("span", {
						className: "prep-dots",
						"aria-hidden": "true",
						children: [
							/* @__PURE__ */ (0, O.jsx)("i", {}),
							/* @__PURE__ */ (0, O.jsx)("i", {}),
							/* @__PURE__ */ (0, O.jsx)("i", {}),
							/* @__PURE__ */ (0, O.jsx)("i", {})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, O.jsxs)("div", {
				className: "failure-help",
				hidden: !0,
				children: [/* @__PURE__ */ (0, O.jsx)("span", { children: e("prep.help.lead") }), /* @__PURE__ */ (0, O.jsx)("p", { children: e("prep.help.ask") })]
			})
		]
	});
}
// src/preparation/PreparationScene.tsx
function A({ className: e }) {
	return /* @__PURE__ */ (0, O.jsxs)("svg", {
		className: e,
		viewBox: "0 0 240 240",
		"aria-hidden": "true",
		children: [
			/* @__PURE__ */ (0, O.jsx)("polygon", {
				points: "120,40 189.3,80 120,120 50.7,80",
				fill: "currentColor"
			}),
			/* @__PURE__ */ (0, O.jsx)("polygon", {
				points: "189.3,80 189.3,160 120,200 120,120",
				fill: "currentColor",
				opacity: ".62"
			}),
			/* @__PURE__ */ (0, O.jsx)("polygon", {
				points: "50.7,80 120,120 120,200 50.7,160",
				fill: "currentColor",
				opacity: ".34"
			}),
			/* @__PURE__ */ (0, O.jsx)("path", {
				d: "M14 44V14H44M14 196V226H44M226 44V14H196M226 196V226H196",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "22",
				strokeLinecap: "round",
				strokeLinejoin: "round"
			})
		]
	});
}
function j() {
	return /* @__PURE__ */ (0, O.jsxs)("div", {
		className: "prep-mark",
		"aria-hidden": "true",
		children: [/* @__PURE__ */ (0, O.jsx)(A, {}), /* @__PURE__ */ (0, O.jsx)("span", { children: "Prevue" })]
	});
}
function M() {
	let { phrase: e } = m();
	return /* @__PURE__ */ (0, O.jsx)("section", {
		className: "prep-slot",
		"aria-label": e("prep.scene"),
		children: /* @__PURE__ */ (0, O.jsxs)("div", {
			className: "prep-frame",
			children: [
				/* @__PURE__ */ (0, O.jsx)("div", {
					className: "prep-panel",
					"aria-hidden": "true"
				}),
				/* @__PURE__ */ (0, O.jsxs)("div", {
					className: "prep-bones",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("i", {}),
						/* @__PURE__ */ (0, O.jsx)("div", { className: "prep-shine" })
					]
				}),
				/* @__PURE__ */ (0, O.jsx)(A, { className: "prep-glyph" }),
				/* @__PURE__ */ (0, O.jsx)("img", {
					className: "preview",
					alt: e("prep.image"),
					draggable: !1
				})
			]
		})
	});
}
// src/preparation/scene.tsx
var N = (e) => o(e ? "--duration-long4" : "--duration-extra-long4"), P = [
	"project",
	"environment",
	"render",
	"drawn"
];
function F(e, t, n = document.body) {
	let { phrase: r } = e, i = document.createElement("section");
	i.id = "preparation", i.dataset.screen = "loading", i.dataset.phase = t.phase || "environment", i.dataset.boardArrival = "idle", i.dataset.still = "true";
	let a = (0, h.createRoot)(i);
	if (f(i), (0, u.flushSync)(() => a.render(/* @__PURE__ */ (0, O.jsxs)(p.Provider, {
		value: e,
		children: [/* @__PURE__ */ (0, O.jsxs)("div", {
			className: "prep-stage",
			children: [/* @__PURE__ */ (0, O.jsx)(M, {}), /* @__PURE__ */ (0, O.jsx)(k, {})]
		}), /* @__PURE__ */ (0, O.jsx)(j, {})]
	}))), !i.firstChild) throw Error("준비 장면은 React 커밋 밖에서 띄운다 — 커밋 안의 flushSync 는 그리지 않는다");
	n.append(i);
	let c = (e) => i.querySelector(e), l = c(".preview"), d = matchMedia("(prefers-reduced-motion: reduce)"), m = matchMedia("(prefers-color-scheme: dark)"), g = ["#headline", "#detail"].map((e) => ({
		element: c(e),
		text: "",
		animations: []
	})), _ = [...i.querySelectorAll(".prep-bones i")], v = [...i.querySelectorAll(".prep-dots i")], y = Number(t.started || Date.now()), b = null, E = !1, A = 0, F = null, I = /* @__PURE__ */ new Set(), L = requestAnimationFrame(() => {
		L = requestAnimationFrame(() => {
			delete i.dataset.still;
		});
	});
	function R(e, t) {
		let n = g[e];
		if (n.text === t) return;
		n.animations.forEach((e) => e.cancel()), n.animations = [];
		let r = !!n.text;
		if (n.text = t, n.element.textContent = t, !d.matches && r) {
			let t = n.element.animate([{
				opacity: 0,
				transform: e === 0 ? "translateY(4px)" : "none"
			}, {
				opacity: 1,
				transform: "none"
			}], {
				duration: o(e === 0 ? "--duration-medium2" : "--duration-short4"),
				easing: s("--easing-decelerate") || "ease"
			});
			n.animations.push(t);
		}
	}
	function z() {
		let e = b === "render" || b === "drawn" ? F : null, t = b === "project" ? x : T(e?.size ?? S, w({
			width: innerWidth,
			height: innerHeight
		}));
		i.style.setProperty("--frame-w", `${t.width}px`), i.style.setProperty("--frame-h", `${t.height}px`), e ? (i.dataset.form = e.shape.form, i.dataset.flat = String(e.shape.flat)) : (delete i.dataset.form, delete i.dataset.flat), D(e?.shape ?? null).forEach(({ box: [e, t, n, r, i], off: a }, o) => {
			let s = _[o];
			for (let [a, o] of Object.entries({
				x: e,
				y: t,
				w: n,
				h: r,
				r: i
			})) s.style.setProperty(`--${a}`, String(o));
			s.dataset.off = String(a);
		});
	}
	function B(e) {
		b === e || E || (b = e, i.dataset.phase = e === "drawn" ? "render" : e, R(0, {
			project: r("prep.phase.project"),
			environment: r("prep.phase.environment"),
			render: r("prep.phase.render"),
			drawn: r("prep.phase.drawn")
		}[e] || e), R(1, t.file ? r("prep.next.file", { file: t.file.split("/").pop() }) : r("prep.next.pick")), c("#now").textContent = {
			project: r("prep.now.project"),
			environment: r("prep.now.environment"),
			render: r("prep.now.render")
		}[e] || "", z(), V(), H());
	}
	function V() {
		let e = P.indexOf(b ?? "");
		v.forEach((t, n) => {
			t.dataset.on = String(n <= e);
		}), c(".prep-pill").hidden = i.dataset.screen === "failure", c("#clock").textContent = r("prep.clock", { s: Math.max(0, Math.floor((Date.now() - y) / 1e3)) });
	}
	function H() {
		let e = !E && !document.hidden && i.dataset.screen === "loading";
		e && !A ? A = window.setInterval(V, 250) : !e && A && (clearInterval(A), A = 0);
	}
	function U() {
		i.dataset.theme = document.documentElement.dataset.theme || (m.matches ? "dark" : "light"), i.dataset.reduced = String(d.matches), d.matches && (g.forEach((e) => e.animations.forEach((e) => e.cancel())), I.forEach((e) => e.finish()));
	}
	function W(e) {
		F = {
			size: {
				width: e.width,
				height: e.height
			},
			shape: C(e)
		}, z();
	}
	function G(e) {
		i.dataset.screen = "failure", i.dataset.interactive = "false", R(0, r("prep.failed")), R(1, e), c(".failure-help").hidden = !1, V(), H();
	}
	let K = new MutationObserver(U);
	return K.observe(document.documentElement, {
		attributes: !0,
		attributeFilter: ["data-theme"]
	}), d.addEventListener("change", U), m.addEventListener("change", U), document.addEventListener("visibilitychange", H), addEventListener("resize", z), U(), B(t.phase || "environment"), {
		host: i,
		image: l,
		setPhase: B,
		fit: W,
		fail: G,
		reduced: d,
		reveal(e) {
			B("drawn"), i.dataset.screen = "drawn", i.dataset.interactive = "true", i.dataset.boardArrival = "revealing";
			let t = N(e);
			for (let [e, n] of Object.entries({
				"handoff-duration": t,
				"image-opacity-duration": t * .68,
				"image-opacity-delay": t * .1,
				"image-filter-duration": t * .82,
				"mock-fade-duration": t * .47
			})) i.style.setProperty(`--${e}`, `${Math.round(n)}ms`);
			l.tabIndex = 0, l.setAttribute("role", "button"), l.setAttribute("aria-label", r("prep.openBoard")), V(), H();
		},
		animate(e, t, n) {
			let r = e.animate(t, n);
			return I.add(r), r.finished.catch(() => {}).finally(() => I.delete(r)), r;
		},
		destroy() {
			E = !0, cancelAnimationFrame(L), clearInterval(A), K.disconnect(), g.forEach((e) => e.animations.forEach((e) => e.cancel())), I.forEach((e) => e.cancel()), document.removeEventListener("visibilitychange", H), removeEventListener("resize", z), d.removeEventListener("change", U), m.removeEventListener("change", U), i.remove(), queueMicrotask(() => a.unmount());
		}
	};
}
// src/preparation/entry-scene.ts
var I = (e) => F({
	phrase: a,
	daemonText: i
}, e);
export { I as createScene, N as handoffMs, d as i, m as n, f as r, p as t };
