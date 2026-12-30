import type { RailHosts } from './components/FileRail';
import type { BoardHosts } from './components/PreviewBoard';
import type { QuickOpenHosts } from './components/QuickOpen';
import type { WorkspaceHeaderHosts, WorkspaceHosts } from './components/Workspace';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Hosts = {
  bar: HTMLElement; brand: HTMLElement; app: HTMLElement;
  rail: RailHosts; stale: HTMLElement; board: BoardHosts; quickOpen: QuickOpenHosts; help: HTMLElement;
  vacant: HTMLElement; workspace: WorkspaceHosts; workspaceHeader: WorkspaceHeaderHosts; chooser: HTMLElement;
};

export function findHosts(viewer: HTMLElement): Hosts {
  const $ = (id: string) => viewer.querySelector<HTMLElement>('#' + id)!;
  const panel = (id: string) => viewer.parentElement!.querySelector<HTMLElement>(':scope > #' + id)!;
  return {
    bar: $('bar'), brand: $('brand'), app: $('app'),
    rail: { rail: $('rail'), list: $('railList'), empty: $('railEmpty'), open: $('railOpen'), all: $('railAll'), toggle: $('railToggle'), scrim: $('railScrim') },
    stale: $('staleBar'), board: { view: $('boardView'), cards: $('cards') },
    quickOpen: { sheet: panel('qoSheet'), curtain: panel('qoCurtain') }, help: panel('help'),
    vacant: $('vacantView'), chooser: panel('chooser'),
    workspaceHeader: { back: $('back'), title: $('wsTitle') },
    workspace: {
      view: $('focusView'), panel: $('panel'), menu: $('pnFold'), posture: $('devCtl'), sliders: $('pnSl'), systemUi: $('sysUiCtl'),
      inset: $('insetOverlay'), insetMarks: $('insetMarks'), zoom: $('zoomCtl'), loading: $('workspaceLoading'),
    },
  };
}

export function useHost<T extends HTMLElement>(given?: T | null) {
  const [own, setOwn] = useState<T | null>(null);
  const element = given ?? own;
  const place = (body: ReactNode, shell: (ref: (node: T | null) => void, body: ReactNode) => ReactNode) =>
    given ? createPortal(body, given) : shell(setOwn, body);
  return { element, place };
}

// 외부: React 는 그린 요소에 내부 키(__reactFiber$… · __reactProps$…)를 열거되는 속성으로 단다. 브라우저 검사(CDP)가
// 그 요소를 값으로 돌려받으면 파이버 사슬을 따라가다 "Object reference chain is too long"으로 실패한다. 값은 그대로 두고 열거만 끈다.
export function hideReactKeys(element: Element) {
  for (const key of Object.keys(element)) if (key.startsWith('__react')) Object.defineProperty(element, key, { enumerable: false });
}
