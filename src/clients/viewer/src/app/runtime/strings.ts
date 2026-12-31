import { query } from './access';
import { createMessages } from "../../shared/i18n/messages.js";

const LANGUAGES = ["en", "ko"];
const asked = (query().get("lang") || "").split("-")[0].toLowerCase();
const language = LANGUAGES.includes(asked) ? asked : "en";
document.documentElement.lang = language;

const here = import.meta.url;
const dict: Record<string, string> = (globalThis as { prevueStrings?: Record<string, Record<string, string>> }).prevueStrings?.[language] ?? await fetch(new URL(`../strings/${language}.json`, here))
  .then(r => (r.ok ? r.json() : {}))
  .catch(() => ({}));

export const { phrase, serverText } = createMessages(dict);

const ATTRS = ["data-tip", "aria-label", "placeholder", "alt"];

function applyStrings(root: ParentNode) {
  for (const el of root.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = phrase(el.dataset.t!);
  for (const a of ATTRS) for (const el of root.querySelectorAll(`[data-t-${a}]`)) el.setAttribute(a, phrase(el.getAttribute(`data-t-${a}`)!));
}

applyStrings(document);
