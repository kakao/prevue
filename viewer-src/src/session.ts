import { connect, fetchProjectFiles } from './runtime/api';
import { applyReveal, cardAt, cardStage, clearTrees, returnCard, ringCard } from './runtime/board';
import { flash, renderError, setStatus } from './runtime/capsule';
import { lastInputWasKey } from './runtime/input';
import { transition, transitioning } from './runtime/motion';
import { store } from './runtime/store';
import { daemonText, phrase } from './runtime/strings';
import type { Preparation } from './preparation/PreparationScreen';
import { insetScopeChanged, receiveDecision, resizeStatusOf, screenDecision, statusHeld, type ResizeStatus } from './session-decision';
import type { ViewerState } from './state';
import { frameOf, type Workspace } from './workspace/focus';
import { clearPick } from './workspace/point';
import { insetOverlayView } from './workspace/view';

export type Connection = 'restarting' | 'lost';

const boardView = () => document.getElementById('boardView')!;
let workspace: Workspace;

let resizeStatus: ResizeStatus | null = null;

const scrolls = new Map<string, number>();
let boardFile: string | null = null, arrival = { wasBoard: false, arrive: false, file: null as string | null };

function leaveBoard(s: ViewerState) {
  const wasBoard = !boardView().hidden;
  const file = s.board ? s.board.file : null;
  if (wasBoard && boardFile && (s.screen !== 'board' || file !== boardFile)) scrolls.set(boardFile, scrollY);
  arrival = { wasBoard, arrive: s.screen === 'board' && (!wasBoard || file !== boardFile), file };
  boardFile = file;
}

export function drawScreens(s: ViewerState) {
  const { wasBoard, arrive, file } = arrival;
  workspace.render(s.screen === 'focus' ? s.focus : null);
  workspace.syncHistory(s);
  renderError(daemonText(s.error));
  workspace.fitStage();
  if (arrive) scrollTo(0, scrolls.get(file!) || 0);
  else if (wasBoard && s.screen !== 'board') scrollTo(0, 0);
  applyReveal();
}

let draw = (_: ViewerState) => {};

let held = false;
function apply(s: ViewerState) {
  if (store.st && s.version <= store.st.version) return;
  const prev = store.st;
  resizeStatus = resizeStatusOf(prev?.focus, s.focus) ?? resizeStatus;
  store.st = s;
  if (insetScopeChanged(prev, s)) insetOverlayView.set({ on: false });
  if (transitioning()) { held = true; return; }
  const { transition: decision, clearPick: shouldClearPick } = screenDecision(prev, s);
  if (shouldClearPick) clearPick();
  const release = () => { if (held) { held = false; draw(store.st!); } };
  const now = () => store.st!;
  if (decision.kind === 'tab') {
    if (lastInputWasKey()) {
      draw(now());
      release();
    } else {
      const root = document.documentElement;
      root.style.setProperty('--tab-dir', String(decision.direction));
      root.classList.add('vt-tab');
      transition(() => draw(now()), release);
      setTimeout(() => root.classList.remove('vt-tab'), 500);
    }
  }
  else if (decision.kind === 'morph-in') {
    const src = s.board ? frameOf(cardStage(cardAt(s.board.focus))) : null;
    transition(() => { draw(now()); workspace.morphIn(src); }, release, { workspace: true });
  }
  else if (decision.kind === 'morph-out') {
    let card: HTMLElement | null = null;
    workspace.morphOut(() => draw(now()), release, () => cardStage(card = now().screen === 'board' ? returnCard(now().board!.focus) : null), () => ringCard(card),
      () => now().screen === 'board');
  }
  else if (decision.kind === 'crossfade') transition(() => draw(now()), release, { workspace: true });
  else draw(s);
}

let filesAsked = 0;
const loadProjectFiles = () => {
  const n = ++filesAsked;
  fetchProjectFiles().then((d: { files?: Record<string, string[]> }) => {
    if (n !== filesAsked) return;
    store.projectFiles = new Map(Object.entries(d.files || {})); clearTrees(); workspace.renarrow();
  }).catch(() => {});
};

let lost = false;
let connection: (c: Connection) => void = () => {}, preparation: Preparation | null = null;
const lostView = () => { preparation?.fail(phrase('prep.lost')); setStatus(phrase('status.lost'), 'error'); connection('lost'); store.st = null; };

const RESTART_WAIT_MS = 60000;
let restarting = false, restartTimer = 0, reattachTimer = 0, boot: string | undefined | null = null;
function restart() {
  restarting = true;
  connection('restarting');
  clearTimeout(restartTimer);
  restartTimer = window.setTimeout(lostView, RESTART_WAIT_MS);
}
function receive(s: ViewerState) {
  const decision = receiveDecision(s, boot, restarting);
  if (decision === 'ignore') return;
  if (decision === 'reattach-wait' || decision === 'reattach-reload') {
    if (!reattachTimer) { clearTimeout(restartTimer); reattachTimer = window.setTimeout(() => location.reload(), RESTART_WAIT_MS); }
    if (decision === 'reattach-reload') location.reload();
    return;
  }
  if (decision === 'reload') { location.reload(); return; }
  boot = s.boot;
  apply(s);
}

type UiEvent = { kind: string; text?: Parameters<typeof daemonText>[0] };

export function startViewer({ workspace: ws, render, onConnection, onPreviewFiles, onGalleryShots, onStreamOpen, prepared = null }: {
  workspace: Workspace;
  render(state: ViewerState, holdStatus: boolean): void;
  onConnection(connection: Connection): void;
  onPreviewFiles(): void;
  onGalleryShots(): void;
  onStreamOpen(): void;
  prepared?: Preparation | null;
}) {
  workspace = ws;
  draw = s => {
    leaveBoard(s);
    const holdStatus = statusHeld(s, resizeStatus);
    if (!holdStatus) resizeStatus = null;
    render(s, holdStatus);
  };
  connection = onConnection;
  preparation = prepared;
  connect({
    open: () => { if (lost && !restarting) { location.reload(); return; } if (!lost) loadProjectFiles(); onStreamOpen(); },
    state: receive,
    ui: (ev: UiEvent) => {
      if (ev.kind === 'flash') flash(daemonText(ev.text ?? null));
      else if (ev.kind === 'previewFiles') onPreviewFiles();
      else if (ev.kind === 'galleryShots') onGalleryShots();
      else if (ev.kind === 'projectFiles') loadProjectFiles();
      else if (ev.kind === 'restart' && !preparation) restart();
    },
    error: () => { lost = true; if (!restarting) lostView(); },
  });
}
