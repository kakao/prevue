import { memo, useCallback, useSyncExternalStore } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { useWorkspaceStores } from './stores';
import { useOpenMenu } from './menu';
import menuStyles from './Menu.module.css';
import styles from './ZoomControls.module.css';

export type ZoomActions = { zoomIn(): void; zoomOut(): void; zoomFit(): void; zoomReal(times: number): void };

const MINUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 8h8" /></svg>;
const PLUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 8h8M8 4v8" /></svg>;

function leaveMenu(box: HTMLElement, byKey: boolean) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !box.querySelector('#zoomMenu')?.contains(active)) return;
  if (byKey) box.querySelector<HTMLElement>('#zoomPct')?.focus({ preventScroll: true });
  else active.blur();
}

function ZoomButtons({ actions, menu }: { actions?: ZoomActions; menu: boolean }) {
  const { menus, zoomView } = useWorkspaceStores();
  const { phrase } = useMessages();
  const { pct, real, atFit, disabled } = useSyncExternalStore(zoomView.subscribe, zoomView.get, zoomView.get);
  const pick = (zoom?: () => void) => () => { menus.close('zoom'); zoom?.(); };
  return <>
    <button type="button" id="zoomOutBtn" className={styles.out} aria-label={phrase('zoom.out')} data-tip={phrase('zoom.out.tip')} disabled={disabled} onClick={actions?.zoomOut}>{MINUS}</button>
    <button type="button" id="zoomPct" className={styles.percent} aria-haspopup="menu" aria-expanded={menu} disabled={disabled}
      data-tip={phrase(real ? 'zoom.tip.real' : 'zoom.tip.fit')} onClick={e => menus.toggle('zoom', e.detail === 0)}>{actions ? null : pct + '%'}</button>
    <button type="button" id="zoomInBtn" className={styles.in} aria-label={phrase('zoom.in')} data-tip={phrase('zoom.in.tip')} disabled={disabled} onClick={actions?.zoomIn}>{PLUS}</button>
    <button type="button" id="zoomFitBtn" className={styles.fit} data-tip={phrase('zoom.fit.tip')} disabled={disabled}
      tabIndex={atFit ? -1 : 0} aria-hidden={atFit} onClick={actions?.zoomFit}>{phrase('zoom.fit')}</button>
    <div className={menuStyles.menu} data-open={menu || undefined} id="zoomMenu" role="menu">
      <button type="button" role="menuitem" data-z="fit" disabled={disabled} onClick={pick(actions?.zoomFit)}><span>{phrase('zoom.fit')}</span><kbd>0</kbd></button>
      <button type="button" role="menuitem" data-z="1" hidden={!real} disabled={disabled} onClick={pick(() => actions?.zoomReal(1))}>{phrase('zoom.real')}</button>
      <button type="button" role="menuitem" data-z="2" disabled={disabled} onClick={pick(() => actions?.zoomReal(2))}>200%</button>
    </div>
  </>;
}

export const ZoomControls = memo(function ZoomControls({ shown = false, ready = true, actions }: { shown?: boolean; ready?: boolean; actions?: ZoomActions }) {
  const { menus, zoomView } = useWorkspaceStores();
  const { phrase } = useMessages();
  const isOpen = () => menus.get().zoom;
  const isAtFit = () => zoomView.get().atFit;
  const onClosed = useCallback((box: HTMLElement) => leaveMenu(box, menus.get().zoomByKey), [menus]);
  const open = useSyncExternalStore(menus.subscribe, isOpen, isOpen);
  const atFit = useSyncExternalStore(zoomView.subscribe, isAtFit, isAtFit);
  const box = useOpenMenu({ name: 'zoom', open, capture: false, onClosed });
  return <div role="group" className={styles.zoom} id="zoomCtl" data-t-aria-label="zoom.label" aria-label={phrase('zoom.label')} hidden={!shown} data-at-fit={atFit || undefined} ref={box}>
    {ready && <ZoomButtons actions={actions} menu={open} />}
  </div>;
});
