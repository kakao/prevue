import { useCallback, useRef, useState } from 'react';
import { ViewerShell } from './app/ViewerShell';
import { findHosts } from './host';
import { BuildNotice } from './components/BuildNotice';
import { FileRail } from './components/FileRail';
import { Gallery, GalleryEntry } from './components/Gallery';
import { useGalleryShown, useLayer } from './gallery/layer';
import { ProjectHeader, type AppInfo } from './components/ProjectHeader';
import { HelpButton, ShortcutHelp } from './components/ShortcutHelp';
import { NotificationCapsule } from './components/NotificationCapsule';
import { QuickOpen, QuickOpenToggle, type QuickOpenModel } from './features/quick-open';
import { StaleBanner } from './components/StaleBanner';
import { StatusPill } from './components/StatusPill';
import { TooltipLayer } from './components/Tooltip';
import { ChoicePopover, PointOverlay, type PointActions } from './components/PointOverlay';
import { VacantTab } from './components/VacantTab';
import { Workspace, WorkspaceHeader, type WorkspaceActions } from './components/Workspace';
import type { Connection } from './session';
import type { ShortcutGroup } from './shortcuts';
import { swapImage } from './runtime/motion';
import type { SceneDock } from './runtime/resize-scene';
import type { ViewerState } from './state';
import { PreviewBoard, type BoardActions } from './widgets/preview-board';

type ViewerProps = {
  state: ViewerState | null;
  quickOpen: QuickOpenModel;
  draw?: number;
  statusState?: ViewerState | null;
  connection?: Connection | null;
  app?: AppInfo | null;
  shortcuts?: ShortcutGroup[];
  board?: BoardActions;
  workspace?: WorkspaceActions;
  dock?: SceneDock;
  point?: PointActions;
  onReady?: () => () => void;
  onDraw?: (state: ViewerState) => void;
};

export function ViewerRoot(props: ViewerProps) {
  const { state, quickOpen, statusState = state, connection, draw = 0, onDraw, onReady } = props;
  const [hosts, setHosts] = useState<ReturnType<typeof findHosts>>();
  const attach = useCallback((bar: HTMLElement | null) => {
    if (!bar) return;
    setHosts(findHosts(bar.parentElement!));
    return onReady?.();
  }, [onReady]);
  const lastDraw = useRef<number | null>(null);
  const commit = useCallback((main: HTMLElement | null) => {
    if (!main || !hosts || !state || !onDraw || lastDraw.current === draw) return;
    lastDraw.current = draw;
    onDraw(state);
  }, [hosts, state, draw, onDraw]);
  return <ViewerShell attach={attach} commit={commit} openFile={<QuickOpenToggle quickOpen={quickOpen} />}
    controls={hosts && <><StatusPill state={statusState} connection={connection} bar={hosts.bar} /><HelpButton /></>}
    notice={hosts && <BuildNotice pending={!!state?.buildPending} />}
    board={hosts && <Board state={state} connection={connection} actions={props.board} />}
    capsule={hosts && <NotificationCapsule />}>
    {hosts && <Screens {...props} hosts={hosts} />}
  </ViewerShell>;
}

function Board({ state, connection = null, actions }: Pick<ViewerProps, 'state' | 'connection'> & { actions?: BoardActions }) {
  const covered = useGalleryShown(state, connection);
  return <PreviewBoard board={state?.board ?? null} screen={state?.screen ?? null} covered={covered} swapImage={swapImage} actions={actions} />;
}

function Screens({ state, quickOpen, draw = 0, connection = null, app = null, shortcuts = [], hosts, workspace, dock, point }:
  ViewerProps & { hosts: ReturnType<typeof findHosts> }) {
  const gallery = useGalleryShown(state, connection);
  const { files, ready } = useLayer();
  const screen = gallery ? 'gallery' : state?.screen ?? null;
  return <>
    <ProjectHeader header={state?.header ?? null} tabs={state?.tabs ?? []} app={app} iconUrl={app?.iconUrl} host={hosts.app} brand={hosts.brand} />
    <FileRail tabs={state?.tabs ?? null} screen={state?.screen ?? null} gallery={gallery} hosts={hosts.rail} />
    <GalleryEntry on={gallery} count={ready ? files?.length ?? null : null} host={hosts.rail.all} />
    <StaleBanner rows={state?.stale ?? null} host={hosts.stale} />
    <Gallery shown={gallery} state={state} draw={draw} />
    <QuickOpen quickOpen={quickOpen} />
    <VacantTab screen={screen} vacant={state?.vacant ?? null} host={hosts.vacant} />
    <Workspace screen={state?.screen ?? null} systemUi={state?.focus?.systemUi ?? null} deviceInsets={state?.focus?.deviceInsets ?? null} size={state?.focus?.size ?? null} hosts={hosts.workspace} actions={workspace} dock={dock} />
    <WorkspaceHeader state={state} hosts={hosts.workspaceHeader} actions={workspace} />
    <PointOverlay actions={point} />
    <ChoicePopover choice={state?.choice ?? null} repo={state?.header?.repo} host={hosts.chooser} actions={point} />
    <ShortcutHelp table={shortcuts} host={hosts.help} />
    <TooltipLayer />
  </>;
}
