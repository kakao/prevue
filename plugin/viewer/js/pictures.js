import { access as e, request as t } from "./access.js";
// src/clients/viewer/src/runtime/pictures.ts
var n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map();
function i(e) {
	return r.set(e, (r.get(e) || 0) + 1), () => {
		let t = (r.get(e) || 1) - 1;
		if (t) {
			r.set(e, t);
			return;
		}
		r.delete(e);
		let i = n.get(e);
		n.delete(e), i?.then((e) => URL.revokeObjectURL(e), () => {});
	};
}
function a(r) {
	if (!e || !r.startsWith("/")) return Promise.resolve(r);
	let i = n.get(r);
	return i ||= t(r).then(async (e) => {
		if (!e.ok) throw Error("Image unavailable");
		return URL.createObjectURL(new Blob([await e.arrayBuffer()], { type: "image/png" }));
	}).catch((e) => {
		throw n.get(r) === i && n.delete(r), e;
	}), n.delete(r), n.set(r, i), i;
}
function o(e) {
	let t = [...e.board?.groups.flatMap((e) => e.cards) || [], ...e.focus?.postures || []];
	e.focus && t.push(e.focus);
	let i = new Set(t.map((e) => e.imageUrl));
	for (let [e, t] of n) {
		if (n.size <= 128) break;
		!i.has(e) && !r.has(e) && (n.delete(e), t.then((e) => URL.revokeObjectURL(e), () => {}));
	}
}
var s = /* @__PURE__ */ new WeakMap();
function c(e) {
	s.get(e)?.abort(), s.delete(e);
}
function l(n, r) {
	if (c(n), n.dataset.url = r, !e) {
		n.src = r;
		return;
	}
	let i = new AbortController();
	s.set(n, i);
	let a = "", o = () => {
		n.dataset.url !== r || i.signal.aborted || document.hidden || t(r, void 0, i.signal, (e) => {
			if (n.dataset.url !== r || document.hidden) {
				i.abort();
				return;
			}
			if (e[0] !== 255 && e[0] !== 137) return;
			let t = URL.createObjectURL(new Blob([e], { type: e[0] === 255 ? "image/jpeg" : "image/png" }));
			n.src = t, a && URL.revokeObjectURL(a), a = t;
		}).catch(() => {
			i.signal.aborted || setTimeout(o, 1e3);
		});
	};
	i.signal.addEventListener("abort", () => {
		a && URL.revokeObjectURL(a);
	}, { once: !0 }), o();
}
export { a as picture, i as retainGallery, o as retainPictures, l as startStream, c as stopStream };
