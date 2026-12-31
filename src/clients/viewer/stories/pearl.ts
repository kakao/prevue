import board from './pearl/board.json';
import files from './pearl/preview-files.json';
import type { PreviewFile } from '../src/widgets/gallery';
import type { Board } from '../src/entities/session';

const images = import.meta.glob<string>('./pearl/*.jpg', { eager: true, query: '?url', import: 'default' });
export const pearlBoard = {
  ...board,
  groups: board.groups.map(g => ({ ...g, cards: g.cards.map(c => ({ ...c, imageUrl: images[`./pearl/${c.index}.jpg`] ?? null })) })),
} satisfies Board;

export const pearlFiles = files.files satisfies PreviewFile[];
export const pearlRecent = [board.file, ...files.files.slice(-2).map(f => f.path)];
