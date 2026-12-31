import type { Board } from '../../../entities/session';
import type { Messages } from '../../../shared/i18n/context';
import { layoutBoard, type GroupLayout, type SeenSizes } from '../model/layout';
import { resetBoard } from './board-state';
import { stopRing } from './cards';
import { onRelayout, stopReveal } from './reveal';

type Phrase = Messages['phrase'];

const widthOf = (cards: HTMLElement) => Math.floor(cards.getBoundingClientRect().width) || cards.clientWidth;
const gapOf = (el: Element | null | undefined, fallback: number) => (el && parseFloat(getComputedStyle(el).columnGap)) || fallback;

function place(section: HTMLElement, name: string, group: GroupLayout, phrase: Phrase) {
  section.style.width = group.wraps ? '100%' : group.width + 'px';
  section.querySelector('[data-part=cards]')!.toggleAttribute('data-wraps', group.wraps);
  section.querySelector<HTMLElement>('[data-part=group-name]')!.dataset.tip = `${name}\n${group.guessed ? '≈' : ''}${Math.round(group.scale * 100)}% — ${phrase('zoom.tip.real')}`
    + (group.guessed ? '\n' + phrase('board.scale.guess') : '');
  for (const card of group.cards) {
    const el = section.querySelector<HTMLElement>(`[data-part=card][data-i="${card.index}"]`);
    if (!el) continue;
    el.style.width = card.column + 'px';
    el.querySelector('[data-part=stage]')!.toggleAttribute('data-clipped', card.clipped);
    const image = el.querySelector<HTMLElement>('[data-part=stage] img')!, blank = el.querySelector<HTMLElement>('[data-part=placeholder]')!;
    image.style.width = card.width + 'px';
    image.style.aspectRatio = `auto ${card.size[0]} / ${card.size[1]}`;
    blank.style.width = card.column + 'px';
    blank.style.height = card.blankHeight + 'px';
  }
}

export function createBoardLayout() {
  const seen: SeenSizes = new Map();
  let cards: HTMLElement | null = null, latest: { board: Board; phrase: Phrase } | null = null, laid = 0;

  function lay() {
    const width = cards && widthOf(cards);
    if (!cards || !latest || !width) return;
    const { board, phrase } = latest;
    const sections = cards.querySelectorAll<HTMLElement>(':scope > [data-part=group]');
    const room = { width, rowGap: gapOf(cards, 40), cardGap: gapOf(sections[0]?.querySelector('[data-part=cards]'), 24) };
    layoutBoard(board, room, seen).forEach((group, i) => { if (sections[i]) place(sections[i], board.groups[i].name, group, phrase); });
    laid = width;
  }

  return {
    draw(board: Board | null, phrase: Phrase) {
      latest = board && { board, phrase };
      lay();
    },
    watch(node: HTMLElement) {
      cards = node;
      const observer = new ResizeObserver(() => {
        const width = widthOf(node);
        if (width && width !== laid) lay();
      });
      observer.observe(node.previousElementSibling ?? node);
      onRelayout(lay);
      return () => {
        observer.disconnect();
        onRelayout(() => {});
        stopReveal();
        stopRing();
        resetBoard();
        cards = null;
      };
    },
  };
}
