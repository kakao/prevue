import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { useMessages } from '../src/shared/i18n/context';
import { VacantTab } from '../src/widgets/vacant-tab';
import { exampleArgs, examples } from './examples';

const meta = { title: '파일/VacantTab', ...exampleArgs } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;
export const Contract: Story = { render: ({ example }) => {
  const { phrase, serverText } = useMessages();
  return <div className="story-shell"><VacantTab shown={examples[example].screen === 'vacant'} message={serverText(examples[example].vacant)} hint={phrase('vacant.hint')} /><pre>{JSON.stringify({ screen: examples[example].screen, vacant: examples[example].vacant })}</pre></div>;
} };
export const Deleted: Story = { render: () => {
  const { phrase, serverText } = useMessages();
  return <div className="story-shell"><VacantTab shown message={serverText({ t: 'vacant.deleted', a: { file: 'Cards.kt' } })} hint={phrase('vacant.hint')} /></div>;
} };
