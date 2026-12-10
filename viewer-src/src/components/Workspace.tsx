import { memo, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useHost } from '../host';
import { useMessages } from '../messages';
import { findCard, type DeviceInsets, type Focus, type Size, type SystemUi, type ViewerState } from '../state';
import type { SceneDock } from '../runtime/resize-scene';
import { loadingView, zoomView, type ZoomView } from '../workspace/view';
import { DeviceMenu, DevicePosture, SizeSliders } from './Dock';
import { InsetMarks, InsetOverlay, InsetOverlayButton } from './InsetOverlay';
import { loadingHost, systemUiHost, WorkspacePanel, WorkspaceStage, zoomHost } from './WorkspaceShell';

export type WorkspaceActions = {
  exit(): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomFit(): void;
  zoomMenuPick(z: string): void;
  toggleZoomMenu(byKey: boolean): void;
  pickSystemUi(choice: string): void;
};
export type WorkspaceHosts = { view: HTMLElement; panel: HTMLElement; menu: HTMLElement; posture: HTMLElement; sliders: HTMLElement; systemUi: HTMLElement; inset: HTMLElement; insetMarks: HTMLElement; zoom: HTMLElement; loading: HTMLElement };
export type WorkspaceHeaderHosts = { back: HTMLElement; title: HTMLElement };

const NO_ACTIONS: WorkspaceActions = { exit() {}, zoomIn() {}, zoomOut() {}, zoomFit() {}, zoomMenuPick() {}, toggleZoomMenu() {}, pickSystemUi() {} };

export function WorkspaceLoading({ host }: { host?: HTMLElement }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const { on, failed } = useSyncExternalStore(loadingView.subscribe, loadingView.get);
  useLayoutEffect(() => {
    if (!element) return;
    element.hidden = !on;
    element.classList.toggle('failed', failed);
  }, [element, on, failed]);
  const body = <><svg className="workspace-spinner" viewBox="0 0 14 14" aria-hidden="true"><circle className="track" cx="7" cy="7" r="5" /><circle className="arc" cx="7" cy="7" r="5" /></svg><span id="workspaceLoadingText">{phrase(failed ? 'workspace.loading.failed' : 'workspace.loading')}</span></>;
  return place(body, loadingHost);
}

const MINUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 8h8" /></svg>;
const PLUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 8h8M8 4v8" /></svg>;

const useZoom = <K extends keyof ZoomView>(key: K) => useSyncExternalStore(zoomView.subscribe, () => zoomView.get()[key]);
function ZoomPct({ real, menu, disabled, actions }: { real: boolean; menu: boolean; disabled: boolean; actions: WorkspaceActions }) {
  const { phrase } = useMessages();
  const pct = useZoom('pct');
  return <button type="button" id="zoomPct" className="z-pct" aria-haspopup="menu" aria-expanded={menu} disabled={disabled}
    data-tip={phrase(real ? 'zoom.tip.real' : 'zoom.tip.fit')} onClick={e => actions.toggleZoomMenu(e.detail === 0)}>{pct}%</button>;
}

export const ZoomControls = memo(function ZoomControls({ host, actions = NO_ACTIONS }: { host?: HTMLElement; actions?: WorkspaceActions }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const real = useZoom('real'), atFit = useZoom('atFit'), menu = useZoom('menu'), disabled = useZoom('disabled');
  useLayoutEffect(() => { element?.classList.toggle('at-fit', atFit); }, [element, atFit]);
  const body = <>
    <button type="button" id="zoomOutBtn" aria-label={phrase('zoom.out')} data-tip={phrase('zoom.out.tip')} disabled={disabled} onClick={actions.zoomOut}>{MINUS}</button>
    <ZoomPct real={real} menu={menu} disabled={disabled} actions={actions} />
    <button type="button" id="zoomInBtn" aria-label={phrase('zoom.in')} data-tip={phrase('zoom.in.tip')} disabled={disabled} onClick={actions.zoomIn}>{PLUS}</button>
    <button type="button" id="zoomFitBtn" className="z-fit" data-tip={phrase('zoom.fit.tip')} disabled={disabled}
      tabIndex={atFit ? -1 : 0} aria-hidden={atFit} onClick={actions.zoomFit}>{phrase('zoom.fit')}</button>
    <div className={menu ? 'zoom-menu on' : 'zoom-menu'} id="zoomMenu" role="menu">
      <button type="button" role="menuitem" data-z="fit" disabled={disabled} onClick={() => actions.zoomMenuPick('fit')}><span>{phrase('zoom.fit')}</span><kbd>0</kbd></button>
      <button type="button" role="menuitem" data-z="1" hidden={!real} disabled={disabled} onClick={() => actions.zoomMenuPick('1')}>{phrase('zoom.real')}</button>
      <button type="button" role="menuitem" data-z="2" disabled={disabled} onClick={() => actions.zoomMenuPick('2')}>200%</button>
    </div>
  </>;
  return place(body, zoomHost);
});

const BARS = <svg className="tb-ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5.5" y="2.5" width="9" height="15" rx="1.8" /><path d="M5.5 5.5h9M8.5 15h3" /></svg>;
export function SystemUiControl({ systemUi, deviceInsets = null, host, actions = NO_ACTIONS }: { systemUi: SystemUi | null; deviceInsets?: DeviceInsets | null; host?: HTMLElement; actions?: WorkspaceActions }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const { on: waiting } = useSyncExternalStore(loadingView.subscribe, loadingView.get);
  const vacant = !systemUi && !deviceInsets;
  useLayoutEffect(() => { if (element) element.hidden = vacant; }, [element, vacant]);
  const shown = !!systemUi?.shown;
  const label = phrase(deviceInsets ? 'insetOverlay.label' : 'systemUi.label');
  useLayoutEffect(() => { element?.setAttribute('aria-label', label); }, [element, label]);
  if (deviceInsets) return place(<InsetOverlayButton />, systemUiHost);
  const insets = shown ? systemUi?.bars?.insets : null;
  const now = phrase('systemUi.now', { value: phrase(shown ? 'systemUi.on' : 'systemUi.off') });
  const tip = [now, insets && phrase('systemUi.tip.device', { status: insets.statusDp, nav: insets.navDp, source: `${insets.source} (${insets.kind})` }), phrase('systemUi.tip')]
    .filter(Boolean).join('\n');
  const flip = () => { if (systemUi) actions.pickSystemUi(!shown === systemUi.annotated ? 'annotated' : !shown ? 'on' : 'off'); };
  const body = <button type="button" id="sysUiBtn" className="tb-btn" aria-pressed={shown} aria-label={label} disabled={waiting} data-tip={tip} onClick={flip}>{BARS}</button>;
  return place(body, systemUiHost);
}

const TITLE_GAP = 12, BACK_MIN = 48, TITLE_MIN = 56;
function placePanel(panel: HTMLElement, left: number, right: number) {
  panel.style.removeProperty('--panel-x');
  const r = panel.getBoundingClientRect(), low = r.width > right - left;
  document.body.classList.toggle('panel-low', low);
  if (low) return null;
  const x = r.left < left ? left - r.left : r.right > right ? right - r.right : 0;
  if (x) panel.style.setProperty('--panel-x', `${x}px`);
  return r.left + x;
}
function fitTitle(back: HTMLElement, title: HTMLElement) {
  const backName = back.querySelector<HTMLElement>('#backName'), wsName = title.querySelector<HTMLElement>('#wsName'), wsFn = title.querySelector<HTMLElement>('#wsFn');
  const barL = back.parentElement, barR = document.getElementById('barR'), panel = document.getElementById('panel');
  if (!backName || !wsName || !wsFn || !barL || !barR) return;
  backName.style.maxWidth = ''; backName.style.display = ''; title.style.visibility = '';
  const edge = () => { let r = 0; for (const el of barL.children) if (el instanceof HTMLElement && el.offsetParent) r = Math.max(r, el.getBoundingClientRect().right); return r + TITLE_GAP; };
  const head = !!panel && !panel.hidden && !!panel.offsetWidth && document.body.classList.contains('resizing-ui');
  let dock: number | null = null;
  if (head) {
    dock = placePanel(panel, back.getBoundingClientRect().left + BACK_MIN + TITLE_GAP, barR.getBoundingClientRect().left - TITLE_GAP);
    if (dock !== null && !back.hidden && edge() > dock - TITLE_GAP) {
      const cut = backName.offsetWidth - (edge() - dock + TITLE_GAP);
      if (cut < BACK_MIN) backName.style.display = 'none'; else backName.style.maxWidth = `${cut}px`;
    }
  } else {
    panel?.style.removeProperty('--panel-x');
    document.body.classList.remove('panel-low');
  }
  if (title.hidden || !(title.offsetParent instanceof HTMLElement)) return;
  if (getComputedStyle(title).position !== 'absolute') { title.style.removeProperty('--ws-left'); title.style.removeProperty('--ws-max'); return; }
  const origin = title.offsetParent.getBoundingClientRect().left, rowW = title.offsetParent.clientWidth;
  const cs = getComputedStyle(title), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const want = Math.min(Math.max(wsName.scrollWidth, wsFn.hidden ? 0 : wsFn.scrollWidth) + 1 + pad, rowW * 0.34);
  if (head) {
    const left = edge() - origin, right = (dock ?? barR.getBoundingClientRect().left) - TITLE_GAP - origin, w = Math.min(want, right - left);
    if (w < TITLE_MIN) { title.style.visibility = 'hidden'; return; }
    title.style.setProperty('--ws-left', `${left + w / 2}px`);
    title.style.setProperty('--ws-max', `${w}px`);
    return;
  }
  const right = barR.offsetLeft - TITLE_GAP;
  const at = Math.min(rowW / 2 - want / 2, right - want);
  let left = edge() - origin;
  if (left > at && !back.hidden) {
    const keep = backName.offsetWidth - (left - at);
    if (keep < BACK_MIN) backName.style.display = 'none'; else backName.style.maxWidth = `${keep}px`;
    left = edge() - origin;
  }
  const x = Math.max(at, left), w = Math.max(0, Math.min(want, right - x));
  title.style.setProperty('--ws-left', `${x + w / 2}px`);
  title.style.setProperty('--ws-max', `${w}px`);
}

const BACK = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>;

export function WorkspaceHeader({ state, hosts, actions = NO_ACTIONS }: { state: ViewerState | null; hosts?: WorkspaceHeaderHosts; actions?: WorkspaceActions }) {
  const { phrase } = useMessages();
  const back = useHost(hosts?.back), title = useHost(hosts?.title);
  const f: Focus | null = state?.screen === 'focus' ? state.focus : null;
  const tab = f ? (state!.tabs || []).find(t => t.active) : undefined;
  const card = f ? findCard(state?.board, state?.board?.focus) : null;

  useLayoutEffect(() => {
    document.body.classList.toggle('ws', !!f);
    if (back.element) back.element.hidden = !f;
    if (title.element) { title.element.hidden = !f; title.element.dataset.tip = f ? (card ? card.title : tab ? tab.title : f.previewId) : ''; }
    if (back.element && title.element) fitTitle(back.element, title.element);
  });
  useLayoutEffect(() => () => document.body.classList.remove('ws'), []);
  useLayoutEffect(() => {
    const b = back.element, t = title.element, row = b?.parentElement?.parentElement, right = document.getElementById('barR');
    if (!b || !t) return;
    const observer = new ResizeObserver(() => fitTitle(b, t));
    for (const el of [row, right, document.getElementById('panel')]) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [back.element, title.element]);

  const backBody = <>{BACK}<span id="backName">{tab ? tab.name : phrase('nav.board')}</span></>;
  const titleBody = <><span className="ws-name" id="wsName">{f ? f.name || f.fn || f.previewId : ''}</span><span className="ws-fn" id="wsFn" hidden={!f?.name}>{f?.name ? f.fn : ''}</span></>;
  useLayoutEffect(() => {
    const b = back.element;
    if (!b) return;
    const exit = () => actions.exit();
    b.addEventListener('click', exit);
    return () => b.removeEventListener('click', exit);
  }, [back.element, actions]);
  return <>
    {back.place(backBody, (ref, body) => <button className="back" id="back" type="button" ref={ref}>{body}</button>)}
    {title.place(titleBody, (ref, body) => <div className="ws-title" id="wsTitle" ref={ref}>{body}</div>)}
  </>;
}

export function Workspace({ screen, systemUi = null, deviceInsets = null, size = null, hosts, actions = NO_ACTIONS, dock }: {
  screen: ViewerState['screen'] | null; systemUi?: SystemUi | null; deviceInsets?: DeviceInsets | null; size?: Size | null; hosts?: WorkspaceHosts; actions?: WorkspaceActions;
  dock?: SceneDock;
}) {
  const { phrase } = useMessages();
  const [view, setView] = useState<HTMLElement | null>(null);
  const viewEl = hosts?.view ?? view;
  useLayoutEffect(() => { if (viewEl && screen !== null) viewEl.hidden = screen !== 'focus'; }, [screen, viewEl]);
  if (hosts) return <>{dock && <><DeviceMenu dock={dock} host={hosts.menu} /><DevicePosture dock={dock} host={hosts.posture} /><SizeSliders dock={dock} host={hosts.sliders} /></>}<WorkspaceLoading host={hosts.loading} /><InsetOverlay deviceInsets={deviceInsets} size={size} host={hosts.inset} /><InsetMarks deviceInsets={deviceInsets} size={size} host={hosts.insetMarks} /><SystemUiControl systemUi={systemUi} deviceInsets={deviceInsets} host={hosts.systemUi} actions={actions} /><ZoomControls host={hosts.zoom} actions={actions} /></>;
  return <>
    <section id="focusView" ref={setView}><WorkspaceStage loading={<WorkspaceLoading />}
      inset={<InsetOverlay deviceInsets={deviceInsets} size={size} />} marks={<InsetMarks deviceInsets={deviceInsets} size={size} />} /></section>
    <div className="panel" id="panel" role="toolbar" aria-label={phrase('panel.label')}><WorkspacePanel {...dock && { menu: <DeviceMenu dock={dock} />, posture: <DevicePosture dock={dock} />, sliders: <SizeSliders dock={dock} /> }} systemUi={<SystemUiControl systemUi={systemUi} deviceInsets={deviceInsets} actions={actions} />} /></div>
    <ZoomControls actions={actions} />
  </>;
}
