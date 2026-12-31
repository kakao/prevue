import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentInput } from '@prevue/agent';
import { stream } from './fixture_http.mts';
import { delay, signal as abort, capture, elapsed, median, now } from './measure.mts';
import type { Bench } from './nfr_bench.mts';

export function seeded(seed: number) {
  if (!Number.isSafeInteger(seed)) throw new Error('Invalid seed');
  const state = new Uint32Array(624);
  const words = [Math.abs(seed) >>> 0];
  if (Math.abs(seed) >= 2 ** 32) words.push(Math.floor(Math.abs(seed) / 2 ** 32));
  const mix = (x: number, k: number) => Math.imul(x ^ (x >>> 30), k);
  state[0] = 19650218;
  for (let i = 1; i < 624; i++) state[i] = mix(state[i - 1], 1812433253) + i;
  let pos = 1;
  function step(k: number, offset: number) {
    state[pos] = (state[pos] ^ mix(state[pos - 1], k)) + offset;
    if (++pos === 624) {
      state[0] = state[623];
      pos = 1;
    }
  }
  for (let i = 0; i < 624; i++) step(1664525, words[i % words.length] + (i % words.length));
  for (let i = 0; i < 623; i++) step(1566083941, -pos);
  state[0] = 0x80000000;
  pos = 0;
  function bits(n: number) {
    const x = (state[pos] & 0x80000000) | (state[(pos + 1) % 624] & 0x7fffffff);
    let y = (state[pos] = state[(pos + 397) % 624] ^ (x >>> 1) ^ (x & 1 ? 0x9908b0df : 0));
    pos = (pos + 1) % 624;
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    return (y ^ (y >>> 18)) >>> (32 - n);
  }
  function choice<T>(list: readonly T[]) {
    if (!list.length) throw new Error('Empty choice');
    let i;
    do {
      i = bits(32 - Math.clz32(list.length));
    } while (i >= list.length);
    return list[i];
  }
  return { random: () => (bits(27) * 67108864 + bits(26)) / 9007199254740992, choice };
}

type Bounds = [number, number, number, number];
type View = { bounds: Bounds; name: string; fileName: string; children?: View[]; lineNumber: number };
function screen(tree: { imageSize?: number[]; composeViewInfo?: View[] }) {
  const stack = tree.imageSize ? [...(tree.composeViewInfo ?? [])] : [];
  const nodes: View[] = [];
  while (stack.length) {
    const view = stack.pop()!;
    if (view.bounds[2] > view.bounds[0] && view.bounds[3] > view.bounds[1]) nodes.push(view);
    stack.push(...(view.children ?? []));
  }
  const has = (name: string) => nodes.some((v) => v.fileName === 'PearlApp.kt' && v.name === name);
  const list = has('PearlScreen'),
    detail = has('DrinkDetailScreen');
  const main = nodes.filter((v) => v.fileName === 'PearlScreen.kt');
  const cards = [
    ...new Map(main.filter((v) => v.name === 'DrinkCard').map((v) => [String(v.bounds), v.bounds])).values(),
  ].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const grid = main.find((v) => v.name === 'LazyVerticalGrid')?.bounds;
  const full = cards.filter((b) => grid && b[1] >= grid[1] && b[3] <= Math.min(grid[3], tree.imageSize![1]));
  const back = nodes.find((v) => v.fileName === 'DrinkDetailScreen.kt' && v.name === 'BackButton');
  return {
    name: list ? (detail ? 'both' : 'list') : detail ? 'detail' : 'none',
    cards,
    full,
    back: back?.bounds,
    line: back?.lineNumber,
  };
}
type Screen = ReturnType<typeof screen>;
async function current(b: Bench) {
  const { treeUrl } = await b.post('/viewer/catchup', {});
  if (!treeUrl) throw new Error('catchup 이 treeUrl 을 안 줬다');
  return screen(await b.get(treeUrl));
}
async function settle(b: Bench, timeout = 8000) {
  const t = now();
  let last = '';
  while (elapsed(t) < timeout) {
    const s = await current(b).catch(() => null);
    const key = s && JSON.stringify([s.name, s.cards, s.back]);
    if (s && key === last) return s;
    last = key ?? '';
    await delay(300);
  }
}
async function saved(b: Bench, path: string) {
  const { code, out } = await b.request('wait', { files: [path] }, 90);
  if (!code) return;
  if (code === 1) {
    const result = JSON.parse(out.trim().split('\n').at(-1)!);
    if (result.interactive != null && result.cards?.[result.interactive]?.rendered === true) return;
  }
  throw new Error(`wait 종료 ${code} ${out.slice(-300)}`);
}

async function operations(b: Bench, file: string, seed: number) {
  const fails: string[] = [],
    scrolls = { still: 0, moved: 0 };
  const { random, choice } = seeded(seed);
  let cur = await current(b);
  if (!['list', 'detail'].includes(cur.name)) throw new Error('스트림: 처음 화면이 목록 · 상세가 아니다');
  const chain: string[] = [];
  let before = '';
  const touch = async (args: AgentInput<'touch'>) => {
    const { code, out } = await b.request('touch', args, 90);
    if (code) throw new Error(`종료 ${code} ${out.slice(-300)}`);
  };
  for (let i = 1; i <= b.a.ops; i++) {
    const burst = random() < 0.25,
      viewer = random() < 0.5,
      r = random();
    const kind =
      r < 0.08
        ? choice(['save-lit', 'save-comp'] as const)
        : cur.name !== 'list'
        ? 'back'
        : r < 0.55
        ? 'tap'
        : r < 0.85
        ? 'scroll'
        : 'long';
    const op = `${seed}#${i} ${kind}/${viewer ? 'viewer' : 'sdk'}${burst ? '/burst' : ''}`;
    let expect = 'list';
    let valid = (_: Screen) => true;
    try {
      if (kind === 'tap' || kind === 'long' || kind === 'back') {
        const back = kind === 'back';
        const box = back ? cur.back : cur.full.length && choice(cur.full);
        if (!box) {
          cur = await current(b);
          continue;
        }
        const x = Math.floor((box[0] + box[2]) / 2),
          y = Math.floor((box[1] + box[3]) / 2);
        if (back) valid = (s) => !before || String(s.cards) === before;
        else {
          before = String(cur.cards);
          expect = 'detail';
        }
        const action = back ? 'tap' : kind;
        if (viewer) await b.post('/viewer/touch', { x, y, type: action });
        else if (back && random() < 0.5) await touch({ at: 'DrinkDetailScreen.kt:' + cur.line, noSettle: burst });
        else await touch({ x, y, action, noSettle: burst });
      } else if (kind === 'scroll') {
        const dy = choice([-1, 1]) * choice([300, 700, 1400]);
        if (viewer) {
          for (let k = 0; k < 4; k++) await b.post('/viewer/wheel', { x: 470, y: 1200, dx: 0, dy: dy / 4 });
        } else {
          const clamp = (y: number) => Math.max(300, Math.min(1900, y));
          const start = clamp(1200 + dy / 2),
            end = clamp(start - dy);
          try {
            await touch({ x: 470, y: start, action: 'press', noSettle: true });
            for (let k = 1; k <= 6; k++)
              await touch({ x: 470, y: start + Math.floor(((end - start) * k) / 6), action: 'drag', noSettle: true });
          } finally {
            await touch({ x: 470, y: end, action: 'release', noSettle: burst });
          }
        }
      } else {
        const text = readFileSync(file, 'utf8');
        writeFileSync(
          file,
          kind === 'save-lit'
            ? text.replace(/fontSize = (28|29)\.sp/, (_, n) => 'fontSize = ' + (57 - +n) + '.sp')
            : text.replace(/\n(?:\/\/ nfr stream \d+)?\n*$/, '') + `\n// nfr stream ${i}\n`
        );
        await saved(b, file);
        before = '';
        valid = (s) => !!s.cards.length && s.cards[0][1] < 400;
      }
    } catch (error) {
      abort.throwIfAborted();
      fails.push(op + ' — 조작 예외 ' + error);
    }
    if (burst && random() < 0.6 && i < b.a.ops) {
      cur.name = expect;
      chain.push(op);
      continue;
    }
    const s = await settle(b);
    const stable = s && ['list', 'detail'].includes(s.name);
    if (!stable || (!chain.length && (s.name !== expect || !valid(s))))
      fails.push(`${op} — 기대 ${chain.length ? '정착' : expect}, 실제 ${s?.name} ${chain}`);
    else if (!chain.length && kind === 'scroll') scrolls[String(s.cards) === String(cur.cards) ? 'still' : 'moved']++;
    if (chain.length) {
      chain.length = 0;
      before = '';
    }
    cur = stable ? s : await current(b);
    if (i % 50 === 0) console.error(`  스트림 시드 ${seed} #${i} 실패 ${fails.length}`);
  }
  return { fails, scrolls };
}
export function serverPid(log: string) {
  try {
    return readFileSync(log.replace(/\.log$/, '.pid'), 'utf8').trim() || null;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}
async function footprint(pid: string | null) {
  if (!pid) return null;
  const { stdout } = await capture('footprint', ['-p', pid], { timeout: 30000, signal: abort });
  const m = /Footprint: ([\d.]+) (KB|MB|GB)/.exec(stdout);
  return m ? Math.round(+m[1] * (m[2] === 'KB' ? 1 / 1024 : m[2] === 'GB' ? 1024 : 1)) : null;
}
type Sample = {
  footprintMb?: number | null;
  step?: string;
  round?: number;
  rssMb?: number;
  heapUsedMb?: number;
  error?: string;
};
const sizes = ['fold8', 'ultra', '1600x1600', 'save'];
export async function measureFixture(b: Bench, kind: 'big' | 'stream') {
  const big = kind === 'big';
  const { a } = b;
  const label = big ? '큰 기기' : '스트림';
  const from = 'maxOf(2, (width - 48) / 220)',
    to = 'maxOf((width - 48) / 220, 2)';
  const file = join(b.spike, 'PearlScreen.kt');
  b.description = [
    big
      ? `- 큰 기기: \`fixtures/pearl\` \`AdaptivePreviews.kt\` 카드 0 인터랙티브 · \`/stream\` 연 채 · fold8 → ultra → 1600x1600 고르기 + 저장 ${
          a.bigRounds
        }바퀴 · 고를 때마다 ${a.quiet.toFixed(1)}초 쉬고 footprint.`
      : `- 스트림: \`fixtures/pearl\` \`PearlApp.kt\` 카드 0 인터랙티브 · \`/stream\` 연 채 · 시드 ${a.seeds} × 조작 ${a.ops}번 · footprint ${a.every}초마다.`,
  ];
  if (!big) copyFileSync(join(dirname(a.file), 'PearlScreen.kt'), file);
  else if (a.bigRounds <= 10 || b.text.split(from).length !== 2 || b.text.includes(to))
    throw new Error('큰 기기: --big-rounds 는 10보다 커야 하고 저장할 조각이 한 번만 있어야 한다');
  await b.start();
  async function focus(extra = {}) {
    const result = await b.post('/focus', { index: 0, on: true, by: 'nfr', ...extra });
    if (result.error || result.ok === false) throw new Error(JSON.stringify(result).slice(-400));
  }
  await focus();
  const start = now();
  if (big) {
    while (!(await b.get('/board')).cards?.[0]?.rendered || (await b.get('/status')).interactive == null) {
      if (elapsed(start) > 60000) throw new Error('큰 기기: 인터랙티브 첫 장이 60초 안에 오지 않았다');
      await delay(200);
    }
  } else if (!['list', 'detail'].includes((await settle(b, 60000))?.name ?? ''))
    throw new Error('스트림: 인터랙티브 화면이 정착하지 않았다');
  const pid = () => serverPid(b.log);
  const original = pid(),
    off = b.offset();
  const fails: string[] = [],
    samples: Sample[] = [];
  const scrolls = { still: 0, moved: 0 };
  const controller = new AbortController();
  const signal = AbortSignal.any([abort, controller.signal]);
  let frames = 0;
  async function watch() {
    while (!signal.aborted) {
      try {
        await stream(
          b.port,
          '/stream',
          (chunk) => {
            frames += chunk.toString('latin1').split('Content-Type: image/').length - 1;
          },
          signal
        );
      } catch {
        if (!signal.aborted) await sleep(500, null, { signal }).catch(() => {});
      }
    }
  }
  async function sample() {
    while (!signal.aborted && !big) {
      await sleep(a.every * 1000, null, { signal }).catch(() => {});
      if (signal.aborted) return;
      try {
        const { rssMb, heapUsedMb } = (await b.get('/status')).memory;
        samples.push({ footprintMb: await footprint(pid()), rssMb, heapUsedMb });
      } catch (error) {
        samples.push({ error: String(error) });
      }
    }
  }
  const jobs = [watch(), sample()];
  let t;
  try {
    if (big) await delay(a.quiet * 1000);
    t = now();
    if (!big) {
      for (const seed of a.seeds.split(',')) {
        const result = await operations(b, file, Number(seed));
        fails.push(...result.fails);
        scrolls.still += result.scrolls.still;
        scrolls.moved += result.scrolls.moved;
      }
    } else
      for (let round = 1; round <= a.bigRounds; round++) {
        for (const step of sizes) {
          try {
            if (step === 'save') {
              b.text = b.text.includes(from) ? b.text.replace(from, to) : b.text.replace(to, from);
              writeFileSync(b.file, b.text);
              await saved(b, b.file);
            } else await focus(step.includes('x') ? { size: step } : { device: step });
          } catch (error) {
            abort.throwIfAborted();
            fails.push(`${round} ${step} — ${error}`);
          }
          await delay(a.quiet * 1000);
          samples.push({ round, step, footprintMb: await footprint(pid()).catch(() => null) });
        }
      }
  } finally {
    controller.abort();
    await Promise.all(jobs);
  }
  const exceptions = b.logs(off).filter((line) => /Exception|Error|at [a-z]+\.[A-Za-z.]+\(/.test(line));
  const restarted = !original || pid() !== original;
  const seconds = Math.round(elapsed(t) / 1000);
  const foot = samples.flatMap((s) => s.footprintMb || []);
  const tail = samples.flatMap((s) => (s.footprintMb && (!big || s.round! > a.bigRounds - 10) ? [s.footprintMb] : []));
  b.raw[kind] = {
    samples,
    frames,
    fails,
    logExceptions: exceptions.slice(0, 50),
    restarted,
    seconds,
    ...(!big && { scrolls }),
  };
  const ops = () =>
    b.row(
      big ? 'NFR-6 큰 기기 조작' : 'NFR-6 스트림 조작',
      fails.length + exceptions.length + Number(restarted),
      `실패 ${fails.length} ${fails.slice(0, 3)} · 로그 예외 줄 ${exceptions.length} · 서버 재시작 ${
        restarted ? '있음' : '없음'
      }`
    );
  if (!frames || !tail.length) {
    ops();
    throw new Error(`${label}: 프레임 ${frames} · footprint 표본 ${foot.length} — 잴 수 없었다`);
  }
  if (big) {
    const peaks = sizes.map(
      (step) => step + ' ' + Math.max(0, ...samples.filter((s) => s.step === step).map((s) => s.footprintMb || 0))
    );
    b.row(
      'NFR-6 큰 기기',
      median(tail),
      `뒤 10바퀴 표본 ${tail.length}개 · 처음 ${foot[0]} → 끝 ${foot.at(-1)}MB · 잃은 표본 ${
        samples.length - foot.length
      } · ${seconds}초`
    );
    b.row('NFR-6 큰 기기 봉우리', Math.max(...foot), `프레임 ${frames}장 · 단계별 최대 ${peaks.join(' · ')}`);
  } else {
    const rss = samples.flatMap((s) => s.rssMb || []);
    b.row(
      'NFR-6 스트림',
      median(foot),
      `표본 ${foot.length}개(${a.every}초마다) · 처음 ${foot[0]} → 끝 ${foot.at(-1)}MB · RSS 중앙값 ${median(
        rss
      )} · 최대 ${Math.max(...rss)}MB · 기준 G1 1,415MB(10-08)`
    );
    b.row(
      'NFR-6 스트림 봉우리',
      Math.max(...foot),
      `프레임 ${frames}장 · ${seconds}초 · 스크롤 움직임 ${scrolls.moved} · 안 움직임(끝) ${scrolls.still}`
    );
  }
  ops();
}
