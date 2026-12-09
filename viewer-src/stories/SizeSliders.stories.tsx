import type { Meta, StoryObj } from '@storybook/react-vite';
import { SizeSliders } from '../src/components/Dock';
import { idleDock, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/SizeSliders' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Shell: Story = { render: () => <WorkspaceBody><div className="panel story-dock"><SizeSliders dock={idleDock({ sliders: true, slW: 411, slH: 891, pressed: ['original'] })} /></div></WorkspaceBody> };
export const Jumped: Story = { render: () => <WorkspaceBody><div className="panel story-dock"><SizeSliders dock={idleDock({ sliders: true, slW: 320, slH: 640, pressed: ['320x640'] })} /></div></WorkspaceBody> };
