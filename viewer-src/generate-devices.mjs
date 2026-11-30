import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const root = dirname(fileURLToPath(import.meta.url));
const specs = resolve(root, '../plugin/devices');
const schemaFile = 'device.schema.json';
const target = resolve(root, 'src/runtime/devices.ts');

const dp = (px, dpi) => Math.round(px / dpi * 160 * 100) / 100;
const corners = value => Array.isArray(value) ? value : [value, value, value, value];

async function validator() {
  const validate = new Ajv({ strictTypes: false }).compile(JSON.parse(await readFile(resolve(specs, schemaFile), 'utf8')));
  const reason = e => e.keyword === 'additionalProperties' ? `모르는 필드 ${e.params.additionalProperty}`
    : e.keyword === 'required' ? `${e.params.missingProperty} 가 없다`
    : e.keyword === 'false schema' ? '이 기기에는 두지 않는 필드다'
    : e.keyword === 'enum' ? `${e.params.allowedValues.join(' · ')} 중 하나다`
    : e.keyword === 'const' ? `${JSON.stringify(e.params.allowedValue)} 만 받는다`
    : e.message;
  return (spec, where) => {
    if (validate(spec)) return;
    const e = validate.errors[0];
    throw Error(`${where}${e.instancePath.replaceAll('/', '.')}: ${reason(e)} — ${schemaFile}`);
  };
}

function measuredRadius(screen, dpi, ios, where) {
  const found = new Set(), postures = Object.entries(screen.postures);
  for (const [name, posture] of postures) {
    const c = posture.cornerRadius;
    if (c === undefined) continue;
    const at = `${where}.postures.${name}.cornerRadius`;
    if (ios) { found.add(JSON.stringify(corners(c.pt))); continue; }
    if (Array.isArray(c.px) !== Array.isArray(c.dp)) throw Error(`${at}: px 와 dp 의 모양이 다르다`);
    const dps = corners(c.dp);
    corners(c.px).forEach((v, i) => { if (Math.abs(dp(v, dpi) - dps[i]) > .01) throw Error(`${at}: px ÷ 밀도가 dp 와 다르다`); });
    found.add(JSON.stringify(dps));
  }
  const have = postures.filter(([, posture]) => posture.cornerRadius !== undefined).length;
  if (have && have !== postures.length) throw Error(`${where}: 모서리 반경이 일부 자세에만 있다`);
  if (found.size > 1) throw Error(`${where}: 자세마다 모서리 반경이 다르다 ${[...found]}`);
  return found.size ? JSON.parse([...found][0]) : undefined;
}

function cutout(raw, where, size) {
  const box = raw.box;
  if (box.notch !== undefined && box.notch > Math.min(box.w, box.h) / 2) throw Error(`${where}.box.notch: 반경은 짧은 변의 절반 이하다`);
  if (raw.holes === undefined) return { box, draw: [box] };
  const [W, H] = size, x = box.x ?? .5, near = .01;
  const area = box.edge === 'right' ? { l: W - box.y - box.h, t: x * H - box.w / 2, r: W - box.y, b: x * H + box.w / 2 }
    : box.edge === 'bottom' ? { l: x * W - box.w / 2, t: H - box.y - box.h, r: x * W + box.w / 2, b: H - box.y }
    : { l: x * W - box.w / 2, t: box.y, r: x * W + box.w / 2, b: box.y + box.h };
  const draw = raw.holes.map((hole, i) => {
    const { cx, cy, d } = hole, r = d / 2;
    if (cx - r < area.l - near || cy - r < area.t - near || cx + r > area.r + near || cy + r > area.b + near) throw Error(`${where}.holes[${i}]: 구멍이 배제 상자 안에 들지 않는다`);
    return { w: d, h: d, y: cy - r, x: cx / W, ...hole.lens ? { lens: true } : {} };
  });
  return { box, draw };
}

function body(raw, where, measured, size) {
  const bezel = typeof raw.bezel === 'object' ? raw.bezel : { side: raw.bezel };
  if (bezel.ends !== undefined && bezel.ends < bezel.side) throw Error(`${where}.bezel: ends 가 side 보다 얇다`);
  if (measured !== undefined && 'radius' in raw) throw Error(`${where}: radius 가 measured 에도 look 에도 있다`);
  if (measured === undefined && !('radius' in raw)) throw Error(`${where}: radius 가 없다`);
  const cutouts = raw.cutouts.map((entry, i) => cutout(entry, `${where}.cutouts[${i}]`, size));
  const btn = raw.btn.map(([side, at, len]) => ({ side, at, len }));
  while (btn.length < 5) { const last = btn[btn.length - 1]; btn.push({ side: last.side, at: last.at + last.len, len: 0 }); }
  return { bezel: bezel.side, ...bezel.ends === undefined ? {} : { ends: bezel.ends }, ...raw.home ? { home: true } : {}, radius: measured ?? corners(raw.radius), cuts: cutouts.map(c => c.box), cams: cutouts.flatMap(c => c.draw), btn };
}

function plate(look) {
  const { axis, gap, blur } = look.hinge;
  return { thickness: look.thickness, gap, axis, ...blur ? { blur: true } : {} };
}

export function deviceTable(specList) {
  const devices = specList.map(spec => {
    const where = spec.id;
    const m = spec.measured, screens = m.screens, folds = 'cover' in screens, look = spec.look;
    const dpiOf = key => screens[key].dpi ?? m.dpi;
    const cutIn = screen => Object.fromEntries(Object.entries(screen.postures).map(([name, posture]) => {
      const edges = posture.insets ? posture.insets.displayCutout?.dp ?? {} : { ...posture.safeArea, bottom: 0 };
      return [name, `${edges.top || edges.bottom ? 'w' : ''}${edges.left || edges.right ? 'h' : ''}`];
    }));
    const panel = key => {
      const s = screens[key], dpi = dpiOf(key), out = { w: dp(s.widthPx, dpi), h: dp(s.heightPx, dpi), cutIn: cutIn(s) };
      if (s.hingePx !== undefined) out.hinge = dp(s.hingePx, dpi);
      if (Object.keys(s.postures).length === 1) out.fixed = true;
      return out;
    };
    const states = folds ? ['cover', 'open'] : ['open'], entry = { name: spec.label, short: look.short, fold: folds };
    for (const key of states) entry[key] = panel(key);
    entry.look = Object.fromEntries(states.map(key => [key, { tone: look.tone, ...body(look[key], `${where}.look.${key}`, measuredRadius(screens[key], dpiOf(key), look.bar === 'ios', `${where}.measured.screens.${key}`), [entry[key].w, entry[key].h]) }]));
    if (folds) entry.plate = plate(look);
    return { order: spec.order, id: spec.id, entry };
  }).sort((a, b) => a.order - b.order);
  const ids = devices.map(d => d.id);
  if (new Set(ids).size !== ids.length) throw Error('기기 id 가 겹친다');
  const table = Object.fromEntries(devices.map(d => [d.id, d.entry]));
  const lineOf = d => d.entry.name.split(' ')[0];
  for (const d of devices) {
    const short = d.entry.short;
    if (short === lineOf(d) || short.startsWith(`${lineOf(d)} `)) throw Error(`${d.id}.look.short: 묶음 이름 ${lineOf(d)} 로 시작한다 — 메뉴의 묶음 머리가 이미 그 이름이다`);
  }
  const menu = [...new Set(devices.map(lineOf))].map(group => ({ group, ids: devices.filter(d => lineOf(d) === group).map(d => d.id) }));
  return { table, menu };
}


export async function readSpecs() {
  const names = (await readdir(specs)).filter(name => name.endsWith('.json') && name !== schemaFile).sort();
  const validate = await validator();
  return Promise.all(names.map(async name => {
    const spec = JSON.parse(await readFile(resolve(specs, name), 'utf8'));
    validate(spec, name);
    return spec;
  }));
}

const TYPES = `export type DeviceCam = { w: number; h: number; y: number; x?: number; notch?: number; edge?: 'right' | 'bottom'; lens?: true };
export type DeviceBody = { tone: string; bezel: number; ends?: number; home?: true; radius: [number, number, number, number]; cuts: DeviceCam[]; cams: DeviceCam[]; btn: { side: 1 | -1; at: number; len: number }[] };
export type DevicePanel = { w: number; h: number; hinge?: number; fixed?: true; cutIn: Record<string, '' | 'w' | 'h' | 'wh'> };
export type DeviceEntry = {
  name: string; short: string; fold: boolean;
  open: DevicePanel; cover?: DevicePanel;
  look: { open: DeviceBody; cover?: DeviceBody };
  plate?: { thickness: number; gap: number; axis: 'width' | 'height'; blur?: true };
};

`;

export async function generateDevices(check = false) {
  const { table, menu } = deviceTable(await readSpecs());
  const output = '// 생성물이다. plugin/devices/*.json 을 고치고 sh tools/gen-viewer.sh 로 만든다.\n' +
    TYPES +
    `export const DEVICES: Record<string, DeviceEntry> = ${JSON.stringify(table, null, 2)};\n\n` +
    `export const DEVICE_MENU: { group: string; ids: string[] }[] = ${JSON.stringify(menu, null, 2)};\n`;
  if (check) {
    if (await readFile(target, 'utf8').catch(() => '') !== output) throw Error('기기 표가 스펙과 다르다. sh tools/gen-viewer.sh 를 실행한다');
  } else await writeFile(target, output);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await generateDevices(process.argv.includes('--check'));
