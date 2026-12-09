import type { Meta, StoryObj } from '@storybook/react-vite';
import { Workspace } from '../src/components/Workspace';
import { examples } from './examples';
import { useLiveScene, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/Workspace' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const systemUi = examples[1].focus?.systemUi ?? null;
function Live() { const dock = useLiveScene(); return <Workspace screen="focus" systemUi={systemUi} dock={dock} />; }
export const Device: Story = { render: () => <div className="story-stage"><WorkspaceBody><Live /></WorkspaceBody></div> };
export const MenuOpen: Story = { ...Device, play: () => { document.getElementById('pnSum')!.click(); } };
export const DeviceDock: Story = { ...Device, play: () => { document.querySelector<HTMLElement>('#pnPick [data-sel="duo"]')!.click(); } };
export const SizeDock: Story = { ...Device, play: () => { document.querySelector<HTMLElement>('#pnPick [data-sel="duo"]')!.click(); document.querySelector<HTMLElement>('#pnPick [data-sel="size"]')!.click(); } };
