import { memo, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { createStore } from 'zustand/vanilla';
import { motionMs } from '../../../shared/ui/motion-token';
import styles from './ShortcutHelp.module.css';

type HelpGroup = { group: string; rows: Array<{ cap: string[]; combo?: boolean; label: string }> };

const help = createStore(() => ({ open: false }));
let toggle: ((on: boolean, byKey: boolean) => void) | null = null;

export const helpOpen = () => help.getState().open;
export const toggleHelp = (on = !helpOpen(), byKey = false) => toggle?.(on, byKey);

function attachHelp(dialog: HTMLDialogElement | null) {
  if (!dialog) return;
  let opening = 0, closing = 0, returnsFocus = false;
  const cancelTransition = () => {
    cancelAnimationFrame(opening);
    clearTimeout(closing);
  };
  const open = () => {
    if (!dialog.open) dialog.showModal();
    opening = requestAnimationFrame(() => {
      dialog.dataset.open = '';
      (dialog.firstElementChild as HTMLElement).focus({ preventScroll: true });
    });
  };
  const finishClosing = () => {
    if (!dialog.open) return;
    const before = document.activeElement;
    dialog.close();
    const after = document.activeElement;
    if (!returnsFocus && after !== before && after instanceof HTMLElement) after.blur();
  };
  const close = () => {
    delete dialog.dataset.open;
    if (dialog.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    closing = window.setTimeout(finishClosing, motionMs('--duration-medium2'));
  };
  const attached = (on: boolean, byKey: boolean) => {
    cancelTransition();
    if (on && !helpOpen()) returnsFocus = byKey && document.activeElement !== document.body;
    help.setState({ open: on });
    if (on) open();
    else close();
  };
  const outside = (event: MouseEvent) => { if (event.target === dialog) toggleHelp(false); };
  const cancel = (event: Event) => { event.preventDefault(); toggleHelp(false); };
  toggle = attached;
  dialog.addEventListener('click', outside);
  dialog.addEventListener('cancel', cancel);
  return () => {
    dialog.removeEventListener('click', outside);
    dialog.removeEventListener('cancel', cancel);
    cancelTransition();
    if (toggle === attached) toggle = null;
    help.setState({ open: false });
    if (dialog.open) dialog.close();
  };
}

export const ShortcutHelp = memo(function ShortcutHelp({ title, table, logo = 'prevue.svg' }: { title: string; table: HelpGroup[]; logo?: string }) {
  return createPortal(<dialog className={styles.scrim} id="help" ref={attachHelp} aria-labelledby="helpTitle">
    <div className={styles.sheet} tabIndex={-1}>
      <div className={styles.brand}><img src={logo} alt="" />Prevue</div>
      <h2 id="helpTitle">{title}</h2>
      <div>{table.map(({ group, rows }) => [
        <h3 key={`title${group}`}>{group}</h3>,
        <dl key={`rows${group}`}>{rows.map((row, index) => [
          <dt key={`keys${index}`}>{row.cap.map((cap, at) => [at && row.combo ? <span key={`plus${at}`} className={styles.plus}>+</span> : null, <kbd key={`cap${at}`}>{cap}</kbd>])}</dt>,
          <dd key={`label${index}`}>{row.label}</dd>,
        ])}</dl>,
      ])}</div>
    </div>
  </dialog>, document.body);
});

export const HelpButton = memo(function HelpButton({ label, tip }: { label: string; tip: string }) {
  const expanded = useSyncExternalStore(help.subscribe, helpOpen, helpOpen);
  return <button className="icon-btn" id="helpBtn" type="button" aria-haspopup="dialog" aria-expanded={expanded}
    data-tip={tip} aria-label={label}
    onClick={event => toggleHelp(!helpOpen(), event.detail === 0)}>?</button>;
});
