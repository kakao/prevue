import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import '../static/style.css';
import { PointCard, PointCardLayer, type PointActions } from '../src/components/PointOverlay';
import { asyncImage, cardOf, find, flat, hit, nia, pearl, PX, rectOf, SHOT, type Picked } from './point-tree';
import { pearlCard } from './workspace';
import './point-card.css';

const meta = { title: '가리키기/PointCard' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Origin = NonNullable<Parameters<typeof cardOf>[2]>['from'];
const NO: PointActions = { choose() {}, cancel() {}, follow() {}, pick() {}, peek() {}, jump() {}, close() {} };

function Height() {
  const [height, setHeight] = useState(0);
  const measure = useCallback((label: HTMLSpanElement | null) => {
    if (!label) return;
    const card = label.previousElementSibling!;
    const observer = new ResizeObserver(() => setHeight(Math.round(card.getBoundingClientRect().height)));
    observer.observe(card);
    return () => observer.disconnect();
  }, []);
  return <span ref={measure} className="story-meta story-height" data-height={height}>{height ? `${height}px` : ''}</span>;
}

function Picker({ list, start, copied, bare, msg, from }: { list: Picked[]; start: Picked; copied?: boolean; bare?: boolean; msg?: string; from?: Origin }) {
  const [here, setHere] = useState(start);
  const actions: PointActions = { ...NO, pick: r => setHere(list[Number(r.id)]) };
  return <div className="story-stack">
    <PointCard card={cardOf(list, here, { copied, bare, msg, from: here === start ? from : undefined })} actions={actions} />
    <Height />
  </div>;
}

const tree = flat(pearl), chain = flat(nia);
const Case = ({ name, children }: { name: string; children: ReactNode }) => <div className="story-case"><span className="story-meta">{name}</span>{children}</div>;
const drink = find(tree, 'DrinkCard'), caption = tree[drink.id + 2], label = tree[caption.id + 1], screen = find(tree, 'PearlScreen');
export const States: Story = { render: () => <div className="story-sheets">{['light', 'dark'].map(theme => <section key={theme} className="story-sheet" data-theme={theme}>
  <h2>{theme}</h2>
  <div className="story-cards">
    <Case name="기본 · 트리 줄을 눌러 보세요"><Picker list={tree} start={drink} /></Case>
    <Case name="여백이 있는 노드"><Picker list={tree} start={caption} /></Case>
    <Case name="글자 노드 (Compose)"><Picker list={tree} start={label} /></Case>
    <Case name="외부 라이브러리"><Picker list={tree} start={label} from="library" /></Case>
    <Case name="출처 모름 (칩 없음)"><Picker list={tree} start={label} from="unknown" /></Case>
    <Case name="Preview 여럿"><Picker list={tree} start={screen} /></Case>
    <Case name="복사 막힘"><Picker list={tree} start={drink} copied={false} /></Case>
    <Case name="긴 사슬 (조상 19)"><Picker list={chain} start={find(chain, asyncImage.name)} /></Case>
    <Case name="색인 없음"><Picker list={tree} start={drink} bare /></Case>
    <Case name="문장 (멘션 없음)"><Picker list={tree} start={drink} bare msg="DrinkCard.kt:73 — not in the index, so the full path is missing" /></Case>
  </div>
</section>)}</div> };

const INSET = 24, STAGE = { width: INSET + SHOT.width + 16 + 320 + 24, height: SHOT.height + INSET * 2 };
const place = (n: Picked | null) => { const r = n && rectOf(n); return r ? { left: r.left, top: r.top, width: r.width, height: r.height } : undefined; };

function Board({ theme, start = null, still }: { theme: string; start?: Picked | null; still?: boolean }) {
  const [here, setHere] = useState<Picked | null>(start), [hover, setHover] = useState<Picked | null>(null), [peek, setPeek] = useState<Picked | null>(null), [over, setOver] = useState(!!still);
  const [host, setHost] = useState<HTMLDivElement | null>(null), img = useRef<HTMLImageElement>(null);
  const [anchor] = useState(() => ({ id: 1, rect: () => img.current?.getBoundingClientRect() ?? null }));
  const close = useCallback(() => { setHere(null); setPeek(null); }, []);
  const attach = useCallback((element: HTMLDivElement | null) => {
    setHost(element);
    if (!element || still) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [close, still]);
  const at = (e: MouseEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); return hit(tree, (e.clientX - r.left) / PX, (e.clientY - r.top) / PX); };
  const shown = peek ?? hover;
  const actions: PointActions = { ...NO, pick: r => setHere(tree[Number(r.id)]), peek: r => setPeek(r && tree[Number(r.id)]), close };
  return <section className="story-sheet" data-theme={theme}>
    <h2>{still ? theme : `${theme} — 그림을 눌러 가리키고, 카드의 트리 줄에 올리거나 눌러 보세요. Esc · 닫기 · 빈 곳 클릭으로 닫힙니다.`}</h2>
    <div className="story-board" style={STAGE} ref={attach} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="story-shot cstage" style={{ left: INSET, top: INSET, width: SHOT.width, height: SHOT.height }}
        onMouseMove={still ? undefined : e => setHover(at(e))} onMouseEnter={still ? undefined : () => setOver(true)} onMouseLeave={still ? undefined : () => { setHover(null); setOver(false); }}
        onClick={still ? undefined : e => { const n = at(e); if (n) setHere(n); }}>
        <img ref={img} src={pearlCard.imageUrl!} alt="" draggable={false} />
        <div className={`marks${over ? ' over' : ''}${peek ? ' peek' : ''}`}>{tree.filter(n => n.node.b).map(n => <div key={n.id} className="ol" style={place(n)} />)}</div>
        <div className={`box${shown ? ' on' : ''}`} style={place(shown)} />
        {here && <div key={here.id} className="box pick" style={place(here)} />}
      </div>
      <PointCardLayer shown={here && host && { host, anchor, card: cardOf(tree, here) }} actions={actions} />
    </div>
  </section>;
}
export const OnPreview: Story = { render: () => <div className="story-sheets story-boards"><Board theme="light" start={drink} still /><Board theme="dark" start={find(tree, 'FilterRow')} still /></div> };
export const BoardPoint: Story = { render: () => <div className="story-sheets story-boards"><Board theme="light" /><Board theme="dark" /></div> };
