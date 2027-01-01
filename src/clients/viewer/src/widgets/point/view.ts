import { createStore } from '../../shared/lib/store';

export type PointNode = { name?: string | null; fileName: string; lineNumber: number; bounds: number[]; chain?: string[]; uchain?: string[]; origin?: 'compose' | 'project' | 'library' };
export type PointSay = { msg: string | null; ref?: string; copied?: boolean; file?: string; again?: () => void };

export type CardRow = { id: string; name: string };
export type CardTree = { ups: CardRow[]; here: CardRow; before: CardRow[]; after: CardRow[]; downs: CardRow[] };
export type CardModifier = { name: string; value?: string; color?: string; sizes?: Array<'width' | 'height'> };
export type CardBox = { width: number; height: number; unit: 'dp' | 'px'; padded: boolean };
export type CardPreview = { file: string; rel: string; fn: string };
export type CardOrigin = { module: string } | 'compose' | 'library' | null;
export type PointCardData = {
  node: PointNode & { id: number }; say: PointSay; box: CardBox; tree: CardTree | null; modifiers: CardModifier[] | null;
  previews: CardPreview[]; origin: CardOrigin;
};
export type PointAnchor = { id: number; rect(): DOMRect | null };
export type PointView = { host: HTMLElement; anchor: PointAnchor; card: PointCardData };
export const pointView = createStore<{ shown: PointView | null }>({ shown: null });
