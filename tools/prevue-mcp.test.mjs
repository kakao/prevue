import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { prevue, previewCards } from './prevue-mcp.mjs';

test('MCP가 프로젝트 상대 경로를 거절하면 개발 도구가 실패한다', async () => {
  await assert.rejects(prevue('status', { project: 'relative/path' }), /project must be an absolute path/);
});

test('서버가 없으면 MCP 응답의 종료 코드 3을 돌려준다', async t => {
  const project = await mkdtemp(join(tmpdir(), 'prevue client '));
  t.after(() => rm(project, { recursive: true, force: true }));
  await writeFile(join(project, 'gradlew'), '', { mode: 0o755 });
  process.env.PREVUE_HOME = join(project, '.prevue');
  delete process.env.PREVUE_PORT;
  const { code, json } = await prevue('status', { project });
  assert.equal(code, 3);
  assert.equal(json.server, false);
});

test('캡처용 카드 목록은 MCP 텍스트 한도를 넘어도 한 번에 끝까지 읽는다', async t => {
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, cards: [{ name: 'a'.repeat(65000) }, { name: 'last' }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  t.after(() => { delete process.env.PREVUE_PORT; });
  process.env.PREVUE_PORT = String(server.address().port);
  const { json, code } = await previewCards('board', { project: tmpdir() });
  assert.equal(code, 0);
  assert.equal(json.cards.at(-1).name, 'last');
  assert.equal(calls, 1);
});
