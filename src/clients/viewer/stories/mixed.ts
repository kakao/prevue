import type { Board, Card } from '../src/entities/session';
import { pearlBoard } from './pearl';

type Group = Board['groups'][number];
const G = (name: string) => pearlBoard.groups.find(g => g.name === name)!;
let next = 1000;
function shot(w: number, h: number, hue: number, text: string) {
  const r = Math.min(16, h / 4);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * 2}" height="${h * 2}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="hsl(${hue} 45% 96%)"/>
${h > 200 ? Array.from({ length: Math.floor((h - 80) / 72) }, (_, i) => `<rect x="16" y="${72 + i * 72}" width="${w - 32}" height="56" rx="12" fill="hsl(${hue} 60% ${82 - (i % 3) * 6}%)"/>`).join('') : ''}
${h > 200 ? `<rect width="${w}" height="56" fill="hsl(${hue} 55% 40%)"/>` : `<rect x="${Math.min(8, w / 8)}" y="${Math.min(8, h / 6)}" width="${w - Math.min(16, w / 4)}" height="${h - Math.min(16, h / 3)}" rx="${r}" fill="hsl(${hue} 65% 55%)"/>`}
<text x="${w / 2}" y="${h > 200 ? 34 : h / 2 + 5}" font-family="system-ui" font-size="${Math.min(15, h / 3)}" font-weight="600" fill="hsl(${hue} 30% 99%)" text-anchor="middle">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function synth(name: string, sizes: Array<[string, number, number]>, hue: number): Group {
  const base = G('PearlListPreview').cards[0];
  return {
    ...G('PearlListPreview'), name, failed: 0,
    cards: sizes.map(([label, w, h], i): Card => ({
      ...base, index: next++, previewId: name + '_' + i, label, isFocus: false, stale: false,
      title: `com.example.pearl.${name}\n${name}_${i}`, args: `widthDp=${w} · heightDp=${h}`,
      specs: [{ kind: 'size', text: `${w}×${h}` }], widthDp: w, heightDp: h, imageUrl: shot(w, h, hue + i * 12, label || name.replace(/Preview$/, '')),
    })),
  };
}

export const mixedBoard: Board = {
  ...pearlBoard,
  groups: [
    G('PearlListPreview'),
    synth('MenuScrollPreview', [['', 360, 2400]], 150),
    synth('OrderButtonPreview', [['Enabled', 160, 48], ['Pressed', 160, 48], ['Disabled', 160, 48], ['Loading', 160, 48]], 20),
    G('DrinkByKindPreview'),
    synth('PromoBannerPreview', [['', 360, 120]], 280),
    synth('TagChipPreview', [['Hot', 64, 28], ['New', 64, 28], ['Sold out', 96, 28]], 340),
    G('PearlLandscapePreview'),
    synth('ConfirmDialogPreview', [['라이트', 300, 220], ['다크', 300, 220]], 210),
    G('PearlListThemesPreview'),
    G('PearlTabletPreview'),
    synth('ReceiptScreenPreview', [['짧은 주문', 360, 780], ['긴 주문', 360, 1600]], 100),
  ],
};
