import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useState } from 'react';
import '../static/style.css';
import { createCardRequests, GalleryCard, GalleryGrid, sectionsOf, viewOf, type CardAnswer, type CardText, type CardView } from '../src/widgets/gallery';
import { pearlBoard, pearlFiles } from './pearl';

const meta = { title: '파일/Gallery' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const shots = pearlBoard.groups.flatMap(g => g.cards).map(c => c.imageUrl).filter((u): u is string => !!u);

function answer(sheets: number, at: number, w: number, h: number): CardAnswer {
  return { sheets, front: Array.from({ length: Math.min(3, sheets) }, (_, i) => ({
    i, name: `Preview${i}`, variant: null, image: { url: shots[(at + i) % shots.length], w, h } })), failure: null };
}

const cardUrl = (i: number) => pearlBoard.groups.flatMap(g => g.cards).find(c => c.index === i)!.imageUrl!;
const WIDE_SHOTS = [{ url: cardUrl(29), w: 1486, h: 685 }, { url: cardUrl(27), w: 2134, h: 1333 }, { url: cardUrl(29), w: 1486, h: 685 }];
const wideAnswer = (sheets: number): CardAnswer => ({ sheets, front: WIDE_SHOTS.slice(0, sheets).map((image, i) => ({ i, name: `Preview${i}`, variant: null, image })), failure: null });

function createRequests() {
  let timer: number | undefined;
  const cards = createCardRequests((path: string) => new Promise<CardAnswer | null>(resolve => {
    timer = window.setTimeout(() => {
      const i = pearlFiles.findIndex(f => f.path === path);
      if (i >= pearlFiles.length - 2) resolve({ sheets: 1, front: [], failure: null });
      else resolve(answer(pearlFiles[i].functions.length, i, 360, 780));
    }, 500);
  }));
  return { cards, reset() { cards.reset(); clearTimeout(timer); } };
}

const sections = sectionsOf(pearlFiles);
function Grid({ loading = false }: { loading?: boolean }) {
  const [{ cards, reset }] = useState(createRequests);
  const attach = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    if (!loading) cards.update(pearlFiles);
    return reset;
  }, [cards, reset, loading]);
  return <div className="story-shell" ref={attach}><GalleryGrid sections={loading ? null : sections} status={loading ? 'loading' : 'ready'} cards={cards} onOpen={() => {}} /></div>;
}
export const Pearl: Story = { render: () => <Grid /> };
export const Loading: Story = { render: () => <Grid loading /> };

const grid = { display: 'grid', gap: 'var(--space-24) var(--space-16)', gridTemplateColumns: 'repeat(auto-fill, minmax(var(--gallery-card-min), 1fr))' };
const text: CardText = { title: 'SearchScreenWithAVeryLongNameThatNeedsCutting', file: 'SearchScreenWithAVeryLongNameThatNeedsCuttingPreviews',
  names: ['Empty', 'Loading', 'Results', 'NoNetwork', 'Dark'], mod: '', pkg: null };
const views: Array<[string, CardView, Partial<CardText>?, boolean?]> = [
  ['done', viewOf(answer(1, 0, 360, 780)), { title: 'Cup', file: 'Cup', names: [] }],
  ['sheets', viewOf(answer(4, 1, 360, 780))],
  ['wide', viewOf(wideAnswer(2)), { title: 'Component', file: 'ComponentPreviews', names: ['Button', 'Chip'] }],
  ['loading', { status: 'loading' }],
  ['failed-why', { status: 'error', sheets: 0, failure: "Unresolved reference 'LocalWindowSizeClass'" }],
  ['failed', viewOf(null)],
  ['other', viewOf(answer(2, 2, 360, 780)), { title: 'MainActivity', file: 'MainActivity', names: ['Main', 'Splash'], mod: 'app', pkg: 'app.main' }],
  ['stale', viewOf(answer(3, 3, 360, 780)), { title: 'Pearl', file: 'PearlPreviews', names: ['Ring', 'Drop'] }, true],
];
export const Cards: Story = { render: () => <div className="story-shell"><div style={grid}>
  {views.map(([k, v, t, stale]) => <GalleryCard key={k} text={{ ...text, ...t }} view={v} stale={stale} />)}
</div></div> };

type VeilArgs = { outcome: 'done' | 'failed' };

function VeilDemo({ outcome }: VeilArgs) {
  const [round, setRound] = useState(0);
  const [arrived, setArrived] = useState(false);
  const view: CardView = !arrived ? { status: 'loading' } : outcome === 'done' ? viewOf(answer(3, round, 360, 780)) : viewOf(null);
  return <div className="story-shell">
    <p><button type="button" onClick={() => setArrived(true)} disabled={arrived}>그림 도착</button>{' '}
      <button type="button" onClick={() => { setArrived(false); setRound(r => r + 1); }}>다시</button></p>
    <div style={grid}>{[0, 1, 2].map(i => <GalleryCard key={`${round}-${i}`} text={{ ...text, title: `${text.title}${i}` }} view={view} />)}</div>
  </div>;
}

export const LoadingVeil: StoryObj<VeilArgs> = {
  args: { outcome: 'done' },
  argTypes: { outcome: { control: 'inline-radio', options: ['done', 'failed'] } },
  render: args => <VeilDemo {...args} />,
};
