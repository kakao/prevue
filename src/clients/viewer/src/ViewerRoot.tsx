import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { attachPicture, gallery, openGallery, useGallery, useGalleryShown } from './app/gallery';
import { GalleryDetail } from './app/GalleryDetail';
import type { AppInfo } from './app/loadApp';
import { copyText, revealProject } from './app/project-actions';
import { railView } from './app/rail';
import { ViewerShell } from './app/ViewerShell';
import { findHosts } from './host';
import { HelpButton, ShortcutHelp } from './features/shortcut-help';
import { QuickOpen, QuickOpenToggle, type QuickOpenModel } from './features/quick-open';
import { ChoicePopover, PointOverlay, type PointActions } from './components/PointOverlay';
import { Workspace, WorkspaceHeader, type WorkspaceActions } from './components/Workspace';
import { useMessages } from './messages';
import { access } from './runtime/access';
import { capsuleContent, dismissToast, subscribeCapsule } from './runtime/capsule';
import type { Connection } from './session';
import { TooltipLayer } from './shared/ui/Tooltip';
import type { ShortcutGroup } from './shortcuts';
import { swapImage } from './runtime/motion';
import type { SceneDock } from './runtime/resize-scene';
import { activeKey, type ViewerState } from './state';
import { Gallery, GalleryEntry } from './widgets/gallery';
import { NotificationCapsule } from './widgets/notification-capsule';
import { PreviewBoard, type BoardActions } from './widgets/preview-board';
import { ProjectHeader } from './widgets/project-header';
import { BuildNotice, StaleBanner, StatusPill, statusOf } from './widgets/session-status';
import { VacantTab } from './widgets/vacant-tab';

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

const NOTHING_STALE: ViewerState['stale'] = [];

export function ViewerRoot(props: ViewerProps) {
  const { state, quickOpen, statusState = state, connection = null, app = null, draw = 0, onDraw, onReady } = props;
  const { phrase, serverText } = useMessages();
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
  const header = state?.header ?? null;
  const name = header ? app?.name || header.repoLeaf : '';
  const tab = state?.tabs.find(tab => tab.active);
  return <ViewerShell attach={attach} commit={commit} version={app?.prevue} rail={state && railView(state, covered)}
    galleryEntry={<Entry on={covered} />} openFile={<QuickOpenToggle quickOpen={quickOpen} />}
    busy={statusOf(statusState, connection) === 'busy'} stale={!!state?.stale.length}
    project={hosts && <>
      {header && <title>{tab ? `${tab.name} — ${name}` : name}</title>}
      <ProjectHeader header={header} name={name} iconUrl={app?.icon ? app.iconUrl : undefined} canReveal={!app || !!app.reveal}
        phrase={phrase} onCopy={copyText} onReveal={revealProject} />
    </>}
    controls={hosts && <>
      <StatusPill state={statusState} connection={connection} address={access ? `127.0.0.1:${access.port}` : location.host} phrase={phrase} serverText={serverText} />
      <HelpButton label={phrase('header.help')} tip={phrase('header.help.tip')} />
    </>}
    banner={hosts && <StaleBanner rows={state?.stale ?? NOTHING_STALE} serverText={serverText} />}
    notice={hosts && <BuildNotice pending={!!state?.buildPending} text={phrase('build.notice')} />}
    board={<PreviewBoard board={state?.board ?? null} screen={state?.screen ?? null} covered={covered} swapImage={swapImage} actions={props.board} />}
    capsule={hosts && <Notifications />}>
    {hosts && <Screens {...props} hosts={hosts} covered={covered} />}
  </ViewerShell>;
}

function Notifications() {
  const { phrase } = useMessages();
  const { toasts } = useSyncExternalStore(subscribeCapsule, capsuleContent);
  return <NotificationCapsule toasts={toasts} dismissLabel={phrase('capsule.dismiss')} onDismiss={dismissToast} />;
}

function Entry({ on }: { on: boolean }) {
  const { files, ready } = useGallery();
  return <GalleryEntry on={on} count={ready && files ? files.length : null} onOpen={openGallery} />;
}

function Screens({ state, quickOpen, covered, shortcuts = [], hosts, workspace, dock, point }:
  ViewerProps & { hosts: ReturnType<typeof findHosts>; covered: boolean }) {
  const { phrase, serverText } = useMessages();
  const boardTab = state?.screen === 'board' || state?.screen === 'vacant' ? activeKey(state) : null;
  const screen = covered ? 'gallery' : state?.screen ?? null;
  return <>
    <Gallery gallery={gallery} shown={covered} boardTab={boardTab} attach={attachPicture} />
    <GalleryDetail shown={covered} />
    <VacantTab shown={screen === 'vacant'} message={serverText(state?.vacant ?? null)} hint={phrase('vacant.hint')} />
    <QuickOpen quickOpen={quickOpen} />
    <Workspace screen={state?.screen ?? null} systemUi={state?.focus?.systemUi ?? null} deviceInsets={state?.focus?.deviceInsets ?? null} size={state?.focus?.size ?? null} hosts={hosts.workspace} actions={workspace} dock={dock} />
    <WorkspaceHeader state={state} hosts={hosts.workspaceHeader} actions={workspace} />
    <PointOverlay actions={point} />
    <ChoicePopover choice={state?.choice ?? null} repo={state?.header?.repo} host={hosts.chooser} actions={point} />
    <ShortcutHelp title={phrase('help.title')} table={shortcuts} />
    <TooltipLayer />
  </>;
}
