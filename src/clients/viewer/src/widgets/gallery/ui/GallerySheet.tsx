import { useCallback, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useMessages } from '../../../shared/i18n/context';
import { Alert } from '../../../shared/ui/Alert';
import { stale, stemOf, type CardImage, type CardText, type CardView, type PreviewFile } from '../model/cards';
import type { GalleryModel } from '../model/gallery';
import { FileName, Names } from './FoldedText';
import { GalleryImage, type AttachImage } from './GalleryImage';
import { startSheetTransition } from './sheet-transition';
import { useVeil } from './useVeil';
import styles from './GallerySheet.module.css';

export type SheetModel = Pick<GalleryModel, 'getState' | 'subscribe' | 'closeSheet' | 'reopenSheet' | 'sheetClosed'>;

const WIDE = 1.2, NAME_LINES = 3;

function shortLabel(name: string, stem: string) {
  const r = name.startsWith(stem) ? name.slice(stem.length) : name;
  return r.replace(/^Preview/, '').replace(/Preview$/, '').replace(/^_+|_+$/g, '');
}

function sheetSlots(view: CardView, f: Pick<PreviewFile, 'rel'>): Array<{ shot: CardImage; label: string }> {
  const stem = stemOf(f);
  return view.status === 'done' ? view.front.map(s => ({ shot: s.image, label: s.variant ?? shortLabel(s.name, stem) })) : [];
}

const Arrow = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Close = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

function cycleFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab') return;
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

const focus = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });

export function GallerySheet({ gallery, file, text, view, byKey = false, attach, onOpen }: {
  gallery: SheetModel; file: PreviewFile; text: CardText; view: CardView; byKey?: boolean; attach?: AttachImage; onOpen(): void;
}) {
  const { phrase, serverText } = useMessages();
  const { path } = file;
  const isClosing = () => !!gallery.getState().sheet?.closing;
  const closing = useSyncExternalStore(gallery.subscribe, isClosing, isClosing);
  const slots = sheetSlots(view, file);
  const flow = slots.length && slots.every(s => s.shot.w > s.shot.h * WIDE) ? 'col' : 'row';
  const [drawn, setDrawn] = useState(view.status === 'done');
  const count = view.status === 'done' ? view.sheets : 0;
  const [veil, settle, clearVeil] = useVeil(true, view.status === 'error' || (view.status === 'done' && drawn));
  const [pointer, setPointer] = useState(!byKey);
  const [ready, setReady] = useState(false);
  const clear = useRef(clearVeil);
  clear.current = clearVeil;

  const connect = useCallback((layer: HTMLDialogElement | null) => {
    if (!layer) return;
    const transition = startSheetTransition(layer, path, {
      onReady(on) { setReady(on); if (on) clear.current(); },
      onClosed: gallery.sheetClosed,
    });
    const stop = gallery.subscribe(() => {
      const { sheet } = gallery.getState();
      if (sheet?.path === path) transition.turn(!sheet.closing);
    });
    return () => { stop(); transition.dispose(); };
  }, [gallery, path]);

  const why = view.status === 'error' ? serverText(view.failure) : '';
  return createPortal(<dialog ref={connect} className={styles.layer} data-sheet="layer" aria-label={text.file} onCancel={e => { e.preventDefault(); gallery.closeSheet(); }}>
    <div className={styles.scrim} data-sheet="scrim" onClick={gallery.closeSheet} />
    <span className={styles.shade} data-sheet="shade" />
    <section className={styles.panel} data-sheet="panel" data-closing={closing || undefined} data-cap={slots.some(s => s.label) || undefined} data-ready={ready || undefined} data-veil={veil} data-pointer={pointer || undefined}
      onPointerDown={closing ? e => { e.preventDefault(); gallery.reopenSheet(); } : undefined} onAnimationEnd={settle} onKeyDown={e => { setPointer(false); cycleFocus(e); }}>
      <span className={styles.shell} data-sheet="shell" />
      <span className={styles.media} data-sheet="media" />
      {view.status === 'error' && <span className={styles.failed} data-sheet="failed"><Alert /><span className={styles.failedTitle} data-sheet="failedTitle">{phrase('gallery.failed')}</span>
        {why && <span className={styles.failedWhy} data-sheet="failedWhy">{why}</span>}</span>}
      <div className={styles.stage} data-sheet="stage" data-flow={flow} style={{ ['--k' as string]: slots.length }}>
        {slots.map((s, i) => { const old = stale(file, s.shot); return <span key={i} className={styles.figure} data-sheet="figure" data-stale={old || undefined} style={{
            zIndex: slots.length - i, ['--shot-w' as string]: `${s.shot.w}px`, ['--shot-ratio' as string]: s.shot.w / s.shot.h,
          }}>
          <span className={styles.shot} data-sheet="shot">
            {old && <span className={styles.old} data-sheet="old" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
            <GalleryImage attach={attach} src={s.shot.url} width={s.shot.w} height={s.shot.h} alt="" onLoad={i ? undefined : () => setDrawn(true)} onError={i ? undefined : () => setDrawn(true)} /></span>
          {s.label && <span className={styles.cap} data-sheet="cap">{s.label}</span>}</span>; })}
      </div>
      <div className={styles.body} data-sheet="body" inert={!ready}>
        <span className={styles.head} data-sheet="head">
          <FileName className={styles.file} data-sheet="file" title={text.title} file={text.file} />
          {count > 1 && <span className={styles.count} data-sheet="count">{phrase('board.count', { n: count })}</span>}
        </span>
        {text.names.length > 0 && <Names className={styles.names} data-sheet="names" names={text.names} lines={NAME_LINES} />}
        {text.pkg && <span className={styles.place} data-sheet="place">{text.mod && <><b className={styles.module} data-sheet="module">{text.mod}</b>{' '}</>}{text.pkg}</span>}
        <span className={styles.foot} data-sheet="foot"><button ref={ready ? focus : undefined} className={styles.go} data-sheet="go" type="button" onClick={onOpen}><span>{phrase('gallery.sheet.open')}</span><Arrow /></button></span>
      </div>
      <button className={`icon-btn ${styles.close}`} data-sheet="close" type="button" inert={!ready} onClick={gallery.closeSheet} aria-label={phrase('gallery.sheet.close')} data-tip={phrase('gallery.sheet.close')}><Close /></button>
    </section>
    <div className={styles.flyers} data-sheet="flyers" aria-hidden="true" />
  </dialog>, document.body);
}
