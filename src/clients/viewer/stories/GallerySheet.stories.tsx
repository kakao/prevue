import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useState, useSyncExternalStore } from 'react';
import '../static/style.css';
import { createGallery, detailText, GallerySheet, type CardAnswer } from '../src/widgets/gallery';
import { pearlBoard, pearlFiles } from './pearl';

const meta = { title: '파일/GallerySheet' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const cards = pearlBoard.groups.flatMap(g => g.cards);
const file = pearlFiles.find(f => f.path === pearlBoard.file)!;
const text = detailText(file, pearlFiles);
const sheets = (n: number): CardAnswer => ({ sheets: n, failure: null, front: cards.slice(0, Math.min(3, n)).map((c, i) => ({
  i, name: file.functions[i] ?? `Preview${i}`, variant: null, image: { url: c.imageUrl!, w: c.widthDp! * 3, h: c.heightDp! * 3 } })) });
const wideUrl = (i: number) => cards.find(c => c.index === i)!.imageUrl!;
const wide: CardAnswer = { sheets: 3, failure: null, front: [[29, 1486, 685], [27, 2134, 1333], [29, 1486, 685]].map(([i, w, h], k) => ({
  i: k, name: file.functions[k] ?? `Preview${k}`, variant: null, image: { url: wideUrl(i), w, h } })) };

function Sheet({ answer }: { answer?: CardAnswer }) {
  const [{ gallery, stop }] = useState(() => {
    let timer: number | undefined;
    const gallery = createGallery({
      loadFiles: async () => ({ status: 'ready', files: pearlFiles }),
      askCard: () => answer ? Promise.resolve(answer) : new Promise(resolve => {
        timer = window.setTimeout(() => resolve(sheets(3)), 2000);
      }),
    });
    return { gallery, stop() {
      clearTimeout(timer);
      gallery.leave();
      gallery.reset();
    } };
  });
  const { sheet } = useSyncExternalStore(gallery.subscribe, gallery.getState);
  const view = useSyncExternalStore(gallery.cards.subscribe, () => gallery.cards.get(file.path));
  const attach = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    gallery.enter();
    gallery.openSheet(file.path, false);
    return stop;
  }, [gallery, stop]);
  return <div className="story-shell" ref={attach}>{sheet && <GallerySheet key={sheet.path} gallery={gallery} file={file} text={text} view={view} onOpen={gallery.closeSheet} />}</div>;
}

export const Sheets: Story = { render: () => <Sheet answer={sheets(file.functions.length)} /> };
export const One: Story = { render: () => <Sheet answer={sheets(1)} /> };
export const Wide: Story = { render: () => <Sheet answer={wide} /> };
export const Failed: Story = { render: () => <Sheet answer={{ front: [], sheets: 0, failure: "Unresolved reference 'LocalWindowSizeClass'" }} /> };
export const Loading: Story = { render: () => <Sheet /> };
