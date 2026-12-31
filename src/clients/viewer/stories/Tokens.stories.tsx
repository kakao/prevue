import type { Meta, StoryObj } from '@storybook/react-vite';
import { type ReactNode, useCallback, useState } from 'react';
import { Button, IconButton, Input, Pill } from '../src/shared/ui/Primitives';
import { createMessages } from '../src/shared/i18n/messages';
import en from '../assets/strings/en.json';
import ko from '../assets/strings/ko.json';
import pairs from '../../../../tests/viewer/contrast-pairs.json';
import { type ContrastRow, measureContrast } from '../../../../tests/viewer/contrast-measure';

const meta = { title: '재료/Tokens' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const colors = ['surface', 'surface-container', 'surface-container-high', 'state-hover', 'state-pressed', 'skeleton', 'primary-container', 'on-surface', 'on-surface-variant',
  'outline', 'outline-variant', 'outline-faint', 'outline-emphasized', 'control-border', 'control-ring', 'control-hover-ring', 'state-hover-strong', 'primary', 'on-primary', 'on-primary-variant', 'focus-ring', 'pick', 'pick-container', 'on-pick', 'pick-outline', 'pick-hover', 'pick-hover-line', 'pick-chosen', 'pick-rest', 'live', 'error', 'error-container', 'error-muted', 'on-error-muted', 'error-solid', 'on-error-solid', 'on-error', 'warning', 'success', 'scrim',
  'device-body',
  'inset-status', 'inset-nav', 'inset-caption', 'inset-cutout', 'inset-overlays', 'inset-safe',
  'avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6', 'avatar-7', 'avatar-8', 'on-avatar'];
const types = ['display', 'title-large', 'title-medium', 'title-small', 'body-large', 'body-medium', 'body-small', 'label-large', 'label-medium', 'label-small', 'code', 'code-small'];
const spaces = [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64];
const icons = ['small', 'medium', 'large', 'xlarge'];
const controls = ['small', 'medium', 'large', 'xlarge'];
const layers = ['notice-band', 'morph', 'stale-band', 'rail', 'dock', 'capsule', 'curtain', 'bar', 'sheet', 'popover', 'tooltip', 'preparation'];
const motions: [string, string, number?][] = [['short1', 'standard'], ['short2', 'standard'], ['short3', 'standard'], ['short4', 'standard'], ['medium1', 'standard'],
  ['medium2', 'standard'], ['medium2', 'decelerate'], ['medium2', 'accelerate'], ['long1', 'standard'], ['long3', 'standard'], ['long4', 'standard'], ['long4', 'spring'],
  ['extra-long2', 'decelerate'], ['extra-long2', 'loop'], ['extra-long3', 'standard'], ['extra-long4', 'standard'],
  ['medium2', 'standard', 2], ['medium2', 'standard', 4], ['medium2', 'standard', 6]];

function watchCss(measure: () => void) {
  measure();
  const hot = import.meta.hot;
  if (!hot) return;
  const onUpdate = ({ updates }: { updates: { path: string }[] }) => {
    if (updates.some(u => /\.css(\?|$)/.test(u.path))) measure();
  };
  hot.on('vite:afterUpdate', onUpdate);
  return () => { hot.off('vite:afterUpdate', onUpdate); };
}

type Sample<T> = { measure: (sheet: HTMLElement) => T; children: (value: T) => ReactNode } | { measure?: undefined; children: ReactNode };
function Sheet<T>({ theme, measure, children }: Sample<T> & { theme: string }) {
  const [sample, setSample] = useState<T>();
  const attach = useCallback((sheet: HTMLElement | null) => {
    if (sheet && measure) return watchCss(() => setSample(measure(sheet)));
  }, [measure]);
  return <section ref={attach} className="story-sheet" data-theme={theme}><h2>{theme}</h2>{measure ? sample !== undefined && children(sample) : children}</section>;
}

function Sheets<T>(props: Sample<T>) {
  return <div className="story-sheets">{['light', 'dark'].map(theme => <Sheet key={theme} theme={theme} {...props} />)}</div>;
}

function hexOf(sheet: HTMLElement, role: string) {
  if (!getComputedStyle(sheet).getPropertyValue(`--${role}`).trim()) return '—';
  const probe = document.createElement('i');
  probe.style.color = `var(--${role})`;
  sheet.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const c = (color.match(/[\d.]+/g) || []).map(Number);
  const scale = color.startsWith('color(srgb ') ? 255 : 1;
  const rgb = c.slice(0, 3).map(channel => channel * scale);
  const alpha = c.length > 3 && c[3] < 1 ? [c[3] * 255] : [];
  return '#' + [...rgb, ...alpha].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

const measureColors = (sheet: HTMLElement) => colors.map(role => ({ role, hex: hexOf(sheet, role) }));
export const Colors: Story = { render: () => <Sheets measure={measureColors}>{samples => <div className="story-swatches">{samples.map(({ role, hex }) =>
  <div key={role}><i style={{ background: `var(--${role})` }} /><div><b>--{role}</b><span className="story-meta">{hex}</span></div></div>)}</div>}</Sheets> };

const contrast = (sheet: HTMLElement) => measureContrast(pairs, [sheet]);
function ContrastTable({ rows, missing, unbacked }: ReturnType<typeof contrast>) {
  const verdict = (row: ContrastRow) => Number.isNaN(row.ratio) ? 'no' : row.need === 0 ? 'na' : row.ratio >= row.need ? 'ok' : 'no';
  return <>
    {missing.length > 0 && <p className="story-contrast"><span className="no">tokens.css 에 없는 역할: {missing.map(role => `--${role}`).join(' · ')}</span></p>}
    {unbacked.length > 0 && <p className="story-contrast"><span className="no">바탕이 끝까지 반투명해 잴 수 없는 쌍: {unbacked.join(' · ')}</span></p>}
    <table className="story-contrast"><thead><tr><th>fg</th><th>bg</th><th>need</th><th>ratio</th></tr></thead><tbody>{rows.map(row =>
      <tr key={row.fg + row.bg}><td>--{row.fg}</td><td>--{row.bg}</td><td>{row.need === 0 ? 'exempt' : `${row.need}:1`}</td><td className={`story-ratio ${verdict(row)}`}>{Number.isNaN(row.ratio) ? '—' : row.ratio.toFixed(2)}</td></tr>)}</tbody></table>
  </>;
}
export const Contrast: Story = { render: () => <Sheets measure={contrast}>{sample => <ContrastTable {...sample} />}</Sheets> };

export const Typography: Story = { render: () => <div className="story-stack">{types.map(role => <div key={role} className="story-scale"><code>--type-{role}</code><div style={{ font: `var(--type-${role})` }}>Prevue · Compose Preview · 프리뷰</div></div>)}</div> };
export const Spacing: Story = { render: () => <div className="story-stack">{spaces.map(space => <div key={space} className="story-scale"><code>--space-{space}</code><i className="story-bar" style={{ width: `var(--space-${space})` }} /></div>)}</div> };
export const IconSize: Story = { render: () => <div className="story-stack">{icons.map(size => <div key={size} className="story-scale"><code>--icon-{size}</code><svg style={{ width: `var(--icon-${size})`, height: `var(--icon-${size})` }} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2" /><path d="M5 8h6M8 5v6" /></svg></div>)}</div> };
export const ControlSize: Story = { render: () => <div className="story-stack">{controls.map(size => <div key={size} className="story-scale"><code>--control-{size}</code><i className="story-bar" style={{ width: `var(--control-${size})`, height: `var(--control-${size})` }} /></div>)}</div> };
function LayersList() {
  const [values, setValues] = useState<string[]>([]);
  const attach = useCallback((node: HTMLDivElement | null) => {
    if (node) return watchCss(() => {
      const style = getComputedStyle(node);
      setValues(layers.map(layer => style.getPropertyValue(`--layer-${layer}`).trim()));
    });
  }, []);
  return <div ref={attach} className="story-stack">{layers.map((layer, i) => <div key={layer} className="story-scale"><code>--layer-{layer}</code><span className="story-meta">{values[i]}</span></div>)}</div>;
}
export const Layers: Story = { render: () => <LayersList /> };
export const ShapeAndElevation: Story = { render: () => <Sheets><div className="story-grid">{['small', 'medium', 'large', 'full'].map(role => <div key={role} className="story-swatch" style={{ borderRadius: `var(--corner-${role})` }}>--corner-{role}</div>)}{[1, 2, 3, 4].map(level => <div key={level} className="story-swatch" style={{ boxShadow: `var(--elevation-${level})` }}>--elevation-{level}</div>)}</div></Sheets> };

function Parts({ language }: { language: string }) {
  const { phrase } = createMessages(language === 'ko' ? ko : en);
  const [pressed, setPressed] = useState(false);
  return <div className="story-stack">
    <div className="story-row"><Button variant="primary">{phrase('rail.open')}</Button><Button>{phrase('header.dir.copy')}</Button><Button variant="quiet">{phrase('zoom.fit')}</Button><Button disabled>{phrase('rail.open')}</Button><IconButton label={phrase('header.help')} aria-pressed={pressed} onClick={() => setPressed(!pressed)}>?</IconButton></div>
    <div className="story-row"><Pill>Prevue</Pill><Pill tone="success">✓</Pill><Pill tone="warning">1.32s</Pill><Pill tone="error">{phrase('status.lost.short')}</Pill></div>
    <Input label={phrase('quickopen.field')} placeholder={phrase('quickopen.placeholder')} />
  </div>;
}
export const BasicParts: Story = { render: (_, context) => <Parts language={context.globals.language} /> };

function MotionTable() {
  const [play, setPlay] = useState(false);
  return <div className={`story-stack ${play ? 'story-play' : ''}`}>
    {motions.map(([duration, easing, steps]) => <div key={`${duration}-${easing}-${steps ?? 0}`} className="story-motion">
      <code>{duration} · {easing}{steps ? ` · stagger ×${steps}` : ''}</code>
      <div className="story-track"><i className="story-dot" style={{ transition: `left var(--duration-${duration}) var(--easing-${easing})${steps ? ` calc(var(--motion-stagger) * ${steps})` : ''}` }} /></div>
    </div>)}
    <div className="story-row"><Button aria-pressed={play} onClick={() => setPlay(!play)}>play</Button></div>
  </div>;
}
export const Motion: Story = { render: () => <MotionTable /> };

export const Enter: Story = { render: () => <div className="story-row">{['short4', 'medium2', 'long1'].map(duration => <Button key={duration} onClick={event => { const button = event.currentTarget; const style = getComputedStyle(button); const raw = style.getPropertyValue(`--duration-${duration}`).trim(); const ms = parseFloat(raw) * (raw.endsWith('ms') ? 1 : 1000); button.animate([{ opacity: .4, transform: 'scale(var(--motion-enter-scale))' }, { opacity: 1, transform: 'none' }], { duration: ms, easing: style.getPropertyValue('--easing-decelerate').trim() }); }}>--duration-{duration}</Button>)}</div> };
