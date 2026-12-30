import path from 'node:path';
import { createHash } from 'node:crypto';
import { findVariable, getPropertyName, getStaticValue, ReferenceTracker } from '@eslint-community/eslint-utils';

const effects = new Set(['useEffect', 'useLayoutEffect']);
const network = new Set(['fetch', 'EventSource', 'WebSocket', 'XMLHttpRequest', 'WebTransport', 'sendBeacon']);
const browser = ['window', 'self', 'globalThis', 'navigator'];
export const uiGlobals = Object.fromEntries([...browser, ...network].map(name => [name, 'readonly']));
const transportGlobals = Object.fromEntries([...network].map(name => [name, { [ReferenceTracker.READ]: name }]));
transportGlobals.navigator = { sendBeacon: transportGlobals.sendBeacon };
const dom = /^(?:window|document|self|navigator|location|history|localStorage|sessionStorage|matchMedia|getComputedStyle|requestAnimationFrame|cancelAnimationFrame|addEventListener|removeEventListener|dispatchEvent|Node|NodeList|Element|EventTarget|(?:Custom|Mouse|Pointer|Keyboard|Touch|Focus|Input|Wheel|Drag|UI)?Event|Document|Window|Image|DOM\w+|(?:HTML|SVG)\w*Element|(?:Resize|Intersection|Mutation)Observer|React|JSX)$/;
const react = /^react(?:-dom)?(?:\/|$)/;
const transport = /(?:^|\/)(?:api(?:\/|\.[cm]?[jt]s|$)|runtime\/(?:api|access)(?:\.[cm]?[jt]s)?$)/;

function value(context, node) {
  return getStaticValue(node, context.sourceCode.getScope(node))?.value;
}

function use(context, node, name) {
  const call = node.parent.type === 'CallExpression' && node.parent.callee === node ? node.parent : node;
  const owner = context.sourceCode.getAncestors(node).reverse().find(n => n.type === 'FunctionDeclaration' || n.type === 'VariableDeclarator');
  const text = context.sourceCode.getText(call).replaceAll('\r\n', '\n');
  const id = createHash('sha256').update(text).digest('hex').slice(0, 12);
  context.report({ node, message: [name, owner?.id?.name, id].filter(Boolean).join(' ') });
}

function references(context, specifier) {
  return context.sourceCode.getDeclaredVariables(specifier).flatMap(v => v.references.map(r => r.identifier));
}

function pointsTo(context, node, name, seen = new Set()) {
  if (!node || seen.has(node)) return false;
  seen.add(node);
  if (['TSAsExpression', 'TSNonNullExpression', 'ChainExpression'].includes(node.type)) return pointsTo(context, node.expression, name, seen);
  if (name === 'React') {
    if (node.type === 'AwaitExpression') return pointsTo(context, node.argument, name, seen);
    if (node.type === 'ImportExpression') return value(context, node.source) === 'react';
    if (node.type === 'CallExpression' && node.callee.name === 'require') return node.arguments[0]?.value === 'react';
    if (node.type === 'MemberExpression') {
      const member = getPropertyName(node, context.sourceCode.getScope(node));
      if (member === 'default') return pointsTo(context, node.object, name, seen);
      return member === 'React' && ['window', 'globalThis'].includes(node.object.name);
    }
  }
  if (node.type !== 'Identifier') return false;
  const definition = findVariable(context.sourceCode.getScope(node), node)?.defs[0];
  if (!definition) return node.name === name;
  if (definition.type === 'ImportBinding') return name === 'React' && definition.parent.source.value === 'react';
  return definition.type === 'Variable' && pointsTo(context, definition.node.init, name, seen);
}

function forbiddenEffect(context) {
  function check(node, name) {
    if (effects.has(name)) use(context, node, name);
  }
  return {
    ImportSpecifier(node) {
      if (node.parent.source.value !== 'react') return;
      const name = node.imported.name ?? node.imported.value;
      if (effects.has(name)) for (const ref of references(context, node)) use(context, ref, name);
    },
    ExportSpecifier(node) {
      if (node.parent.source?.value === 'react') check(node, node.local.name ?? node.local.value);
    },
    ExportAllDeclaration(node) {
      if (node.source.value === 'react') use(context, node, 'react');
    },
    MemberExpression(node) {
      const name = getPropertyName(node, context.sourceCode.getScope(node));
      if (effects.has(name) && pointsTo(context, node.object, 'React')) use(context, node, name);
    },
    Property(node) {
      if (node.parent.type !== 'ObjectPattern') return;
      const source = node.parent.parent;
      if (pointsTo(context, source.init ?? source.right, 'React')) check(node, getPropertyName(node, context.sourceCode.getScope(node)));
    },
    CallExpression(node) {
      if (node.callee.object?.name === 'Reflect' && node.callee.property.name === 'get' && node.arguments.length >= 2 &&
          pointsTo(context, node.arguments[0], 'React')) check(node, value(context, node.arguments[1]));
    },
    'Program:exit'() {
      for (const { identifier } of context.sourceCode.scopeManager.globalScope.through) check(identifier, identifier.name);
    },
  };
}

function uiNetwork(context) {
  return {
    ImportDeclaration(node) {
      if (!transport.test(node.source.value) || node.importKind === 'type') return;
      for (const spec of node.specifiers) {
        if (spec.importKind === 'type' || (spec.imported?.name === 'access' && /\/runtime\/access$/.test(node.source.value))) continue;
        for (const ref of references(context, spec)) use(context, ref, spec.imported?.name ?? node.source.value);
      }
    },
    ImportExpression(node) {
      const name = value(context, node.source);
      if (transport.test(name)) use(context, node, name);
    },
  };
}

function translation(node) {
  const call = node.parent;
  if (call.type !== 'CallExpression' || call.callee !== node || call.arguments.length !== 1) return false;
  const url = call.arguments[0];
  if (url.type !== 'NewExpression' || url.callee.name !== 'URL' || url.arguments.length !== 2) return false;
  const [file, base] = url.arguments;
  return base?.name === 'here' && file?.type === 'TemplateLiteral' && file.expressions.length === 1 &&
    file.expressions[0].name === 'language' && file.quasis[0].value.cooked === '../strings/' && file.quasis[1].value.cooked === '.json';
}

function directNetwork(context) {
  const file = path.relative(context.cwd, context.filename).split(path.sep).join('/');
  const api = file === 'src/runtime/api.ts';
  const pictures = file === 'src/runtime/pictures.ts';

  function checkAccess(node, specifiers) {
    const source = value(context, node);
    if (typeof source !== 'string') return;
    const specifier = source.split(/[?#]/)[0];
    const target = specifier.startsWith('/') ? specifier.slice(1) : path.posix.join(path.posix.dirname(file), specifier);
    if (!/^src\/runtime\/access(?:\.[cm]?[jt]s)?$/.test(target)) return;
    if (!specifiers) return use(context, node, source);
    for (const spec of specifiers) {
      if (spec.importKind === 'type' || spec.exportKind === 'type') continue;
      const name = spec.imported?.name ?? (spec.type === 'ExportSpecifier' ? spec.local.name : null);
      if (name === 'access' || name === 'query') continue;
      const allowed = (name === 'preparationStatus' && file.startsWith('src/preparation/')) ||
        (name === 'request' && (api || pictures));
      if (allowed && spec.type === 'ImportSpecifier') {
        for (const ref of references(context, spec)) {
          if (ref.parent.type !== 'CallExpression' || ref.parent.callee !== ref) use(context, ref, name);
        }
        continue;
      }
      use(context, spec, name ?? source);
    }
  }

  return {
    ImportDeclaration(node) { if (node.importKind !== 'type') checkAccess(node.source, node.specifiers); },
    ExportNamedDeclaration(node) { if (node.source && node.exportKind !== 'type') checkAccess(node.source, node.specifiers); },
    ExportAllDeclaration(node) { if (node.exportKind !== 'type') checkAccess(node.source); },
    ImportExpression(node) { checkAccess(node.source); },
    CallExpression(node) { if (node.callee.name === 'require' && node.arguments.length) checkAccess(node.arguments[0]); },
    'Program:exit'() {
      const tracker = new ReferenceTracker(context.sourceCode.scopeManager.globalScope, { globalObjectNames: browser });
      for (const { node, info } of tracker.iterateGlobalReferences(transportGlobals)) {
        if (info === 'fetch' && file === 'src/runtime/access.ts') continue;
        if (info === 'EventSource' && api) continue;
        if (info === 'fetch' && file === 'src/runtime/strings.ts' && translation(node)) continue;
        use(context, node, info);
      }
    },
  };
}

function pureLogic(context) {
  function dependency(node) {
    const name = value(context, node);
    if (react.test(name) || /(?:^|\/)ui(?:\/|$)/.test(name)) context.report({ node, message: name });
  }
  function global(node, name) {
    if (dom.test(name) || network.has(name)) context.report({ node, message: name });
  }
  return {
    ImportDeclaration(node) { dependency(node.source); },
    ExportNamedDeclaration(node) { if (node.source) dependency(node.source); },
    ExportAllDeclaration(node) { dependency(node.source); },
    ImportExpression(node) { dependency(node.source); },
    TSImportType(node) { dependency(node.source); },
    CallExpression(node) {
      if (node.callee.name === 'require' && node.arguments.length) dependency(node.arguments[0]);
    },
    'JSXOpeningElement, JSXOpeningFragment'(node) { context.report({ node, message: 'JSX' }); },
    MemberExpression(node) {
      if (pointsTo(context, node.object, 'globalThis')) global(node, getPropertyName(node, context.sourceCode.getScope(node)));
    },
    Property(node) {
      if (node.parent.type === 'ObjectPattern' && pointsTo(context, node.parent.parent.init ?? node.parent.parent.right, 'globalThis')) {
        global(node, getPropertyName(node, context.sourceCode.getScope(node)));
      }
    },
    'Program:exit'() {
      const scope = context.sourceCode.scopeManager.globalScope;
      for (const { identifier } of scope.through) global(identifier, identifier.name);
      for (const name of Object.keys(uiGlobals)) {
        const binding = scope.set.get(name);
        if (binding && !binding.defs.length) for (const { identifier } of binding.references) global(identifier, name);
      }
    },
  };
}

const problem = create => ({ meta: { type: 'problem', schema: [] }, create });
export const architecture = {
  rules: {
    'no-effect': problem(forbiddenEffect),
    'ui-network': problem(uiNetwork),
    'direct-network': problem(directNetwork),
    'pure-logic': problem(pureLogic),
  },
};
