import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthenticationFailed, write } from './auth.ts';
import { repoKey } from './common.ts';
import { discover, pathsOf } from './discovery.ts';
import { gradleWrapper, windows } from './host.ts';
import { find } from './previewNames.ts';
import { ours, portsOf, scan, state } from './records.ts';
import { hosts, keyOf, own, restartStale, seat, Seats, targetOf } from './seats.ts';

let home: string;
let one: string;
let two: string;
let seats: Seats;
const live = new Map<string, string>();

function repository(name: string) {
  const root = join(home, name);
  mkdirSync(join(root, 'app', 'src'), { recursive: true });
  writeFileSync(join(root, gradleWrapper), '', { mode: 0o755 });
  writeFileSync(join(root, 'app', 'build.gradle.kts'), '');
  writeFileSync(card(root), 'package a.b\n@Preview\nfun CardPreview() {}');
  return root;
}

function card(root: string) {
  return join(root, 'app/src/card.kt');
}

function serve(port: string, repo: string, variant = 'debug') {
  const overlay = join(home, '.prevue/projects', repoKey(repo), 'server/overlay/app');
  live.set(port, JSON.stringify({ root: home, overlay, repo, module: ':app', variant, version: '1' }));
  writeFileSync(join(seats.directory, 'server-' + port + '.pid'), '1');
}

function launcher(cwd = '/') {
  return { call: { cwd, portBase: seats.portBase }, seats, preparing: (key: string) => join(home, key + '.json') };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prevue-discovery-'));
  vi.stubEnv('HOME', home);
  if (windows) vi.stubEnv('USERPROFILE', home);
  seats = new Seats(home, home, 20000);
  mkdirSync(seats.directory);
  one = repository('one');
  two = repository('two');
  vi.spyOn(seats, 'request').mockImplementation(async port => live.has(port) ? [live.get(port)!, '200', 0] : ['', '000', 7]);
  vi.spyOn(seats, 'alive').mockImplementation(() => [...live.keys()].map(port => [port, 'server']));
  vi.spyOn(seats, 'unauthenticated').mockReturnValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  live.clear();
  rmSync(home, { recursive: true, force: true });
});

it('selects only the sole server without a repository, and reports zero or several', async () => {
  expect(await discover(launcher(), 'board', {})).toMatchObject([{ ok: false }, 3]);
  expect(await discover(launcher(), 'previews', { of: 'Example' })).toMatchObject([{ server: false, error: expect.stringContaining('Example') }, 3]);
  serve('9101', one);
  expect(await discover(launcher(), 'board', {})).toEqual({ port: '9101', key: '', explicit: false });
  serve('9201', two);
  expect(await discover(launcher(), 'board', {})).toMatchObject([
    { servers: [{ port: 9101, repo: one }, { port: 9201, repo: two }] }, 2,
  ]);
});

it('uses explicit ports without probing and refuses an invalid project instead of stopping the only server', async () => {
  serve('9101', one);
  expect(await discover(launcher(one), 'stop', { project: home })).toMatchObject([{ ok: false }, 2]);
  expect(await discover(launcher(one), 'show', { target: card(one) }, '9301')).toEqual({ port: '9301', key: '', explicit: true });
  expect(seats.request).not.toHaveBeenCalled();
});

it('finds logical paths, working directories, explicit projects and classpath variants using the original keys', async () => {
  const link = join(home, 'logical');
  symlinkSync(one, link, windows ? 'junction' : 'dir');
  serve('9101', one);
  serve('9201', two);
  serve('9301', link);
  serve('9302', link, 'release');
  for (const [root, port] of [[one, '9101'], [two, '9201'], [link, '9301']]) {
    const target = { port, key: repoKey(root), explicit: false };
    expect(await discover(launcher(), 'board', { project: root })).toEqual(target);
    expect(await discover(launcher(root), 'board', {})).toEqual(target);
    expect(await discover(launcher(), 'show', { target: card(root) })).toEqual(target);
  }
  expect(pathsOf('wait', { files: [card(one), card(two)], project: link })).toEqual([card(one), card(two), link]);
  const project = join(home, '.prevue/projects', repoKey(link));
  const dump = join(project, 'dump.json');
  mkdirSync(project, { recursive: true });
  writeFileSync(dump, JSON.stringify({ project: ':app', variant: 'release' }));
  expect(keyOf([dump])).toBe(repoKey(link));
  expect(targetOf([dump])).toEqual([':app', 'release']);
  expect(await discover(launcher(), 'start', { classpath: dump })).toMatchObject({ port: '9302' });
  seats.markRecent(repoKey(link), '9302');
  expect(await discover(launcher(link), 'board', {})).toMatchObject({ port: '9302' });
});

it('retries a slow live server before allocating a free port', async () => {
  serve('9101', one);
  vi.mocked(seats.request).mockResolvedValueOnce(['', '000', 28]);
  expect(await seats.choose(repoKey(one))).toBe('9101');
  expect(vi.mocked(seats.request).mock.calls.map(call => call[2])).toEqual([2, 10]);
});

it('never starts another server after the recent server refused authentication', async () => {
  serve('9101', one);
  seats.markRecent(repoKey(one), '9101');
  vi.mocked(seats.request).mockResolvedValue(['', '401', 22]);
  await expect(discover(launcher(), 'board', { project: one })).rejects.toThrow(AuthenticationFailed);
  expect(seats.request).toHaveBeenCalledTimes(1);
});

it('distinguishes unreachable servers and tries at most ten unoccupied seats', async () => {
  vi.mocked(seats.alive).mockReturnValue([['9101', 'unknown']]);
  vi.mocked(seats.request).mockResolvedValue(['', '000', 28]);
  expect(await discover(launcher(), 'board', {})).toMatchObject([{ networkBlocked: true, unreachable: [9101] }, 3]);
  vi.mocked(seats.request).mockClear();
  expect(await seats.choose('project')).toBe('');
  const ports = vi.mocked(seats.request).mock.calls.map(call => Number(call[0]));
  expect(new Set(ports).size).toBe(10);
  expect(ports.every(port => port >= 20000 && port < 20100)).toBe(true);
});

it('reuses the same installed release across clients but excludes stale builds and other worktrees', () => {
  const root = join(home, 'a/plugins/cache/prevue/prevue/1');
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'VERSION'), '1');
  const row = (port: number, path: string) => port + '\t' + JSON.stringify({ root: path, module: ':app', version: '0' });
  const lines = [row(1, root), row(2, join(home, 'b/plugins/cache/prevue/prevue/1')), row(3, two)];
  expect(own(lines, root)).toEqual([lines[1]]);
  expect(own(lines, root, true)).toEqual(lines.slice(0, 2));
  expect(seat(lines, ':app', '', '2')).toBe('2');
  expect(seat(lines, ':lib')).toBe('');
  const stale = { resources: true, compile: { remedyCall: { tool: 'doctor', arguments: { file: card(one) } } } };
  expect(restartStale(JSON.stringify({ stale }), card(one))).toEqual(['resources', 'compile']);
  expect(restartStale(JSON.stringify({ stale }), card(two))).toEqual(['resources']);
  const alternate = card(one).replaceAll('\\', '/').toUpperCase();
  expect(restartStale(JSON.stringify({ stale }), alternate)).toEqual(windows ? ['resources', 'compile'] : ['resources']);
});

it('checks the recorded port and treats unreadable process identity conservatively', () => {
  const command = 'java prevue.server.MainKt --port 09101';
  expect(ours(command, 9101)).toBe(true);
  expect(state('501', 9201, 200, 100, () => 'ok', () => command)).toBe('gone');
  expect(state('501', 9101, 200, 100, () => 'eperm', () => undefined)).toBe('unknown');
  expect(state('501', 9101, 20, 100, () => 'eperm', () => undefined)).toBe('stale');
  expect(state('501', 9101, 20, 100, () => 'ok', () => command)).toBe('server');
});

it('can clean only confirmed old PID records and keeps logs and fresh records', () => {
  const old = join(seats.directory, 'server-09101.pid');
  const fresh = join(seats.directory, 'server-9102.pid');
  const log = join(seats.directory, 'server-09101.log');
  for (const path of [old, fresh, log]) write(path, '99999999999');
  utimesSync(old, 0, 0);
  expect(portsOf(seats.directory)).toEqual(['09101', '9102']);
  expect(scan(seats.directory)).toEqual([]);
  expect(existsSync(old)).toBe(true);
  scan(seats.directory, undefined, true, Date.now() / 1000 - 3600);
  expect(existsSync(old)).toBe(false);
  expect(existsSync(log)).toBe(true);
  expect(existsSync(fresh)).toBe(true);
});

it('finds preview names outside test and nested repositories', () => {
  mkdirSync(join(one, 'app/src/commonTest'));
  writeFileSync(join(one, 'app/src/commonTest/Test.kt'), '@Preview fun CardPreview() {}');
  repository('one/nested');
  writeFileSync(join(one, 'Styles.kt'), '@Preview annotation class Dark\n@Dark annotation class Themes');
  writeFileSync(join(one, 'Extra.kt'), '@file:JvmName("Cards")\npackage other\n@Themes fun CardPreview() {}');
  expect(Object.keys(find(one, 'CardPreview'))).toEqual(['other.Cards.CardPreview', 'a.b.CardKt.CardPreview']);
  expect(find(one, 'a.b.CardKt.CardPreview')).toEqual({ 'a.b.CardKt.CardPreview': card(one) });
  expect(find(one, 'a.b.CardKt.')).toEqual({});
});

it('reserves a separate seat for unrelated modules and keeps previews queries in the working repository', async () => {
  serve('9101', one);
  expect(await discover(launcher(two), 'previews', { of: 'CardPreview' })).toMatchObject({ key: repoKey(two), port: expect.stringMatching(/^20\d{3}$/) });
  mkdirSync(join(one, 'library'));
  writeFileSync(join(one, 'library/build.gradle'), '');
  const file = join(one, 'library/Preview.kt');
  writeFileSync(file, '');
  expect(await discover(launcher(), 'show', { target: file })).toMatchObject({ key: repoKey(one), port: expect.stringMatching(/^20\d{3}$/) });
  const old = JSON.stringify({ module: ':app', variant: 'debug' });
  expect(hosts(old, ':app')).toBe(true);
  expect(hosts(old, ':library')).toBe(false);
  expect(hosts(old, ':app', 'release')).toBe(false);
  const app = JSON.stringify({ module: ':app', modules: [':app', ':library'], variant: 'debug' });
  expect(seat(['9101\t' + old, '9102\t' + app], ':library', 'debug', '9101')).toBe('9102');
});

it('shares marketplace releases across clients while excluding local plugins and replaced versions', () => {
  const version = '1.2.3';
  const cache = join(home, 'plugins/cache/prevue/prevue', version);
  const plugin = join(home, '.gemini/config/plugins/prevue');
  const checkout = join(home, 'checkout', version);
  for (const path of [cache, plugin, checkout]) {
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, 'VERSION'), version);
  }
  const row = (root: string, tag = version) => '1\t' + JSON.stringify({ root, version: tag });
  const rows = [row(cache), row(checkout), row(plugin), row(plugin, 'old'), row(cache + '-different')];
  expect(own(rows, plugin)).toEqual([rows[2]]);
  expect(own(rows, cache)).toEqual([rows[0]]);
  expect(own(rows, plugin, true)).toEqual([rows[2], rows[3]]);
  writeFileSync(join(plugin, 'installed_version.json'), JSON.stringify({ version }));
  expect(own(rows, plugin)).toEqual([rows[0], rows[2]]);
  writeFileSync(join(plugin, 'VERSION'), 'new');
  writeFileSync(join(plugin, 'installed_version.json'), '{"version":"new"}');
  expect(own(rows, plugin)).toEqual([]);
  expect(own(rows, plugin, true)).toEqual([rows[2], rows[3]]);
});

it('matches preview scopes and annotations without confusing unrelated declarations or test outputs', () => {
  for (const name of ['CardPreview', 'b.CardPreview', 'a.b.CardPreview', 'CardKt.CardPreview', 'a.b.CardKt.CardPreview']) {
    expect(find(one, name)).toEqual({ 'a.b.CardKt.CardPreview': card(one) });
  }
  for (const name of ['x.CardPreview', 'Preview', 'CardPreview2']) expect(find(one, name)).toEqual({});
  const source = '@Preview(name = "a class")\n@Composable\nprivate fun OutputPreview() {}';
  for (const dir of ['app/src/test', 'app/src/androidTest', 'app/src/testDebug', 'app/src/commonTest', 'app/build', '.worktrees/x']) {
    mkdirSync(join(one, dir), { recursive: true });
    writeFileSync(join(one, dir, 'Card.kt'), source);
  }
  expect(find(one, 'OutputPreview')).toEqual({});
  for (const dir of ['debug', 'release', 'latest']) {
    mkdirSync(join(one, 'app/src', dir));
    writeFileSync(join(one, 'app/src', dir, 'Card.kt'), source);
  }
  expect(find(one, 'OutputPreview')).toEqual({ 'CardKt.OutputPreview': join(one, 'app/src/debug/Card.kt') });
  writeFileSync(join(one, 'Themes.kt'), '@Preview annotation class ThemeVariants\nannotation class Plain');
  writeFileSync(join(one, 'Other.kt'), '@Preview fun Other() {}\n@Composable fun Card() {}\n@Preview val x = 1\nfun After() {}\n' +
    '@x.DevicePreviews fun Device() {}\n@Plain fun PlainPreview() {}');
  const path = join(one, 'Custom.kt');
  writeFileSync(path, 'package a\n@ThemeVariants fun Card() {}');
  expect(find(one, 'a.CustomKt.Card')).toEqual({ 'a.CustomKt.Card': path });
  expect(find(one, 'Device')).toEqual({ 'OtherKt.Device': join(one, 'Other.kt') });
  for (const name of ['After', 'PlainPreview', 'Card', 'a.Card']) expect(find(one, name)).toEqual({});
});
