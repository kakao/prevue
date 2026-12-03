export const NAMED = new Set(`
aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue
chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey
darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki
lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen
lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime
limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive
olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver
skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
whitesmoke yellow yellowgreen
`.split(/\s+/).filter(Boolean));

const GLOBAL = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);
const ABSOLUTE = new Set(['px', 'em', 'rem', 'ex', 'ch', 'lh', 'rlh', 'pt', 'pc', 'cm', 'mm', 'in', 'q']);
export const COLOR_FUNCTIONS = ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color-mix', 'color'];
export const PRIMITIVE = /^--(?:gray|blue|red|yellow|green|size)-/;
export const ART = /^--(?:art|device|avatar)-|^--on-avatar$/;

const URL = /url\([^)]*\)/gi;
const NUM = /(?<![\w.#$-])(-?(?:\d+\.?\d*|\.\d+))([a-zA-Z%]*)/g;
export const HEX = /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
export const COLOR_FN = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/gi;
const WORD = /(?<![\w-])[A-Za-z]+(?![\w-])/g;
const EASE = /(?<![\w-])(?:ease|ease-in|ease-out|ease-in-out|step-start|step-end)(?![\w-])|(?<![\w-])(?:cubic-bezier|steps|linear)\(/gi;
const MATH = /(?<![\w-])(?:calc|min|max|clamp)\(/gi;
const RING = /^\s*(?:inset\s+)?0\s+0\s+0\s+(?:\d+\.?\d*|\.\d+)[a-z]*\s*(?:inset\s*)?$/;
const ZOOM_RING = /^\s*(?:inset\s+)?0\s+0\s+0\s+calc\(\s*(?:\d+\.?\d*|\.\d+)[a-z]+\s*\/\s*var\(--z(?:\s*,\s*1)?\s*\)(?:\s*\/\s*var\(--spin-s(?:\s*,\s*1)?\s*\))?\s*\)\s+var\(--[\w-]+\)\s*(?:inset\s*)?$/;
const SPACE = /^(?:(?:padding|margin)(?:-[a-z-]+)?|(?:row-|column-|grid-)?gap)$/;
const CORNER = /^border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius$/;
const MOTION = /^(?:transition|animation)(?:-(?:duration|delay|timing-function))?$/;
const TYPE = new Set(['font', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'font-family']);
const SHADOW = new Set(['box-shadow', 'text-shadow', 'filter', 'backdrop-filter']);
const STRING = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;

export function closed(s, k, open = '(', close = ')') {
  let depth = 1;
  for (; k < s.length; k++) {
    if (s[k] === open) depth++;
    else if (s[k] === close && --depth === 0) return k + 1;
  }
  return -1;
}

export function splitTop(s) {
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) {
      out.push([start, s.slice(start, i)]);
      start = i + 1;
    }
  }
  out.push([start, s.slice(start)]);
  return out;
}

export function maskStrings(value) {
  return value.replace(STRING, s => s[0] + s.slice(1, -1).replace(/[^\n]/g, ' ') + s.at(-1));
}

export function splitVars(value) {
  const rest = [], names = [];
  let i = 0;
  for (;;) {
    const j = value.indexOf('var(', i);
    if (j < 0) {
      rest.push(value.slice(i));
      return [rest.join(''), names];
    }
    rest.push(value.slice(i, j));
    let k = closed(value, j + 4);
    if (k < 0) k = value.length;
    const inner = value.slice(j + 4, k - 1);
    const second = splitTop(inner)[1];
    const comma = (second ? second[0] : inner.length + 1) - 1;
    names.push(inner.slice(0, comma).trim());
    const [fallback, more] = splitVars(inner.slice(comma + 1));
    rest.push(` ${fallback} `);
    names.push(...more);
    i = k;
  }
}

function numbers(rest) {
  return [...rest.matchAll(NUM)].map(m => [m[0], Number(m[1]), m[2].toLowerCase()]);
}

export function rawColors(rest) {
  rest = rest.replace(URL, ' ');
  return [
    ...[...rest.matchAll(HEX)].map(m => m[0]),
    ...[...rest.matchAll(COLOR_FN)].map(m => m[0] + '…)'),
    ...[...rest.matchAll(WORD)].map(m => m[0]).filter(w => NAMED.has(w.toLowerCase())),
  ];
}

export function rawTimes(rest) {
  return [
    ...numbers(rest).filter(([, v, unit]) => (unit === 'ms' || unit === 's') && v).map(([t]) => t),
    ...[...rest.matchAll(EASE)].map(m => m[0]),
  ];
}

function rawLengths(rest) {
  return numbers(rest).filter(([, v, unit]) => ABSOLUTE.has(unit) && v).map(([t]) => t);
}

function multipliers(value, rest) {
  if (value.includes('--motion-stagger')) return [];
  const found = [];
  let end = 0;
  for (const m of rest.matchAll(MATH)) {
    if (m.index < end) continue;
    const from = m.index + m[0].length;
    end = closed(rest, from);
    if (end < 0) end = rest.length;
    found.push(...numbers(rest.slice(from, end)).filter(([, v, unit]) => !unit && v !== 0 && v !== -1).map(([t]) => t));
  }
  return found;
}

export function category(prop) {
  if (SPACE.test(prop)) return 'space';
  if (CORNER.test(prop)) return 'corner';
  if (MOTION.test(prop)) return 'motion';
  if (TYPE.has(prop)) return 'type';
  if (SHADOW.has(prop)) return 'shadow';
  return null;
}

function rawIn(cat, prop, value, rest) {
  if (cat === 'space') return [...rawLengths(rest), ...multipliers(value, rest)];
  if (cat === 'motion') return [...rawTimes(rest), ...multipliers(value, rest)];
  if (cat === 'corner') return numbers(rest).filter(([, v]) => v).map(([t]) => t);
  if (cat === 'type') {
    const left = rest.split(/\s+/).filter(Boolean).join(' ');
    if (!left || GLOBAL.has(left) || left === '0' || (prop === 'letter-spacing' && left === 'normal')) return [];
    return [left];
  }
  if (cat === 'shadow') {
    if (prop === 'filter' || prop === 'backdrop-filter') {
      return [...rest.matchAll(/drop-shadow\([^)]*\)/g)].map(m => m[0]).filter(s => numbers(s).some(([, v]) => v));
    }
    const found = [];
    for (const [, layer] of splitTop(value)) {
      const [layerRest] = splitVars(layer);
      if (!numbers(layerRest).some(([, v]) => v)) continue;
      if (prop !== 'text-shadow' && (RING.test(layerRest) || ZOOM_RING.test(layer))) continue;
      found.push(layer.split(/\s+/).filter(Boolean).join(' '));
    }
    return found;
  }
  return [];
}

export function normalizeProp(prop) {
  return prop.startsWith('--') ? prop : prop.toLowerCase();
}

export function usage(decls) {
  const out = new Map();
  for (const { prop, value } of decls) {
    const cat = prop.startsWith('--') ? null : category(prop);
    if (!cat) continue;
    for (const name of splitVars(maskStrings(value))[1]) {
      if (!out.has(name)) out.set(name, new Set());
      out.get(name).add(cat);
    }
  }
  return out;
}

export function mergeUsage(...maps) {
  const out = new Map();
  for (const map of maps) {
    for (const [name, cats] of map) {
      if (!out.has(name)) out.set(name, new Set());
      for (const cat of cats) out.get(name).add(cat);
    }
  }
  return out;
}

export function declFindings({ prop, value, art = false }, { uses = new Map(), artTokens = true, colors = true } = {}) {
  const masked = maskStrings(value);
  const [rest, names] = splitVars(masked);
  const hits = [];
  if (colors) {
    hits.push(['viewer/raw-color', rawColors(rest)]);
    hits.push(['viewer/primitive', names.filter(n => PRIMITIVE.test(n))]);
  }
  if (!art) {
    if (artTokens) hits.push(['viewer/art-token', names.filter(n => ART.test(n))]);
    const custom = prop.startsWith('--');
    const cats = custom ? (uses.get(prop) ?? new Set()) : new Set([category(prop)].filter(Boolean));
    if (custom && !cats.has('motion')) hits.push(['viewer/raw-motion', rawTimes(rest)]);
    for (const cat of [...cats].sort()) hits.push(['viewer/raw-' + cat, rawIn(cat, prop, masked, rest)]);
  }
  return hits.filter(([, found]) => found.length).map(([rule, found]) => ({ rule, evidence: found.join(' ') }));
}
