import fs from 'node:fs';
import path from 'node:path';
import { layers } from './fsd.mjs';

export function migrationFindings(dir, files, findings) {
  const baseline = path.join(dir, 'lint/migration.json');
  if (!fs.existsSync(baseline)) return findings;
  const remaining = JSON.parse(fs.readFileSync(baseline, 'utf8'));
  const out = [];
  for (const file of files) {
    const name = path.relative(dir, file);
    const [folder, layer] = name.split(path.sep);
    if (folder === 'src' && !layers.has(layer) && !Object.hasOwn(remaining, name)) {
      out.push([file, 1, 'fsd/layer', '새 원본은 app, pages, widgets, features, entities, shared 중 한 곳에 둔다']);
    }
  }
  for (const finding of findings) {
    const [file, , rule, evidence] = finding;
    const allowed = remaining[path.relative(dir, file)];
    const index = allowed?.indexOf(rule + ' ' + evidence) ?? -1;
    if (index < 0) out.push(finding);
    else allowed.splice(index, 1);
  }
  for (const [file, unused] of Object.entries(remaining)) {
    if (unused.length || !fs.existsSync(path.join(dir, file))) {
      out.push([baseline, 1, 'fsd/unused-exception', [file, ...unused].join(' · ') + ' — 없어진 예외를 지운다']);
    }
  }
  return out;
}
