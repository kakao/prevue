import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { WorkspaceLoading } from '../src/widgets/workspace';
import { WorkspaceExample } from './workspace';

const meta = { title: '작업공간/WorkspaceLoading' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Waiting: Story = { render: () => <WorkspaceExample initial={{ loading: { on: true, failed: false } }}><div className="stage"><WorkspaceLoading /></div></WorkspaceExample> };
export const Failed: Story = { render: () => <WorkspaceExample initial={{ loading: { on: true, failed: true } }}><div className="stage"><WorkspaceLoading /></div></WorkspaceExample> };
