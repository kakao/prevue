import { useSyncExternalStore, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { MessagesContext } from '../shared/i18n/context';
import { gallery, openGallery, watchGallery } from './gallery';
import { previewFiles } from './preview-files';
import { resetCapsule } from './runtime/capsule';
import { loadApp } from './loadApp';
import type { WorkspaceActions } from '../pages/viewer';
import { openFile, quickOpen } from './openFile';
import { followRail, jumpTab, stepTab, tabCount } from './rail';
import { serverText, phrase } from './runtime/strings';
import type { PointActions } from '../widgets/point';
import { prepareViewer } from './preparation/PreparationScreen';
import { helpOpen, toggleHelp } from '../features/shortcut-help';
import { drawScreens, startViewer } from './session';
import { installShortcuts, shortcutTable, type ShortcutActions } from './shortcuts';
import { watchInput } from './runtime/input';
import { session, store } from './runtime/store';
import { activeKey, type ViewerState } from '../entities/session';
import { ViewerRoot } from './ViewerRoot';
import { closeRailDrawer } from '../widgets/file-rail';
import { boardMarks, moveCursor, setCursor } from '../widgets/preview-board';
import { closeDirPop } from '../widgets/project-header';
import { menus } from '../widgets/workspace';
import { createWorkspace, enterFocus, exitFocus, findWorkspaceParts, pickSystemUi } from './workspace/focus';
import { cancelChoice, choose, clearPick, closeCard, followChooser, forgetPreviewIndex, jump, peekRow, pickRow, pointCard, watchBlankClicks } from './workspace/point';

type Bindings = Pick<ComponentProps<typeof ViewerRoot>, 'app' | 'onReady' | 'onDraw' | 'shortcuts' | 'board' | 'workspace' | 'dock' | 'point'>;

function ConnectedViewer(bindings: Bindings) {
  const { display, server, connection } = session;
  const screen = useSyncExternalStore(display.subscribe, display.getState, display.getState);
  const status = useSyncExternalStore(server.subscribe, connection, connection);
  return <ViewerRoot {...screen} {...bindings} quickOpen={quickOpen} connection={status} />;
}

function bindViewer(container: HTMLElement, signal: AbortSignal, render: (bindings: Bindings) => void) {
  watchInput(signal);
  watchGallery(signal);
  const preparation = prepareViewer(container, signal);
  const workspace = createWorkspace(findWorkspaceParts(container), signal);
  const renderScreens = (state: ViewerState) => {
    followRail(state);
    quickOpen.shown(activeKey(state), state.screen === 'empty');
    gallery.follow(activeKey(state), state.screen);
    drawScreens(workspace, state);
    preparation?.update(state);
  };
  const openCard = (index: number) => { setCursor(index); enterFocus(index); };
  const openCursor = () => { const { cursor } = boardMarks(); if (cursor !== null) openCard(cursor); };
  const workspaceActions: WorkspaceActions = {
    exit: exitFocus,
    zoomIn: workspace.zoomIn, zoomOut: workspace.zoomOut, zoomFit: workspace.zoomFit,
    zoomReal: workspace.zoomReal,
    pickSystemUi,
  };
  const pointActions: PointActions = { watchBlankClicks, choose, cancel: cancelChoice, follow: followChooser, pick: pickRow, peek: peekRow, jump: preview => jump(preview, openFile), close: clearPick };
  const actions: ShortcutActions = {
    screen: () => !store.st ? 'offline' : gallery.visible() ? 'gallery' : store.st.screen,
    tabCount, moveCursor, openCursor, exitFocus, openGallery, stepTab, jumpTab, helpOpen, toggleHelp,
    openQuickOpen: opener => quickOpen.open(opener instanceof HTMLElement && opener !== document.body ? opener : null),
    zoomIn: workspaceActions.zoomIn, zoomOut: workspaceActions.zoomOut, zoomFit: workspaceActions.zoomFit,
  };
  const shortcuts = shortcutTable(phrase, actions);
  const removeShortcuts = installShortcuts(shortcuts, actions, {
    chooserOpen: () => !!document.getElementById('chooser')?.classList.contains('on'),
    cancelChoice,
    closeZoomMenu: () => menus.close('zoom'),
    closeDeviceMenu: () => menus.close('orientation') || menus.close('device'),
    closeDirPop,
    closeRailDrawer,
    closeCard,
    closeSheet: gallery.closeSheet,
    sheetOpen: () => gallery.visible() && !!gallery.getState().sheet,
    openSheetFile: () => { document.querySelector<HTMLElement>('[data-sheet=panel][data-ready] [data-sheet=go]')?.click(); },
  });
  const bindings = { onDraw: renderScreens, shortcuts, board: { open: openCard, point: pointCard },
    workspace: workspaceActions, dock: workspace.dock, point: pointActions };
  flushSync(() => render(bindings));
  loadApp().then(app => { if (!signal.aborted) render({ ...bindings, app }); });
  const closeWhenLost = session.server.subscribe(() => { if (session.connection() === 'lost') quickOpen.close(); });
  const refreshFiles = () => {
    previewFiles.invalidate();
    forgetPreviewIndex();
    void gallery.load();
  };
  const stopViewer = startViewer({
    workspace, onPreviewFiles: refreshFiles, onStreamOpen: refreshFiles,
    onGalleryShots: () => { if (gallery.visible()) refreshFiles(); },
    prepared: preparation,
  });

  for (const id of ['bar', 'rail', 'panel', 'zoomCtl', 'strip']) {
    document.getElementById(id)?.addEventListener('mousedown', e => { if (e.button === 0 && (e.target as Element).closest('button, [role=button]')) e.preventDefault(); }, { signal });
  }

  try { for (const k of Object.keys(localStorage)) if (k.startsWith('prevue.search:')) localStorage.removeItem(k); } catch { }

  return () => {
    removeShortcuts();
    closeWhenLost();
    quickOpen.reset();
    clearPick();
    forgetPreviewIndex();
    previewFiles.reset();
    resetCapsule();
    gallery.reset();
    closeRailDrawer();
    stopViewer();
  };
}

const messages = { phrase, serverText };

function mountViewer(container: HTMLElement) {
  const onReady = () => {
    const lifetime = new AbortController();
    let stop: (() => void) | undefined;
    queueMicrotask(() => {
      if (!lifetime.signal.aborted) stop = bindViewer(container, lifetime.signal, bindings => root.render(tree(bindings)));
    });
    return () => { stop?.(); lifetime.abort(); };
  };
  const tree = (bindings: Bindings = {}) => <MessagesContext.Provider value={messages}>
    <ConnectedViewer {...bindings} onReady={onReady} />
  </MessagesContext.Provider>;
  const prerendered = container.hasChildNodes();
  const root = prerendered ? hydrateRoot(container, tree()) : createRoot(container);
  if (!prerendered) root.render(tree());
  function hide(event: PageTransitionEvent) {
    if (event.persisted) return;
    removeEventListener('pagehide', hide);
    root.unmount();
  }
  addEventListener('pagehide', hide);
}

mountViewer(document.getElementById('viewer')!);
