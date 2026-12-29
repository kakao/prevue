import { boardMarks, moveCursor } from './runtime/board';
import { serverText, phrase } from './runtime/strings';
import { closeRailDrawer, jumpTab, stepTab, tabCount } from './components/FileRail';
import type { PointActions } from './components/PointOverlay';
import { closeDirPop } from './components/ProjectHeader';
import type { WorkspaceActions } from './components/Workspace';
import { prepareViewer } from './preparation/PreparationScreen';
import { openQuickOpen, previewFilesChanged } from './components/QuickOpen';
import { closeSheet, galleryFilesChanged, galleryShown, loadFiles, openGallery, sheetOpen, watchGallery } from './gallery/layer';
import { helpOpen, toggleHelp } from './components/ShortcutHelp';
import { drawScreens, startViewer } from './session';
import { installShortcuts, shortcutTable, type ShortcutActions } from './shortcuts';
import { watchInput } from './runtime/input';
import { store } from './runtime/store';
import type { ViewerState } from './state';
import { createViewerRoot, findHosts } from './ViewerRoot';
import { createWorkspace, enterFocus, exitFocus, findWorkspaceParts, pickSystemUi } from './workspace/focus';
import { cancelChoice, choose, clearPick, closeCard, followChooser, forgetPreviewIndex, jump, peekRow, pickRow, pointCard, watchBlankClicks } from './workspace/point';

const lifetime = new AbortController();
const { signal } = lifetime;
watchInput(signal);
watchGallery(signal);
const preparation = prepareViewer(signal);
const workspace = createWorkspace(findWorkspaceParts(), signal);
const renderScreens = (state: ViewerState) => { drawScreens(workspace, state); preparation?.update(state); };
const openCursor = () => { const { cursor } = boardMarks(); if (cursor != null) enterFocus(cursor); };
const workspaceActions: WorkspaceActions = {
  exit: exitFocus,
  zoomIn: workspace.zoomIn, zoomOut: workspace.zoomOut, zoomFit: workspace.zoomFit,
  zoomMenuPick: workspace.zoomMenuPick, toggleZoomMenu: workspace.toggleZoomMenu,
  pickSystemUi,
};
const pointActions: PointActions = { choose, cancel: cancelChoice, follow: followChooser, pick: pickRow, peek: peekRow, jump, close: clearPick };
watchBlankClicks(signal);
const actions: ShortcutActions = {
  screen: () => !store.st ? 'offline' : galleryShown() ? 'gallery' : store.st.screen,
  tabCount, moveCursor, openCursor, exitFocus, openGallery, stepTab, jumpTab, openQuickOpen, helpOpen, toggleHelp,
  zoomIn: workspaceActions.zoomIn, zoomOut: workspaceActions.zoomOut, zoomFit: workspaceActions.zoomFit,
};
const shortcuts = shortcutTable(phrase, actions);
const removeShortcuts = installShortcuts(shortcuts, actions, {
  chooserOpen: () => !!document.getElementById('chooser')?.classList.contains('on'),
  cancelChoice,
  closeZoomMenu: workspace.closeZoomMenu,
  closeDeviceMenu: workspace.closeDeviceMenu,
  closeDirPop,
  closeRailDrawer,
  closeCard,
  closeSheet,
  sheetOpen,
  openSheetFile: () => { document.querySelector<HTMLElement>('.gsheet[data-ready] .gsheet-go')?.click(); },
});
const viewer = createViewerRoot({ afterCommit: renderScreens, messages: { phrase, serverText }, hosts: findHosts(), shortcuts,
  board: { open: enterFocus, point: pointCard }, workspace: workspaceActions, dock: workspace.dock, point: pointActions });
const stopViewer = startViewer({ workspace, onPreviewFiles: () => { previewFilesChanged(); loadFiles(); forgetPreviewIndex(); }, onGalleryShots: galleryFilesChanged, onStreamOpen: loadFiles, prepared: preparation });

for (const id of ['bar', 'rail', 'panel', 'zoomCtl', 'strip', 'chooser']) {
  document.getElementById(id)?.addEventListener('mousedown', e => { if (e.button === 0 && (e.target as Element).closest('button, [role=button]')) e.preventDefault(); }, { signal });
}

try { for (const k of Object.keys(localStorage)) if (k.startsWith('prevue.search:')) localStorage.removeItem(k); } catch { }

addEventListener('pagehide', event => {
  if (event.persisted) return;
  lifetime.abort();
  removeShortcuts();
  viewer.dispose();
  stopViewer();
}, { signal });
