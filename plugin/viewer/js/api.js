import { access as e, request as t } from "./access.js";
import { retainPictures as n } from "./pictures.js";
// src/clients/viewer/src/runtime/api.ts
function r(e, n) {
	return t(e, n || {});
}
var i = (e) => t(e), a = Math.random().toString(36).slice(2, 10), o = (e) => `${e}${e.includes("?") ? "&" : "?"}v=${a}`, s = (e) => r("/stream/viewport", {
	width: e,
	viewer: a
}), c = () => t("/project-files.json").then((e) => e.json()), l = () => t("/preview-files.json").then((e) => e.json()), u = (e) => t(`/gallery/card?file=${encodeURIComponent(e)}`).then(async (e) => e.ok ? e.json() : null);
function d({ open: r, state: i, ui: a, error: o }) {
	if (e) {
		let e, s = new TextDecoder(), c = () => {
			if (document.hidden) {
				e?.abort(), e = void 0;
				return;
			}
			if (e) return;
			let l = e = new AbortController();
			t("/events", void 0, l.signal, (e) => {
				let t = s.decode(e);
				if (!t.startsWith("data: ")) return;
				let r = JSON.parse(t.slice(6));
				r.type === "state" ? (n(r.state), l.signal.aborted || i(r.state)) : r.type === "ui" && a(r.event);
			}, r).catch(() => {
				l.signal.aborted || (e = void 0, o(new Event("error")), setTimeout(c, 1e3));
			});
		};
		document.addEventListener("visibilitychange", c), c();
		return;
	}
	let s = null;
	function c() {
		if (document.hidden) {
			s?.close(), s = null;
			return;
		}
		if (s) return;
		let e = new EventSource("/events");
		s = e, e.onopen = () => {
			s === e && r();
		}, e.onmessage = (t) => {
			if (s !== e) return;
			let n = JSON.parse(t.data);
			n.type === "state" ? i(n.state) : n.type === "ui" && a(n.event);
		}, e.onerror = (t) => {
			s === e && o(t);
		};
	}
	document.addEventListener("visibilitychange", c), c();
}
export { d as connect, u as fetchGalleryCard, l as fetchPreviewFiles, c as fetchProjectFiles, i as get, r as post, s as reportStreamWidth, o as viewerStream };
