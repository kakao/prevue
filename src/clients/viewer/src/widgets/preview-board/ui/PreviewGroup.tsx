import { useMemo } from 'react';
import type { Board } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { splitSpecs, trimGroupName } from '../model/specs';
import { PreviewCard, type BoardActions, type SwapImage } from './PreviewCard';
import { Specs } from './Specs';
import css from './PreviewBoard.module.css';

export function PreviewGroup({ group, common, cursor, returned, swapImage, actions }: {
  group: Board['groups'][number];
  common?: string | null;
  cursor?: number | null;
  returned?: number | null;
  swapImage: SwapImage;
  actions?: BoardActions;
}) {
  const { phrase } = useMessages();
  const { cards, name, failed } = group, n = cards.length;
  const { shared, own } = useMemo(() => splitSpecs(cards), [cards]);
  return <section className={`group ${css.group}`} data-fn={name}>
    <div className={`ghead ${css.head}`}>
      <span className={`gn ${css.name}`}>{trimGroupName(name)}</span>
      <span className={css.meta}>
        {n > 1 && <span>{phrase('board.count', { n })}</span>}
        {shared.length > 0 && <Specs specs={shared} />}
        {failed > 0 && <span className={css.bad}>{phrase('board.failed', { n: failed })}</span>}
      </span>
    </div>
    <div className={`gbody ${css.body}`}><div className={`board ${css.cards}`}>{cards.map((card, i) =>
      <PreviewCard key={card.index} card={card} fn={name} specs={own[i]} common={common} cursor={cursor === card.index} returned={returned === card.index} swapImage={swapImage} actions={actions} />)}
    </div></div>
  </section>;
}
