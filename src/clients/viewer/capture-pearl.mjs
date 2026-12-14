import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const viewer = process.argv[2];
if (!viewer) throw Error('node capture-pearl.mjs <pearl 뷰어 URL>');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const file = join(root, 'fixtures/pearl/feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/PearlPreviews.kt');
const out = join(root, 'src/clients/viewer/stories/pearl');
const url = path => new URL(path, viewer);
const read = () => fetch(url('/viewer/state')).then(r => r.json());
const post = (path, body) => fetch(url(path), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const status = await fetch(url('/status')).then(r => r.json());
if (status.root !== join(root, 'plugin')) throw Error(`다른 체크아웃의 데몬이다: ${status.root}`);
const before = await read();
const temporary = await mkdtemp(join(tmpdir(), 'prevue-pearl-'));
let state = before;
try {
  await post('/viewer/open', { file });
  const drawn = s => s.screen === 'board' && s.board?.file === file && !s.busy && s.board.groups.every(g => g.cards.every(c => c.rendered && c.ok));
  for (const end = Date.now() + 120_000; !drawn(state) && Date.now() < end; state = await read()) await new Promise(r => setTimeout(r, 200));
  if (!drawn(state)) throw Error('PearlPreviews.kt 보드를 다 그리지 못했다');
  let files = await fetch(url('/preview-files.json')).then(r => r.json());
  for (const end = Date.now() + 60_000; !files.ready && Date.now() < end; files = await fetch(url('/preview-files.json')).then(r => r.json())) await new Promise(r => setTimeout(r, 200));
  if (!files.ready) throw Error('빠른 열기 목록이 다 지어지지 않았다');
  await mkdir(out, { recursive: true });
  for (const name of await readdir(out)) await rm(join(out, name));
  for (const card of state.board.groups.flatMap(g => g.cards)) {
    const png = join(temporary, `${card.index}.png`);
    await writeFile(png, Buffer.from(await fetch(url(card.imageUrl)).then(r => r.arrayBuffer())));
    const width = Math.ceil(card.widthDp * 5 / 3);
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '75', '--resampleWidth', String(width), png, '--out', join(out, `${card.index}.jpg`)], { stdio: 'ignore' });
  }
  for (const [name, value] of [['board.json', state.board], ['preview-files.json', files]]) {
    const text = JSON.stringify(value, null, 2).replaceAll(root, '<repo>');
    if (text.includes(homedir()) || text.includes(homedir().slice(1).replaceAll('/', '_'))) throw Error(`${name}에 이 머신의 경로가 남았다`);
    await writeFile(join(out, name), text + '\n');
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
  const now = await read();
  const opened = now.tabs.find(t => t.active);
  if (opened && !before.tabs.some(t => t.key === opened.key)) await post('/viewer/close', { key: opened.key });
  const back = before.tabs.find(t => t.active);
  if (back) await post('/viewer/tab', { key: back.key });
}
console.log(`${state.board.groups.flatMap(g => g.cards).length}장과 빠른 열기 목록을 ${out} 에 담았다`);
