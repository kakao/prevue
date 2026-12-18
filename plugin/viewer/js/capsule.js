// src/clients/viewer/src/runtime/capsule.ts
var e = "", t = "", n = "", r = null, i = [], a = 0, o = 5, s = 2500, c = {
	error: "",
	log: "",
	once: null,
	toasts: []
}, l = /* @__PURE__ */ new Set();
function u() {
	let a = [];
	r && a.push({
		id: "once",
		kind: "once",
		text: r.text
	}), e.trim() && e !== t && a.push({
		id: "error",
		kind: "error",
		text: e
	}), n.trim() && a.push({
		id: "summary",
		kind: "summary",
		text: n
	});
	for (let e of i) a.push({
		id: e.id,
		kind: "flash",
		text: e.text
	});
	return a;
}
function d() {
	let a = i.length ? i[i.length - 1].text : n;
	c = {
		error: e === t ? "" : e,
		log: a,
		once: r,
		toasts: u()
	};
	for (let e of l) e();
}
var f = () => c;
function p(e) {
	return l.add(e), () => l.delete(e);
}
var m = /* @__PURE__ */ new Set(), h = (e) => {
	if (m.has(e)) return !0;
	try {
		if (localStorage.getItem(e)) return m.add(e), !0;
	} catch {}
	return !1;
};
function g(e, t) {
	if (h(e)) return;
	let n = t();
	r && r.key === e && r.text === n || (r = {
		key: e,
		text: n
	}, d());
}
function _(e) {
	r && r.key === e && (r = null, d());
}
function v() {
	if (r) {
		m.add(r.key);
		try {
			localStorage.setItem(r.key, "1");
		} catch {}
		r = null, d();
	}
}
function y(n, r) {
	let i = r === "error" ? n : "";
	i !== e && (e = i, i ? i !== t && (t = "") : t = "", d());
}
function b(e) {
	let t = `flash-${++a}`, n = setTimeout(() => S(t), s);
	if (i = [...i, {
		id: t,
		text: e,
		timer: n
	}], i.length > o) {
		let [e, ...t] = i;
		clearTimeout(e.timer), i = t;
	}
	d();
}
function x(e) {
	n !== e && (n = e, d());
}
function S(r) {
	if (r === "once") {
		v();
		return;
	}
	if (r === "error") {
		if (!e || t === e) return;
		t = e, d();
		return;
	}
	if (r === "summary") {
		if (!n) return;
		n = "", d();
		return;
	}
	let a = i.findIndex((e) => e.id === r);
	a !== -1 && (clearTimeout(i[a].timer), i = [...i.slice(0, a), ...i.slice(a + 1)], d());
}
function C(t) {
	t ? y(t, "error") : e && y("");
}
export { f as capsuleContent, v as dismissOnce, S as dismissToast, b as flash, _ as hideOnce, C as renderError, y as setStatus, x as setSummary, g as showOnce, p as subscribeCapsule };
