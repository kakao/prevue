import type { Meta, StoryObj } from '@storybook/react-vite';
import '../static/style.css';
import { GallerySheet } from '../src/components/GallerySheet';
import { packageOf, stemOf } from '../src/gallery/cards';
import { viewOf, type CardView } from '../src/gallery/queue';
import { moduleOf } from '../src/module-name';
import { pearlBoard, pearlFiles } from './pearl';

// 갤러리 카드를 눌러 연 시트 — 카드가 없는 자리라 모프 없이 페이드로 뜬다.
const meta = { title: '파일/GallerySheet' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const cards = pearlBoard.groups.flatMap(g => g.cards);
const file = pearlFiles.find(f => f.functions.length >= 3) ?? pearlFiles[0];
const text = { name: stemOf(file), pkg: packageOf(file, []), mod: moduleOf(file.module) };
const sheets = (n: number): CardView => viewOf({ sheets: n, failure: null, front: cards.slice(0, Math.min(3, n)).map((c, i) => ({
  i, name: file.functions[i] ?? `Preview${i}`, variant: null, image: { url: c.imageUrl!, w: c.widthDp! * 3, h: c.heightDp! * 3 } })) });
const none = () => {};
const sheet = (view: CardView) => () => <div className="story-shell gallery"><GallerySheet file={file} text={text} view={view} closing={false} onClose={none} onClosed={none} onOpen={none} /></div>;

export const Sheets: Story = { render: sheet(sheets(file.functions.length)) };
export const One: Story = { render: sheet(sheets(1)) };
export const Failed: Story = { render: sheet(viewOf(null)) };
