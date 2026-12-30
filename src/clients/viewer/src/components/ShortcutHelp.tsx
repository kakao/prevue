import { memo, useCallback } from 'react';
import { useHost } from '../host';
import { motionMs } from '../runtime/motion';
import { useMessages } from '../messages';
import type { ShortcutGroup } from '../shortcuts';

let helpIsOpen = false, lastFocus: HTMLElement | null = null;
let parts: { scrim: HTMLDialogElement; sheet: HTMLElement } | null = null;
let button: HTMLElement | null = null;
let opening = 0, closing = 0;
function cancelTransition() {
  cancelAnimationFrame(opening);
  clearTimeout(closing);
}
export const helpOpen = () => helpIsOpen;

export function toggleHelp(on = !helpIsOpen, byKey = false) {
  if (!parts) return;
  cancelTransition();
  const { scrim, sheet } = parts;
  if (on && !helpIsOpen) lastFocus = byKey && document.activeElement !== document.body ? document.activeElement as HTMLElement : null;
  helpIsOpen = on;
  if (on) {
    if (!scrim.open) scrim.showModal();
    opening = requestAnimationFrame(() => { if (helpIsOpen) { scrim.classList.add('on'); sheet.focus({ preventScroll: true }); } });
  } else {
    scrim.classList.remove('on');
    const returnFocus = lastFocus;
    if (scrim.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    lastFocus = null;
    closing = window.setTimeout(() => {
      if (helpIsOpen || !scrim.open) return;
      const active = document.activeElement;
      scrim.close();
      if (!returnFocus && document.activeElement !== active && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }, motionMs('--duration-medium2'));
  }
  button?.setAttribute('aria-expanded', String(on));
}

export const ShortcutHelp = memo(function ShortcutHelp({ table, logo = 'prevue.svg', host }: { table: ShortcutGroup[]; logo?: string; host?: HTMLElement | null }) {
  const { phrase } = useMessages();
  const { place } = useHost(host);
  const attach = useCallback((sheet: HTMLDivElement | null) => {
    if (!sheet) return;
    const element = sheet.closest('dialog');
    if (!element) return;
    element.setAttribute('aria-labelledby', 'helpTitle');
    parts = { scrim: element, sheet };
    const outside = (e: MouseEvent) => { if (e.target === element) toggleHelp(false); };
    const cancel = (e: Event) => { e.preventDefault(); toggleHelp(false); };
    element.addEventListener('click', outside);
    element.addEventListener('cancel', cancel);
    return () => {
      element.removeEventListener('click', outside);
      element.removeEventListener('cancel', cancel);
      cancelTransition();
      helpIsOpen = false;
      lastFocus = null;
      parts = null;
      element.classList.remove('on');
      if (element.open) element.close();
    };
  }, []);

  const body = <div className="sheet" ref={attach} tabIndex={-1}>
    <div className="sheet-brand"><img src={logo} alt="" />Prevue</div>
    <h2 id="helpTitle">{phrase('help.title')}</h2>
    <div className="sheet-body">{table.map(g => [
      <h3 key={`h${g.group}`}>{g.group}</h3>,
      <dl key={`l${g.group}`}>{g.rows.map((r, i) => [
        <dt key={`t${i}`}>{r.cap.map((c, j) => [j && r.combo ? <span key={`p${j}`} className="plus">+</span> : null, <kbd key={`k${j}`}>{c}</kbd>])}</dt>,
        <dd key={`d${i}`}>{r.label}</dd>,
      ])}</dl>,
    ])}</div>
  </div>;
  return place(body, (ref, children) => <dialog className="scrim" id="help" ref={ref}>{children}</dialog>);
});

function bindButton(element: HTMLButtonElement | null) {
  if (!element) return;
  button = element;
  return () => { button = null; };
}

export const HelpButton = memo(function HelpButton() {
  const { phrase } = useMessages();
  return <button className="icon-btn" id="helpBtn" ref={bindButton} type="button" aria-haspopup="dialog" aria-expanded="false"
    data-tip={phrase('header.help.tip')} aria-label={phrase('header.help')}
    onClick={e => toggleHelp(!helpIsOpen, e.detail === 0)}>?</button>;
});
