import type { Meta, StoryObj } from '@storybook/react-vite';
import { Ruler } from '../src/widgets/workspace';
import './workspace';

const meta = { title: '작업공간/Ruler' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Shell: Story = { render: () => <div className="resize-scene"><Ruler /></div>, play: () => { document.getElementById('ruler')!.hidden = false; } };
