import { Fragment, useCallback, useMemo, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import type { Board } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { createBoardLayout } from '../dom/board-layout';
import { boardMarks, cursorIn, noteDrawn, subscribeBoard } from '../dom/board-state';
import { holdBoard, NOTHING_HELD } from '../model/held-board';
import { commonSize } from '../model/specs';
import type { BoardActions, SwapImage } from './PreviewCard';
import { PreviewGroup } from './PreviewGroup';
import css from './PreviewBoard.module.css';

export function BoardFrame({ view, cards, children }: { view?: Ref<HTMLElement>; cards?: Ref<HTMLDivElement>; children?: ReactNode }) {
  return <section id="boardView" className={css.view} hidden ref={view}><div data-part="width" /><div data-part="cards" className={css.board} id="cards" ref={cards}>{children}</div></section>;
}

export function PreviewBoard({ board, screen, covered = false, swapImage, actions }: {
  board: Board | null;
  screen: string | null;
  covered?: boolean;
  swapImage: SwapImage;
  actions?: BoardActions;
}) {
  const { phrase } = useMessages();
  const visible = covered ? 'covered' : screen;
  const [held, setHeld] = useState(NOTHING_HELD);
  const next = holdBoard(held, board, visible);
  if (next !== held) setHeld(next);
  const { shown } = next;
  const marks = useSyncExternalStore(subscribeBoard, boardMarks, boardMarks);
  const cursor = shown && visible !== 'focus' ? cursorIn(shown).index : marks.cursor;
  const key = shown ? shown.file + '|' + shown.groups.map(g => g.cards.map(c => c.previewId).join(',')).join('|') : '';
  const common = useMemo(() => shown ? commonSize(shown.groups) : null, [shown]);

  const [layout] = useState(createBoardLayout);
  const watch = useCallback((cards: HTMLElement | null) => { if (cards) return layout.watch(cards); }, [layout]);
  const draw = useCallback((view: HTMLElement | null) => {
    if (!view) return;
    if (visible !== null) view.hidden = visible !== 'board';
    noteDrawn(visible === 'focus' ? null : shown, screen, key);
    if (visible === 'focus') return;
    layout.draw(shown, phrase);
  }, [layout, shown, screen, visible, key, phrase]);

  return <BoardFrame view={draw} cards={watch}>
    {shown && <Fragment key={key}>{shown.groups.map((group, i) =>
      <PreviewGroup key={i} group={group} common={common} cursor={cursor} returned={marks.returned} swapImage={swapImage} actions={actions} />)}</Fragment>}
  </BoardFrame>;
}
