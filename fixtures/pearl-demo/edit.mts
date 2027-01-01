import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
const W = 1600,
  H = 1004,
  FPS = 15;
const PROMPT_AT = 11.7;
const HOOK = [
  [322, 322.8, 0.8],
  [334, 334.8, 0.8],
  [346, 346.6, 0.6],
  [374, 375, 1],
];
const STORY = [
  [3, 11.7, 1.5],
  [11.7, 14, 1],
  [14, 110.5, 1.5],
  [110.5, 112.5, 2],
  [112.5, 142.8, 1],
  [142.8, 144.8, 2],
  [144.8, 236, 1.2],
  [236, 282.8, 0.8],
  [282.8, 284.8, 2],
  [284.8, 319.3, 1],
  [319.3, 320.8, 1.5],
  [320.8, 329.7, 0.2],
  [329.7, 331.2, 1.5],
  [331.2, 342, 0.2],
  [342, 343.5, 1.5],
  [343.5, 354, 0.2],
  [354, 355.5, 1.5],
  [355.5, 366.3, 0.2],
  [366.3, 368.8, 4],
];
const GOALS = [
  'Read the design and plan the Home screen',
  'Draw the cup — straw, ice and pearls',
  'Build the drink card — flavor color, cup, name, price',
  'Assemble the screen — header, picks, chips, grid, nav',
  'Check it on phone, foldable and tablet',
];
const DONE = [
  'Design read — three pieces planned',
  'Cup matches the design',
  'Drink card matches the design',
  'Home screen matches the design',
  'Works on every screen',
];
const DONE_AT = [99.2, 114.8, 188.4, 315.2, 368.8];
const HOOK_LINE = 'Built from one prompt — now on every screen';
const DEVICES: Record<string, string> = {
  s26: 'Galaxy S26',
  duo: 'iPhone Duo',
  tablet: 'Pixel Tablet',
  pixel9: 'Pixel 9',
  fold8: 'Galaxy Z Fold8',
};
const SANS = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const INK = '#1D1B19',
  SUB = '#6E6A64',
  ORANGE = '#D97757',
  BODY = '#C15F3C';
function run(name: string, ...args: string[]) {
  execFileSync(name, args, { stdio: ['ignore', 'ignore', 'inherit'] });
}
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function sentence(s: string) {
  let t = s
    .trim()
    .split('\n')[0]
    .replace(/[*\x60_]/g, '');
  t = t.match(/^(.+?[.!?])(?:\s|$)/)?.[1] ?? t;
  return t.length > 78
    ? t
        .slice(0, 78)
        .replace(/ [^ ]*$/, '')
        .replace(/[,;:]+$/, '') + '…'
    : t;
}
type Action = [string, string];
function action(name: string, { file_path = '', command = '' }: Record<string, string>): Action | undefined {
  const file = basename(file_path);
  if (name === 'Artifact') return ['look', 'Reading the design'];
  if (name === 'Write') return ['type', 'Writing ' + file];
  if (name === 'Edit') return ['type', 'Fixing ' + file];
  if (name === 'Read') return ['look', file.endsWith('.png') ? 'Looking at the render' : 'Reading ' + file];
  if (name !== 'Bash') return;
  const d = command.match(/--device\s+(\w+)/)?.[1];
  if (d) return ['look', 'Checking ' + (DEVICES[d] ?? d) + (command.includes('--folded') ? ' · folded' : '')];
  if (/prevue\S*\s+(show|wait|start|reload|render|card)\b/.test(command)) return ['draw', 'Rendering it in Prevue'];
  if (command.includes('.kt') && />>|> /.test(command)) return ['type', 'Editing the code'];
}
export function captions(log: string) {
  let start: number | undefined;
  const out: { at: number; kind: string; text: string }[] = [];
  for (const line of log.split('\n')) {
    if (!line.trim()) continue;
    const { timestamp, message, type } = JSON.parse(line);
    if (!timestamp) continue;
    const time = Date.parse(timestamp),
      content = message?.content;
    if (start === undefined) {
      if (type === 'user' && typeof content === 'string') start = time;
      continue;
    }
    if (type !== 'assistant' || !Array.isArray(content)) continue;
    const at = (time - start) / 1000 + PROMPT_AT;
    for (const c of content) {
      const pair =
        c.type === 'text' && c.text.trim()
          ? ['think', sentence(c.text)]
          : c.type === 'tool_use'
          ? action(c.name, c.input ?? {})
          : undefined;
      if (pair) out.push({ at, kind: pair[0], text: pair[1] });
    }
  }
  return out;
}
function mascot(kind: string, f: number, x: number, y: number, k: number) {
  const r = (rx: number, ry: number, w: number, h: number, c: string, extra = '') =>
    `<rect x="${x + rx * k}" y="${y + ry * k}" width="${w * k}" height="${h * k}" fill="${c}"${extra}/>`;
  const circ = (cx: number, cy: number, rr: number, extra: string) =>
    `<circle cx="${x + cx * k}" cy="${y + cy * k}" r="${rr * k}" ${extra}/>`;
  let out = r(20, 10, 130, 72, BODY) + [30, 42, 120, 132].map((lx) => r(lx, 82, 8, 24, BODY)).join('');
  if (kind === 'think') {
    out +=
      r(0, 50, 20, 20, BODY) +
      r(150, 30, 20, 20, BODY) +
      r(140, 40, 12, 12, BODY) +
      r(44, 21, 8, 16, '#111') +
      r(124, 21, 8, 16, '#111');
    const style = 'fill="#fff" stroke="#CFC9C0" stroke-width="1.2"';
    out +=
      circ(166, 2, 4, style) +
      circ(178, -10, 6, style) +
      r(176, -46, 66, 30, '#fff', ' rx="8" stroke="#CFC9C0" stroke-width="1.2"');
    for (let i = 0; i <= f % 3; i++) out += circ(193 + i * 16, -31, 4, `fill="${SUB}"`);
  } else if (kind === 'type') {
    const down = f % 2;
    out +=
      r(0, 56 + down * 8, 20, 20, BODY) +
      r(150, 64 - down * 8, 20, 20, BODY) +
      r(40, 37, 8, 16, '#111') +
      r(120, 37, 8, 16, '#111') +
      r(4, 84, 162, 22, '#3B3A38', ' rx="3"');
    for (let row = 0; row < 2; row++)
      for (let c = 0; c < 9; c++)
        out += r(
          10 + c * 17.5,
          88 + row * 9,
          14,
          6,
          row === down && c === (down ? 2 : 6) ? ORANGE : '#8A8680',
          ' rx="1"'
        );
  } else {
    const side = f % 2 ? 1 : -1,
      lx = 196 + 10 * side;
    out +=
      r(0, 50, 20, 20, BODY) +
      r(150, 40, 20, 20, BODY) +
      r(44 + 4 * side, 29, 8, 20, '#111') +
      r(124 + 4 * side, 29, 8, 20, '#111');
    out += `<line x1="${x + 168 * k}" y1="${y + 50 * k}" x2="${x + (lx - 10) * k}" y2="${
      y + 30 * k
    }" stroke="#6E6A64" stroke-width="${6 * k}" stroke-linecap="round"/>`;
    out += circ(lx, 18, 16, `fill="#fff" fill-opacity=".55" stroke="#6E6A64" stroke-width="${5 * k}"`);
  }
  return out;
}
function popup(
  step: number,
  done: number,
  fill: number,
  line: string,
  checked: boolean,
  pop: number,
  thought: string,
  alpha: number,
  kind: string,
  a: number,
  op: number
) {
  const w = 1024,
    h = 132,
    x = (W - w) / 2,
    y = H - h - 34 + Math.round((1 - op) * 18),
    tx = x + 150;
  let segs = '';
  for (let i = 0; i < GOALS.length; i++) {
    const sx = tx + 108 + i * 34;
    segs += `<rect x="${sx}" y="${y + 25}" width="30" height="5" rx="2.5" fill="${INK}" fill-opacity=".14"/>`;
    const v = i < done ? 1 : i === done ? fill : 0;
    if (v > 0)
      segs += `<rect x="${sx}" y="${y + 25}" width="${(30 * v).toFixed(1)}" height="5" rx="2.5" fill="${ORANGE}"/>`;
  }
  const check = checked
    ? `<g transform="translate(${tx + 13} ${
        y + 64
      }) scale(${pop})"><circle r="13" fill="${ORANGE}"/><path d="M-6 0 L-2 4.5 L6.5 -5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>`
    : '';
  return `<g opacity="${op.toFixed(
    2
  )}"><defs><filter id="sh" x="-10%" y="-30%" width="120%" height="180%"><feDropShadow dx="0" dy="10" stdDeviation="16" flood-color="#000" flood-opacity=".35"/></filter></defs>
 <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="#fff" fill-opacity=".95" filter="url(#sh)"/>
 ${mascot(kind, a, x + 22, y + 46, 0.5)}
 <text x="${tx}" y="${
    y + 32
  }" font-family="${SANS}" font-size="15" font-weight="bold" letter-spacing="1" fill="${SUB}">STEP ${step + 1} OF ${
    GOALS.length
  }</text>
 ${segs}${check}
 <text x="${tx + (checked ? 36 : 0)}" y="${
    y + 72
  }" font-family="${SANS}" font-size="27" font-weight="bold" fill="${INK}">${esc(line)}</text>
 ${
   thought
     ? `<text x="${tx}" y="${y + 108}" font-family="${SANS}" font-size="20" fill="${SUB}" fill-opacity="${alpha.toFixed(
         2
       )}">“${esc(thought)}”</text>`
     : ''
 }</g>`;
}
function clock(t: number) {
  if (t < 0) return '';
  return `<rect x="${W - 176}" y="24" width="152" height="54" rx="16" fill="#fff" fill-opacity=".95"/>
 <text x="${W - 158}" y="58" font-family="${SANS}" font-size="14" fill="${SUB}">real time</text>
 <text x="${
   W - 40
 }" y="60" text-anchor="end" font-family="${SANS}" font-size="24" font-weight="bold" fill="${INK}">${Math.floor(
    t / 60
  )}:${String(Math.floor(t % 60)).padStart(2, '0')}</text>`;
}
function round(n: number) {
  return n % 1 === 0.5 && Math.floor(n) % 2 === 0 ? Math.floor(n) : Math.round(n);
}
function cut(src: string, tmp: string, n: number, [start, end, secs]: number[]) {
  const span = end - start,
    count = Math.max(1, round(secs * FPS)),
    moved = secs >= span ? Math.max(1, round(span * FPS)) : count;
  const seg = join(tmp, 'seg' + n),
    speed = (span * FPS) / moved;
  mkdirSync(seg);
  run(
    'ffmpeg',
    '-v',
    'error',
    '-ss',
    String(start),
    '-t',
    String(span),
    '-i',
    src,
    '-vf',
    `setpts=PTS/${speed},fps=${FPS},scale=${W}:${H}:flags=lanczos`,
    '-frames:v',
    String(moved),
    join(seg, '%04d.png')
  );
  const got = readdirSync(seg).sort();
  return Array.from({ length: count }, (_, i) => ({
    file: join(seg, got[Math.min(i, got.length - 1)]),
    t: start + (Math.min(i, moved - 1) * speed) / FPS,
  }));
}
function render(src: string, log: string, out: string, tmp: string) {
  const events = captions(readFileSync(log, 'utf8'));
  const frames = HOOK.flatMap((c, i) => cut(src, tmp, i, c)),
    start = frames.length;
  frames.push(...STORY.flatMap((c, i) => cut(src, tmp, 100 + i, c)));
  const last = frames.at(-1)!.file,
    k = round(0.3 * FPS),
    final = join(tmp, 'final');
  for (let i = 1; i <= k; i++) {
    const file = join(tmp, 'fade' + i + '.png'),
      r = i / (k + 1);
    run(
      'ffmpeg',
      '-v',
      'error',
      '-i',
      last,
      '-i',
      frames[0].file,
      '-filter_complex',
      `blend=all_expr='A*(1-${r})+B*${r}'`,
      '-frames:v',
      '1',
      file
    );
    frames.push({ file, t: NaN });
  }
  mkdirSync(final);
  const seen: number[] = [],
    cache = new Map<string, string>();
  let shown = '',
    held = 2 * FPS,
    fade = 4;
  const names = frames.map(({ file, t }, i) => {
    const a = Math.floor(i / 4);
    let body;
    if (i >= start && Number.isFinite(t)) {
      const done = DONE_AT.filter((d) => t >= d).length,
        begin = DONE_AT[done - 1] ?? PROMPT_AT;
      const fill = done === GOALS.length ? 0 : Math.max(0, (t - begin) / (DONE_AT[done] - begin));
      while (seen.length < done) seen.push(i);
      const recent = seen.findLastIndex((frame) => i - frame < round(0.8 * FPS));
      const step = recent >= 0 ? recent : Math.min(done, GOALS.length - 1);
      const checked = recent >= 0 || done === GOALS.length;
      const pop = recent < 0 ? 1 : [0, 0.6, 1.2, 1.08, 1][Math.min(4, i - seen[recent])];
      const latest = events.findLast((e) => e.kind === 'think' && e.at <= t);
      if (latest && latest.text !== shown && held >= 2 * FPS) {
        shown = latest.text;
        held = fade = 0;
      }
      held++;
      fade++;
      const act = events.findLast((e) => e.kind !== 'think' && e.at <= t);
      const kind = latest && t - latest.at < 1.5 ? 'think' : act?.kind === 'type' ? 'type' : 'look';
      body =
        popup(
          step,
          done,
          fill,
          checked ? DONE[step] : GOALS[step],
          checked,
          pop,
          shown,
          Math.min(1, fade / 4),
          kind,
          a,
          Math.min(1, (i - start + 1) / 3)
        ) + clock(t - PROMPT_AT);
    } else
      body = popup(
        GOALS.length - 1,
        GOALS.length,
        1,
        HOOK_LINE,
        true,
        1,
        '',
        1,
        'look',
        a,
        i < start ? Math.min(1, (i + 1) / 3, (start - i) / 3) : 1
      );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${body}</svg>`;
    if (!cache.has(svg)) {
      const path = join(tmp, 'ov' + cache.size);
      writeFileSync(path + '.svg', svg);
      run('rsvg-convert', '-o', path + '.png', path + '.svg');
      cache.set(svg, path + '.png');
    }
    const name = join(final, String(i).padStart(4, '0') + '.png');
    run(
      'ffmpeg',
      '-v',
      'error',
      '-i',
      file,
      '-i',
      cache.get(svg)!,
      '-filter_complex',
      'overlay',
      '-frames:v',
      '1',
      name
    );
    return name;
  });
  for (const q of [65, 60, 55]) {
    run(
      'img2webp',
      '-loop',
      '0',
      '-lossy',
      '-q',
      String(q),
      '-m',
      '6',
      '-exact',
      '-d',
      String(round(1000 / FPS)),
      ...names,
      '-o',
      out
    );
    const size = statSync(out).size / 1048576;
    if (size <= 9 || q === 55) {
      console.log(`${out}  ${names.length}프레임 ${(names.length / FPS).toFixed(1)}초 q${q} ${size.toFixed(2)}MB`);
      break;
    }
  }
  if (process.env.PEARL_EDIT_FRAMES) cpSync(final, process.env.PEARL_EDIT_FRAMES, { recursive: true });
}
if (import.meta.main) {
  if (process.argv.length !== 5) {
    console.error('node fixtures/pearl-demo/edit.mts <녹화.mp4> <세션.jsonl> <출력.webp>');
    process.exit(1);
  }
  const tmp = mkdtempSync(join(tmpdir(), 'pearl-edit-'));
  try {
    render(process.argv[2], process.argv[3], process.argv[4], tmp);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
