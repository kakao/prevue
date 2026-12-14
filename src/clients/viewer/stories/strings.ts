import en from '../assets/strings/en.json';
import { createMessages } from '../src/runtime/messages';

export const { phrase, daemonText } = createMessages(en);

const ATTRS = ['data-tip', 'aria-label', 'placeholder', 'alt'];

export function applyStrings(root: ParentNode) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = phrase(el.dataset.t!);
  for (const a of ATTRS) for (const el of root.querySelectorAll(`[data-t-${a}]`)) el.setAttribute(a, phrase(el.getAttribute(`data-t-${a}`)!));
}
