import { memo, type ReactNode, type Ref } from 'react';
import { WorkspacePanel, WorkspaceStage, zoomHost } from '../components/WorkspaceShell';
import { useMessages } from '../messages';
import { Glyph } from '../preparation/PreparationScene';

const Stage = memo(WorkspaceStage);

export function ViewerShell({ attach, commit, busy, stale, version, project, controls, banner, notice, children, capsule }: {
  attach?: Ref<HTMLElement>;
  commit?: Ref<HTMLElement>;
  busy?: boolean;
  stale?: boolean;
  version?: string;
  project?: ReactNode;
  controls?: ReactNode;
  banner?: ReactNode;
  notice?: ReactNode;
  children?: ReactNode;
  capsule?: ReactNode;
}) {
  const { phrase } = useMessages();
  return <>
    <header className={busy ? 'bar busy' : 'bar'} id="bar" ref={attach}>
      <div className="bar-row">
        <div className="bar-l">
          <button className="icon-btn rail-toggle" id="railToggle" type="button" aria-controls="rail" aria-expanded="false"
            data-t-aria-label="rail.toggle" aria-label={phrase('rail.toggle')} data-t-data-tip="rail.toggle" data-tip={phrase('rail.toggle')}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
              <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.25" />
              <path d="M6 2.75v10.5M3.5 5.5h1M3.5 7.5h1" strokeLinecap="round" />
            </svg>
          </button>
          <button className="back" id="back" type="button" hidden />
        </div>
        <div className="ws-title" id="wsTitle" hidden />
        <div className="bar-r" id="barR">{controls}</div>
      </div>
      <div className="progress" />
    </header>
    <nav className="rail" id="rail" data-t-aria-label="rail.title" aria-label={phrase('rail.title')} hidden>
      {project}
      <button className="rail-all" id="railAll" type="button" />
      <button className="rail-open" id="railOpen" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="qoSheet" />
      <h4 className="rail-h" data-t="rail.title">{phrase('rail.title')}</h4>
      <div className="rail-list" id="railList" role="tablist" aria-orientation="vertical" />
      <p className="rail-empty" id="railEmpty" data-t="rail.empty" hidden>{phrase('rail.empty')}</p>
      <span className="brand" id="brand" data-tip={version ? `Prevue ${version}` : 'Prevue'}><Glyph /><span className="brand-name">Prevue</span></span>
    </nav>
    <div className="rail-scrim" id="railScrim" aria-hidden="true" />
    {banner}
    {notice}
    <main ref={commit} data-stale={stale || undefined}>
      {children}
      <section id="boardView" hidden><div className="board" id="cards" /></section>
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
    <div className="qo-curtain" id="qoCurtain" hidden />
    <div className="qo-sheet" id="qoSheet" hidden />
  </>;
}
