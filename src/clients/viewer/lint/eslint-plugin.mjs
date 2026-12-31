import path from 'node:path';
import tseslint from 'typescript-eslint';
import { COLOR_FN, HEX, NAMED, closed, declFindings, rawColors, splitVars, usage } from './css-values.mjs';

const SCRIPT = /(<script[^>]*>)([\s\S]*?)<\/script>/gi;
const TIME = /(?<![\w.$#-])(\d*\.?\d+(?:[eE][+-]?\d+)?)(ms|s)(?![\w.-])/g;
const WHOLE_TIME = /^(\d*\.?\d+(?:[eE][+-]?\d+)?)(ms|s)$/;
const MOTION_WORDS = /transition|animation|cubic-bezier|var\(--(?:duration|easing)|(?<![\w-])(?:ease(?:-in|-out|-in-out)?|linear)(?![\w-])/;
const STYLE_MOTION = /(?:\.style\.(?:transition|animation)\w*\s*=|(?<![\w$])(?:transition|animation)\w*\s*:)\s*$/;
const SVG_DATA = /(?<![\w-])(?:d|viewBox|points|transform)\s*=\s*"[^"]*"/g;
const CSS_COLOR_DECL = /(?<![\w-])(?:color|background(?:-color)?|border(?:-[a-z]+)*|outline(?:-color)?|fill|stroke|stop-color|box-shadow|text-shadow|caret-color|accent-color)\s*:\s*([^;"'{}<>]+)/g;
const NUMBER = /(?<![\w.$])((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![\w.])/g;
const WHOLE_NUMBER = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const EASE_FN = /(?<![\w-])(?:cubic-bezier|steps|linear)\(/g;
const COLOR_CONTEXT = /(?:\.style\.[\w$]+\s*=|setProperty\(\s*[^,()]*,|(?<![\w$])(?:color|background\w*|border\w*|outline\w*|fill|stroke|stopColor|floodColor|caretColor|accentColor|tone)\s*:)\s*$/;
const ATTR_COLOR = /(?<![\w-])(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*=\s*(["'])(.*?)\1/gi;
const SPACING = /^(padding|margin|gap|row-gap|column-gap|border.*radius)/;
const SCENE_DIR = 'src/app/scene';
const SCENE_ENTRY = 'src/app/runtime/resize-scene.ts';
const BOARD = 'src/widgets/preview-board/ui/PreviewCard.tsx';
const COMPONENT = /^src\/(?:.*\/ui\/|(?:pages|widgets|features|shared)\/.*\.[jt]sx$|app\/(?:ViewerRoot|GalleryDetail|preparation\/scene)\.tsx$)/;

export function scriptsOnly(html) {
  let out = '', last = 0;
  for (const m of html.matchAll(SCRIPT)) {
    const start = m.index + m[1].length;
    out += html.slice(last, start).replace(/[^\n]/g, ' ') + m[2];
    last = start + m[2].length;
  }
  return out + html.slice(last).replace(/[^\n]/g, ' ');
}

function scriptsBlanked(html) {
  return html.replace(SCRIPT, m => m.replace(/[^\n]/g, ' '));
}

const htmlParser = {
  meta: { name: 'viewer-html' },
  parseForESLint(code, options) {
    return tseslint.parser.parseForESLint(scriptsOnly(code), { ...options, jsx: false });
  },
};

function isColor(s) {
  if (new RegExp(`^${HEX.source}$`).test(s) || NAMED.has(s.toLowerCase())) return true;
  const fn = new RegExp(`^${COLOR_FN.source}`, 'i').exec(s);
  return Boolean(fn) && closed(s, s.indexOf('(') + 1) === s.length;
}

function stringValue(node) {
  if (!node) return undefined;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return undefined;
}

function unwrap(node) {
  while (node && ['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'].includes(node.type)) node = node.expression;
  return node;
}

function findVariable(scope, name) {
  for (; scope; scope = scope.upper) {
    const variable = scope.set.get(name);
    if (variable) return variable;
  }
  return null;
}

function walk(node, keys, visit, parent = null) {
  visit(node, parent);
  for (const key of keys[node.type] ?? []) {
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) if (item && typeof item.type === 'string') walk(item, keys, visit, node);
    } else if (child && typeof child.type === 'string') {
      walk(child, keys, visit, node);
    }
  }
}

function analyse(context) {
  const source = context.sourceCode;
  const text = source.text;
  const html = context.filename.endsWith('.html');
  const relative = path.relative(context.cwd, context.filename).split(path.sep).join('/');
  const findings = [];
  const add = (index, rule, evidence) => findings.push({ index, rule, evidence });

  const chars = (html ? scriptsOnly(text) : text).split('');
  const blank = (from, to) => {
    for (let k = from; k < to; k++) if (chars[k] !== '\n') chars[k] = ' ';
  };
  for (const token of source.ast.tokens) {
    const [from, to] = token.range;
    if (token.type === 'String') blank(from + 1, to - 1);
    else if (token.type === 'Template') blank(from + 1, to - (text.slice(from, to).endsWith('${') ? 2 : 1));
    else if (token.type === 'RegularExpression') blank(from + 1, from + token.value.lastIndexOf('/'));
  }
  for (const comment of source.getAllComments()) blank(...comment.range);
  const code = chars.join('');

  const scopeOf = node => source.getScope(node);
  const parents = new Map();
  const strings = [], calls = [], styles = [], imports = [], images = [];
  walk(source.ast, source.visitorKeys, (node, parent) => {
    parents.set(node, parent);
    if (node.type === 'Literal' && typeof node.value === 'string') {
      strings.push({ start: node.range[0], chunks: [[node.range[0] + 1, node.raw.slice(1, -1)]], interp: false });
    } else if (node.type === 'TemplateLiteral') {
      strings.push({
        start: node.range[0],
        interp: node.expressions.length > 0,
        chunks: node.quasis.map(q => {
          const raw = q.value.raw;
          const at = text.startsWith(raw, q.range[0]) && !'`}'.includes(text[q.range[0]]) ? q.range[0] : q.range[0] + 1;
          return [at, raw];
        }),
      });
    } else if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed && node.callee.property.name === 'animate') {
      calls.push(node);
    } else if (node.type === 'JSXAttribute' && node.name.name === 'style' && node.value?.type === 'JSXExpressionContainer' && node.value.expression.type !== 'JSXEmptyExpression') {
      styles.push(node.value.expression);
    } else if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type) && node.source) {
      imports.push(node.source);
    } else if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier' && node.name.name === 'img') {
      images.push(node);
    }
  });

  function binding(node, seen) {
    node = unwrap(node);
    if (node?.type !== 'Identifier') return node;
    const variable = findVariable(scopeOf(node), node.name);
    const def = variable?.defs[0]?.node;
    if (!def || def.type !== 'VariableDeclarator' || !def.init || seen.has(def)) return node;
    seen.add(def);
    return binding(def.init, seen);
  }

  function objectProperties(node, seen = new Set()) {
    node = binding(node, seen);
    if (!node) return [];
    if (node.type === 'ConditionalExpression') return [...objectProperties(node.consequent, new Set(seen)), ...objectProperties(node.alternate, new Set(seen))];
    if (node.type === 'LogicalExpression' || node.type === 'BinaryExpression') return [...objectProperties(node.left, new Set(seen)), ...objectProperties(node.right, new Set(seen))];
    if (node.type !== 'ObjectExpression') return [];
    return node.properties.flatMap(property => {
      if (property.type === 'SpreadElement') return objectProperties(property.argument, new Set(seen));
      if (property.type !== 'Property' || property.kind !== 'init' || property.method) return [];
      let name;
      if (property.computed) name = stringValue(binding(property.key, new Set(seen)));
      else if (property.key.type === 'Identifier') name = property.key.name;
      else name = stringValue(property.key);
      if (name === undefined) return [];
      return [{ name, value: property.value }];
    });
  }

  function literalText(node) {
    if (node?.type === 'JSXExpressionContainer') node = node.expression;
    if (!node) return undefined;
    return stringValue(binding(node, new Set()));
  }

  for (const s of strings) {
    const whole = s.chunks.map(([, t]) => t).join('');
    const trimmed = whole.trim();
    const before = code.slice(Math.max(0, s.start - 80), s.start);
    if (!s.interp && isColor(trimmed) && (new RegExp(`^${COLOR_FN.source}`, 'i').test(trimmed) || COLOR_CONTEXT.test(before))) add(s.start, 'viewer/raw-color', trimmed);
    for (const [at, chunk] of s.chunks) {
      for (const m of chunk.matchAll(ATTR_COLOR)) if (rawColors(m[2]).length) add(at + m.index, 'viewer/raw-color', m[0]);
      for (const m of chunk.matchAll(CSS_COLOR_DECL)) {
        const found = rawColors(splitVars(m[1])[0]);
        if (found.length) add(at + m.index, 'viewer/raw-color', found.join(' '));
      }
      for (const m of chunk.matchAll(COLOR_FN)) {
        const end = closed(chunk, m.index + m[0].length);
        if (end > 0 && !isColor(trimmed)) add(at + m.index, 'viewer/raw-color', chunk.slice(m.index, end));
      }
      for (const m of chunk.matchAll(EASE_FN)) add(at + m.index, 'viewer/raw-motion', m[0] + '…)');
    }
    const prose = whole.replace(SVG_DATA, ' ');
    const times = [...prose.matchAll(TIME)].filter(m => Number(m[1])).map(m => m[0]);
    const wholeTime = !s.interp && WHOLE_TIME.test(trimmed);
    if (times.length && (wholeTime || MOTION_WORDS.test(prose) || STYLE_MOTION.test(before))) add(s.start, 'viewer/raw-motion', times.join(' '));
  }

  for (const call of calls) {
    const args = call.arguments;
    const second = args[1];
    if (args.length === 2 && second.type === 'Literal' && WHOLE_NUMBER.test(second.raw) && Number(second.value)) {
      add(second.range[0], 'viewer/raw-motion', `animate(…, ${second.raw})`);
    }
    const last = args.at(-1);
    if (last?.type !== 'ObjectExpression') continue;
    for (const property of last.properties) {
      if (property.type !== 'Property' || property.shorthand || property.computed || property.key.type !== 'Identifier') continue;
      const key = property.key.name;
      const value = property.value;
      const masked = code.slice(...value.range);
      if (['duration', 'delay', 'endDelay'].includes(key) && [...masked.matchAll(NUMBER)].some(m => Number(m[1]) >= 10)) {
        add(value.range[0], 'viewer/raw-motion', `${key}: ${source.getText(value).split(/\s+/).join(' ')}`);
      }
      const lead = key === 'easing' && strings.find(s => s.start === value.range[0]);
      if (lead && lead.chunks.map(([, t]) => t).join('').trim() !== 'linear') {
        add(value.range[0], 'viewer/raw-motion', `easing: ${text.slice(value.range[0], value.range[0] + 40).split(',')[0].trim()}`);
      }
    }
  }

  for (const expression of styles) {
    const items = objectProperties(expression).flatMap(({ name, value: initializer }) => {
      const value = binding(initializer, new Set());
      let css = stringValue(value);
      const numeric = value?.type === 'Literal' && typeof value.value === 'number';
      const signed = value?.type === 'UnaryExpression' && ['-', '+'].includes(value.operator) && value.argument.type === 'Literal' && typeof value.argument.value === 'number';
      if (css === undefined && !numeric && !signed) return [];
      if (css === undefined) css = source.getText(value);
      const prop = name.startsWith('--') ? name : name.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
      if ((numeric || signed) && Number(css) && SPACING.test(prop)) css += 'px';
      return [{ index: value.range[0], prop, value: css }];
    });
    const uses = usage(items);
    for (const item of items) for (const f of declFindings(item, { uses })) add(item.index, f.rule, f.evidence);
  }

  if (/\.tsx?$/.test(relative)) {
    const component = COMPONENT.test(relative);
    for (const specifier of imports) {
      const spec = literalText(specifier);
      if (spec === undefined) continue;
      if (component && /(?:^|\/)preparation\.css(?:[?#].*)?$/.test(spec)) add(specifier.range[0], 'viewer/preparation-css-import', spec);
      if (component && /(?:^|\/)runtime\/strings(?:\.[cm]?[jt]s)?$/.test(spec)) add(specifier.range[0], 'viewer/strings-import', spec);
      if (spec.startsWith('.') && !relative.startsWith(SCENE_DIR + '/') && relative !== SCENE_ENTRY) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(relative), spec));
        if (target === SCENE_DIR || target.startsWith(SCENE_DIR + '/')) add(specifier.range[0], 'viewer/scene-import', spec);
      }
    }
  }

  const board = relative === BOARD;
  for (const element of images) {
    const attributes = element.attributes.flatMap(attribute => attribute.type === 'JSXAttribute'
      ? [{ name: attribute.name.name, value: attribute.value, attribute }]
      : objectProperties(attribute.argument).map(property => ({ ...property, attribute })));
    const id = attributes.some(a => a.name === 'id' && literalText(a.value) === 'shot');
    const src = attributes.find(a => a.name === 'src');
    if (src && (id || board)) add(src.attribute.range[0], 'viewer/image-src', id ? '#shot' : '보드 카드 img');
  }

  if (html) {
    for (const m of scriptsBlanked(text).matchAll(ATTR_COLOR)) if (rawColors(m[2]).length) add(m.index, 'viewer/raw-color', m[0]);
  }

  const seen = new Set();
  return findings.filter(f => {
    const key = `${source.getLocFromIndex(f.index).line}\n${f.rule}\n${f.evidence}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const analyses = new WeakMap();

function rule(name) {
  const ruleName = 'viewer/' + name;
  return {
    meta: { type: 'problem', schema: [], messages: { found: '{{evidence}}' } },
    create(context) {
      return {
        'Program:exit'() {
          const ast = context.sourceCode.ast;
          if (!analyses.has(ast)) analyses.set(ast, analyse(context));
          for (const f of analyses.get(ast)) {
            if (f.rule === ruleName) context.report({ loc: context.sourceCode.getLocFromIndex(f.index), messageId: 'found', data: { evidence: f.evidence } });
          }
        },
      };
    },
  };
}

export function directiveProblems(text, filename) {
  const html = filename.endsWith('.html');
  const { ast } = tseslint.parser.parseForESLint(html ? scriptsOnly(text) : text, { filePath: html ? filename + '.js' : filename, comment: true, range: true, loc: true });
  return ast.comments.flatMap(comment => {
    const body = comment.value.trim();
    const directive = /^eslint-(?:disable|enable)(?:-next-line|-line)?(?:\s|$)/.exec(body);
    if (/^eslint(?:-env)?\s/.test(body) || /^(?:global|globals|exported)\s/.test(body)) {
      return [{ line: comment.loc.start.line, rule: 'viewer/inline-config', evidence: body }];
    }
    if (!directive || directive[0].startsWith('eslint-enable')) return [];
    const [rules, reason] = body.slice(directive[0].length).split(/\s--\s*/);
    if (!rules.trim() || !reason?.trim()) return [{ line: comment.loc.start.line, rule: 'viewer/disable-reason', evidence: body }];
    return [];
  });
}

export const RULES = ['raw-color', 'raw-type', 'raw-corner', 'raw-shadow', 'raw-motion', 'raw-space', 'primitive', 'art-token',
  'scene-import', 'preparation-css-import', 'strings-import', 'image-src'];

export default {
  meta: { name: 'viewer' },
  rules: Object.fromEntries(RULES.map(name => [name, rule(name)])),
  htmlParser,
};
