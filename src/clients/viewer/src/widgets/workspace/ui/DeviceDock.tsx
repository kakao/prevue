import { Fragment, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { sliderPosition, sliderValue } from '../lib/slider';
import type { Axis, DockView, SceneDock } from '../model/dock';
import { useWorkspaceStores } from './stores';
import styles from './DeviceDock.module.css';
import { moveFocus, useOpenMenu } from './menu';
import menuStyles from './Menu.module.css';

const onResize = (on: () => void) => { addEventListener('resize', on); return () => removeEventListener('resize', on); };
const sideDock = () => getComputedStyle(document.documentElement).getPropertyValue('--dock-side').trim() === '1';
const useSideDock = () => useSyncExternalStore(onResize, sideDock, () => false);
const useDock = <K extends keyof DockView>({ view }: SceneDock, key: K) => {
  const read = () => view.get()[key];
  return useSyncExternalStore(view.subscribe, read, read);
};
const useMenu = (name: 'device' | 'orientation') => {
  const { menus } = useWorkspaceStores();
  const read = () => menus.get()[name];
  return useSyncExternalStore(menus.subscribe, read, read);
};

export const toolIcon = (drawing: ReactNode) => <svg className={styles.icon} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawing}</svg>;
const ROTATE = toolIcon(<g className={styles.turn} data-part="turn"><rect x="6.5" y="3" width="7" height="14" rx="1.6" /><circle cx="10" cy="5.8" r=".6" fill="currentColor" /></g>);
const FOLD = toolIcon(<g className={styles.folding} data-part="fold"><path d="M10 3.5v13" /><path d="M3 10h4.5M5.5 7.8 7.7 10l-2.2 2.2M17 10h-4.5M14.5 7.8 12.3 10l2.2 2.2" /></g>);
const UNFOLD = toolIcon(<g className={styles.unfolding} data-part="unfold"><path d="M10 3.5v13" /><path d="M7.5 10H3M5.2 7.8 3 10l2.2 2.2M12.5 10H17M14.8 7.8 17 10l-2.2 2.2" /></g>);
const HINGE = toolIcon(<><rect x="3.5" y="4" width="13" height="12" rx="1.5" /><path d="M10 4v12" strokeDasharray="1.6 1.6" /></>);
const CHEVRON = <svg className={styles.chevron} data-part="chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5" /></svg>;
const Silhouette = ({ drawing }: { drawing: string }) => <svg className={styles.silhouette} data-part="silhouette" viewBox="0 0 20 20" aria-hidden="true" dangerouslySetInnerHTML={{ __html: drawing }} />;
const ORIENTATIONS = ['portrait', 'landscape-left', 'landscape-right'];

const useSizeName = ({ catalog }: SceneDock) => {
  const { phrase } = useMessages();
  return (sel: string) => sel === 'original' ? '@Preview' : catalog.device(sel)?.short ?? phrase('panel.size');
};

export function SizePicker({ dock }: { dock: SceneDock }) {
  const { menus } = useWorkspaceStores();
  const { phrase } = useMessages();
  const nameOf = useSizeName(dock);
  const checked = useDock(dock, 'checked'), rows = useDock(dock, 'rows'), locked = useDock(dock, 'locked');
  const list = useRef<HTMLDivElement>(null);
  const choose = (sel: string, byKey = false) => {
    dock.pick(sel, byKey);
    const thumb = document.activeElement;
    if (thumb instanceof HTMLElement && thumb.matches('#pnSl [role="slider"]')) thumb.blur();
  };
  const row = (sel: string, tip?: string) => {
    const device = dock.catalog.device(sel);
    return <button className={styles.item} type="button" role="radio" data-sel={sel} key={sel} aria-checked={sel === checked}
      data-tip={[device ? device.name : tip && phrase(tip), rows[sel]].filter(Boolean).join(' · ')} disabled={locked} onClick={() => { choose(sel); menus.close('device'); }}>
      {device && <Silhouette drawing={device.silhouette} />}<span className={styles.name} data-part="name">{nameOf(sel)}</span><span className={styles.size} data-part="size">{rows[sel] ?? ''}</span>
    </button>;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [...list.current!.querySelectorAll<HTMLElement>('[data-sel]')], at = all.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    const next = moveFocus(event, all.length, at);
    if (next < 0) return;
    all[next].focus();
    choose(all[next].dataset.sel!, true);
  };
  return <div className={styles.picker} id="pnPick" role="radiogroup" aria-label={phrase('panel.pick')} ref={list} onKeyDown={onKeyDown} onPointerDown={dock.cancelRuler}>
    <section className={styles.section} data-part="sizes">
      <div className={styles.list}>{row('original', 'size.original.tip')}{row('size', 'size.tip')}</div>
    </section>
    <section className={styles.section} data-part="devices"><h4 className={styles.heading}>{phrase('panel.device')}</h4>
      <div className={styles.list}>
        {dock.catalog.groups.map(({ group, ids }) => <Fragment key={group}>
          <h5 className={styles.family} data-part="family">{group}</h5>
          {ids.map(sel => row(sel))}
        </Fragment>)}
      </div>
    </section>
  </div>;
}

function leaveDeviceMenu(box: HTMLElement) {
  if (box.querySelector('#pnBody')?.contains(document.activeElement)) box.querySelector<HTMLElement>('#pnSum')?.focus({ preventScroll: true });
}

export function DeviceMenu({ dock }: { dock: SceneDock }) {
  const { menus } = useWorkspaceStores();
  const { phrase } = useMessages();
  const nameOf = useSizeName(dock);
  const open = useMenu('device'), locked = useDock(dock, 'locked');
  const checked = useDock(dock, 'checked'), sumTitle = useDock(dock, 'sumTitle'), side = useSideDock();
  const silhouette = dock.catalog.device(checked)?.silhouette;
  const box = useOpenMenu({ name: 'device', open, onClosed: leaveDeviceMenu });
  return <div className={styles.fold} id="pnFold" data-open={open || undefined} data-tip-side={side ? '' : undefined} ref={box}>
    <button className={`${styles.button} ${styles.summary}`} id="pnSum" type="button" aria-haspopup="true" aria-expanded={open} aria-controls="pnBody"
      data-tip={sumTitle || phrase('panel.pick')} disabled={locked} onClick={() => menus.toggle('device')}>
      <span className={styles.device}>{silhouette && <Silhouette drawing={silhouette} />}</span><span className={styles.name} data-part="name">{checked && nameOf(checked)}</span>{CHEVRON}
    </button>
    <div className={styles.body} id="pnBody" inert={!open && !side} data-tip-side={side ? undefined : ''}><SizePicker dock={dock} /></div>
  </div>;
}

const orientationItems = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('#dcOrientMenu [data-orientation]')];
function enterOrientations(box: HTMLElement) {
  const items = orientationItems(box);
  (items.find(item => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus();
}
function leaveOrientations(box: HTMLElement) {
  if (box.querySelector('#dcOrientMenu')?.contains(document.activeElement)) box.querySelector<HTMLElement>('#dcRot')?.focus({ preventScroll: true });
}

function OrientationMenu({ dock }: { dock: SceneDock }) {
  const { menus } = useWorkspaceStores();
  const { phrase } = useMessages();
  const open = useMenu('orientation'), locked = useDock(dock, 'locked'), fixed = useDock(dock, 'orientFixed'), orientation = useDock(dock, 'orientation');
  const box = useOpenMenu({ name: 'orientation', open, onOpen: enterOrientations, onClosed: leaveOrientations });
  const tip = phrase('posture.orientation.tip', { orientation: phrase(`posture.${orientation}`) });
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') { menus.close('orientation'); return; }
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-orientation]')];
    const next = moveFocus(event, items.length, items.indexOf(document.activeElement as HTMLElement));
    if (next >= 0) items[next].focus();
  };
  return <div className={styles.orientation} id="dcOrientation" hidden={fixed} ref={box}>
    <button className={`${styles.button} ${styles.rotate}`} id="dcRot" type="button" data-orientation={orientation} aria-haspopup="menu" aria-expanded={open} aria-controls="dcOrientMenu"
      data-tip={tip} aria-label={tip} disabled={locked} onClick={() => menus.toggle('orientation')}
      onKeyDown={event => { if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return; event.preventDefault(); event.stopPropagation(); menus.open('orientation'); }}>{ROTATE}{CHEVRON}</button>
    <div className={`${menuStyles.menu} ${styles.orientations}`} data-open={open || undefined} id="dcOrientMenu" role="menu" aria-label={phrase('posture.orientation')} inert={!open} onKeyDown={onMenuKey}>
      {ORIENTATIONS.map(value => <button key={value} type="button" role="menuitemradio" tabIndex={-1} aria-checked={value === orientation} data-orientation={value} disabled={locked}
        onClick={() => { dock.orient(value); menus.close('orientation'); }}>{phrase(`posture.${value}`)}</button>)}
    </div>
  </div>;
}

export function DevicePosture({ dock }: { dock: SceneDock }) {
  const { phrase } = useMessages();
  const posture = useDock(dock, 'posture'), locked = useDock(dock, 'locked');
  const foldable = useDock(dock, 'foldable'), folded = useDock(dock, 'folded'), hinge = useDock(dock, 'hinge');
  const foldName = phrase(folded ? 'posture.unfold' : 'posture.fold');
  return <div role="group" className={styles.group} id="devCtl" aria-label={phrase('posture.label')} hidden={!posture}>
    <OrientationMenu dock={dock} />
    <button className={`${styles.button} ${styles.foldButton}`} id="dcFold" type="button" data-folded={folded} data-tip={foldName} aria-label={foldName} hidden={!foldable} disabled={locked} onClick={dock.fold}>{FOLD}{UNFOLD}</button>
    <button className={styles.button} id="dcHinge" type="button" aria-pressed={hinge} data-tip={phrase(hinge ? 'posture.hinge.hide' : 'posture.hinge.show')} aria-label={phrase('posture.hinge')}
      hidden={!foldable} disabled={locked} onClick={dock.hinge}>{HINGE}</button>
  </div>;
}

type Range = { min: number; max: number };
const KEYS: Record<string, (value: number, step: number, range: Range) => number> = {
  ArrowRight: (v, s) => v + s, ArrowUp: (v, s) => v + s, ArrowLeft: (v, s) => v - s, ArrowDown: (v, s) => v - s, Home: (_, __, { min }) => min, End: (_, __, { max }) => max,
};

function Slider({ dock, axis, label, ticks }: { dock: SceneDock; axis: Axis; label: string; ticks: number[] }) {
  const { phrase } = useMessages();
  const value = useDock(dock, axis === 'w' ? 'slW' : 'slH'), locked = useDock(dock, 'locked');
  const { range, stepOf } = dock.catalog;
  const thumb = useRef<HTMLSpanElement>(null);
  const id = axis === 'w' ? 'slWLb' : 'slHLb', at = sliderPosition(value, range);
  const valueAt = (track: HTMLElement, x: number) => sliderValue(x, track.getBoundingClientRect(), range);
  return <div className={styles.slider} data-axis={axis}>
    <div className={styles.label}><span id={id}>{phrase(label)}</span><span className={styles.value}><b>{value}</b><small>dp</small></span></div>
    <div className={styles.track} data-part="track"
      onPointerDown={e => {
        if (e.button !== 0 || locked) return;
        e.preventDefault(); thumb.current!.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
        e.currentTarget.setPointerCapture(e.pointerId); dock.grab(axis, valueAt(e.currentTarget, e.clientX));
      }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) dock.drag(axis, valueAt(e.currentTarget, e.clientX)); }}
      onPointerUp={() => dock.release(axis)} onLostPointerCapture={() => dock.release(axis)}>
      <span className={styles.fill} style={{ width: at }} />
      {ticks.map(t => <span className={styles.tick} data-passed={t <= value || undefined} data-v={t} key={t} style={{ left: sliderPosition(t, range) }}><i /><em>{t}</em></span>)}
      <span className={styles.thumb} role="slider" tabIndex={locked ? -1 : 0} aria-labelledby={id} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={value} aria-valuetext={`${value}dp`}
        aria-disabled={locked} style={{ left: at }} ref={thumb}
        onKeyDown={e => {
          const next = KEYS[e.key]?.(value, stepOf(e), range);
          if (next === undefined || locked) return;
          e.preventDefault(); e.stopPropagation(); dock.step(axis, next);
        }} />
    </div>
  </div>;
}

export function SizeSliders({ dock }: { dock: SceneDock }) {
  const { phrase } = useMessages();
  const shown = useDock(dock, 'sliders'), locked = useDock(dock, 'locked'), atOriginal = useDock(dock, 'atOriginal');
  return <div role="group" className={styles.sliders} id="pnSl" aria-label={phrase('size.label')} hidden={!shown} data-locked={locked || undefined}>
    <Slider dock={dock} axis="w" label="size.w" ticks={[600, 840]} />
    <Slider dock={dock} axis="h" label="size.h" ticks={[480, 900]} />
    <div className={styles.jumps} role="group" aria-label={phrase('size.jump')} onPointerDown={dock.cancelRuler}>
      {dock.catalog.jumps.map(({ sel, name }) => <button className={sel === 'original' ? styles.button : `${styles.button} ${styles.code}`} type="button" key={sel} data-jump={sel} aria-pressed={sel === 'original' ? atOriginal : undefined}
        data-tip={sel === 'original' ? phrase('size.original.tip') : undefined} disabled={locked} onClick={() => dock.pick(sel)}>{name}</button>)}
    </div>
  </div>;
}
