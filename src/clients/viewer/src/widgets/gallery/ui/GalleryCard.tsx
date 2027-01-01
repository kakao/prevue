import { memo, useCallback, useState, useSyncExternalStore } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { Alert } from '../../../shared/ui/Alert';
import { stale as isStale, type CardText, type CardView, type PreviewFile } from '../model/cards';
import type { CardRequests } from '../model/requests';
import { FileName, Names } from './FoldedText';
import { GalleryImage, type AttachImage } from './GalleryImage';
import { useVeil } from './useVeil';
import { watchNear, watchVisible } from './visibility';
import styles from './GalleryCard.module.css';

export const GalleryCard = memo(function GalleryCard({ text, view, stale = false, near = true, shown = true, attach, onOpen, onLost }: {
  text: CardText; view: CardView; stale?: boolean; near?: boolean; shown?: boolean; attach?: AttachImage; onOpen?: (byKey: boolean) => void; onLost?: (url: string) => void;
}) {
  const { phrase, serverText } = useMessages();
  const done = view.status === 'done' ? view : null, failed = view.status === 'error' ? view : null;
  const [settled, setSettled] = useState(false);
  if (settled && view.status === 'loading') setSettled(false);
  const [veil, settle] = useVeil(shown, !!failed || (!!done && settled));
  const why = failed ? serverText(failed.failure) : '';
  const state = done ? 'done' : failed ? 'failed' : 'loading';
  return <article className={styles.card} data-gallery="card" data-state={state} data-stale={stale || undefined} aria-busy={state === 'loading'}>
    <button className={styles.open} data-gallery="open" type="button" aria-haspopup="dialog" onClick={e => onOpen?.(e.detail === 0)}>
      <span className={styles.cover} data-gallery="cover" data-veil={veil} onAnimationEnd={settle}>
        {failed && <span className={styles.fail} data-gallery="fail"><Alert /><span className={styles.failTitle} data-gallery="failTitle">{phrase('gallery.failed')}</span>
          {why && <span className={styles.failWhy} data-gallery="failWhy">{why}</span>}</span>}
        {done && <span className={styles.stack} data-gallery="stack" data-o={done.image.w <= done.image.h ? 'tall' : 'wide'}>
          {done.front.slice(1, 3).map(({ image }, i) => <span key={i} className={styles.ghost} data-gallery="ghost" data-g={i ? 'l' : 'r'}>
            {shown && <GalleryImage attach={attach} src={image.url} width={image.w} height={image.h} alt="" decoding="async" />}</span>)}
          <span className={styles.shot} data-gallery="shot">{near && <GalleryImage attach={attach} src={done.image.url} width={done.image.w} height={done.image.h} alt="" decoding="async"
            onLoad={e => { e.currentTarget.dataset.in = ''; setSettled(true); }}
            onError={() => { setSettled(true); onLost?.(done.image.url); }} />}</span>
        </span>}
      </span>
      <span className={styles.body}>
        <span className={styles.heading}>
          <FileName className={styles.file} data-gallery="file" title={text.title} file={text.file} />
          {done && done.sheets > 1 && <span className={styles.count} data-gallery="count">{phrase('board.count', { n: done.sheets })}</span>}
          {stale && <span className={styles.stale} data-gallery="stale" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
        </span>
        {text.names.length > 0 && <Names className={styles.names} data-gallery="names" names={text.names} />}
        {text.pkg != null && <span className={styles.place} data-gallery="place">{text.mod && <><b className={styles.module} data-gallery="module">{text.mod}</b>{' '}</>}<span data-gallery="package">{text.pkg}</span></span>}
      </span>
    </button>
  </article>;
});

export const LiveCard = memo(function LiveCard({ file, text, cards, attach, onOpen }: {
  file: PreviewFile; text: CardText; cards: CardRequests; attach?: AttachImage; onOpen: (path: string, byKey: boolean) => void;
}) {
  const { path } = file;
  const get = () => cards.get(path);
  const view = useSyncExternalStore(cards.subscribe, get, get);
  const [near, setNear] = useState(false);
  const [shown, setShown] = useState(false);
  const watch = useCallback((slot: HTMLElement | null) => {
    if (!slot) return;
    const stopVisible = watchVisible(slot, on => { setShown(on); if (on) cards.show(path); else cards.hide(path); });
    const stopNear = watchNear(slot, setNear);
    return () => { stopVisible(); stopNear(); cards.hide(path); };
  }, [cards, path]);
  const open = useCallback((byKey: boolean) => onOpen(path, byKey), [onOpen, path]);
  const lost = useCallback((url: string) => cards.lost(path, url), [cards, path]);
  return <div ref={watch} className={styles.slot} data-gallery="slot" data-path={path}>
    <GalleryCard text={text} view={view} stale={view.status === 'done' && isStale(file, view.image)} near={near} shown={shown} attach={attach} onOpen={open} onLost={lost} />
  </div>;
});
