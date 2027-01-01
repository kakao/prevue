import type { Meta, StoryObj } from '@storybook/react-vite';
import { WorkspacePanel, WorkspaceStage, ZoomControls } from '../src/widgets/workspace';
import { examples } from './examples';
import { useLiveScene, WorkspaceBody } from './workspace';

const meta = { title: '작업공간/Workspace' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const systemUi = examples[1].focus?.systemUi ?? null;
function Live() {
  const { attach, dock } = useLiveScene();
  return <><section id="focusView" ref={attach}><WorkspaceStage /></section><WorkspacePanel shown dock={dock} systemUi={systemUi} /><ZoomControls shown /></>;
}
export const Device: Story = { render: () => <div className="story-stage"><WorkspaceBody><Live /></WorkspaceBody></div> };
export const MenuOpen: Story = { ...Device, play: ({ canvasElement }) => { canvasElement.querySelector<HTMLElement>('#pnSum')!.click(); } };
export const DeviceDock: Story = { ...Device, play: ({ canvasElement }) => { canvasElement.querySelector<HTMLElement>('#pnPick [data-sel="duo"]')!.click(); } };
export const SizeDock: Story = { ...Device, play: ({ canvasElement }) => { canvasElement.querySelector<HTMLElement>('#pnPick [data-sel="duo"]')!.click(); canvasElement.querySelector<HTMLElement>('#pnPick [data-sel="size"]')!.click(); } };
