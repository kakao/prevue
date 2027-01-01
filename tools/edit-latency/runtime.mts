import { stopPrevious } from '../stop-worktree.mts';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { terminateGroup } from '../../src/launcher/src/posixProcess.ts';
import {
  appendFileSync,
  openSync,
  readSync,
  closeSync,
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, loadavg } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentInput, Command } from '@prevue/agent';
import { repoKey } from '@prevue/launcher';
import { argv, baked, root } from '../dev_client.mts';
import { capture, delay, signal } from '../measure.mts';
import { request } from '../fixture_http.mts';
import {
  type Data,
  type Card,
  type Save,
  type Shown,
  type Turn,
  digest,
  hash,
  measured,
  real,
  shownAt,
} from './analysis.mts';

export function workspace(entry: string, override?: string) {
  const name = basename(entry) === 'android_cli_latency.mts' ? 'prevue-compare-latency' : 'prevue-edit-latency';
  return resolve(override || join(homedir(), '.cache', name));
}
export const work = workspace(process.argv[1] ?? '', process.env.EDIT_LATENCY_HOME);
export const repo = join(work, 'pearl');
export const plugin = join(work, 'plugin');
const home = join(work, 'home');
const portBase = 18791;
export const projects = join(homedir(), '.prevue/projects');
const key = repoKey(repo);
const prepared = join(work, 'prepared.json');
const main = join(repo, 'feature/pearl/src/main');
const kotlin = join(main, 'kotlin/com/example/pearl/feature/pearl');
export const screen = join(kotlin, 'DrinkDetailScreen.kt');
export const tabs = join(kotlin, 'TabScreens.kt');
export const strings = join(main, 'res/values/strings.xml');
export const opened = 'com.example.pearl.feature.pearl.TabScreensKt.OrdersScreenPreview';
const removed = {
  'PearlPreviews.kt': ['DrinkDetailPreview', 'DrinkDetailThemesPreview'],
  'showcase/ComponentPreviews.kt': ['DetailScreenPreview'],
  'showcase/ShowcasePreviews.kt': ['SipPreview', 'DevicesPreview'],
};
const imports = [
  'import androidx.compose.ui.tooling.preview.Preview',
  'import com.example.pearl.core.designsystem.PearlTheme',
  'import com.example.pearl.core.model.menu',
];
const preview =
  '\n@Preview(showBackground = true, widthDp = 360, heightDp = 780)\n@Composable\nfun DrinkDetailScreenPreview() = PearlTheme { DrinkDetailScreen(menu.first { it.id == 1 }) }\n';
const surface =
  '.clip(RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp))\n                        .background(PearlColors.sheet)';
export const padding = (top: number) =>
  'padding(start = 24.dp, end = 24.dp, top = %d.dp, bottom = 96.dp)'.replace('%d', String(top));
export const size = (text: string) => `<string name="pearl_size">${text}</string>`;
export const prompts: Record<string, string> = {
  create: screen + ' 에 음료 상세 화면의 프리뷰를 만들어 보여 줘.',
  text: "이 화면의 'Size' 제목을 'Cup size' 로 바꾸고 확인해 줘.",
  padding: '컵 아래 흰 패널 안쪽의 위 여백을 24dp 에서 40dp 로 늘리고 확인해 줘.',
  open: repo + ' 의 OrdersScreenPreview 프리뷰를 열어 보여 줘.',
  recover: screen + ' 를 저장했는데 프리뷰가 안 바뀌어. 컴파일 오류를 고치고 다시 확인해 줘.',
};
export const read = (path: string) => readFileSync(path, 'utf8');
export function replaced(text: string, old: string, value: string) {
  if (text.split(old).length !== 2) throw new Error('한 번만 있어야 한다: ' + old);
  return text.replace(old, () => value);
}
export function withoutPreviews(text: string, names: string[]) {
  for (const name of names) {
    const re = new RegExp('(?:^@.*\\n)+fun ' + name + '\\(\\) = .*\\n', 'gm');
    if (text.match(re)?.length !== 1) throw new Error(name + ' 을 하나만 찾아야 한다');
    text = text.replace(re, '');
  }
  return text;
}
export function withPreview(text: string, top = 24, broken = false) {
  const anchor = 'import androidx.compose.ui.unit.dp\n';
  text = replaced(text, anchor, anchor + imports.join('\n') + '\n');
  text = replaced(text, padding(24), padding(top));
  if (broken) text = replaced(text, surface, surface.replace('PearlColors.sheet', 'PearlColors.sheett'));
  return text + preview;
}
export function bodyEdit(text: string, top: number) {
  return replaced(withPreview(text, top), padding(top), padding(top).replace('40.dp', '(24 + 16).dp'));
}
export function childEnv(watch?: Watch) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|PREVUE_)/.test(k)));
  if (watch) env.PATH = watch.shim + ':' + env.PATH;
  return {
    ...env,
    ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    PREVUE_HOME: home,
    PREVUE_PORT_BASE: String(portBase),
  };
}
export async function prevue<C extends Command>(
  name: C,
  args: AgentInput<NoInfer<C>>,
  watch?: Watch,
  check = true,
  cwd = repo
) {
  const r = await capture(process.execPath, argv(name, args, { plugin }), {
    cwd,
    env: childEnv(watch),
    signal: name === 'stop' ? undefined : signal,
  });
  if (check && r.code) throw new Error(`prevue ${name} (${r.code}): ${r.stdout.slice(-800)} ${r.stderr.slice(-400)}`);
  try {
    return JSON.parse(r.stdout.trim().split('\n').at(-1)!);
  } catch {
    return {};
  }
}

export class Watch {
  shown: Shown[] = [];
  shas: Record<string, string> = {};
  pixels: Record<string, string> = {};
  saves: Save[] = [];
  log: Turn['log'] = [];
  port = portBase + (parseInt(hash(key).slice(0, 8), 16) % 100);
  shim = join(work, 'bin');
  opened = join(work, 'opened.txt');
  private seen = 0;
  private ino = 0;
  private offset = 0;
  private mtimes = new Map<string, number>();
  private scanned = 0;
  private timer?: NodeJS.Timeout;
  private chrome;
  private closed: Promise<void>;
  private keep?: string;
  private failure?: Error;
  private constructor(keep?: string) {
    this.keep = keep;
    mkdirSync(this.shim, { recursive: true });
    writeFileSync(this.opened, '');
    const script = join(this.shim, 'open');
    writeFileSync(script, '#!/bin/sh\nprintf "%s\\n" "$1" >> "$(dirname "$0")/../opened.txt"\n');
    chmodSync(script, 0o755);
    this.tail();
    this.log.length = 0;
    const extra = keep ? ['--keep', join(keep, 'images'), '--record', join(keep, 'frames')] : [];
    this.chrome = spawn(process.execPath, [join(root, 'tools/edit-latency-watch.mjs'), ...extra], {
      detached: true,
      env: { ...process.env, PREVUE_HOME: home },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    this.closed = new Promise((resolve) => this.chrome.once('close', () => resolve()));
    this.chrome.stdin.on('error', (e) => {
      this.failure = e;
    });
  }
  static async open(keep?: string) {
    signal.throwIfAborted();
    const w = new Watch(keep);
    const ready = Promise.withResolvers<void>();
    const child = w.chrome;
    const fail = (e: Error) => {
      w.failure = e;
      ready.reject(e);
    };
    const cancel = () => fail(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    child.on('error', fail);
    child.on('close', () => fail(new Error('Chrome 을 띄우지 못했다')));
    createInterface({ input: child.stdout }).on('line', (line) => {
      try {
        const e = JSON.parse(line);
        if (e.type === 'ready') ready.resolve();
        if (e.type === 'shown') w.shown.push(e);
        if (e.type === 'loaded') w.shas[e.url] = e.sha;
        if (e.type === 'pixels') w.pixels[e.url] = e.hash;
        if (e.type === 'unread') console.error('  그림 바이트를 못 읽었다:', e);
      } catch (error) {
        fail(error as Error);
      }
    });
    try {
      try {
        await ready.promise;
      } finally {
        signal.removeEventListener('abort', cancel);
      }
      w.scan(true);
      w.timer = setInterval(() => {
        try {
          w.poll();
        } catch (e) {
          fail(e as Error);
          clearInterval(w.timer);
        }
      }, 5);
      return w;
    } catch (error) {
      await w.close();
      throw error;
    }
  }
  go(open: string) {
    this.chrome.stdin.write(JSON.stringify({ open }) + '\n');
  }
  private scan(initial = false) {
    for (const item of globSync('**/*', { cwd: repo, withFileTypes: true, exclude: ['**/build/**'] })) {
      if (!item.isFile()) continue;
      const path = join(item.parentPath, item.name);
      if (!this.mtimes.has(path)) this.mtimes.set(path, initial ? statSync(path).mtimeMs : 0);
    }
    this.scanned = Date.now();
  }
  private poll() {
    if (Date.now() - this.scanned > 200) this.scan();
    for (const [path, mtime] of this.mtimes) {
      const at = statSync(path, { throwIfNoEntry: false })?.mtimeMs;
      if (!at || mtime === at) continue;
      this.mtimes.set(path, at);
      const saved: Save = { file: basename(path), path, at };
      if (this.keep && existsSync(path)) {
        const data = readFileSync(path);
        saved.sha = hash(data);
        mkdirSync(join(this.keep, 'sources'), { recursive: true });
        writeFileSync(join(this.keep, 'sources', saved.sha), data);
      }
      this.saves.push(saved);
    }
    const text = read(this.opened);
    if (text.length > this.seen && text.endsWith('\n')) {
      this.go(text.trim().split('\n').at(-1)!);
      this.seen = text.length;
    }
    this.tail();
  }
  private tail() {
    const path = join(home, `servers/server-${this.port}.log`);
    const stat = statSync(path, { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.ino !== this.ino || stat.size < this.offset) {
      this.ino = stat.ino;
      this.offset = 0;
    }
    if (stat.size === this.offset) return;
    const file = openSync(path, 'r');
    const bytes = Buffer.allocUnsafe(stat.size - this.offset);
    let data;
    try {
      data = bytes.subarray(0, readSync(file, bytes, 0, bytes.length, this.offset));
    } finally {
      closeSync(file);
    }
    const end = data.lastIndexOf(10) + 1;
    this.offset += end;
    const at = Date.now();
    for (const line of data.subarray(0, end).toString().split('\n')) {
      const text = line.replace(/^\[prevue[^\]]*\] /, '');
      if (/^(reload |show |밖의 변화)/.test(text)) this.log.push({ at, text });
    }
  }
  since(start: number) {
    if (this.failure) throw this.failure;
    const shown = this.shown.filter((e) => e.at >= start);
    const byUrl = (values: Data) => Object.fromEntries(shown.map((e) => [e.url, values[e.url] ?? null]));
    return {
      shown,
      saves: this.saves.filter((e) => e.at >= start),
      log: this.log.filter((e) => e.at >= start),
      shas: byUrl(this.shas),
      ...(this.keep && { pixels: byUrl(this.pixels) }),
    };
  }
  get(path: string) {
    return request(this.port, path, undefined, 5, home, signal);
  }
  async settled(want?: string): Promise<Card[]> {
    let quiet = 0,
      last;
    for (const end = Date.now() + 30000; Date.now() < end; ) {
      const board = await this.get('/board').catch(() => ({}));
      const cards: Data[] = board.cards ?? [];
      const state = JSON.stringify(cards.map((c) => [c.imageUrl, c.rendered, c.gen]));
      const done = cards.length && cards.every((c) => c.rendered != null && c.gen === board.gen);
      quiet = done && (!want || (board.file && real(board.file) === real(want))) && state === last ? quiet + 1 : 0;
      if (quiet >= 5)
        return cards
          .filter((c) => board.focus == null || board.focus === c.index)
          .map((c) => ({
            index: c.index,
            url: c.imageUrl,
            previewId: c.previewId,
            ok: c.rendered,
            failure: c.failure ?? null,
            width: c.width,
            height: c.height,
            sha: digest(c.image),
            thumbSha: digest(c.thumb),
          }));
      last = state;
      await delay(50);
    }
    return [];
  }
  async untilShown(cards: Card[], since: number, timeout = 10000) {
    for (const end = Date.now() + timeout; Date.now() < end; ) {
      if (cards.length && cards.every((c) => !c.sha || shownAt(this.shown, this.shas, c, since))) return;
      await delay(20);
    }
  }
  async stop() {
    await prevue('stop', { project: repo }, undefined, false);
    rmSync(join(projects, key, 'server'), { recursive: true, force: true });
    this.go('about:blank');
    await sleep(500);
  }
  async close() {
    clearInterval(this.timer);
    const pid = this.chrome.pid;
    if (pid && !this.chrome.stdin.destroyed) this.chrome.stdin.end();
    let stopping: Promise<void> | undefined;
    const timer = setTimeout(() => {
      if (pid) stopping = terminateGroup(pid, 2000);
    }, 30000);
    try {
      await this.closed;
    } finally {
      clearTimeout(timer);
      await stopping;
    }
  }
}

export const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
function state() {
  if (!existsSync(prepared)) throw new Error('측정 자리가 없다 — prepare 를 먼저 돌린다');
  return JSON.parse(read(prepared));
}
export function restore(cwd: string, commit: string) {
  if (!existsSync(join(cwd, '.git')) || real(git(cwd, 'rev-parse', '--show-toplevel').trim()) !== real(cwd))
    throw new Error('측정 복사본이 아니다');
  git(cwd, 'restore', '--source', commit, '--staged', '--worktree', '.');
  for (const file of git(cwd, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean))
    unlinkSync(join(cwd, file));
}
export function checkWorkspace(folder: string, record: string, paths: string[]) {
  const marker = join(folder, '.prevue-latency');
  if (paths.some((path) => existsSync(path) && real(path) !== join(real(folder), basename(path))))
    throw Error('측정 폴더가 링크다: ' + folder);
  if (!existsSync(marker) && paths.some((path) => existsSync(path))) {
    if (!existsSync(record) || !JSON.parse(read(record)).copy) throw Error('측정 자리가 아닌 경로가 있다: ' + folder);
  }
  writeFileSync(marker, '');
}
export function pristine() {
  const { copy } = state();
  if (!existsSync(join(repo, '.git'))) throw new Error('측정 복사본이 없다');
  if (real(repo) !== join(real(work), 'pearl')) throw Error('측정 폴더가 링크다');
  git(repo, 'update-ref', 'HEAD', copy);
  restore(repo, copy);
}
export const base = (file: string) => git(repo, 'show', state().copy + ':' + relative(repo, file));
export const shas = (cards: Card[]) => cards.map((c) => c.sha);
export const stamp = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, '')
    .replace('T', '-');
export class RecordFile {
  path: string;
  folder: string;
  private wall = Date.now();
  private awake = performance.now();
  constructor(args: Data) {
    const info = state();
    const runs = join(work, 'runs');
    mkdirSync(runs, { recursive: true });
    this.folder = join(runs, stamp() + '-' + args.command);
    this.path = this.folder + '.jsonl';
    if (process.platform === 'darwin') {
      const guard = spawn('caffeinate', ['-dimsu', '-w', String(process.pid)], { stdio: 'ignore' });
      guard.on('error', () => {});
      guard.unref();
    }
    this.write({
      type: 'meta',
      ...info,
      args,
      at: Date.now(),
      load: loadavg(),
      machine: spawnSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8' }).stdout?.trim() ?? '',
      aot: globSync('*.aot', { cwd: join(home, 'aot') }).sort(),
    });
    console.error('기록', this.path);
  }
  write(row: Data) {
    appendFileSync(this.path, JSON.stringify(row) + '\n');
  }
  resetClock() {
    this.wall = Date.now();
    this.awake = performance.now();
  }
  sample(type: string, kind: string, n: number, data: Data) {
    const wall = Date.now(),
      awake = performance.now();
    const sleptMs = Math.max(0, wall - this.wall - (awake - this.awake));
    this.wall = wall;
    this.awake = awake;
    const row = { type, kind, n, load: loadavg()[0], sleptMs, ...data };
    this.write(row);
    return row;
  }
  turn(layer: string, kind: string, n: number, raw: Turn) {
    raw.kind = kind;
    const r = measured(raw);
    this.sample('turn', kind, n, { layer, raw, ...r, ...(layer === 'script' && { client: 'sdk-subprocess' }) });
    const fmt = (v: number | null) => (v == null ? '-' : (v / 1000).toFixed(2) + 's');
    console.error(
      `  ${layer} ${kind} ${n}: 요청→표시 ${fmt(r.requestToShown)} · 저장→표시 ${fmt(r.saveToShown)} · ${
        r.path
      } · 호출 ${r.calls} ${r.problems.join(' / ')}${r.agentStale ? ' 에이전트가 새 그림을 못 봄' : ''}`
    );
  }
}
export function commit(cwd: string, message: string) {
  const config = ['-c', 'user.name=prevue', '-c', 'user.email=prevue@localhost', '-c', 'core.hooksPath=/dev/null'];
  git(cwd, ...config, 'add', '-A');
  git(cwd, ...config, 'commit', '-qm', message);
  return git(cwd, 'rev-parse', 'HEAD').trim();
}
export async function prepare(runs: number) {
  if (!existsSync(join(baked, 'server/prevue-env')))
    throw new Error('build/plugin 이 없다 — node tools/setup-offline.mts 를 먼저 돌린다');
  mkdirSync(work, { recursive: true });
  checkWorkspace(work, prepared, [repo, plugin]);
  if (existsSync(join(plugin, 'runtime/launcher/index.js'))) {
    await prevue('stop', { mine: true }, undefined, true, work);
  } else if (['runtime', 'cli'].some((dir) => existsSync(join(plugin, dir, 'launcher/locations.py')))) {
    const [data, code] = await stopPrevious(real(plugin), home, portBase);
    if (code) throw Error('이전 설치본 종료 실패 ' + JSON.stringify(data));
  }
  signal.throwIfAborted();
  for (const old of [repo, plugin]) rmSync(old, { recursive: true, force: true });
  cpSync(baked, plugin, { recursive: true, verbatimSymlinks: true });
  for (const dir of ['.claude-plugin', 'devices'])
    cpSync(join(root, 'plugin', dir), join(plugin, dir), { recursive: true });
  copyFileSync(join(root, 'plugin/VERSION'), join(plugin, 'VERSION'));
  mkdirSync(repo);
  const archive = execFileSync('git', ['archive', 'HEAD:fixtures/pearl'], { cwd: root, maxBuffer: 128 * 1024 ** 2 });
  execFileSync('tar', ['-x', '-C', repo], { input: archive });
  for (const [name, names] of Object.entries(removed)) {
    const file = join(kotlin, name);
    writeFileSync(file, withoutPreviews(read(file), names));
  }
  writeFileSync(join(repo, '.gitignore'), '.gradle/\nbuild/\n.kotlin/\n');
  git(repo, 'init', '-q');
  const product = git(root, 'merge-base', 'origin/develop', 'HEAD').trim();
  const versions = Object.fromEntries(
    [...read(join(root, 'src/server/gradle/libs.versions.toml')).matchAll(/^([\w-]+) = "([^"]+)"/gm)].map((m) => [
      m[1],
      m[2],
    ])
  );
  const productSame =
    spawnSync('git', ['diff', '--quiet', product, '--', 'src', 'plugin', 'skills-src', 'fixtures'], { cwd: root })
      .status === 0;
  writeFileSync(
    prepared,
    JSON.stringify({
      commit: git(root, 'rev-parse', 'HEAD').trim(),
      product,
      productSame,
      renderer: versions.renderer,
      layoutlib: versions.layoutlib,
      serverJar: digest(join(plugin, 'server/prevue.jar')),
      copy: commit(repo, 'Pearl'),
    })
  );
  const record = new RecordFile({ command: 'prepare', runs });
  for (let n = 1; n <= runs; n++) {
    rmSync(join(projects, key), { recursive: true, force: true });
    const start = Date.now();
    await prevue('warmup', { file: screen, resourcesFrom: ':app' });
    const ms = Date.now() - start;
    record.write({ type: 'warmup', n, ms, load: loadavg()[0] });
    console.error(`  빌드 설정 읽기 ${n}: ${(ms / 1000).toFixed(1)}s`);
  }
}
