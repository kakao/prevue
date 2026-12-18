import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useRef, useState } from 'react';
import '../static/style.css';
import '../static/resize.css';
import page from '../../../../build/plugin/viewer/index.html?raw';
import { findHosts, ViewerRoot, type Hosts } from '../src/ViewerRoot';
import type { ViewerState } from '../src/state';
import { examples } from './examples';
import { pearlBoard } from './pearl';
import { applyStrings } from './strings';

const meta = { title: '공통/ViewerRoot' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const state = examples[0];
export const Boundary: Story = { render: () => {
  const [version, setVersion] = useState<number | null>(null);
  return <div><ViewerRoot state={state} afterCommit={value => setVersion(value.version)} /><output data-version={version ?? ''}>apply(state): {version ?? '…'}</output></div>;
} };

const body = new DOMParser().parseFromString(page, 'text/html').body;
for (const script of body.querySelectorAll('script')) script.remove();

function Viewer({ state }: { state: ViewerState }) {
  const shell = useRef<HTMLDivElement>(null);
  const [hosts, setHosts] = useState<Hosts>();
  useLayoutEffect(() => {
    shell.current!.innerHTML = body.innerHTML;
    applyStrings(shell.current!);
    setHosts(findHosts());
    return () => { shell.current?.replaceChildren(); };
  }, []);
  return <><div ref={shell} className="story-viewer" />{hosts && <ViewerRoot state={state} hosts={hosts} afterCommit={() => {}} />}</>;
}

export const Board: Story = { render: () => <Viewer state={{ ...state, board: pearlBoard }} /> };
