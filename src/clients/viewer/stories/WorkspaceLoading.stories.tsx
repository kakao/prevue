import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { loadingView, WorkspaceLoading } from '../src/widgets/workspace';
import { WithView } from './workspace';

const meta = { title: '작업공간/WorkspaceLoading' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Waiting: Story = { render: () => <WithView store={loadingView} value={{ on: true, failed: false }}><div className="stage"><WorkspaceLoading /></div></WithView> };
export const Failed: Story = { render: () => <WithView store={loadingView} value={{ on: true, failed: true }}><div className="stage"><WorkspaceLoading /></div></WithView> };
