import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import './stories.css';
import { PreviewCard } from '../src/widgets/preview-board';
import { swapImage } from '../src/runtime/motion';
import type { Card } from '../src/state';
import { examples } from './examples';
import { pearlBoard } from './pearl';

const cards = pearlBoard.groups.flatMap(g => g.cards.map(card => ({ card, fn: g.name })));
const meta = { title: '보드/PreviewCard', args: { card: 0, cursor: false }, argTypes: { card: { control: { type: 'range', min: 0, max: cards.length - 1 } } } } satisfies Meta<{ card: number; cursor: boolean }>;
export default meta;
type Story = StoryObj<{ card: number; cursor: boolean }>;
const Base = ({ card, cursor }: { card: number; cursor: boolean }) => <div className="board"><PreviewCard swapImage={swapImage} {...cards[card]} cursor={cursor} /></div>;
export const Pearl: Story = { render: Base };
const contract = examples[0].board!.groups[0];
export const Contract: Story = { render: ({ cursor }) => <div className="board"><PreviewCard swapImage={swapImage} card={contract.cards[0]} fn={contract.name} cursor={cursor} /></div> };

const base = pearlBoard.groups[0].cards[0];
const failed = pearlBoard.groups.flatMap(g => g.cards).find(c => !c.ok) ?? {
  ...base,
  ok: false,
  imageUrl: null,
  failure: 'Render exception: IllegalStateException while composing PreviewCard sample with a long message to test three-line clamping',
};

function ForcedCard({ card, fn, cursor, force }: { card: Card; fn: string; cursor?: boolean; force?: 'hover' | 'press' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('.card');
    const go = ref.current?.querySelector<HTMLElement>('.go');
    if (force === 'hover' && el) el.dataset.force = 'hover';
    if (force === 'press' && go) go.dataset.force = 'press';
  }, [force]);
  return <div ref={ref} style={{ width: 222 }}><PreviewCard swapImage={swapImage} card={card} fn={fn} cursor={cursor} /></div>;
}

export const States: Story = {
  render: () => <div className="board story-row" style={{ alignItems: 'flex-start', gap: 'var(--space-24)' }}>
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '이름 있는 장' }} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '' }} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '매우 긴 프리뷰 이름 — 말줄임이 잘리는지 확인하는 카드 이름' }} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, ok: null, rendered: false, imageUrl: null, failure: null }} />
    <ForcedCard fn="PearlListPreview" card={failed} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, stale: true, label: '낡은 장' }} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '커서' }} cursor />
    <ForcedCard fn="PearlListPreview" card={{ ...base, isFocus: true, label: '라이브' }} />
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '호버' }} force="hover" />
    <ForcedCard fn="PearlListPreview" card={{ ...base, label: '눌림' }} force="press" />
  </div>,
};
