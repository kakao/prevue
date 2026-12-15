import { useLayoutEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { useHost } from '../host';
import { useMessages } from '../messages';
import type { DeviceInsets, Size } from '../state';
import { EDGES, INSET_KINDS, sideOf, type Edge, type Kind, type Side } from '../workspace/insets';
import { insetOverlayView, loadingView } from '../workspace/view';
import { insetMarksHost, insetOverlayHost } from './WorkspaceShell';

type Rect = { x: number; y: number; w: number; h: number };
type Plan = { w: number; h: number; insets: DeviceInsets; widest: Record<Edge, number>; safe: Rect };

function insetPlanOf(on: boolean, insets: DeviceInsets | null | undefined, size: Size | null): Plan | null {
  if (!on || !insets || size?.kind !== 'device') return null;
  const w = size.widthDp, h = size.heightDp;
  const widest = Object.fromEntries(EDGES.map(e => [e, Math.max(0, ...INSET_KINDS.map(k => insets.values[k][e]))])) as Record<Edge, number>;
  return { w, h, insets, widest, safe: { x: widest.left, y: widest.top, w: Math.max(0, w - widest.left - widest.right), h: Math.max(0, h - widest.top - widest.bottom) } };
}

function usePlan(deviceInsets: DeviceInsets | null, size: Size | null) {
  const { on } = useSyncExternalStore(insetOverlayView.subscribe, insetOverlayView.get);
  return insetPlanOf(on, deviceInsets, size);
}

function band(edge: Edge, v: number, w: number, h: number): { fill: Rect; line: [number, number, number, number] } {
  switch (edge) {
    case 'top': return { fill: { x: 0, y: 0, w, h: v }, line: [0, v, w, v] };
    case 'bottom': return { fill: { x: 0, y: h - v, w, h: v }, line: [0, h - v, w, h - v] };
    case 'left': return { fill: { x: 0, y: 0, w: v, h }, line: [v, 0, v, h] };
    case 'right': return { fill: { x: w - v, y: 0, w: v, h }, line: [w - v, 0, w - v, h] };
  }
}

export function InsetOverlay({ deviceInsets, size, host }: { deviceInsets: DeviceInsets | null; size: Size | null; host?: HTMLElement }) {
  const { element, place } = useHost(host);
  const plan = usePlan(deviceInsets, size);
  useLayoutEffect(() => { if (element) element.hidden = !plan; }, [element, plan]);
  if (!plan) return place(null, insetOverlayHost);
  const { w, h, safe } = plan;
  const body = <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
    <rect className="io-safe" data-kind="safeDrawing" x={safe.x} y={safe.y} width={safe.w} height={safe.h} />
    {INSET_KINDS.map(kind => <g key={kind} className="io-band" data-kind={kind}>
      {EDGES.filter(e => plan.insets.values[kind][e] > 0).map(edge => {
        const { fill, line } = band(edge, plan.insets.values[kind][edge], w, h);
        return <g key={edge} data-edge={edge}>
          <rect className="io-fill" x={fill.x} y={fill.y} width={fill.w} height={fill.h} />
          <line className="io-line" x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]} vectorEffect="non-scaling-stroke" />
        </g>;
      })}
    </g>)}
  </svg>;
  return place(body, insetOverlayHost);
}

const dpText = (v: number) => String(Math.round(v * 100) / 100);

type Mark = { kind: Kind; edge: Edge; value: number; side: Side; bold: boolean; from: number; to: number };

function marksOf({ w, h, insets, widest }: Plan): Mark[] {
  return EDGES.flatMap(edge => {
    const vertical = edge === 'top' || edge === 'bottom';
    const along = vertical ? h : w;
    const others = INSET_KINDS.filter(k => k !== 'displayCutout')
      .reduce((a, k) => insets.values[k][edge] > insets.values[a][edge] ? k : a);
    const picks: [Kind, Side][] = [[others, sideOf(others, edge)], ['displayCutout', sideOf('displayCutout', edge)]];
    return picks.flatMap(([kind, side]) => {
      const value = Math.max(0, insets.values[kind][edge]);
      if (!(value > 0)) return [];
      const [from, to] = edge === 'top' || edge === 'left' ? [0, value / along] : [1 - value / along, 1];
      return [{ kind, edge, value, side, bold: value === widest[edge], from, to }];
    });
  });
}

const pct = (r: number) => `${r * 100}%`;

export function InsetMarks({ deviceInsets, size, host }: { deviceInsets: DeviceInsets | null; size: Size | null; host?: HTMLElement }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const plan = usePlan(deviceInsets, size);
  useLayoutEffect(() => { if (element) element.hidden = !plan; }, [element, plan]);
  if (!plan) return place(null, insetMarksHost);
  const { w, h, safe } = plan;
  const body = <>
    {marksOf(plan).map(m => {
      const span: CSSProperties = m.side === 'right' || m.side === 'left' ? { top: pct(m.from), height: pct(m.to - m.from) } : { left: pct(m.from), width: pct(m.to - m.from) };
      return <div key={`${m.kind} ${m.edge}`} className="im-dim" data-kind={m.kind} data-edge={m.edge} data-side={m.side} data-bold={m.bold}
        style={span}>
        <i className="im-ext im-from" /><i className="im-ext im-to" />
        <span className="im-badge"><em className="im-label">{phrase(`insetOverlay.kind.${m.kind}`)}</em><span className="im-val">{dpText(m.value)}</span></span>
      </div>;
    })}
    <div className="im-safe" data-kind="safeDrawing"
      style={{ left: pct((safe.x + safe.w / 2) / w), top: pct((safe.y + safe.h / 2) / h) }}>
      <b>{phrase('insetOverlay.safeArea')}</b><span>{dpText(safe.w)} × {dpText(safe.h)}</span>
    </div>
  </>;
  return place(body, insetMarksHost);
}

const INSET_ICON = <svg className="tb-ic" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <rect x="4.5" y="2.5" width="11" height="15" rx="1.8" /><rect x="7" y="5.5" width="6" height="9" strokeDasharray="1.6 1.6" />
</svg>;

export function InsetOverlayButton() {
  const { phrase } = useMessages();
  const { on } = useSyncExternalStore(insetOverlayView.subscribe, insetOverlayView.get);
  const { on: waiting } = useSyncExternalStore(loadingView.subscribe, loadingView.get);
  const name = phrase('insetOverlay.now', { value: phrase(on ? 'systemUi.on' : 'systemUi.off') });
  return <button type="button" id="insetBtn" className="tb-btn" aria-pressed={on} aria-label={name} data-tip={name} disabled={waiting}
    onClick={() => insetOverlayView.set({ on: !on })}>{INSET_ICON}</button>;
}
