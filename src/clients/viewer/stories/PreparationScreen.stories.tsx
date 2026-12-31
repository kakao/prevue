import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { PreviewBoard } from '../src/widgets/preview-board';
import { swapImage } from '../src/app/runtime/motion';
import { useMessages } from '../src/shared/i18n/context';
import { pearlBoard } from './pearl';
import { LandingStory, SceneStory, type SceneArgs } from './preparation';

const meta = {
  title: '준비/PreparationScreen',
  args: { form: 'phone' },
  argTypes: { form: { control: { type: 'select' }, options: ['phone', 'component', 'tablet', 'landscape', 'flat'] } },
} satisfies Meta<SceneArgs>;
export default meta;
type Story = StoryObj<SceneArgs>;
export const Slow: Story = { parameters: { layout: 'fullscreen' }, render: ({ form }) => <LandingStory tempo="slow" form={form} /> };
export const Fast: Story = { parameters: { layout: 'fullscreen' }, render: ({ form }) => <LandingStory tempo="fast" form={form} /> };
export const Demo: Story = { parameters: { layout: 'fullscreen' }, render: ({ form }) => <LandingStory tempo="demo" form={form} /> };
export const Tablet: Story = { parameters: { layout: 'fullscreen' }, args: { form: 'tablet' }, render: ({ form }) => <LandingStory tempo="demo" form={form} /> };
export const ReducedMotion: Story = { parameters: { layout: 'fullscreen' }, render: ({ form }) => <LandingStory tempo="demo" form={form} reduced /> };
export const NoFile: Story = { render: () => <SceneStory phase="environment" /> };
export const Arrived: Story = { render: ({ form }) => <><PreviewBoard swapImage={swapImage} board={pearlBoard} screen="board" /><SceneStory phase="drawn" form={form} file={pearlBoard.file} /></> };
function Stopped() { const { phrase } = useMessages(); return <SceneStory phase="environment" file={pearlBoard.file} failure={phrase('prep.stopped')} />; }
export const Failure: Story = { render: () => <Stopped /> };
