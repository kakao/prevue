import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { useMessages } from '../src/shared/i18n/context';
import { BuildNotice } from '../src/widgets/session-status';
import { exampleArgs, examples } from './examples';

const meta = { title: '공통/BuildNotice', ...exampleArgs } satisfies Meta<{ example: number }>;
export default meta;
type Story = StoryObj<{ example: number }>;
export const Contract: Story = { render: ({ example }) => {
  const { phrase } = useMessages();
  return <div className="story-shell"><BuildNotice pending={examples[example].buildPending} text={phrase('build.notice')} /><pre>{JSON.stringify({ buildPending: examples[example].buildPending })}</pre></div>;
} };
