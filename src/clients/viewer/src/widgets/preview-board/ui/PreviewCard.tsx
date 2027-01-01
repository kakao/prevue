import { memo, useCallback, useRef, useState } from 'react';
import type { Card } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { Alert } from '../../../shared/ui/Alert';
import { cardView } from '../model/card-view';
import { CopyButton } from './CopyButton';
import { Specs } from './Specs';
import css from './PreviewCard.module.css';

export type CardParts = { stage: HTMLElement; img: HTMLImageElement; box: HTMLElement; pick: HTMLElement; marks: HTMLElement };
export type BoardActions = {
  open(index: number): void;
  point(index: number, parts: CardParts, signal: AbortSignal): void;
};
export type SwapImage = (image: HTMLImageElement, url: string) => void;

const GO = <svg viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" /></svg>;

export const PreviewCard = memo(function PreviewCard({ card, fn, specs = card.specs, common, cursor, returned, swapImage, actions }: {
  card: Card;
  fn: string;
  specs?: Card['specs'];
  common?: string | null;
  cursor?: boolean;
  returned?: boolean;
  swapImage: SwapImage;
  actions?: BoardActions;
}) {
  const { phrase, serverText } = useMessages();
  const view = cardView(card), { index } = card;
  const url = view.kind === 'image' ? view.url : null;
  const reason = view.kind === 'failed' ? serverText(view.reason) : null;
  const image = useRef<HTMLImageElement>(null), box = useRef<HTMLDivElement>(null), pick = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null);
  const [arrived, setArrived] = useState(false);
  if (arrived && !url) setArrived(false);

  const attachImage = useCallback((node: HTMLImageElement | null) => {
    image.current = node;
    if (!node) return;
    if (!url) {
      node.removeAttribute('src');
      delete node.dataset.url;
      return;
    }
    if (!node.getAttribute('src') || !node.naturalWidth) setArrived(false);
    swapImage(node, url);
    box.current?.classList.remove('on');
    if (pick.current) pick.current.hidden = true;
  }, [url, swapImage]);

  const attachStage = useCallback((stage: HTMLElement | null) => {
    if (!stage || !actions) return;
    const lifetime = new AbortController();
    actions.point(index, { stage, img: image.current!, box: box.current!, pick: pick.current!, marks: marks.current! }, lifetime.signal);
    return () => lifetime.abort();
  }, [actions, index]);

  return <article data-i={index} data-fn={fn} data-cursor={cursor || undefined} data-stale={card.stale || undefined} data-returned={returned || undefined}
    data-part="card" className={css.card}>
    <div data-part="stage" className={css.stage} ref={attachStage}>
      <img alt="" hidden={!url} ref={attachImage} className={css.image} data-arrived={arrived || undefined} onLoad={() => setArrived(!!url)} />
      <div className="marks" aria-hidden="true" ref={marks} /><div className="box" ref={box} /><div className="box pick" hidden ref={pick} />
      <div data-part="placeholder" className={reason === null ? css.waiting : css.failed} hidden={!!url} data-tip={reason ?? ''}>
        {reason === null ? <span>{phrase('card.waiting')}</span>
          : <><Alert /><span className={css.failure}>{phrase('gallery.failed')}</span><span className={css.reason}>{reason}</span><CopyButton text={reason} /></>}
      </div>
    </div>
    <div data-part="caption" className={css.caption}>
      <div className={css.title}>
        {card.isFocus && !cursor && <i className={css.dot} />}
        {card.label
          ? <span data-part="name" className={css.name} data-tip={card.label + '\n' + card.title}>{card.label}</span>
          : <span className={`${css.specs} ${css.lead}`} data-tip={card.title}><Specs specs={specs} dim={common} /></span>}
        {card.stale && <span className={css.old} data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
        <button data-part="open" className={css.go} type="button" data-tip={phrase('card.go.tip')} onClick={() => actions?.open(index)}>{GO}<span data-part="open-label" className={css.goLabel}>{phrase('card.go')}</span></button>
      </div>
      {card.label && specs.length > 0 && <span className={css.specs} data-tip={card.args}><Specs specs={specs} dim={common} /></span>}
    </div>
  </article>;
});
