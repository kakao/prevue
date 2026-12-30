import { memo, type ReactNode, type Ref } from 'react';
import { WorkspacePanel, WorkspaceStage, zoomHost } from '../components/WorkspaceShell';
import { QuickOpenButton } from '../features/quick-open';
import { useMessages } from '../messages';
import { BoardFrame } from '../widgets/preview-board';
import { Glyph } from '../preparation/PreparationScene';
import { FileRail, RailToggle, type RailView } from '../widgets/file-rail';
import { GalleryEntry } from '../widgets/gallery';

const Stage = memo(WorkspaceStage);

export function ViewerShell({ attach, commit, busy, stale, version, rail = null, project, galleryEntry = <GalleryEntry />, openFile = <QuickOpenButton />, controls, banner, notice, board = <BoardFrame />, children, capsule }: {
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
}) {
  const { phrase } = useMessages();
  return <>
    <header className={busy ? 'bar busy' : 'bar'} id="bar" ref={attach}>
      <div className="bar-row">
        <div className="bar-l">
          <RailToggle phrase={phrase} />
          <button className="back" id="back" type="button" hidden />
        </div>
        <div className="ws-title" id="wsTitle" hidden />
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
      <section id="focusView" hidden><Stage /></section>
    </main>
    {capsule}
    <div className="panel" id="panel" role="toolbar" data-t-aria-label="panel.label" aria-label={phrase('panel.label')} hidden><WorkspacePanel /></div>
    {zoomHost(undefined, undefined, true)}
  </>;
}

export function GlobalPanels() {
  const { phrase } = useMessages();
  return <>
    <div className="chooser" id="chooser" role="dialog" data-t-aria-label="choose.label" aria-label={phrase('choose.label')} aria-hidden="true" />
  </>;
}
