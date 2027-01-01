import { readFileSync, writeFileSync } from 'node:fs';
import { request } from './fixture_http.mts';

const [port, list, output] = process.argv.slice(2);
const files = readFileSync(list, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);
const post = (path: string, body: object) => request(port, path, body, 180);
const rows = [];
for (const file of files) {
  const { previews = [] } = await post('/previews', { file });
  if (!previews.length) {
    rows.push({ file, previewId: null, ok: false, failure: 'NO_PREVIEW_FOUND', ms: 0 });
    continue;
  }
  const opened = await post('/show', { target: file, by: 'survey' });
  for (const { index, previewId, params = null } of previews) {
    const start = performance.now();
    const result = opened.tab ? await post('/card', { index, force: true, by: 'survey' }) : opened;
    const ms = Math.floor(performance.now() - start);
    const ok = result.rendered === true;
    const failure = result.failure || result.error || null;
    rows.push({
      file,
      previewId,
      params,
      ok,
      failure,
      message: (result.message || '').slice(0, 400),
      ms,
      renderMs: result.renderMs ?? null,
      size: [result.width, result.height],
    });
    console.log(
      ok ? 'OK ' : 'ERR',
      String(ms).padStart(5) + 'ms',
      file.split('/src/').at(-1) + '#' + index,
      previewId,
      failure || ''
    );
  }
}
const successes = rows.filter((row) => row.ok).length;
const failures = new Map<string, number>();
for (const { ok, failure } of rows) if (!ok) failures.set(failure, (failures.get(failure) || 0) + 1);
const counts = [...failures].map(([key, count]) => `'${key}': ${count}`).join(', ');
console.log(
  `\n프리뷰 ${rows.length}개 / 파일 ${files.length}개 — 성공 ${successes} (${Math.floor(
    (successes * 100) / Math.max(1, rows.length)
  )}%), 실패 {${counts}}`
);
if (output) {
  writeFileSync(output, JSON.stringify(rows, null, 1));
  console.log('→', output);
}
