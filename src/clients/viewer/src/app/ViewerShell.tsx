import type { ReactNode, Ref } from 'react';
import { QuickOpenButton } from '../features/quick-open';
import { useMessages } from '../messages';
import { BoardFrame } from '../widgets/preview-board';
import { Glyph } from '../preparation/PreparationScene';
import { FileRail, RailToggle, type RailView } from '../widgets/file-rail';
import { WorkspaceBack, WorkspacePanel, WorkspaceStage, WorkspaceTitle, ZoomControls, type SceneDock, type ZoomActions } from '../widgets/workspace';
import type { WorkspaceView } from './workspace-view';

export type WorkspaceActions = ZoomActions & { exit(): void; pickSystemUi(choice: string): void };

export function ViewerShell({ attach, commit, rail = null, openFile = <QuickOpenButton />, controls, notice, board = <BoardFrame />, children, capsule, workspace = null, dock, actions }: {
  attach?: Ref<HTMLElement>;
  commit?: Ref<HTMLElement>;
  rail?: RailView | null;
  openFile?: ReactNode;
  controls?: ReactNode;
  notice?: ReactNode;
  board?: ReactNode;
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
          <RailToggle phrase={phrase} />
          <WorkspaceBack header={header} onExit={actions?.exit} />
        </div>
        <WorkspaceTitle header={header} />
        <div className="bar-r" id="barR">{controls}</div>
      </div>
      <div className="progress" />
    </header>
    <FileRail view={rail} phrase={phrase} footer={<span className="brand" id="brand" data-tip="Prevue"><Glyph /><span className="brand-name">Prevue</span></span>}>
      <div className="app" id="app" />
      <button className="rail-all" id="railAll" type="button" />
      {openFile}
    </FileRail>
    <div className="stalebar" id="staleBar" />
    {notice}
    <main ref={commit}>
      {children}
      <section id="vacantView" className="vacant" hidden />
      {board}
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
