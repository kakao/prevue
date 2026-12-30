import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import '../static/style.css';
import { GallerySheet, packageOf, previewNames, stemOf, titleOf, viewOf, type CardView, type SheetModel } from '../src/widgets/gallery';
import { pearlBoard, pearlFiles } from './pearl';

const meta = { title: '파일/GallerySheet' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const cards = pearlBoard.groups.flatMap(g => g.cards);
const file = pearlFiles.find(f => f.rel.endsWith('/PearlPreviews.kt'))!;
const stem = stemOf(file);
const text = { title: titleOf(stem), file: stem, names: previewNames(file.functions, stem), pkg: packageOf(file, []), mod: '' };
const sheets = (n: number): CardView => viewOf({ sheets: n, failure: null, front: cards.slice(0, Math.min(3, n)).map((c, i) => ({
  i, name: file.functions[i] ?? `Preview${i}`, variant: null, image: { url: c.imageUrl!, w: c.widthDp! * 3, h: c.heightDp! * 3 } })) });
const none = () => {};
const opened = { open: true, over: null, files: null, sections: null, ready: true, sheet: { path: file.path, closing: false, byKey: false } };
const gallery: SheetModel = { getState: () => opened, subscribe: () => none, closeSheet: () => true, reopenSheet: none, sheetClosed: none };
const sheet = (view: CardView) => () => <div className="story-shell"><GallerySheet gallery={gallery} file={file} text={text} view={view} onOpen={none} /></div>;
const wideUrl = (i: number) => cards.find(c => c.index === i)!.imageUrl!;
const wide = viewOf({ sheets: 3, failure: null, front: [[29, 1486, 685], [27, 2134, 1333], [29, 1486, 685]].map(([i, w, h], k) => ({
  i: k, name: file.functions[k] ?? `Preview${k}`, variant: null, image: { url: wideUrl(i), w, h } })) });

function Arriving() {
  const [view, setView] = useState<CardView>({ status: 'loading' });
  useEffect(() => { const t = setTimeout(() => setView(sheets(3)), 2000); return () => clearTimeout(t); }, []);
  return <div className="story-shell"><GallerySheet gallery={gallery} file={file} text={text} view={view} onOpen={none} /></div>;
}

export const Sheets: Story = { render: sheet(sheets(file.functions.length)) };
export const One: Story = { render: sheet(sheets(1)) };
export const Wide: Story = { render: sheet(wide) };
export const Failed: Story = { render: sheet({ status: 'error', sheets: 0, failure: "Unresolved reference 'LocalWindowSizeClass'" }) };
export const Loading: Story = { render: () => <Arriving /> };
