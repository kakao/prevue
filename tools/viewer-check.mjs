// URL 없이 서버 없는 검사를 돌린다. 이 명령은 모든 PR의 뷰어 UI 검사에서도 실행한다.
// node tools/viewer-check.mjs --only layers --runs 20
// viewer_url=$(python3 tools/viewer-up.py) && node tools/viewer-check.mjs "$viewer_url" --ref origin/main --runs 3
//
// URL이 있으면 Pearl 서버 검사도 돌리고 검사마다 Adaptive 보드로 되돌린다. restart와 baseline은 각각 실행한다.
// --ref는 해당 커밋의 뷰어·테스트·계약을 풀고 서버 요청을 현재 서버에 넘겨 뷰어 쪽 차이를 비교한다.
// system-bars는 자기 체크아웃의 서버와 reload 명령을 쓰므로 ref 결과는 대조 없음이다.
// 종료 코드는 현재 트리 기준이다. 0 통과, 1 실패, 2 인자 오류, 3 서버 확인 실패, 4 같은 서버에 다른 검사가 돈다. 로그는 .cache/viewer-check/에 남는다.
// 같은 서버에 두 벌이 겹치면 서로의 화면을 흔들어 거짓 실패가 난다 — URL이 있으면 .cache/viewer-check/server-<포트>.lock을 쥐고 돈다.
// 새 검사는 tests/viewer의 server.mjs, browser.mjs, interaction.mjs에서 서버·Chrome·입력 도구를 가져다 쓴다.

import { spawn, execFileSync } from 'node:child_process';
import { constants } from 'node:os';
import { createReadStream, linkSync, readFileSync, unlinkSync, mkdirSync, writeFileSync } from 'node:fs';
import { mkdir, rm, stat, symlink, writeFile, rename } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openFile, requireServer, toBoard } from '../tests/viewer/prevue-server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SERVERLESS = [['isolation'], ['contrast'], ['quickopen'], ['layers'], ['fold'], ['gallery'], ['input']];
const SERVER = [['preparation'], ['tabs'], ['workspace'], ['content'], ['narrow'], ['narrow-plate'], ['go-motion'], ['resize'], ['grow'], ['restless'], ['tooltip'], ['system-bars', '--smoke']];
const OWN_CHECKOUT_ONLY = ['system-bars'];
const ARCHIVED = ['plugin/viewer', 'tests/viewer', 'src/server/app/src/test/contract', 'src/server/daemon/src/test/contract', 'plugin/daemon/daemon/src/test/contract'];

const usage = message => { console.error(`${message}\nnode tools/viewer-check.mjs [<뷰어 URL>] [--ref <ref>] [--runs <N>] [--only <이름,…>]`); process.exit(2); };
const args = process.argv.slice(2);
const option = name => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  if (!args[i + 1] || args[i + 1].startsWith('--')) usage(`${name} 에 값이 없다`);
  return args.splice(i, 2)[1];
};
const ref = option('--ref');
const runs = Number(option('--runs') ?? 1);
const only = option('--only')?.split(',');
if (!Number.isInteger(runs) || runs < 1) usage('--runs 는 1 이상의 정수');
if (args.some(a => a.startsWith('--')) || args.length > 1) usage(`모르는 인자: ${args.join(' ')}`);
const viewer = args[0]?.trim() || undefined;
if (viewer) await requireServer(viewer);

const tests = [...SERVERLESS, ...(viewer ? SERVER : [])].filter(([name]) => !only || only.includes(name));
const unknown = only?.filter(name => ![...SERVERLESS, ...SERVER].some(([n]) => n === name));
if (unknown?.length) usage(`모르는 테스트: ${unknown.join(', ')}`);
if (!tests.length) usage(viewer ? '돌릴 테스트가 없다' : `${only.join(', ')} 은 서버가 필요하다 — 뷰어 URL 을 준다`);

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const out = join(root, '.cache/viewer-check');

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
};

function holdServer(url) {
  const lock = join(out, `server-${new URL(url).port}.lock`);
  const draft = `${lock}.${process.pid}`;
  mkdirSync(out, { recursive: true });
  writeFileSync(draft, `${process.pid}\n`);
  for (;;) {
    try {
      linkSync(draft, lock);
      unlinkSync(draft);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') { unlinkSync(draft); throw error; }
      const holder = Number.parseInt(readFileSync(lock, 'utf8'), 10);
      if (Number.isInteger(holder) && alive(holder)) {
        unlinkSync(draft);
        console.error(`같은 서버(${url})에 다른 viewer-check(pid ${holder})가 돈다 — 그것이 끝난 뒤 다시 돌린다. 남은 잠금이면 지운다: ${lock}`);
        process.exit(4);
      }
      try { unlinkSync(lock); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
  }
  const release = () => {
    try { if (Number.parseInt(readFileSync(lock, 'utf8'), 10) === process.pid) unlinkSync(lock); } catch {}
  };
  process.on('exit', release);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(128 + constants.signals[signal]));
}
if (viewer) holdServer(viewer);

async function extract(rev) {
  let sha;
  try { sha = git('rev-parse', '--verify', '--quiet', `${rev}^{commit}`); } catch { usage(`커밋이 아니다: ${rev}`); }
  const dir = join(out, `ref-${sha.slice(0, 12)}`);
  if (await stat(dir).then(() => true, () => false)) return { dir, sha };
  const part = `${dir}.part`;
  await rm(part, { recursive: true, force: true });
  await mkdir(part, { recursive: true });
  const tar = `${part}.tar`;
  const present = ARCHIVED.filter(path => git('ls-tree', '--name-only', sha, '--', path));
  if (!present.includes('plugin/viewer')) usage(`${rev} 에 구운 뷰어(plugin/viewer)가 없다 — 릴리즈가 구운 ref(main · 태그)와 견준다`);
  execFileSync('git', ['archive', '-o', tar, sha, '--', ...present], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('tar', ['-xf', tar, '-C', part], { stdio: ['ignore', 'ignore', 'inherit'] });
  await mkdir(join(part, 'build/plugin'), { recursive: true });
  await symlink('../../plugin/viewer', join(part, 'build/plugin/viewer'));
  await rm(tar);
  await rename(part, dir);
  return { dir, sha };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };

async function proxy(viewerDir, target) {
  const upstream = new URL(target);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (req.method === 'GET' || req.method === 'HEAD') {
      const file = resolve(viewerDir, '.' + (path === '/' ? '/index.html' : path));
      if (file.startsWith(viewerDir + '/') && (await stat(file).then(s => s.isFile(), () => false))) {
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
        return;
      }
    }
    const forward = request({ host: upstream.hostname, port: upstream.port, method: req.method, path: req.url, headers: { ...req.headers, host: upstream.host } }, answer => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    });
    res.on('close', () => forward.destroy());
    forward.on('error', error => { if (!res.headersSent) res.writeHead(502); res.end(String(error)); });
    req.pipe(forward);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}

function runOnce(tree, [name, ...extra], url, log) {
  return new Promise(done => {
    const child = spawn(process.execPath, [join(tree, 'tests/viewer', `${name}.mjs`), ...(url ? [url] : []), ...extra], { cwd: tree, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    child.on('close', async code => {
      await writeFile(log, text);
      const lines = text.split('\n').map(line => line.trim());
      const failure = lines.find(line => /^(AssertionError|Error|TypeError)\b/.test(line)) ?? lines.findLast(line => line);
      done({ ok: code === 0, code, failure: code === 0 ? '' : (failure ?? `종료 ${code}`).trim().slice(0, 140) });
    });
  });
}

async function suite(label, tree, url, skip = []) {
  const results = new Map();
  await mkdir(join(out, label), { recursive: true });
  for (const test of tests.filter(([name]) => !skip.includes(name))) {
    const tally = { passed: 0, failures: [] };
    for (let i = 1; i <= runs; i++) {
      if (url && SERVER.includes(test)) { await toBoard(viewer); await openFile(viewer, 'AdaptivePreviews.kt'); }
      const r = await runOnce(tree, test, SERVER.includes(test) ? url : undefined, join(out, label, `${test[0]}-${i}.log`));
      if (r.code === 3) { console.error(`${label} ${test[0]}: 서버가 떠 있지 않다`); process.exit(3); }
      if (r.ok) tally.passed++; else tally.failures.push(r.failure);
      console.log(`${label.padEnd(10)} ${test.join(' ').padEnd(22)} ${i}/${runs} ${r.ok ? '통과' : `실패 — ${r.failure}`}`);
    }
    results.set(test[0], tally);
  }
  return results;
}

const extracted = ref && await extract(ref);
const current = await suite('current', root, viewer);
let base;
let baseName;
if (extracted) {
  const { dir, sha } = extracted;
  baseName = `${ref}(${sha.slice(0, 7)})`;
  const served = viewer && await proxy(join(dir, 'plugin/viewer'), viewer);
  try {
    const missing = [];
    for (const [name] of tests) {
      const exists = await stat(join(dir, 'tests/viewer', `${name}.mjs`)).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw error;
      });
      if (!exists) missing.push(name);
    }
    base = await suite('ref', dir, served?.url, [...OWN_CHECKOUT_ONLY, ...missing]);
  } finally {
    served?.close();
    if (viewer) { await toBoard(viewer); await openFile(viewer, 'AdaptivePreviews.kt'); }
  }
}

console.log(`\n${'테스트'.padEnd(14)} ${'지금 트리'.padEnd(10)}${base ? ` ${baseName}` : ''}`);
for (const [name] of tests) {
  const c = current.get(name);
  const b = base?.get(name);
  const mark = c.passed === runs ? '' : b && b.passed < runs ? '  ← ref도 실패' : b ? '  ← 이 트리에서만 실패' : '';
  const against = !base ? '' : b ? ` ${b.passed}/${runs}` : ' 대조 없음';
  console.log(`${name.padEnd(14)} ${`${c.passed}/${runs}`.padEnd(10)}${against}${mark}`);
  for (const f of new Set(c.failures)) console.log(`${''.padEnd(14)} 지금: ${f}`);
  for (const f of new Set(b?.failures ?? [])) console.log(`${''.padEnd(14)} ref : ${f}`);
}
console.log(`로그: ${out}`);
process.exit([...current.values()].every(t => t.passed === runs) ? 0 : 1);
