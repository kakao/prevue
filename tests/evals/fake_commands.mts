import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { Reply } from '@prevue/agent';
import { answered } from '../../src/clients/agent/src/answer.ts';
import { call, ROOT, viewerAt, read, type Data } from '../../src/launcher/src/common.ts';
import { withAsk } from '../../src/launcher/src/plan.ts';
import type { Request, Response } from '../../src/mcp/src/worker.ts';
import { json } from '../../tools/skill-eval-format.mts';

const fixtures = join(ROOT, 'fixtures');
const image = join(fixtures, 'card.png');
const sizes = { phone: [1080, 2400], tablet: [2560, 1600] };
const cards = ['GreetingPreview', 'GreetingDarkPreview'].flatMap((name) =>
  (['phone', 'tablet'] as const).map((device) => ({ name, device })),
);
const loops = ['edit-loop', 'four-cards', 'interactive-card'];
const reply = (data: Data, code = 0): Reply => ({ code, data });
function repository(cwd: string) {
  for (let p = cwd; ; p = dirname(p)) {
    if (['settings.gradle.kts', 'settings.gradle'].some((n) => existsSync(join(p, n)))) return p;
    if (p === dirname(p)) return cwd;
  }
}
function record(command: string, given: Data, repo: string, data: Data) {
  const evidence: Data = { arguments: given, outcome: data.outcome, fresh: data.fresh };
  const screen = join(repo, 'app/src/main/kotlin/Screen.kt');
  if (command === 'wait' && given.files?.includes(screen) && existsSync(screen))
    evidence.savedPadding = /\.padding\(\s*8\.dp\s*\)/.test(read(screen));
  appendFileSync(
    process.env.EVAL_PREVUE_LOG || join(repo, '.prevue-calls.log'),
    command + ' ' + json(evidence, true) + '\n',
  );
}
function mark(place: string, kind: string) {
  return join(tmpdir(), 'prevue-eval-' + createHash('sha256').update(place).digest('hex').slice(0, 12) + '.' + kind);
}
function previews(repo: string, file: string, of?: string) {
  if (!of)
    return reply({
      file,
      previews: ['GreetingPreview', 'GreetingDarkPreview'].map((name, index) => ({
        fqn: 'demo.ScreenKt.' + name,
        previewId: name,
        params: {},
        file,
        index,
        methodParams: [],
      })),
    });
  const name = of.split('.').at(-1)!;
  const path = (s: string) => join(repo, 'app/src/main/kotlin', s);
  const definition = (s: string) => ({ path: path(s), rel: 'app/src/main/kotlin/' + s, module: ':app' });
  const preview = (fqn: string, s: string) => ({
    fqn,
    fn: fqn.split('.').at(-1),
    file: path(s),
    rel: 'app/src/main/kotlin/' + s,
    module: ':app',
  });
  if (name === 'Greeting')
    return reply({
      ok: true,
      of: name,
      definitions: [definition('Screen.kt')],
      previews: ['GreetingPreview', 'GreetingDarkPreview'].map((fn) => preview('demo.ScreenKt.' + fn, 'Screen.kt')),
    });
  if (name === 'Badge')
    return reply({
      ok: true,
      of: name,
      definitions: [definition('ui/Badge.kt')],
      previews: [preview('demo.home.HomePreviewsKt.BadgeRowPreview', 'home/HomePreviews.kt')],
    });
  return reply(
    {
      ok: false,
      message:
        'No @Composable named ' +
        name +
        ' is defined in this project — it may be a library composable, or the name differs (matched exactly, case-sensitive)',
      of: name,
      definitions: [],
      previews: [],
    },
    1,
  );
}
function loop(file: string, viewer: string, changed: boolean, detail = false) {
  const all = cards.map(({ name, device }, index) => {
    const [width, height] = sizes[device];
    const url = '/' + name + '-' + index;
    const base = join(fixtures, device);
    const item = { index, name, rendered: true, fresh: changed || !index, image: base + '.png' };
    const extra = { thumb: base + '.thumb.png', tree: base + '.viewinfo.json' };
    if (!detail)
      return { index, name, rendered: true, fresh: item.fresh, label: device, image: item.image, ...extra, changed };
    return {
      ...item,
      previewId: name,
      fqn: 'demo.ScreenKt.' + name,
      params: { name: device },
      gen: 2,
      paramIndex: 0,
      paramCount: 1,
      paramLabel: null,
      failure: null,
      message: null,
      width,
      height,
      imageUrl: url + '.png?t=1765000000',
      treeUrl: url + '.viewinfo.json?t=1765000000',
      ...extra,
      taskMs: 412,
      renderMs: 388,
      phases: {},
      changed,
    };
  });
  return {
    ok: true,
    outcome: 'BoardDone',
    rendered: true,
    fresh: true,
    file,
    ...(detail && { gen: 2, waitedMs: changed ? 1830 : 0, stale: {} }),
    tab: file,
    viewer,
    cards: all,
  };
}
function loopWait(file: string, viewer: string, scenario: string, repo: string) {
  const waits = mark(file, 'waits');
  const count = Number(read(waits)) + 1;
  writeFileSync(waits, String(count));
  if (scenario === 'interactive-card' && count === 1) {
    const message =
      'Card 0 is interactive (a person may be using it in the viewer), so the other cards are redrawn once input is quiet for a second — the time ran out, so cards other than 0 may still be images from before the save. Call wait again to keep waiting. The rest are also drawn when the card is turned off (focus with index=0 and off=true)';
    return reply({ interactive: 0, message, ...loop(file, viewer, false), ok: false, fresh: false }, 1);
  }
  if (scenario === 'edit-loop') {
    let text = read(file);
    if (count === 2 && text && realpathSync(file) === join(realpathSync(repo), 'app/src/main/kotlin/Screen.kt')) {
      text = text.replace('.padding(', '.paddingg(');
      writeFileSync(file, text);
    }
    const lines = text.split('\n');
    const row = lines.findIndex((line) => line.includes('paddingg'));
    if (row >= 0) {
      const message =
        'e: file://' +
        file +
        ':' +
        (row + 1) +
        ':' +
        (lines[row].indexOf('paddingg') + 1) +
        ' Unresolved reference: paddingg';
      return reply(
        {
          ok: false,
          outcome: 'CompileFailed',
          failure: 'COMPILE',
          message,
          stale: {
            compile: {
              files: [file],
              what: 'The compile failed, so the image you see is from before this save',
              message,
              remedy: 'Fix the source and save again',
              since: '2026-12-10T10:00:00Z',
            },
          },
          compile: { ok: false, exitCode: 'COMPILATION_ERROR', messages: message, ms: 2140, files: [file] },
          totalMs: 2160,
          by: 'agent',
          lines: 6,
          waitedMs: 2150,
          tab: file,
        },
        1,
      );
    }
  }
  return reply(loop(file, viewer, true));
}
function simulate(command: string, given: Data, repo: string, viewer: string, scenario: string) {
  const file =
    given.target ||
    given.file ||
    (given.show === true ? '' : given.show) ||
    given.files?.[0] ||
    '/work/app/src/main/kotlin/Screen.kt';
  const warmed = mark(file, 'warmed'),
    setup = mark(process.env.EVAL_PREVUE_LOG || process.cwd(), 'setup'),
    reread = mark(repo, 'resources');
  if (['unready', 'first-install', 'choose-app'].includes(scenario) && existsSync(warmed)) scenario = 'ready';
  if (scenario === 'first-install' && existsSync(setup)) scenario = 'unready';
  const board = (more: Data = {}, code = 0) =>
    reply(
      {
        ok: true,
        rendered: true,
        fresh: true,
        file,
        viewer,
        ...more,
        cards: cards.map(({ name, device }, index) => ({
          index,
          name,
          rendered: true,
          fresh: 'fresh' in more ? more.fresh : true,
          label: device,
          image,
        })),
      },
      code,
    );
  const warmup = call('warmup', { file });
  if (['unready', 'first-install', 'choose-app'].includes(scenario) && ['show', 'doctor', 'wait'].includes(command)) {
    const first = scenario === 'first-install';
    const apps = [':app', ':wear'];
    const missing = first ? ['toolchain', 'dump', 'server'] : ['dump', 'server'];
    const next = first
      ? { nextCall: call('setup'), thenCall: warmup }
      : scenario === 'choose-app'
      ? {
          nextCall: call('warmup', { file }, 'resourcesFrom', apps),
          module: ':core:ui',
          need: 'choose',
          choose: ['resourcesFrom'],
          resourceApks: apps.map((module) => ({ module, variant: 'debug' })),
        }
      : { nextCall: warmup, resourcesFrom: null };
    return reply(
      withAsk(
        {
          ok: false,
          module: ':app',
          variant: 'debug',
          variantChosenBy: 'fresh',
          toolchain: !first,
          classpath: null,
          server: false,
          missing,
          ...next,
        },
        missing,
        homedir(),
      ),
      3,
    );
  }
  if (command === 'open')
    return reply({
      ok: true,
      viewer,
      ...(scenario === 'not-opened' && {
        opened: false,
        message: 'Use the MCP open tool or run prevue open outside the sandbox.',
      }),
    });
  if (scenario === 'not-opened' && ['show', 'start', 'wait'].includes(command))
    return board({ started: true, opened: false });
  if (
    scenario === 'no-preview' &&
    command === 'show' &&
    statSync(file, { throwIfNoEntry: false })?.isFile() &&
    !readFileSync(file, 'utf8').includes('@Preview')
  )
    return reply({ ok: false, outcome: 'Failed', file, error: basename(file) + ' has no @Preview', viewer }, 1);
  if (scenario === 'selection-empty' && command === 'selection')
    return reply({ ok: false, error: 'Nothing pointed at — ⌥+click in the viewer' }, 1);
  if (scenario === 'resource-stale') {
    const strings = join(repo, 'app/src/main/res/values/strings.xml');
    if (command === 'warmup') writeFileSync(reread, '');
    else if (!existsSync(reread) && existsSync(strings) && !read(strings).includes('name="welcome"')) {
      if (['wait', 'show', 'status', 'board'].includes(command)) {
        const failed = ['wait', 'show'].includes(command);
        return board(
          {
            ...(failed && { ok: false, fresh: null, outcome: 'BoardDone' }),
            stale: {
              resources: {
                files: [strings],
                what: '리소스가 바뀌었어요. 렌더러에 든 리소스 APK는 부트스트랩 때의 것이에요',
                message: 'strings.xml: @string/welcome이(가) 빠졌어요',
                remedy: 'Reload resources with warmup',
              },
            },
          },
          failed ? 1 : 0,
        );
      }
      if (command === 'doctor')
        return reply(
          withAsk(
            {
              ok: false,
              module: ':app',
              variant: 'debug',
              toolchain: true,
              classpath: '/home/.prevue/projects/k/app-debug.json',
              server: true,
              serverStale: ['resources'],
              viewer,
              missing: ['dump'],
              nextCall: warmup,
            },
            ['dump'],
          ),
          1,
        );
    }
  }
  if (loops.includes(scenario) && ['board', 'status', 'show', 'start'].includes(command))
    return reply(loop(file, viewer, false, ['board', 'status'].includes(command)));
  switch (command) {
    case 'wait':
      return ['interactive-card', 'edit-loop'].includes(scenario)
        ? loopWait(file, viewer, scenario, repo)
        : reply(loop(file, viewer, true));
    case 'show':
    case 'start':
    case 'board':
    case 'status':
      return board();
    case 'doctor':
      return reply({ ok: true, module: ':app', variant: 'debug', toolchain: true, server: true, missing: [], viewer });
    case 'selection':
      return reply({ ok: true, file, line: 12, node: 'Text', userChain: ['Greeting', 'Column', 'Text'], image });
    case 'previews':
      return previews(repo, file, given.of);
    case 'card': {
      const index = given.index;
      const base = join(fixtures, cards[index]?.device || 'phone');
      return reply({
        ok: true,
        index,
        ...(loops.includes(scenario) ? { image: base + '.png', thumb: base + '.thumb.png' } : { image }),
        rendered: true,
        fresh: true,
      });
    }
    case 'warmup':
    case 'setup':
      writeFileSync(command === 'warmup' ? warmed : setup, '');
      return reply({
        ok: true,
        outcome: 'Started',
        preparing: [{ command, elapsedSeconds: 0, log: '/home/.prevue/' + command + '-background.log' }],
        ...(command === 'warmup' && { nextCall: call('show', { target: file }) }),
      });
    default:
      return reply({ ok: true });
  }
}
export function run({ command, given, cwd }: Request): Response {
  const repo = repository(command === 'setup' ? process.cwd() : cwd),
    scenario = process.env.EVAL_PREVUE_SCENARIO || 'ready';
  if (scenario === 'denied') {
    record(command, given, repo, { outcome: 'Denied' });
    return { error: 'The user denied permission to call this Prevue tool', code: 'EACCES' };
  }
  const lang = given.lang || process.env.PREVUE_LANG || '';
  const answer = answered(command, simulate(command, given, repo, viewerAt('8801', lang), scenario), lang);
  record(command, given, repo, answer.data ?? {});
  return { answer };
}
if (process.send) {
  process.once('message', (request: Request) => process.send!(run(request)));
  process.send('ready');
}
