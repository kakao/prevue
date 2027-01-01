import type { Meta, StoryObj } from '@storybook/react-vite';
import { SizeSliders } from '../src/widgets/workspace';
import styles from '../src/widgets/workspace/ui/DeviceDock.module.css';
import { idleDock, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/SizeSliders' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Shell: Story = { render: () => <WorkspaceBody><div className={`${styles.panel} story-dock`}><SizeSliders dock={idleDock({ sliders: true, slW: 411, slH: 891, atOriginal: true })} /></div></WorkspaceBody> };
export const Jumped: Story = { render: () => <WorkspaceBody><div className={`${styles.panel} story-dock`}><SizeSliders dock={idleDock({ sliders: true, slW: 360, slH: 800 })} /></div></WorkspaceBody> };
