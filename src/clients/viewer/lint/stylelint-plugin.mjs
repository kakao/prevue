import fs from 'node:fs';
import postcss from 'postcss';
import stylelint from 'stylelint';
import { ART, declFindings, mergeUsage, normalizeProp, splitVars, maskStrings, usage } from './css-values.mjs';

const GROUP = new Set(['media', 'supports', 'container', 'layer', 'scope']);
const VALUE_RULES = ['raw-type', 'raw-corner', 'raw-shadow', 'raw-motion', 'raw-space', 'art-token'];

const fileUsage = new Map();

function usageOf(paths) {
  const key = paths.join('\n');
  if (!fileUsage.has(key)) {
    const decls = [];
    for (const path of paths) postcss.parse(fs.readFileSync(path, 'utf8'), { from: path }).walkDecls(d => decls.push(declOf(d)));
    fileUsage.set(key, usage(decls));
  }
  return fileUsage.get(key);
}

function declOf(node) {
  return { prop: normalizeProp(node.prop), value: node.value };
}

function checked(node) {
  return !(node.parent?.type === 'atrule' && GROUP.has(node.parent.name.toLowerCase()));
}

const analyses = new WeakMap();

function analyse(root, localsFrom) {
  if (analyses.has(root)) return analyses.get(root);
  const marks = [], art = [];
  let opened = null;
  root.walkComments(comment => {
    const body = comment.text.trim();
    if (body.startsWith('그림 시작')) {
      if (opened) marks.push({ node: comment, evidence: '그림 시작이 겹친다 — 앞 블록을 /* 그림 끝 */ 으로 닫는다' });
      else opened = comment;
    } else if (body === '그림 끝') {
      if (!opened) marks.push({ node: comment, evidence: '짝 없는 /* 그림 끝 */' });
      else {
        art.push([opened, opened.source.end.offset, comment.source.start.offset]);
        opened = null;
      }
    }
  });
  if (opened) marks.push({ node: opened, evidence: '닫지 않은 /* 그림 시작 */' });
  const decls = [];
  root.walkDecls(node => {
    if (!checked(node)) return;
    const at = node.source.start.offset;
    decls.push({ node, ...declOf(node), art: art.some(([, a, b]) => a <= at && at < b) });
  });
  for (const [start, a, b] of art) {
    const tokens = decls.some(d => {
      const at = d.node.source.start.offset;
      return a <= at && at < b && splitVars(maskStrings(d.value))[1].some(n => ART.test(n));
    });
    if (!tokens) marks.push({ node: start, evidence: '그림 블록에 그림 토큰(--art-* · --device-* · --avatar-*)이 없다 — 크롬이면 블록 밖으로 뺀다' });
  }
  const uses = mergeUsage(usageOf(localsFrom), usage(decls));
  const inline = root.source?.inline === true;
  const findings = decls.flatMap(d => declFindings(d, { uses, artTokens: !inline, colors: false }).map(f => ({ ...f, node: d.node })));
  const result = { marks, findings };
  analyses.set(root, result);
  return result;
}

function rule(name, pick) {
  const ruleName = 'viewer/' + name;
  const messages = stylelint.utils.ruleMessages(ruleName, { found: evidence => evidence });
  const ruleFunction = (primary, secondary = {}) => (root, result) => {
    if (!primary) return;
    for (const { node, evidence } of pick(analyse(root, secondary.localsFrom ?? []), ruleName)) {
      stylelint.utils.report({ ruleName, result, node, message: messages.found(evidence) });
    }
  };
  ruleFunction.ruleName = ruleName;
  ruleFunction.messages = messages;
  return stylelint.createPlugin(ruleName, ruleFunction);
}

export default [
  ...VALUE_RULES.map(name => rule(name, (analysis, ruleName) => analysis.findings.filter(f => f.rule === ruleName))),
  rule('art-marker', analysis => analysis.marks),
];
