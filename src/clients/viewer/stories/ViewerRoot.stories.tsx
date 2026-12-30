import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import '../static/style.css';
import '../static/resize.css';
import { GlobalPanels } from '../src/app/ViewerShell';
import { createQuickOpen } from '../src/features/quick-open';
import { ViewerRoot } from '../src/ViewerRoot';
import { examples } from './examples';
import { pearlBoard, pearlFiles, pearlRecent } from './pearl';

const meta = { title: '공통/ViewerRoot' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const state = examples[0];
const quickOpen = createQuickOpen({
  loadFiles: async () => ({ ready: true, files: pearlFiles }),
  openPreview: (_, steps) => steps.revealing(),
  recent: { read: () => pearlRecent, write() {} },
});

export const Boundary: Story = { render: () => {
  const [version, setVersion] = useState<number | null>(null);
  return <>
    <div className="story-viewer"><ViewerRoot quickOpen={quickOpen} state={state} onDraw={value => setVersion(value.version)} /></div>
    <GlobalPanels />
    <output data-version={version ?? ''}>apply(state): {version ?? '…'}</output>
  </>;
} };

export const Board: Story = { render: () => <>
  <div className="story-viewer"><ViewerRoot quickOpen={quickOpen} state={{ ...state, board: pearlBoard }} /></div>
  <GlobalPanels />
</> };
