import board from '../../../server/daemon/src/test/contract/viewer.state.board.json';
import focus from '../../../server/daemon/src/test/contract/viewer.state.focus.json';
import tabs from '../../../server/daemon/src/test/contract/viewer.state.tabs.json';
import choice from '../../../server/daemon/src/test/contract/viewer.state.choice.json';
import type { ViewerState } from '../src/state';

export const exampleNames = ['board', 'focus', 'tabs', 'choice'] as const;
const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const withBlankImages = <T,>(value: T): T => JSON.parse(JSON.stringify(value), (key, v) => key === 'imageUrl' && typeof v === 'string' ? blank : v);
export const contracts = [board, focus, tabs, choice].map(({ example }) => ({ ...example, screen: example.screen as ViewerState['screen'] })) satisfies ViewerState[];
export const examples = contracts.map(withBlankImages);
export const exampleArgs = {
  args: { example: 0 },
  argTypes: { example: { control: { type: 'select' as const, labels: Object.fromEntries(exampleNames.map((name, i) => [i, name])) }, options: [0, 1, 2, 3] } },
};
