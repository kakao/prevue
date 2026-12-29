import { createScene as e } from "./preparation-scene.js";
import { phrase as t } from "./strings.js";
import { preparationStatus as n, query as r } from "./access.js";
// src/clients/viewer/src/preparation/entry-start.ts
var i = r().get("id") ?? "", a;
async function o() {
	try {
		let r = await n(`/preparation/${encodeURIComponent(i)}`);
		if (!r.ok) throw Error(t("prep.poll.failed"));
		let s = await r.json();
		if (s.id !== i) throw Error(t("prep.poll.changed"));
		let c = s.phase === "failure";
		if (a ||= e(c ? {
			...s,
			phase: void 0
		} : s), c && !s.viewer) {
			a.fail(s.errorKey ? t(s.errorKey) : s.error ?? "");
			return;
		}
		if (c || a.setPhase(s.phase), s.viewer) {
			let e = new URL(s.viewer);
			!c && e.protocol !== "file:" && e.searchParams.set("phase", s.phase);
			try {
				window.name = JSON.stringify({
					id: i,
					headline: a.host.querySelector("#headline")?.textContent || "",
					detail: a.host.querySelector("#detail")?.textContent || "",
					now: a.host.querySelector("#now")?.textContent || ""
				});
			} catch {}
			location.replace(e.href);
			return;
		}
		setTimeout(o, 200);
	} catch (n) {
		a ||= e({}), a.fail(n.message + " " + t("prep.retry"));
	}
}
o();
