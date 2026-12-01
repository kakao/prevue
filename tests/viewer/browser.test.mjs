import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openChrome } from './browser.mjs';

test('Chrome 실행 실패에 원인이 남고 임시 프로필이 정리된다', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'prevue-chrome-test-'));
  const { CHROME, TMPDIR } = process.env;
  t.after(async () => {
    if (CHROME === undefined) delete process.env.CHROME;
    else process.env.CHROME = CHROME;
    if (TMPDIR === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = TMPDIR;
    await rm(directory, { recursive: true, force: true });
  });
  process.env.TMPDIR = directory;

  const executable = join(directory, 'chrome');
  process.env.CHROME = executable;
  await assert.rejects(openChrome(), { message: /Chrome 실행 실패.*\n.*ENOENT/ });
  assert.deepEqual(await readdir(directory), []);

  await writeFile(executable, [
    '#!/bin/sh',
    "printf '잘린 메시지\\n" + 'x'.repeat(9000) + "\\n마지막 오류\\n' >&2",
    'exit 23',
  ].join('\n'), { mode: 0o700 });
  await assert.rejects(openChrome(), error => {
    assert.match(error.message, /종료 코드 23\nChrome stderr:\n/);
    assert.match(error.message, /마지막 오류$/);
    assert.doesNotMatch(error.message, /잘린 메시지/);
    return true;
  });
  assert.deepEqual(await readdir(directory), ['chrome']);
});
