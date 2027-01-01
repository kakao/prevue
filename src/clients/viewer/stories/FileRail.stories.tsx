import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { railView } from '../src/app/rail';
import { QuickOpenButton } from '../src/features/quick-open';
import { useMessages } from '../src/shared/i18n/context';
import { FileRail } from '../src/widgets/file-rail';
import { exampleArgs, examples } from './examples';

const meta = { title: '공통/FileRail', ...exampleArgs, args: { example: 2 } } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;

function Rail({ example }: { example: number }) {
  const { phrase } = useMessages();
  return <div className="story-shell"><FileRail view={railView(examples[example], false)} phrase={phrase}><QuickOpenButton /></FileRail></div>;
}
export const Contract: Story = { render: ({ example }) => <Rail example={example} /> };
