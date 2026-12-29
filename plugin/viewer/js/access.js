// src/clients/viewer/src/runtime/access.ts
var e = typeof document > "u" ? void 0 : JSON.parse(document.getElementById("prevue-access")?.textContent || "null"), t = new TextEncoder(), n = new TextDecoder(), r = (e) => Array.from(e, (e) => e.toString(16).padStart(2, "0")).join(""), i = (e) => {
	if (!/^[a-f0-9]{64}$/.test(e)) throw Error("Invalid authentication data");
	return Uint8Array.from(e.match(/../g), (e) => parseInt(e, 16));
}, a = "/viewer/request", o = () => Error("Could not authenticate Prevue");
async function s(e, s, c, l, u) {
	let { port: d, secret: f } = e, p = await crypto.subtle.importKey("raw", i(f), {
		name: "HMAC",
		hash: "SHA-256"
	}, !1, ["sign", "verify"]), m = async (e, n, r = /* @__PURE__ */ new Uint8Array()) => {
		let a = t.encode(n), s = new Uint8Array(a.length + r.length);
		if (s.set(a), s.set(r, a.length), !await crypto.subtle.verify("HMAC", p, i(e), s)) throw o();
	}, h = (e, t) => fetch(`http://127.0.0.1:${d}${a}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...e
		},
		body: t,
		signal: c,
		redirect: "error",
		credentials: "omit",
		cache: "no-store",
		referrerPolicy: "no-referrer"
	}), g = r(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32))), _ = await h({ "X-Prevue-Challenge": g }, "{}");
	if (!_.ok || _.headers.get("Content-Length") !== "129") throw o();
	let [v, y] = (await _.text()).split(":");
	if (!/^[a-f0-9]{64}$/.test(v)) throw o();
	await m(y, `hello\n${d}\n${g}\n${v}`);
	let b = JSON.stringify(s), x = t.encode(`request\n${d}\n${v}\nPOST\n${a}\n${b}`), S = r(new Uint8Array(await crypto.subtle.sign("HMAC", p, x))), C = await h({ "X-Prevue-Proof": v + ":" + S }, b), w = C.headers.get("X-Prevue-Reply") || "", T = `response\n${v}\n${C.status}\n`;
	if (!l || !C.ok) {
		let e = new Uint8Array(await C.arrayBuffer());
		if (await m(w, T, e), l) throw o();
		return new Response(e, {
			status: C.status,
			headers: { "Content-Type": C.headers.get("Content-Type") || "" }
		});
	}
	await m(w, T), u?.();
	let E = C.body.getReader(), D = 0, O = /* @__PURE__ */ new Uint8Array();
	try {
		for (;;) {
			let e = await E.read();
			if (e.done) throw o();
			let t = new Uint8Array(O.length + e.value.length);
			for (t.set(O), t.set(e.value, O.length), O = t; O.length >= 68;) {
				let e = new DataView(O.buffer, O.byteOffset).getUint32(0);
				if (e > 67108864) throw o();
				if (O.length < 68 + e) break;
				let t = O.subarray(68, 68 + e);
				await m(n.decode(O.subarray(4, 68)), `chunk\n${v}\n${D++}\n`, t), await l(t), O = O.subarray(68 + e);
			}
		}
	} finally {
		await E.cancel();
	}
}
var c = () => new URLSearchParams(e?.query ?? location.search);
function l(t, n) {
	return e ? s(e.prep || e, {}, n) : fetch(t, { signal: n });
}
function u(t, n, r, i, a) {
	let o = n === void 0 ? "GET" : "POST";
	return e ? s(e, {
		path: t,
		method: o,
		body: n
	}, r, i, a) : fetch(t, n === void 0 ? {} : {
		method: o,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(n)
	});
}
export { e as access, l as preparationStatus, c as query, u as request, s as signed };
