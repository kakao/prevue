import { useCallback, useState, type ReactNode } from 'react';
import '../static/style.css';
import '../static/resize.css';
import { catalog, createResizeScene, DOCK_START, type DockView, type SceneDock } from '../src/app/runtime/resize-scene';
import { createWorkspaceStores, WorkspaceStoresContext, type WorkspaceInitial } from '../src/widgets/workspace';
import { createStore } from '../src/shared/lib/store';
import { examples } from './examples';
import { pearlBoard } from './pearl';

export const focusExample = examples[1], choiceExample = examples[3];
export const pearlCard = pearlBoard.groups[0].cards[0];

type ExampleProps = { initial?: WorkspaceInitial; children: ReactNode };

export function WorkspaceExample({ initial, children }: ExampleProps) {
  const [stores] = useState(() => createWorkspaceStores(initial));
  return <WorkspaceStoresContext value={stores}>{children}</WorkspaceStoresContext>;
}

function attachWorkspace(node: HTMLDivElement | null) {
  if (!node) return;
  const body = node.ownerDocument.body;
  if (body.classList.contains('ws')) return;
  body.classList.add('ws');
  return () => body.classList.remove('ws');
}

export function WorkspaceBody({ initial, children }: ExampleProps) {
  return <WorkspaceExample initial={initial}><div ref={attachWorkspace} className="story-panel">{children}</div></WorkspaceExample>;
}

export function idleDock(view: Partial<DockView> = {}): SceneDock {
  const store = createStore<DockView>({ ...DOCK_START, ...view }), none = () => {};
  return { catalog, view: store, pick: none, orient: none, fold: none, hinge: none, cancelRuler: none, grab: none, drag: none, release: none, step: none, lock: none };
}

export function useLiveScene() {
  const [dock, setDock] = useState<SceneDock>();
  const attach = useCallback((node: HTMLElement | null) => {
    const root = node?.querySelector<HTMLElement>('#resizeScene'), stage = node?.querySelector('#stage');
    if (!root || !stage) return;
    const wrap = root.closest('.wrap')!;
    document.body.classList.add('resizing-ui');
    wrap.classList.add('resize-wrap');
    stage.classList.add('resize-hidden');
    root.classList.add('await-live');
    const scene = createResizeScene(root, { request: sel => { const size = scene.sizeOf(sel); if (size) scene.update({ sel, ...size }); return Promise.resolve('sent'); }, layout() {} });
    const image = { url: pearlCard.imageUrl!, dpW: pearlCard.widthDp!, dpH: pearlCard.heightDp!, edge: 'var(--surface-container)' };
    scene.setOriginal(image.dpW, image.dpH, image, true);
    scene.image('original', image);
    scene.enable(true);
    scene.update({ sel: 'original', w: image.dpW, h: image.dpH }, true);
    setDock(scene.dock);
    return () => {
      scene.enable(false);
      root.classList.remove('await-live');
      stage.classList.remove('resize-hidden');
      wrap.classList.remove('resize-wrap');
      document.body.classList.remove('resizing-ui');
    };
  }, []);
  return { attach, dock };
}
