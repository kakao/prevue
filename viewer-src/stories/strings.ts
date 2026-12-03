import en from '../../plugin/viewer/strings/en.json';
import { createMessages } from '../src/runtime/messages';

// Storybook 이 src/runtime/strings.ts 대신 쓴다 — 빌드한 Storybook 에서 그 모듈의 최상위 await 가 끝나지 않아 스토리가 스피너에 멈췄다.
export const { phrase, daemonText } = createMessages(en);

const ATTRS = ['data-tip', 'aria-label', 'placeholder', 'alt'];

export function applyStrings(root: ParentNode) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = phrase(el.dataset.t!);
  for (const a of ATTRS) for (const el of root.querySelectorAll(`[data-t-${a}]`)) el.setAttribute(a, phrase(el.getAttribute(`data-t-${a}`)!));
}
