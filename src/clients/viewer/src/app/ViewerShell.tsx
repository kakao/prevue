import type { ReactNode, Ref } from 'react';
import { QuickOpenButton } from '../features/quick-open';
import { useMessages } from '../messages';
import { Glyph } from '../preparation/PreparationScene';
import { WorkspaceBack, WorkspacePanel, WorkspaceStage, WorkspaceTitle, ZoomControls, type SceneDock, type ZoomActions } from '../widgets/workspace';
import type { WorkspaceView } from './workspace-view';

export type WorkspaceActions = ZoomActions & { exit(): void; pickSystemUi(choice: string): void };

export function ViewerShell({ attach, commit, openFile = <QuickOpenButton />, controls, notice, children, capsule, workspace = null, dock, actions }: {
  attach?: Ref<HTMLElement>;
  commit?: Ref<HTMLElement>;
  openFile?: ReactNode;
  controls?: ReactNode;
  notice?: ReactNode;
  children?: ReactNode;
  capsule?: ReactNode;
  workspace?: WorkspaceView | null;
  dock?: SceneDock;
  actions?: WorkspaceActions;
}) {
  const { phrase } = useMessages();
  const { header = null, systemUi, deviceInsets, size } = workspace ?? {};
  return <>
    <header className="bar" id="bar" ref={attach}>
      <div className="bar-row">
        <div className="bar-l">
          <button className="icon-btn rail-toggle" id="railToggle" type="button" aria-controls="rail" aria-expanded="false"
            data-t-aria-label="rail.toggle" aria-label={phrase('rail.toggle')} data-t-data-tip="rail.toggle" data-tip={phrase('rail.toggle')}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
              <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.25" />
              <path d="M6 2.75v10.5M3.5 5.5h1M3.5 7.5h1" strokeLinecap="round" />
            </svg>
          </button>
          <WorkspaceBack header={header} onExit={actions?.exit} />
        </div>
        <WorkspaceTitle header={header} />
        <div className="bar-r" id="barR">{controls}</div>
      </div>
      <div className="progress" />
    </header>
    <nav className="rail" id="rail" data-t-aria-label="rail.title" aria-label={phrase('rail.title')} hidden>
      <div className="app" id="app" />
      <button className="rail-all" id="railAll" type="button" />
      {openFile}
      <h4 className="rail-h" data-t="rail.title">{phrase('rail.title')}</h4>
      <div className="rail-list" id="railList" role="tablist" aria-orientation="vertical" />
      <p className="rail-empty" id="railEmpty" data-t="rail.empty" hidden>{phrase('rail.empty')}</p>
      <span className="brand" id="brand" data-tip="Prevue"><Glyph /><span className="brand-name">Prevue</span></span>
    </nav>
    <div className="rail-scrim" id="railScrim" aria-hidden="true" />
    <div className="stalebar" id="staleBar" />
    {notice}
    <main ref={commit}>
      {children}
      <section id="vacantView" className="vacant" hidden />
      <section id="boardView" hidden><div className="board" id="cards" /></section>
      <section id="focusView" hidden={!workspace}><WorkspaceStage deviceInsets={deviceInsets} size={size} /></section>
    </main>
    {capsule}
    <WorkspacePanel shown={!!workspace} dock={dock} systemUi={systemUi} deviceInsets={deviceInsets} onSystemUi={actions?.pickSystemUi} />
    <ZoomControls shown={!!workspace} ready={!!dock} actions={actions} />
  </>;
}

export function GlobalPanels() {
  const { phrase } = useMessages();
  return <>
    <div className="chooser" id="chooser" role="dialog" data-t-aria-label="choose.label" aria-label={phrase('choose.label')} aria-hidden="true" />
    <dialog className="scrim" id="help" />
  </>;
}
