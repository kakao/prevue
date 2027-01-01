import { memo, useCallback, useRef, useSyncExternalStore } from 'react';
import { fileListMessage, type FileListFailure } from '../../../entities/preview-files';
import { useMessages } from '../../../shared/i18n/context';
import type { Section } from '../model/cards';
import type { GalleryModel } from '../model/gallery';
import type { CardRequests } from '../model/requests';
import { LiveCard } from './GalleryCard';
import type { AttachImage } from './GalleryImage';
import styles from './Gallery.module.css';

export const GalleryGrid = memo(function GalleryGrid({ sections, ready, failure, cards, attach, onOpen }: {
  sections: Section[] | null; ready: boolean; failure?: FileListFailure; cards: CardRequests; attach?: AttachImage; onOpen: (path: string, byKey: boolean) => void;
}) {
  const { phrase } = useMessages();
  return <div data-gallery="content">
    <div className={styles.head}>
      <h1 className={styles.title}>{phrase('gallery.title')}</h1>
      {ready && sections && <span className={styles.total}>{sections.reduce((n, s) => n + s.cards.length, 0)}</span>}
      <span className={styles.sort}>{phrase('gallery.sort')}</span>
    </div>
    {sections?.length ? sections.map(({ name, cards: list }) => <section key={name ?? ''} className={styles.group} data-gallery="group">
      <h2 className={styles.groupTitle} data-gallery="groupTitle">{name ?? phrase('gallery.other')}<span>{list.length}</span></h2>
      <div className={styles.grid} data-gallery="grid">{list.map(({ file, text }) => <LiveCard key={file.path} file={file} text={text} cards={cards} attach={attach} onOpen={onOpen} />)}</div>
    </section>) : <p className={styles.note} data-gallery="note" role="status">{phrase(fileListMessage(failure, ready))}</p>}
  </div>;
});

const restoreScroll = (top: number) => queueMicrotask(() => scrollTo(0, top));

export function Gallery({ gallery, shown, boardTab, attach }: { gallery: GalleryModel; shown: boolean; boardTab: string | null; attach?: AttachImage }) {
  const { sections, ready, failure } = useSyncExternalStore(gallery.subscribe, gallery.getState, gallery.getState);
  const top = useRef(0), under = useRef(boardTab);
  under.current = boardTab;
  const enter = useCallback((view: HTMLElement | null) => {
    if (!view) return;
    const { open, over } = gallery.getState();
    gallery.enter();
    restoreScroll(top.current);
    return () => {
      top.current = scrollY;
      if (open && over && over.tab === under.current) restoreScroll(over.scroll);
      gallery.leave();
    };
  }, [gallery]);
  return <section id="galleryView" hidden={!shown} ref={shown ? enter : undefined}>
    <GalleryGrid sections={sections} ready={ready} failure={failure} cards={gallery.cards} attach={attach} onOpen={gallery.openSheet} />
  </section>;
}
