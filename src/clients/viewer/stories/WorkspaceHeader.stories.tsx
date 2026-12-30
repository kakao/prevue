import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { workspaceView } from '../src/app/workspace-view';
import { WorkspaceBack, WorkspaceTitle } from '../src/widgets/workspace';
import { focusExample } from './workspace';

const meta = { title: '작업공간/WorkspaceHeader' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const Bar = ({ state }: { state: typeof focusExample }) => {
  const header = workspaceView(state)?.header ?? null;
  return <header className="bar" id="bar"><div className="bar-row">
    <div className="bar-l"><WorkspaceBack header={header} /></div><WorkspaceTitle header={header} /><div className="bar-r" id="barR" />
  </div></header>;
};
export const Focus: Story = { render: () => <Bar state={focusExample} /> };
