import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { useMessages } from '../src/shared/i18n/context';
import { StaleBanner } from '../src/widgets/session-status';
import { exampleArgs, examples } from './examples';

const meta = { title: '공통/StaleBanner', ...exampleArgs } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;
export const Contract: Story = { render: ({ example }) => {
  const { serverText } = useMessages();
  return <div className="story-shell"><StaleBanner rows={examples[example].stale} serverText={serverText} /><pre>{JSON.stringify(examples[example].stale)}</pre></div>;
} };
