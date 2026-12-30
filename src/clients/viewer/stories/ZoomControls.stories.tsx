import type { Meta, StoryObj } from '@storybook/react-vite';
import { menus, ZoomControls, zoomView } from '../src/widgets/workspace';
import { WithView, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/ZoomControls' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const Corner = ({ value, menu = false }: { value: Parameters<typeof zoomView.set>[0]; menu?: boolean }) => <WithView store={zoomView} value={value}><WithView store={menus} value={{ zoom: menu }}>
  <WorkspaceBody><div className="story-zoom"><ZoomControls shown /></div></WorkspaceBody>
</WithView></WithView>;
export const Fit: Story = { render: () => <Corner value={{ pct: 38, real: true, atFit: true, disabled: false }} /> };
export const Zoomed: Story = { render: () => <Corner value={{ pct: 200, real: true, atFit: false, disabled: false }} menu /> };
export const NoDensity: Story = { render: () => <Corner value={{ pct: 100, real: false, atFit: true, disabled: false }} menu /> };
export const Preparing: Story = { render: () => <Corner value={{ pct: 100, real: true, atFit: true, disabled: true }} /> };
