import { query as e } from "./access.js";
import { createMessages as t } from "./messages.js";
// src/clients/viewer/src/runtime/strings.ts
var n = ["en", "ko"], r = (e().get("lang") || "").split("-")[0].toLowerCase(), i = n.includes(r) ? r : "en";
document.documentElement.lang = i;
var a = import.meta.url, o = globalThis.prevueStrings?.[i] ?? await fetch(new URL(`../strings/${i}.json`, a)).then((e) => e.ok ? e.json() : {}).catch(() => ({})), { phrase: s, serverText: c } = t(o), l = [
	"data-tip",
	"aria-label",
	"placeholder",
	"alt"
];
function u(e) {
	for (let t of e.querySelectorAll("[data-t]")) t.textContent = s(t.dataset.t);
	for (let t of l) for (let n of e.querySelectorAll(`[data-t-${t}]`)) n.setAttribute(t, s(n.getAttribute(`data-t-${t}`)));
}
u(document);
export { s as phrase, c as serverText };
