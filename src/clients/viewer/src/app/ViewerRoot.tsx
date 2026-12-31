import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { attachPicture, gallery, openGallery, useGalleryShown, usePreviewFiles } from './gallery';
import { GalleryDetail } from './GalleryDetail';
import type { AppInfo } from './loadApp';
import { copyText, revealProject } from './project-actions';
import { railView } from './rail';
import { ViewerShell, workspaceView, type WorkspaceActions } from '../pages/viewer';
import { HelpButton, ShortcutHelp } from '../features/shortcut-help';
import { QuickOpen, QuickOpenToggle, type QuickOpenModel } from '../features/quick-open';
import { ChoicePopover, PointOverlay, type PointActions } from '../widgets/point';
import { useMessages } from '../shared/i18n/context';
import { access } from './runtime/access';
import { capsuleContent, dismissToast, subscribeCapsule } from './runtime/capsule';
import type { Connection } from './session';
import { TooltipLayer } from '../shared/ui/Tooltip';
import type { ShortcutGroup } from './shortcuts';
import { swapImage } from './runtime/motion';
import { activeKey, type ViewerState } from '../entities/session';
import { Gallery, GalleryEntry } from '../widgets/gallery';
import { NotificationCapsule } from '../widgets/notification-capsule';
import { PreviewBoard, type BoardActions } from '../widgets/preview-board';
import { ProjectHeader } from '../widgets/project-header';
import { BuildNotice, StaleBanner, StatusPill, statusOf } from '../widgets/session-status';
import { VacantTab } from '../widgets/vacant-tab';
import type { SceneDock } from '../widgets/workspace';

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
  const { state, quickOpen, statusState = state, connection = null, app = null, draw = 0, onDraw, onReady, workspace, dock } = props;
  const { phrase, serverText } = useMessages();
  const covered = useGalleryShown(state, connection);
  const [signal, setSignal] = useState<AbortSignal>();
  const attach = useCallback((bar: HTMLElement | null) => {
    if (!bar) return;
    const lifetime = new AbortController();
    setSignal(lifetime.signal);
    const stop = onReady?.();
    return () => { lifetime.abort(); stop?.(); };
  }, [onReady]);
  const lastDraw = useRef<number | null>(null);
  const commit = useCallback((main: HTMLElement | null) => {
    if (!main || !signal || !state || !onDraw || lastDraw.current === draw) return;
    lastDraw.current = draw;
    onDraw(state);
  }, [signal, state, draw, onDraw]);
  const header = state?.header ?? null;
  const name = header ? app?.name || header.repoLeaf : '';
  const tab = state?.tabs.find(tab => tab.active);
  return <ViewerShell attach={attach} commit={commit} version={app?.prevue} rail={state && railView(state, covered)}
    galleryEntry={<Entry on={covered} />} openFile={<QuickOpenToggle quickOpen={quickOpen} />}
    busy={statusOf(statusState, connection) === 'busy'} stale={!!state?.stale.length}
    project={signal && <>
      {header && <title>{tab ? `${tab.name} — ${name}` : name}</title>}
      <ProjectHeader header={header} name={name} iconUrl={app?.icon ? app.iconUrl : undefined} canReveal={!app || !!app.reveal}
        phrase={phrase} onCopy={(text, notice) => copyText(text, notice, signal)} onReveal={revealProject} />
    </>}
    controls={signal && <>
      <StatusPill state={statusState} connection={connection} address={access ? `127.0.0.1:${access.port}` : location.host} phrase={phrase} serverText={serverText} />
      <HelpButton label={phrase('header.help')} tip={phrase('header.help.tip')} />
    </>}
    banner={signal && <StaleBanner rows={state?.stale ?? NOTHING_STALE} serverText={serverText} />}
    notice={signal && <BuildNotice pending={!!state?.buildPending} text={phrase('build.notice')} />}
    board={<PreviewBoard board={state?.board ?? null} screen={state?.screen ?? null} covered={covered} swapImage={swapImage} actions={props.board} />}
    capsule={signal && <Notifications />}
    workspace={workspaceView(signal ? state : null)} dock={dock} actions={workspace}>
    {signal && <Screens {...props} covered={covered} />}
  </ViewerShell>;
}

function Notifications() {
  const { phrase } = useMessages();
  const { toasts } = useSyncExternalStore(subscribeCapsule, capsuleContent);
  return <NotificationCapsule toasts={toasts} dismissLabel={phrase('capsule.dismiss')} onDismiss={dismissToast} />;
}

function Entry({ on }: { on: boolean }) {
  const { files, ready } = usePreviewFiles();
  return <GalleryEntry on={on} count={ready && files ? files.length : null} onOpen={openGallery} />;
}

function Screens({ state, quickOpen, covered, shortcuts = [], point }:
  ViewerProps & { covered: boolean }) {
  const { phrase, serverText } = useMessages();
  const boardTab = state?.screen === 'board' || state?.screen === 'vacant' ? activeKey(state) : null;
  const screen = covered ? 'gallery' : state?.screen ?? null;
  return <>
    <Gallery gallery={gallery} shown={covered} boardTab={boardTab} attach={attachPicture} />
    <GalleryDetail shown={covered} />
    <VacantTab shown={screen === 'vacant'} message={serverText(state?.vacant ?? null)} hint={phrase('vacant.hint')} />
    <QuickOpen quickOpen={quickOpen} />
    <PointOverlay actions={point} />
    <ChoicePopover choice={state?.choice ?? null} repo={state?.header?.repo} actions={point} />
    <ShortcutHelp title={phrase('help.title')} table={shortcuts} />
    <TooltipLayer />
  </>;
}
