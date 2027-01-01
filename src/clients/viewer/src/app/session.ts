import { flushSync } from 'react-dom';
import { connect, fetchProjectFiles } from './runtime/api';
import { flash, renderError, setStatus } from './runtime/capsule';
import { lastInputWasKey } from './runtime/input';
import { transition } from './runtime/motion';
import { session, store } from './runtime/store';
import { serverText, phrase } from './runtime/strings';
import type { Preparation } from './preparation/PreparationScreen';
import { insetScopeChanged, sameTarget, transitionOf } from '../entities/session';
import type { ViewerState } from '../entities/session';
import { applyReveal, cardAt, cardStage, clearTrees, returnCard, ringCard } from '../widgets/preview-board';
import { frameOf, type Workspace } from './workspace/focus';
import { noteShown } from './workspace/point';
import { insetOverlayView } from '../widgets/workspace';

export type { Connection } from '../entities/session';

const boardView = () => document.getElementById('boardView')!;
const scrolls = new Map<string, number>();
let boardFile: string | null = null, arrival = { wasBoard: false, arrive: false, file: null as string | null };

function leaveBoard(s: ViewerState) {
  const wasBoard = !boardView().hidden;
  const file = s.board ? s.board.file : null;
  if (wasBoard && boardFile && (s.screen !== 'board' || file !== boardFile)) scrolls.set(boardFile, scrollY);
  arrival = { wasBoard, arrive: s.screen === 'board' && (!wasBoard || file !== boardFile), file };
  boardFile = file;
}

export function drawScreens(workspace: Workspace, s: ViewerState) {
  const { wasBoard, arrive, file } = arrival;
  workspace.render(s.screen === 'focus' ? s.focus : null);
  workspace.syncHistory(s);
  renderError(serverText(s.error));
  workspace.fitStage();
  if (arrive) scrollTo(0, scrolls.get(file!) || 0);
  else if (wasBoard && s.screen !== 'board') scrollTo(0, 0);
  applyReveal();
}

const RESTART_WAIT_MS = 60000;
let stopPrevious: (() => void) | undefined;

export function startViewer({ workspace, onPreviewFiles, onGalleryShots, onStreamOpen, prepared }: {
  workspace: Workspace;
  onPreviewFiles(): void;
  onGalleryShots(): void;
  onStreamOpen(): void;
  prepared?: Preparation | null;
}) {
  stopPrevious?.();
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let holding = false, filesAsked = 0;
  let restartTimer = 0, reattachTimer = 0, tabTimer = 0;
  const pending = () => signal.aborted || session.connection() ? null : session.server.getState().latest;
  function draw() {
    const next = pending();
    if (!next || next === store.st) return;
    leaveBoard(next);
    if (insetScopeChanged(store.st, next)) insetOverlayView.set({ on: false });
    noteShown({ state: next });
    flushSync(session.show);
  }

  function apply(s: ViewerState) {
    const decision = transitionOf(store.st, s);
    if (decision.kind === 'draw' || (decision.kind === 'tab' && lastInputWasKey())) { draw(); return; }
    holding = true;
    const release = () => { holding = false; draw(); };
    if (decision.kind === 'tab') {
      const root = document.documentElement;
      root.style.setProperty('--tab-dir', String(decision.direction));
      root.classList.add('vt-tab');
      transition(draw, release, { signal });
      clearTimeout(tabTimer);
      tabTimer = window.setTimeout(() => root.classList.remove('vt-tab'), 500);
    } else if (decision.kind === 'morph-in') {
      const src = s.board ? frameOf(cardStage(cardAt(s.board.focus))) : null;
      transition(() => {
        draw();
        if (sameTarget(s, pending())) workspace.morphIn(src);
      }, release, { workspace: true, signal });
    } else if (decision.kind === 'morph-out') {
      let card: HTMLElement | null = null;
      workspace.morphOut(signal, draw, release, () => {
        const current = signal.aborted ? null : store.st;
        return cardStage(card = current && sameTarget(s, current) ? returnCard(current.board!.focus) : null);
      }, () => { if (!signal.aborted) ringCard(card); }, () => sameTarget(s, pending()));
    } else transition(draw, release, { workspace: true, signal });
  }

  function loadProjectFiles() {
    const n = ++filesAsked;
    fetchProjectFiles(signal).then(d => {
      if (signal.aborted || n !== filesAsked || session.connection()) return;
      store.projectFiles = new Map(Object.entries(d.files || {}));
      clearTrees();
      workspace.renarrow();
    }).catch(() => {});
  }

  function lost() {
    prepared?.fail(phrase('prep.lost'));
    setStatus(phrase('status.lost'), 'error');
    flushSync(() => session.disconnect('lost'));
  }
  function restart() {
    flushSync(() => session.disconnect('restarting'));
    clearTimeout(restartTimer);
    restartTimer = window.setTimeout(lost, RESTART_WAIT_MS);
  }
  const disconnect = connect({
    open() {
      if (session.connection() === 'lost') { location.reload(); return; }
      loadProjectFiles();
      onStreamOpen();
    },
    state(s) {
      const action = session.receive(s, holding, prepared?.canResume(s));
      if (action === 'apply') apply(s);
      else if (action === 'reload' || action === 'reattach-reload') location.reload();
      else if (action === 'reattach-wait' && !reattachTimer) {
        clearTimeout(restartTimer);
        reattachTimer = window.setTimeout(() => location.reload(), RESTART_WAIT_MS);
      }
    },
    ui(ev) {
      if (ev.kind === 'flash') flash(serverText(ev.text ?? null));
      else if (ev.kind === 'previewFiles') onPreviewFiles();
      else if (ev.kind === 'galleryShots') onGalleryShots();
      else if (ev.kind === 'projectFiles') loadProjectFiles();
      else if (ev.kind === 'restart' && !prepared && !session.connection()) restart();
    },
    error() { if (!session.connection()) lost(); },
  });
  return stopPrevious = () => {
    if (signal.aborted) return;
    lifetime.abort();
    stopPrevious = undefined;
    disconnect();
    workspace.resetSession();
    clearTimeout(tabTimer);
    clearTimeout(restartTimer);
    clearTimeout(reattachTimer);
    document.documentElement.classList.remove('vt-tab');
    session.reset();
    store.projectFiles.clear();
    scrolls.clear();
    boardFile = null;
  };
}
