import board from '../../../server/app/src/test/contract/viewer.state.board.json';
import focus from '../../../server/app/src/test/contract/viewer.state.focus.json';
import tabs from '../../../server/app/src/test/contract/viewer.state.tabs.json';
import choice from '../../../server/app/src/test/contract/viewer.state.choice.json';
import stale from '../../../server/app/src/test/contract/viewer.state.stale.json';
import busy from '../../../server/app/src/test/contract/viewer.state.busy.json';
import error from '../../../server/app/src/test/contract/viewer.state.error.json';
import type { ViewerState } from '../src/entities/session';

export const exampleNames = ['board', 'focus', 'tabs', 'choice', 'stale', 'busy', 'error'] as const;
const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const withBlankImages = <T,>(value: T): T => JSON.parse(JSON.stringify(value), (key, v) => key === 'imageUrl' && typeof v === 'string' ? blank : v);
export const contracts = [board, focus, tabs, choice, stale, busy, error].map(({ example }) => ({ ...example, screen: example.screen as ViewerState['screen'] })) satisfies ViewerState[];
export const examples = contracts.map(withBlankImages);
export const exampleOptions = exampleNames.map((_, i) => i);
export const exampleArgs = {
  args: { example: 0 },
  argTypes: { example: { control: { type: 'select' as const, labels: Object.fromEntries(exampleNames.map((name, i) => [i, name])) }, options: exampleOptions } },
};
