import board from '../../plugin/daemon/daemon/src/test/contract/viewer.state.board.json';
import focus from '../../plugin/daemon/daemon/src/test/contract/viewer.state.focus.json';
import tabs from '../../plugin/daemon/daemon/src/test/contract/viewer.state.tabs.json';
import choice from '../../plugin/daemon/daemon/src/test/contract/viewer.state.choice.json';
import type { ViewerState } from '../src/state';

// 화면 스토리의 재료는 계약 예제뿐이다 — 가짜 상태를 손으로 짓지 않는다. screen만 JSON import에서 string으로 넓어진다.
export const exampleNames = ['board', 'focus', 'tabs', 'choice'] as const;
// 계약의 그림 주소(`/Card0-0.png?t=<t>`)는 데몬에만 있다 — Storybook 에서는 404 라 투명한 빈 그림으로 바꾼다.
const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const withBlankImages = <T,>(value: T): T => JSON.parse(JSON.stringify(value), (key, v) => key === 'imageUrl' && typeof v === 'string' ? blank : v);
export const contracts = [board, focus, tabs, choice].map(({ example }) => ({ ...example, screen: example.screen as ViewerState['screen'] })) satisfies ViewerState[];
export const examples = contracts.map(withBlankImages);
export const exampleArgs = {
  args: { example: 0 },
  argTypes: { example: { control: { type: 'select' as const, labels: Object.fromEntries(exampleNames.map((name, i) => [i, name])) }, options: [0, 1, 2, 3] } },
};
