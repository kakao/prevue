import { boxOf, originOf, previewsOf, treeOf, type PreviewIndex, type TreeHit } from '../src/workspace/card';
import type { CardModifier, CardOrigin, PointCardData, PointNode, PointSay } from '../src/workspace/view';

export type Node = {
  name: string; file: string; line: number; module?: string;
  b?: readonly [number, number, number, number]; size?: readonly [number, number];
  mods: CardModifier[]; kids: Node[]; previews?: string[];
};
export const SHOT = { width: 360, height: 780 };
export const PX = SHOT.width / 600;
const repo = '/Users/me/pearl';
const MENU = `${repo}/feature/menu/src/main/kotlin/com/example/pearl/feature/menu/PearlScreen.kt`;
const CARD = `${repo}/core/ui/src/main/kotlin/com/example/pearl/core/ui/DrinkCard.kt`;
const THEME = `${repo}/core/designsystem/src/main/kotlin/com/example/pearl/core/designsystem/PearlTheme.kt`;
export const REPO = repo;

type Spec = Omit<Node, 'kids' | 'mods'> & { mods?: CardModifier[]; kids?: Node[] };
const N = (spec: Spec): Node => ({ ...spec, mods: spec.mods ?? [], kids: spec.kids ?? [] });

const fill: CardModifier = { name: 'fillMaxWidth', sizes: ['width'] };
const fillSize: CardModifier = { name: 'fillMaxSize', sizes: ['width', 'height'] };
const wrap: CardModifier = { name: 'wrapContent', sizes: ['width', 'height'] };
const bg = (hex: string): CardModifier => ({ name: 'background', value: hex, color: `${hex}FF` });
const text = (s: string, file: string, line: number, b: Node['b']) => N({ name: 'Text', file, line, b, mods: [wrap, { name: 'text', value: `"${s}"` }] });

const drink = (x: number, y: number, name: string, price: string) => N({
  name: 'DrinkCard', file: MENU, line: 130, module: ':core:ui', b: [x, y, x + 250, y + 290], previews: ['DrinkCardPreview'],
  mods: [fill, { name: 'aspectRatio', value: '0.86', sizes: ['height'] }, { name: 'clickable', value: `"${name}"` }, bg('#F6F6F5')],
  kids: [
    N({ name: 'Image', file: CARD, line: 80, b: [x, y, x + 250, y + 200], mods: [fill, { name: 'height', value: '120.dp', sizes: ['height'] }, { name: 'clip' }] }),
    N({ name: 'Column', file: CARD, line: 88, b: [x, y + 200, x + 250, y + 290], mods: [{ name: 'padding', value: '12, 10, 12, 12' }, fill], kids: [
      text(name, CARD, 114, [x + 20, y + 215, x + 20 + name.length * 13, y + 242]),
      text(price, CARD, 118, [x + 20, y + 250, x + 72, y + 270]),
    ] }),
  ],
});
const chip = (label: string, x0: number, x1: number) => N({ name: 'FilterChip', file: MENU, line: 131, b: [x0, 393, x1, 453], mods: [{ name: 'height', value: '36.dp', sizes: ['height'] }, { name: 'clickable', value: `"${label}"` }], kids: [text(label, MENU, 136, [x0 + 20, 410, x1 - 20, 437])] });
const icon = (label: string, line: number, x: number) => N({ name: 'IconButton', file: MENU, line, b: [x, 33, x + 80, 113], mods: [{ name: 'size', value: '48.dp', sizes: ['width', 'height'] }, { name: 'clickable', value: `"${label}"` }] });

export const pearl = N({ name: 'PearlTheme', file: THEME, line: 20, module: ':core:designsystem', b: [0, 0, 600, 1300], mods: [fillSize], kids: [
  N({ name: 'PearlScreen', file: MENU, line: 41, module: ':feature:menu', b: [0, 0, 600, 1300], previews: ['PearlEmptyPreview', 'PearlLoadingPreview', 'PearlErrorPreview'], mods: [fillSize, bg('#FFFFFF')], kids: [
    N({ name: 'PearlHeader', file: MENU, line: 52, module: ':feature:menu', b: [0, 0, 600, 360], mods: [fill, { name: 'height', value: '216.dp', sizes: ['height'] }, bg('#0E6B4F')], kids: [
      icon('Search', 58, 40),
      text('Pearl', MENU, 61, [268, 60, 332, 90]),
      icon('Cart', 64, 480),
      N({ name: 'Column', file: MENU, line: 70, b: [40, 145, 370, 295], mods: [{ name: 'padding', value: '24, 0, 0, 0' }], kids: [text('Hi, Jamie', MENU, 72, [40, 148, 137, 175]), text("What's your sip today?", MENU, 74, [40, 185, 370, 292])] }),
    ] }),
    N({ name: 'FilterRow', file: MENU, line: 96, module: ':feature:menu', b: [0, 393, 600, 453], mods: [fill, { name: 'padding', value: '24, 0, 24, 0' }], kids: [chip('All', 40, 113), chip('Fruit tea', 131, 258), chip('Milk tea', 272, 399), chip('Matcha', 413, 535)] }),
    N({ name: 'LazyVerticalGrid', file: MENU, line: 104, b: [40, 480, 560, 1300], mods: [fillSize, { name: 'padding', value: '24, 0, 24, 0' }], kids: [
      drink(40, 480, 'Taro Milk Tea', '$5.50'), drink(311, 480, 'Thai Milk Tea', '$5.30'),
      drink(40, 791, 'Matcha Latte', '$5.50'), drink(311, 791, 'Strawberry Yogurt', '$5.80'),
    ] }),
  ] }),
] });

const NEWS = '/Users/me/nowinandroid/core/ui/src/main/kotlin/com/google/samples/apps/nowinandroid/core/ui/NewsResourceCard.kt';
const niaModule: Record<string, string> = { NiaTheme: ':core:designsystem', NiaBackground: ':core:designsystem', NiaGradientBackground: ':core:designsystem', NiaApp: ':app', NiaNavigationSuiteScaffold: ':core:designsystem', NiaNavHost: ':app', ForYouScreen: ':feature:foryou', newsFeed: ':core:ui', NewsResourceCardExpanded: ':core:ui', NewsResourceHeaderImage: ':core:ui' };
export const asyncImage = N({ name: 'AsyncImage', file: NEWS, line: 214, size: [331.4, 180],
  mods: [fill, { name: 'height', value: '180.dp', sizes: ['height'] }, { name: 'clip' }, bg('#6750A4'), { name: 'semantics' }, { name: 'graphicsLayer' }, { name: 'drawBehind' }, { name: 'paint' }],
  kids: [N({ name: 'Image', file: NEWS, line: 230, size: [331.4, 180], mods: [fillSize] })] });
export const nia = ['NiaTheme', 'NiaBackground', 'NiaGradientBackground', 'NiaApp', 'NiaNavigationSuiteScaffold', 'Scaffold', 'Column', 'NiaNavHost', 'NavHost', 'ForYouScreen', 'Box', 'LazyVerticalStaggeredGrid', 'newsFeed', 'NewsResourceCardExpanded', 'Card', 'Column', 'Row', 'NewsResourceHeaderImage', 'Box']
  .reduceRight<Node>((inner, name, i) => N({ name, file: NEWS, line: 40 + i * 7, module: niaModule[name], size: [412, 600 - i * 20], mods: [fill], kids: [inner], previews: i === 9 ? ['ForYouScreenPopulatedFeed'] : undefined }), asyncImage);

export type Picked = TreeHit & { node: Node };
export function flat(root: Node): Picked[] {
  const out: Picked[] = [];
  const walk = (n: Node, ups: number[]) => {
    const id = out.length, bounds = n.b ? [...n.b] : [0, 0, n.size![0], n.size![1]];
    out.push({ id, ups, name: n.name, fileName: n.file.slice(n.file.lastIndexOf('/') + 1), lineNumber: n.line, bounds, mods: n.mods, node: n });
    for (const k of n.kids) walk(k, ups.concat([id]));
  };
  walk(root, []);
  return out;
}
export const find = (list: Picked[], name: string, nth = 0) => list.filter(n => n.name === name)[nth];
export const rectOf = (n: Picked) => n.node.b ? { left: n.bounds[0] * PX, top: n.bounds[1] * PX, width: (n.bounds[2] - n.bounds[0]) * PX, height: (n.bounds[3] - n.bounds[1]) * PX } : null;
export function hit(list: Picked[], x: number, y: number): Picked | null {
  const inside = list.filter(n => n.node.b && x >= n.bounds[0] && x < n.bounds[2] && y >= n.bounds[1] && y < n.bounds[3]);
  return inside.sort((a, b) => (a.bounds[2] - a.bounds[0]) * (a.bounds[3] - a.bounds[1]) - (b.bounds[2] - b.bounds[0]) * (b.bounds[3] - b.bounds[1]) || b.ups.length - a.ups.length)[0] ?? null;
}

function indexFor(list: Picked[]): PreviewIndex {
  const modules = new Map(list.filter(n => n.node.module).map(n => [n.name!, n.node.module!]));
  const callers = new Map(list.filter(n => n.node.previews).map(n => [n.name!, n.node.previews!.map(fn => ({ file: `${repo}/app/src/main/kotlin/Previews.kt`, rel: 'app/src/main/kotlin/Previews.kt', fn }))]));
  return { modules, callers };
}

export function cardOf(list: Picked[], here: Picked, { copied = true, bare = false, msg, from }: { copied?: boolean; bare?: boolean; msg?: string; from?: PointNode['origin'] | 'unknown' } = {}): PointCardData {
  const index = bare ? null : indexFor(list), name = here.name;
  const say: PointSay = msg ? { msg } : { msg: null, ref: `@${here.node.file}#L${here.lineNumber}`, file: here.node.file, copied, again: copied ? undefined : () => {} };
  const said = from ?? (here.node.module ? 'project' : 'compose');
  const origin: CardOrigin = originOf({ name, origin: said === 'unknown' ? undefined : said }, index);
  return {
    node: { ...here, uchain: [...here.ups.map(id => list[id].name!), name!] }, say,
    box: boxOf(here, here.node.b ? PX : 1), tree: bare ? null : treeOf(list, here), modifiers: bare ? null : here.mods,
    previews: previewsOf(name, index, { file: null, fn: null }), origin,
  };
}
