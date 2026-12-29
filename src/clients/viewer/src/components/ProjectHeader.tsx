import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { post } from '../runtime/api';
import { flash } from '../runtime/capsule';
import { useHost } from '../host';
import { useMessages } from '../messages';
import type { ViewerState } from '../state';

export type AppInfo = { name?: string; icon?: boolean; iconUrl?: string; reveal?: boolean; prevue?: string };

const TILES = 8;
const tileOf = (title: string) => [...title].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % TILES + 1;

let closeDir = () => false;
export const closeDirPop = () => closeDir();

export function ProjectHeader({ header, tabs, app, iconUrl = '/app-icon.png', host, brand }: {
  header: ViewerState['header'] | null;
  tabs: ViewerState['tabs'];
  app: AppInfo | null;
  iconUrl?: string;
  host?: HTMLElement | null;
  brand?: HTMLElement | null;
}) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  const [iconLoaded, setIconLoaded] = useState(false);
  const [dir, setDir] = useState({ open: false, left: 0, top: 0 });
  const dirRef = useRef({ open: false, byKey: false });
  const pjDir = useRef<HTMLButtonElement>(null);
  const dirPop = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLSpanElement>(null);

  const title = header ? app?.name || header.repoLeaf : '';

  useLayoutEffect(() => {
    if (brand && app?.prevue) brand.dataset.tip = `Prevue ${app.prevue}`;
  }, [brand, app]);
  useLayoutEffect(() => {
    tile.current?.style.setProperty('background', header ? `var(--avatar-${tileOf(title)})` : '');
  }, [header, title]);
  useLayoutEffect(() => {
    if (!header || !host) return;
    const tab = tabs.find(t => t.active);
    document.title = tab ? `${tab.name} — ${title}` : title;
  }, [header, host, tabs, title]);

  useEffect(() => {
    closeDir = () => {
      if (!dirRef.current.open) return false;
      dirRef.current.open = false;
      const active = document.activeElement as HTMLElement | null;
      if (active && dirPop.current?.contains(active)) { if (dirRef.current.byKey) pjDir.current?.focus({ preventScroll: true }); else active.blur(); }
      setDir(d => ({ ...d, open: false }));
      return true;
    };
    const outside = (e: PointerEvent) => { if (!dirPop.current?.contains(e.target as Node) && e.target !== pjDir.current) closeDir(); };
    addEventListener('pointerdown', outside);
    return () => { removeEventListener('pointerdown', outside); closeDir = () => false; };
  }, []);

  useEffect(() => { if (dir.open && dirRef.current.byKey) dirPop.current?.querySelector<HTMLElement>('button:not([hidden])')?.focus({ preventScroll: true }); }, [dir.open]);
  const copy = (text: string, what: string) => {
    navigator.clipboard.writeText(text).then(() => flash(phrase('header.copied', { what, text })), () => flash(text));
  };
  const openDir = (e: MouseEvent<HTMLButtonElement>) => {
    if (closeDir()) return;
    dirRef.current = { open: true, byKey: e.detail === 0 };
    const r = e.currentTarget.getBoundingClientRect();
    setDir({ open: true, left: Math.round(r.left - 6), top: Math.round(r.bottom + 6) });
  };

  const rest = header ? [
    header.module,
    header.sourceSet && <span key="ss" data-tip={phrase('header.sourceSet', { variant: header.variant })}>{header.sourceSet}</span>,
    header.variant,
  ].filter(Boolean).flatMap((part, i) => [i ? ' · ' : '', <Fragment key={i}>{part}</Fragment>]) : [];

  const body = <>
    <span className="app-tile" id="appTile" ref={tile} aria-hidden="true" hidden={iconLoaded}>{[...title][0] || ''}</span>
    <img className="app-icon" id="appIcon" alt="" hidden={!iconLoaded} src={app?.icon ? iconUrl : undefined} onLoad={() => setIconLoaded(true)} />
    <div className="app-t">
      <div className="app-name" id="appName">{title}</div>
      <div className="proj" id="proj">
        <button className="pj" id="pjDir" ref={pjDir} type="button" aria-haspopup="dialog" aria-expanded={dir.open ? 'true' : 'false'} aria-controls="dirPop" onClick={openDir}>{header?.repoLeaf}</button>
        <button className="pj pj-br" id="pjBr" type="button" data-tip={phrase('brand.copyBranch')} hidden={!header?.branch} onClick={() => copy(header?.branch || '', phrase('header.copy.branch'))}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="3.5" r="1.5" /><circle cx="5" cy="12.5" r="1.5" /><circle cx="11" cy="5.5" r="1.5" /><path d="M5 5v6M11 7c0 2.5-6 2-6 4" /></svg>
          <span id="pjBrName">{header?.branch || ''}</span>
        </button>
        <span className="pj-rest" id="pjRest">{rest}</span>
      </div>
    </div>
  </>;
  const popover = <>
    <div className={`pop dir-pop${dir.open ? ' on' : ''}`} id="dirPop" ref={dirPop} role="dialog" aria-label={phrase('header.dir')} style={{ left: `${dir.left}px`, top: `${dir.top}px` }}>
      <div className="dir-path" id="dirPath">{(header?.repo || '').split(/(?<=\/)/).flatMap((part, i) => [part, <wbr key={i} />])}</div>
      <div className="dir-act">
        <button type="button" id="dirCopy" onClick={() => { copy(header?.repo || '', phrase('header.copy.path')); closeDir(); }}>{phrase('header.dir.copy')}</button>
        <button type="button" id="dirReveal" hidden={app ? !app.reveal : false} onClick={() => { post('/viewer/reveal'); closeDir(); }}>{phrase('header.dir.reveal')}</button>
      </div>
    </div>
  </>;
  return <>{place(body, (ref, children) => <div className="app" id="app" ref={ref}>{children}</div>)}{typeof document !== 'undefined' && createPortal(popover, document.body)}</>;
}
