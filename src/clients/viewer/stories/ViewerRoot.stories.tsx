import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import '../static/style.css';
import '../static/resize.css';
import { GlobalPanels } from '../src/app/ViewerShell';
import { ViewerRoot } from '../src/ViewerRoot';
import { examples } from './examples';
import { pearlBoard } from './pearl';

const meta = { title: '공통/ViewerRoot' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const state = examples[0];

export const Boundary: Story = { render: () => {
  const [version, setVersion] = useState<number | null>(null);
  return <>
    <div className="story-viewer"><ViewerRoot state={state} onDraw={value => setVersion(value.version)} /></div>
    <GlobalPanels />
    <output data-version={version ?? ''}>apply(state): {version ?? '…'}</output>
  </>;
} };

export const Board: Story = { render: () => <>
  <div className="story-viewer"><ViewerRoot state={{ ...state, board: pearlBoard }} /></div>
  <GlobalPanels />
</> };
