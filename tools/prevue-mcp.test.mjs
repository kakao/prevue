import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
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
  const home = await mkdtemp(join(tmpdir(), 'prevue cards '));
  t.after(() => rm(home, { recursive: true, force: true }));
  const key = randomBytes(32);
  const sign = text => createHmac('sha256', key).update(text).digest('hex');
  const challenge = randomBytes(32).toString('hex');
  let calls = 0;
  const server = createServer((req, res) => {
    if (req.url === '/server') {
      const nonce = req.headers['x-prevue-challenge'];
      res.end(challenge + ':' + sign(`hello\n${port}\n${nonce}\n${challenge}`));
      return;
    }
    calls++;
    const body = JSON.stringify({ ok: true, exitCode: 0, rendered: true, fresh: true, cards: [{ name: 'a'.repeat(65000) }, { name: 'last' }] });
    res.writeHead(200, { 'Content-Type': 'application/json', 'X-Prevue-Reply': sign(`response\n${challenge}\n200\n${body}`) });
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const port = String(server.address().port);
  const auth = join(home, 'servers', 'auth');
  const session = port + '-' + randomBytes(16).toString('hex');
  await mkdir(join(auth, session), { recursive: true, mode: 0o700 });
  await writeFile(join(auth, session, 'agent'), key.toString('hex'), { mode: 0o600 });
  await writeFile(join(auth, port), session, { mode: 0o600 });
  t.after(() => { delete process.env.PREVUE_PORT; delete process.env.PREVUE_HOME; });
  process.env.PREVUE_HOME = home;
  process.env.PREVUE_PORT = port;
  const { json, code } = await previewCards('board', { project: tmpdir() });
  assert.equal(code, 0);
  assert.equal(json.cards.at(-1).name, 'last');
  assert.equal(calls, 1);
});
