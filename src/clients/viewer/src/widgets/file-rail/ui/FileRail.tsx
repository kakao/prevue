import { useCallback, useState, useSyncExternalStore, type ReactNode, type RefCallback } from 'react';
import { FileIcon } from '../../../shared/ui/FileIcon';
import { closeRailDrawer, drawer, toggleDrawer } from '../model/drawer';
import { isShared, nextRows, placeOf, withoutLeft, type Row, type Tab } from '../model/rows';
import { createPlacement, type RailMotion } from './placement';
import styles from './FileRail.module.css';

type Phrase = (key: 'rail.toggle' | 'rail.title' | 'rail.empty' | 'tabs.close' | 'tabs.sharedTip') => string;
export type RailActions = { select(key: string): void; close(key: string): void; leaveGallery(): void };
export type RailView = { tabs: Tab[]; visible: boolean; gallery: boolean; actions: RailActions; motion: RailMotion };

const NONE: Tab[] = [];
const useDrawer = () => useSyncExternalStore(drawer.subscribe, drawer.getState, drawer.getInitialState).open;

export function RailToggle({ phrase }: { phrase: Phrase }) {
  const open = useDrawer();
  return <button className="icon-btn rail-toggle" id="railToggle" type="button" aria-controls="rail" aria-expanded={open} onClick={toggleDrawer}
    data-t-aria-label="rail.toggle" aria-label={phrase('rail.toggle')} data-t-data-tip="rail.toggle" data-tip={phrase('rail.toggle')}>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.25" />
      <path d="M6 2.75v10.5M3.5 5.5h1M3.5 7.5h1" strokeLinecap="round" />
    </svg>
  </button>;
}

function RailRow({ row: { tab, leaving }, phrase, actions, connect, onPress, onLeft }: {
  row: Row;
  phrase: Phrase;
  actions: RailActions;
  connect: RefCallback<HTMLElement>;
  onPress(key: string, row: HTMLElement): void;
  onLeft(key: string): void;
}) {
  const shared = isShared(tab.sourceSet);
  const close = () => actions.close(tab.key);
  const select = () => {
    if (!tab.active) { actions.select(tab.key); return; }
    closeRailDrawer();
    actions.leaveGallery();
  };
  return <div ref={connect} role="tab" className={styles.row} data-key={tab.key} data-name={tab.name} aria-selected={tab.active}
    data-stale={tab.stale || undefined} data-leaving={leaving || undefined}
    data-tip={shared ? tab.title + '\n' + phrase('tabs.sharedTip') : tab.title}
    onPointerDown={event => { if (event.button === 0 && !tab.active && !(event.target as Element).closest('button')) onPress(tab.key, event.currentTarget); }}
    onClick={select}
    onAuxClick={event => { if (event.button === 1) { event.preventDefault(); close(); } }}
    onTransitionEnd={event => { if (leaving && event.target === event.currentTarget && event.propertyName === 'height') onLeft(tab.key); }}>
    <FileIcon shared={shared} />
    <span className={styles.name} data-part="name" />
    <span className={styles.place} data-part="place">{placeOf(tab)}</span>
    <button type="button" className={styles.close} tabIndex={-1} aria-label={phrase('tabs.close')} onClick={event => { event.stopPropagation(); close(); }}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m5 5 6 6M11 5l-6 6" /></svg>
    </button>
  </div>;
}

export function FileRail({ view, phrase, children, footer }: { view: RailView | null; phrase: Phrase; children?: ReactNode; footer?: ReactNode }) {
  const { tabs = NONE, visible = false, gallery = false, motion } = view ?? {};
  const open = useDrawer();
  const [placement] = useState(createPlacement);
  const [drawn, setDrawn] = useState(() => ({ tabs, rows: nextRows([], tabs) }));
  let { rows } = drawn;
  if (drawn.tabs !== tabs) {
    rows = nextRows(rows, tabs);
    setDrawn({ tabs, rows });
  }
  const left = useCallback((key: string) => setDrawn(({ tabs, rows }) => ({ tabs, rows: withoutLeft(rows, key) })), []);
  const place = useCallback((list: HTMLElement | null) => {
    if (list && motion) placement.place(list, { tabs, visible, gallery, motion, gone: left });
  }, [placement, tabs, visible, gallery, motion, left, rows.length]);
  const mark = useCallback((scrim: HTMLElement | null) => {
    if (!scrim) return;
    document.body.classList.toggle('rail-on', visible);
    document.body.classList.toggle('rail-drawer', open);
  }, [visible, open]);

  return <>
    <nav ref={placement.connect} className={styles.rail} id="rail" data-t-aria-label="rail.title" aria-label={phrase('rail.title')} hidden={!visible}>
      {children}
      <h4 className={styles.heading} data-t="rail.title">{phrase('rail.title')}</h4>
      <div ref={place} className={styles.list} id="railList" role="tablist" aria-orientation="vertical">
        <div className={styles.glider} id="railGlider" data-part="glider" hidden={gallery || !tabs.some(tab => tab.active)} />
        {view && rows.map(row => <RailRow key={row.tab.key} row={row} phrase={phrase} actions={view.actions}
          connect={placement.connectRow} onPress={placement.press} onLeft={left} />)}
      </div>
      <p className={styles.empty} id="railEmpty" data-t="rail.empty" hidden={!view || tabs.length > 0}>{phrase('rail.empty')}</p>
      {footer}
    </nav>
    <div ref={mark} className={styles.scrim} id="railScrim" aria-hidden="true" onClick={closeRailDrawer} />
  </>;
}
