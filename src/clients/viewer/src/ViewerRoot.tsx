import { useCallback, useRef, useState } from 'react';
import { attachPicture, gallery, openGallery, useGallery, useGalleryShown } from './app/gallery';
import { GalleryDetail } from './app/GalleryDetail';
import { railView } from './app/rail';
import { ViewerShell } from './app/ViewerShell';
import { findHosts } from './host';
import { BuildNotice } from './components/BuildNotice';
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
import { activeKey, type ViewerState } from './state';
import { Gallery, GalleryEntry } from './widgets/gallery';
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
  const { state, quickOpen, statusState = state, connection = null, draw = 0, onDraw, onReady } = props;
  const covered = useGalleryShown(state, connection);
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
  return <ViewerShell attach={attach} commit={commit} rail={state && railView(state, covered)}
    galleryEntry={<Entry on={covered} />} openFile={<QuickOpenToggle quickOpen={quickOpen} />}
    controls={hosts && <><StatusPill state={statusState} connection={connection} bar={hosts.bar} /><HelpButton /></>}
    notice={hosts && <BuildNotice pending={!!state?.buildPending} />}
    board={<PreviewBoard board={state?.board ?? null} screen={state?.screen ?? null} covered={covered} swapImage={swapImage} actions={props.board} />}
    capsule={hosts && <NotificationCapsule />}>
    {hosts && <Screens {...props} hosts={hosts} covered={covered} />}
  </ViewerShell>;
}

function Entry({ on }: { on: boolean }) {
  const { files, ready } = useGallery();
  return <GalleryEntry on={on} count={ready && files ? files.length : null} onOpen={openGallery} />;
}

function Screens({ state, quickOpen, covered, app = null, shortcuts = [], hosts, workspace, dock, point }:
  ViewerProps & { hosts: ReturnType<typeof findHosts>; covered: boolean }) {
  const boardTab = state?.screen === 'board' || state?.screen === 'vacant' ? activeKey(state) : null;
  const screen = covered ? 'gallery' : state?.screen ?? null;
  return <>
    <ProjectHeader header={state?.header ?? null} tabs={state?.tabs ?? []} app={app} iconUrl={app?.iconUrl} host={hosts.app} brand={hosts.brand} />
    <StaleBanner rows={state?.stale ?? null} host={hosts.stale} />
    <Gallery gallery={gallery} shown={covered} boardTab={boardTab} attach={attachPicture} />
    <GalleryDetail shown={covered} />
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
