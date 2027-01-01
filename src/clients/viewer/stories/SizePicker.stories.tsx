import type { Meta, StoryObj } from '@storybook/react-vite';
import { SizePicker } from '../src/widgets/workspace';
import styles from '../src/widgets/workspace/ui/DeviceDock.module.css';
import { idleDock, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/SizePicker' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const rows = { original: '411×891', size: '411×891' };
export const Shell: Story = { render: () => <WorkspaceBody><div className={`${styles.body} story-menu`} data-tip-side=""><SizePicker dock={idleDock({ checked: 'original', rows })} /></div></WorkspaceBody> };
