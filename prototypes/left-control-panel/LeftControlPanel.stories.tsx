import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import '../../viewer-src/static/style.css';
import '../../viewer-src/static/resize.css';
import './left-control-panel.css';
import { CustomSizeSliders, DevicePosture, SizePicker } from '../../viewer-src/src/components/Dock';
import { SystemUiControl, Workspace, WorkspaceLoading, ZoomControls } from '../../viewer-src/src/components/Workspace';
import { WorkspaceStage } from '../../viewer-src/src/components/WorkspaceShell';
import { createResizeScene, type SceneDock } from '../../viewer-src/src/runtime/resize-scene';
import { createStore } from '../../viewer-src/src/runtime/store';
import { examples } from '../../viewer-src/stories/examples';
import { pearlCard } from '../../viewer-src/stories/workspace';

type Layout = 'all' | 'split' | 'dock';
type Back = 'below' | 'inside';
type Args = { layout: Layout; back: Back; width: 200 | 280; breakpoint: number; reclaim: boolean };

const systemUi = examples[1].focus?.systemUi ?? null;
const readout = createStore({ s: 0, sel: '', w: 0, h: 0 });

function useNarrow(breakpoint: number) {
  const query = `(width < ${breakpoint}px)`;
  const subscribe = (on: () => void) => { const m = matchMedia(query); m.addEventListener('change', on); return () => m.removeEventListener('change', on); };
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

function useScene() {
  const [dock, setDock] = useState<SceneDock>();
  useLayoutEffect(() => {
    const root = document.getElementById('resizeScene'), stage = document.getElementById('stage');
    if (!root || !stage) return;
    document.body.classList.add('resizing-ui', 'ws'); root.parentElement!.classList.add('resize-wrap'); stage.classList.add('resize-hidden');
    root.classList.add('await-live');
    let sel = 'original';
    const scene = createResizeScene(root, {
      request: next => { const size = scene.sizeOf(next); if (size) { sel = next; scene.update({ sel: next, ...size }); } return Promise.resolve(true); },
      layout: ({ s }) => {
        const r = { s: Math.round(s * 1000) / 1000, sel, w: root.clientWidth, h: root.clientHeight }, was = readout.get();
        if (r.s !== was.s || r.sel !== was.sel || r.w !== was.w || r.h !== was.h) readout.set(r);
      },
    });
    const image = { url: pearlCard.imageUrl!, dpW: pearlCard.widthDp!, dpH: pearlCard.heightDp!, edge: 'var(--surface-container)' };
    scene.setOriginal(image.dpW, image.dpH, image);
    scene.image('original', image);
    scene.enable(true);
    scene.update({ sel: 'original', w: image.dpW, h: image.dpH }, true);
    const watch = new ResizeObserver(() => scene.relayout());
    watch.observe(root);
    setDock(scene.dock);
    return () => { watch.disconnect(); scene.enable(false); document.body.classList.remove('resizing-ui', 'ws'); };
  }, []);
  return dock;
}

function Readout({ shown, reclaim }: { shown: Layout; reclaim: boolean }) {
  const r = useSyncExternalStore(readout.subscribe, readout.get);
  return <output className="lcp-readout" data-scale={r.s} data-sel={r.sel}>
    <b>×{r.s.toFixed(3)}</b> {r.sel} · {shown}{reclaim ? ' · +88' : ''} · {innerWidth}×{innerHeight} · plate {r.w}×{r.h}
  </output>;
}

const BACK = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>;
const BackButton = () => <button className="back" type="button">{BACK}<span>PearlPreviews</span></button>;

function Stage({ children }: { children?: ReactNode }) {
  return <section id="focusView"><WorkspaceStage loading={<WorkspaceLoading />} />{children}</section>;
}

function Mockup({ layout, back, width, breakpoint, reclaim }: Args) {
  const narrow = useNarrow(breakpoint);
  const shown: Layout = narrow ? 'dock' : layout;
  return <div className={`story-viewer lcp lcp-${shown} lcp-back-${back} lcp-w${width}${reclaim ? ' lcp-reclaim' : ''}`} key={`${shown}-${back}-${width}-${reclaim}`}>
    <Live layout={shown} back={back} />
    <Readout shown={shown} reclaim={reclaim} />
  </div>;
}

function Live({ layout, back }: { layout: Layout; back: Back }) {
  const dock = useScene();
  const capsule = <div className="lcp-cap"><BackButton /></div>;
  if (layout === 'dock') return <>{capsule}<div className="lcp-body"><Workspace screen="focus" systemUi={systemUi} dock={dock} /></div></>;
  const tail = <>
    {dock && <DevicePosture dock={dock} />}
    {dock && <CustomSizeSliders dock={dock} />}
    <SystemUiControl systemUi={systemUi} />
    <ZoomControls />
  </>;
  return <>
    {back === 'below' && capsule}
    <aside className="lcp-panel" aria-label="Controls">
      {back === 'inside' && <div className="lcp-head"><BackButton /></div>}
      {dock && <SizePicker dock={dock} />}
      {layout === 'all' && <div className="lcp-tools">{tail}</div>}
    </aside>
    <div className="lcp-body"><Stage /></div>
    {layout === 'split' && <div className="panel lcp-mini" role="toolbar" aria-label="View">{tail}</div>}
  </>;
}

const meta = {
  title: '시안/왼쪽 조작 패널',
  args: { layout: 'all', back: 'below', width: 280, breakpoint: 900, reclaim: false },
  argTypes: {
    layout: { control: 'inline-radio', options: ['all', 'split', 'dock'] },
    back: { control: 'inline-radio', options: ['below', 'inside'] },
    width: { control: 'inline-radio', options: [200, 280] },
    breakpoint: { control: 'number' },
    reclaim: { control: 'boolean' },
  },
  parameters: { layout: 'fullscreen' },
  render: args => <Mockup {...args} />,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

export const AllInPanel: Story = {};
export const Split: Story = { args: { layout: 'split' } };
export const CurrentDock: Story = { args: { layout: 'dock' } };
