import { createScene as e } from "./preparation-scene.js";
import { phrase as t } from "./strings.js";
// src/clients/viewer/src/preparation/entry-start.ts
var n = new URL(location.href).searchParams.get("id") ?? "", r;
async function i() {
	try {
		let a = await fetch(`/preparation/${encodeURIComponent(n)}`);
		if (!a.ok) throw Error(t("prep.poll.failed"));
		let o = await a.json();
		if (o.id !== n) throw Error(t("prep.poll.changed"));
		let s = o.phase === "failure";
		if (r ||= e(s ? {
			...o,
			phase: void 0
		} : o), s && !o.viewer) {
			r.fail(o.errorKey ? t(o.errorKey) : o.error ?? "");
			return;
		}
		if (s || r.setPhase(o.phase), o.viewer) {
			let e = new URL(o.viewer);
			s || e.searchParams.set("phase", o.phase);
			try {
				window.name = JSON.stringify({
					id: n,
					headline: r.host.querySelector("#headline")?.textContent || "",
					detail: r.host.querySelector("#detail")?.textContent || "",
					now: r.host.querySelector("#now")?.textContent || ""
				});
			} catch {}
			location.replace(e.href);
			return;
		}
		setTimeout(i, 200);
	} catch (n) {
		r ||= e({}), r.fail(n.message + " " + t("prep.retry"));
	}
}
i();
