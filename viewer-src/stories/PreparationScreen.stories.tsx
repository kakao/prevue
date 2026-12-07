import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { PreviewBoard } from '../src/components/PreviewBoard';
import { useMessages } from '../src/messages';
import { pearlBoard } from './pearl';
import { SceneStory, type SceneArgs } from './preparation';

const meta = {
  title: '준비/PreparationScreen',
  args: { form: 'phone' },
  argTypes: { form: { control: { type: 'select' }, options: ['phone', 'component', 'tablet', 'landscape', 'flat'] } },
} satisfies Meta<SceneArgs>;
export default meta;
type Story = StoryObj<SceneArgs>;
export const Slow: Story = { render: ({ form }) => <SceneStory tempo="slow" form={form} file={pearlBoard.file} /> };
export const Fast: Story = { render: ({ form }) => <SceneStory tempo="fast" form={form} file={pearlBoard.file} /> };
export const NoFile: Story = { render: () => <SceneStory phase="environment" /> };
export const Arrived: Story = { render: ({ form }) => <><PreviewBoard board={pearlBoard} screen="board" /><SceneStory phase="drawn" form={form} file={pearlBoard.file} /></> };
function Stopped() { const { phrase } = useMessages(); return <SceneStory phase="environment" file={pearlBoard.file} failure={phrase('prep.stopped')} />; }
export const Failure: Story = { render: () => <Stopped /> };
