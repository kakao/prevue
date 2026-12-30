import type { Meta, StoryObj } from '@storybook/react-vite';
import { PreviewStage } from '../src/widgets/workspace';
import { useShot } from './workspace';

const meta = { title: '작업공간/PreviewStage' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Still: Story = { render: () => { useShot(); return <div className="wrap"><PreviewStage /></div>; } };
