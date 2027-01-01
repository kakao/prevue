import { useSyncExternalStore, type CSSProperties } from 'react';
import type { DeviceInsets, Size } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { EDGES, INSET_KINDS, sideOf, type Edge, type Kind, type Side } from '../lib/insets';
import { useWorkspaceStores } from './stores';
import styles from './InsetOverlay.module.css';

type InsetProps = { deviceInsets?: DeviceInsets | null; size?: Size | null };
type Rect = { x: number; y: number; w: number; h: number };
type Plan = { w: number; h: number; insets: DeviceInsets; widest: Record<Edge, number>; safe: Rect };

function insetPlanOf(on: boolean, insets: DeviceInsets | null | undefined, size: Size | null): Plan | null {
  if (!on || !insets || size?.kind !== 'device') return null;
  const w = size.widthDp, h = size.heightDp;
  const widest = Object.fromEntries(EDGES.map(e => [e, Math.max(0, ...INSET_KINDS.map(k => insets.values[k][e]))])) as Record<Edge, number>;
  return { w, h, insets, widest, safe: { x: widest.left, y: widest.top, w: Math.max(0, w - widest.left - widest.right), h: Math.max(0, h - widest.top - widest.bottom) } };
}

function usePlan({ deviceInsets = null, size = null }: InsetProps) {
  const { insetOverlayView } = useWorkspaceStores();
  const { on } = useSyncExternalStore(insetOverlayView.subscribe, insetOverlayView.get, insetOverlayView.get);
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

function InsetBands({ w, h, insets, safe }: Plan) {
  return <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
    <rect className={styles.safeFill} data-kind="safeDrawing" x={safe.x} y={safe.y} width={safe.w} height={safe.h} />
    {INSET_KINDS.map(kind => <g key={kind} className={styles.band} data-kind={kind}>
      {EDGES.filter(edge => insets.values[kind][edge] > 0).map(edge => {
        const { fill, line } = band(edge, insets.values[kind][edge], w, h);
        return <g key={edge} data-edge={edge}>
          <rect className={styles.fill} data-part="fill" x={fill.x} y={fill.y} width={fill.w} height={fill.h} />
          <line className={styles.line} x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]} vectorEffect="non-scaling-stroke" />
        </g>;
      })}
    </g>)}
  </svg>;
}

export function InsetOverlay(props: InsetProps) {
  const plan = usePlan(props);
  return <div className={styles.overlay} id="insetOverlay" aria-hidden="true" hidden={!plan}>{plan && <InsetBands {...plan} />}</div>;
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

function InsetBadges(plan: Plan) {
  const { phrase } = useMessages();
  const { w, h, safe } = plan;
  return <>
    {marksOf(plan).map(({ kind, edge, value, side, bold, from, to }) => {
      const span: CSSProperties = side === 'right' || side === 'left' ? { top: pct(from), height: pct(to - from) } : { left: pct(from), width: pct(to - from) };
      return <div key={`${kind} ${edge}`} className={styles.dimension} data-part="dimension" data-kind={kind} data-edge={edge} data-side={side} data-bold={bold} style={span}>
        <i className={`${styles.extension} ${styles.from}`} /><i className={`${styles.extension} ${styles.to}`} />
        <span className={styles.badge} data-part="badge"><em className={styles.label} data-part="label">{phrase(`insetOverlay.kind.${kind}`)}</em><span data-part="value">{dpText(value)}</span></span>
      </div>;
    })}
    <div className={styles.safeArea} data-kind="safeDrawing"
      style={{ left: pct((safe.x + safe.w / 2) / w), top: pct((safe.y + safe.h / 2) / h) }}>
      <b>{phrase('insetOverlay.safeArea')}</b><span>{dpText(safe.w)} × {dpText(safe.h)}</span>
    </div>
  </>;
}

export function InsetMarks(props: InsetProps) {
  const plan = usePlan(props);
  return <div className={styles.marks} id="insetMarks" aria-hidden="true" hidden={!plan}>{plan && <InsetBadges {...plan} />}</div>;
}
