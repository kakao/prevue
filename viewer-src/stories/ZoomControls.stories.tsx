import type { Meta, StoryObj } from '@storybook/react-vite';
import { ZoomControls } from '../src/components/Workspace';
import { zoomView } from '../src/workspace/view';
import { WithView, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/ZoomControls' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const Corner = ({ value }: { value: Parameters<typeof zoomView.set>[0] }) => <WithView store={zoomView} value={value}><WorkspaceBody><div className="story-zoom"><ZoomControls /></div></WorkspaceBody></WithView>;
export const Fit: Story = { render: () => <Corner value={{ pct: 38, real: true, atFit: true, menu: false, disabled: false }} /> };
export const Zoomed: Story = { render: () => <Corner value={{ pct: 200, real: true, atFit: false, menu: true, disabled: false }} /> };
export const NoDensity: Story = { render: () => <Corner value={{ pct: 100, real: false, atFit: true, menu: true, disabled: false }} /> };
export const Preparing: Story = { render: () => <Corner value={{ pct: 100, real: true, atFit: true, menu: false, disabled: true }} /> };
