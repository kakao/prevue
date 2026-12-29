import { picture as e, startStream as t, stopStream as n } from "./pictures.js";
// src/clients/viewer/src/runtime/motion.ts
var r = matchMedia("(prefers-reduced-motion: reduce)"), i = (e) => getComputedStyle(document.documentElement).getPropertyValue(e).trim(), a = (e) => {
	let t = /^([\d.]+)(ms|s)$/.exec(i(e));
	return t ? parseFloat(t[1]) * (t[2] === "s" ? 1e3 : 1) : 0;
}, o = (e) => !!e && e.startsWith("/stream");
function s(r, i) {
	o(i) ? t(r, i) : (n(r), r.dataset.url = i, e(i).then((e) => {
		r.dataset.url === i && c(r, i, e);
	}).catch(() => {
		r.dataset.url === i && r.removeAttribute("src");
	}));
}
function c(e, t, n) {
	let r = e.getAttribute("src");
	if (!r || e.hidden || !e.naturalWidth || o(t) || o(r)) {
		e.src = n;
		return;
	}
	let i = new Image();
	i.src = n, i.decode().catch(() => {}).then(() => {
		if (e.dataset.url !== t || e.hidden) return;
		let r = e.cloneNode();
		r.removeAttribute("id"), r.classList.add("ghost"), r.alt = "", Object.assign(r.style, {
			left: e.offsetLeft + "px",
			top: e.offsetTop + "px",
			width: e.offsetWidth + "px",
			height: e.offsetHeight + "px"
		}), e.after(r), e.src = n;
		let i = () => r.remove();
		requestAnimationFrame(() => requestAnimationFrame(() => {
			r.style.opacity = "0";
		})), r.addEventListener("transitionend", i, { once: !0 }), setTimeout(i, 800);
	});
}
var l = !1, u = null;
function d(e, t, { workspace: n = !1, image: r = null } = {}) {
	let i = document.documentElement;
	if (n && i.classList.remove("vt-tab"), !document.startViewTransition || document.hidden || l) {
		i.classList.toggle("vt-workspace", n), e(), n && i.offsetWidth, i.classList.remove("vt-workspace"), t && t();
		return;
	}
	l = !0, r && o(r.dataset.url) && r.naturalWidth ? f(r).then(a) : a();
	function a() {
		u?.skipTransition(), i.classList.toggle("vt-workspace", n);
		let r = document.startViewTransition(e);
		u = r, r.ready.catch(() => {}), r.updateCallbackDone.catch(() => {}).finally(() => {
			l = !1, t && t();
		}), r.finished.catch(() => {}).finally(() => {
			u === r && (u = null, i.classList.remove("vt-workspace"));
		});
	}
}
function f(e) {
	n(e);
	try {
		let t = document.createElement("canvas");
		t.width = e.naturalWidth, t.height = e.naturalHeight, t.getContext("2d").drawImage(e, 0, 0), e.src = t.toDataURL("image/jpeg", .92);
	} catch {
		return Promise.resolve();
	}
	return Promise.race([e.decode().catch(() => {}), new Promise((e) => setTimeout(e, 150))]);
}
var p = () => l;
function m() {
	return l = !0, () => {
		l = !1;
	};
}
var h = 2 * Math.PI / .55, g = 385, _ = (e) => [
	e.borderTopLeftRadius,
	e.borderTopRightRadius,
	e.borderBottomRightRadius,
	e.borderBottomLeftRadius
].map((e) => parseFloat(e) || 0);
function v({ from: e, to: t, radius: n, shadow: r, a, b: o = null, swapAt: s = 0, swapMs: c = 150, ceiling: l = null }) {
	let u = document.createElement("div"), d = new Image(), f = new Image();
	u.className = "morph", d.alt = f.alt = "", f.style.opacity = "0", a ? d.src = a : d.style.opacity = "0", u.append(d, f), u.style.boxShadow = r[0], document.body.append(u);
	let p = 0, m = performance.now(), g = 0, _ = !1, v, y, b = !1, x = new Promise((e) => {
		v = e;
	}), S = (e, t) => Object.assign(u.style, {
		left: e.x + "px",
		top: e.y + "px",
		width: e.width + "px",
		height: e.height + "px",
		borderRadius: t.map((e) => e + "px").join(" ")
	}), C = (e) => {
		let t = l && l(), n = t ? t.bottom - e : 0;
		u.style.maskImage = n > 0 ? `linear-gradient(transparent ${(t.top - e).toFixed(1)}px, #000 ${n.toFixed(1)}px)` : "";
	};
	function w(r) {
		if (g = 0, b) return;
		let i = t();
		p += Math.min(Math.max(0, r - m), 34) / 1e3, m = r;
		let a = _ ? 0 : Math.exp(-h * p) * (1 + h * p), o = Math.max(Math.abs(e.x - i.x), Math.abs(e.y - i.y), Math.abs(e.width - i.width), Math.abs(e.height - i.height)) * a;
		!_ && o < .5 && (a = 0, _ = !0, v());
		let s = i.y + (e.y - i.y) * a;
		S({
			x: i.x + (e.x - i.x) * a,
			y: s,
			width: i.width + (e.width - i.width) * a,
			height: i.height + (e.height - i.height) * a
		}, n[1].map((e, t) => e + (n[0][t] - e) * a)), C(s), g = requestAnimationFrame(w);
	}
	w(m), requestAnimationFrame(() => {
		u.style.transition = "box-shadow var(--duration-long3) var(--easing-standard)", u.style.boxShadow = r[1];
	}), o !== null && (y = setTimeout(() => {
		o && (f.src = o);
		for (let [e, t] of [[d, 0], [f, +!!o]]) e.animate([{ opacity: e.style.opacity || 1 }, { opacity: t }], {
			duration: c,
			easing: i("--easing-standard"),
			fill: "forwards"
		});
	}, s));
	let T, E = () => {
		T = void 0, _ || b || (document.hidden ? (_ = !0, v()) : T = setTimeout(E, 1200));
	};
	T = setTimeout(E, 1200);
	function D() {
		b = !0, cancelAnimationFrame(g), clearTimeout(y), clearTimeout(T), u.remove(), _ || (_ = !0, v());
	}
	return {
		el: u,
		landed: x,
		finish(e = 0) {
			b || (e ? (u.animate([{ opacity: 1 }, { opacity: 0 }], {
				duration: e,
				easing: i("--easing-decelerate"),
				fill: "forwards"
			}).finished.catch(() => {}).then(D), setTimeout(D, e + 400)) : D());
		},
		cancel: D
	};
}
export { g as MORPH_LEAD, v as frameMorph, f as freeze, m as hold, a as motionMs, i as motionToken, _ as radiiOf, r as reduced, s as swapImage, d as transition, p as transitioning };
