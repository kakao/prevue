import type { SystemUiChoice } from '../entities/session';
import type { ReactNode, Ref } from 'react';
import { QuickOpenButton } from '../features/quick-open';
import { useMessages } from '../messages';
import { BoardFrame } from '../widgets/preview-board';
import { Glyph } from '../preparation/PreparationScene';
import { FileRail, RailToggle, type RailView } from '../widgets/file-rail';
import { GalleryEntry } from '../widgets/gallery';
import { WorkspaceBack, WorkspacePanel, WorkspaceStage, WorkspaceTitle, ZoomControls, type SceneDock, type ZoomActions } from '../widgets/workspace';
import type { WorkspaceView } from './workspace-view';

export type WorkspaceActions = ZoomActions & { exit(): void; pickSystemUi(choice: SystemUiChoice): void };

export function ViewerShell({ attach, commit, busy, stale, version, rail = null, project, galleryEntry = <GalleryEntry />, openFile = <QuickOpenButton />, controls, banner, notice, board = <BoardFrame />, children, capsule, workspace = null, dock, actions }: {
  attach?: Ref<HTMLElement>;
  commit?: Ref<HTMLElement>;
  busy?: boolean;
  stale?: boolean;
  version?: string;
  rail?: RailView | null;
  project?: ReactNode;
  galleryEntry?: ReactNode;
  openFile?: ReactNode;
  controls?: ReactNode;
  banner?: ReactNode;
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
    <header className={busy ? 'bar busy' : 'bar'} id="bar" ref={attach}>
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
    <FileRail view={rail} phrase={phrase} footer={<span className="brand" id="brand" data-tip={version ? `Prevue ${version}` : 'Prevue'}><Glyph /><span className="brand-name">Prevue</span></span>}>
      {project}
      {galleryEntry}
      {openFile}
    </FileRail>
    {banner}
    {notice}
    <main ref={commit} data-stale={stale || undefined}>
      {children}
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
  </>;
}
