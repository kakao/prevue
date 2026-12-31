import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { HelpButton } from '../src/features/shortcut-help';
import { useMessages } from '../src/shared/i18n/context';
import { ProjectHeader } from '../src/widgets/project-header';
import { exampleArgs, examples } from './examples';
import { ExamplePill } from './status';

const meta = { title: '공통/ProjectHeader', ...exampleArgs } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;
export const Contract: Story = { render: ({ example }) => {
  const { phrase } = useMessages();
  const state = examples[example];
  return <header className="bar"><div className="bar-row">
    <div className="bar-l"><ProjectHeader header={state.header} name={state.header.repoLeaf} canReveal={false} phrase={phrase} onCopy={() => {}} onReveal={() => {}} /></div>
    <div className="bar-r"><ExamplePill state={state} /><HelpButton label={phrase('header.help')} tip={phrase('header.help.tip')} /></div>
  </div></header>;
} };
