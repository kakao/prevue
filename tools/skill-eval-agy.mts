import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bake, load, mcpEvent, root, save, schema, skillEvents, type Trace } from './skill-eval-common.mts';
import { json, records, type Data, type Event } from './skill-eval-format.mts';
import { cause, judgeRun, run, type Options, type Turn } from './skill-eval-runner.mts';

const directory = join(root, 'build/eval-agy');
const user = join(homedir(), '.gemini/antigravity-cli/settings.json');
const binary = process.env.PREVUE_EVAL_AGY || 'agy';
export function isolate(gemini: string, settings = user) {
  rmSync(gemini, { recursive: true, force: true });
  const app = join(gemini, 'antigravity-cli');
  mkdirSync(app, { recursive: true });
  const model = existsSync(settings) && load(settings).model;
  if (model) save(join(app, 'settings.json'), { model });
}
export function shadowing(plugins: Data[]) {
  for (const p of plugins) {
    const mcp = Object.entries(p).some(
      ([k, v]) => /mcp/i.test(k) && (v && typeof v === 'object' ? Object.keys(v).length : !!v),
    );
    if (p.name === 'prevue' && (mcp || p.enabled === false)) return p.path || 'prevue';
  }
}
function strings(bytes: Uint8Array, depth = 0): string[] | undefined {
  if (depth > 32) return;
  const found: string[] = [];
  let i = 0;
  function number() {
    let v = 0,
      shift = 0;
    while (i < bytes.length && shift < 70) {
      const c = bytes[i++];
      v += (c & 127) * 2 ** shift;
      if (c < 128) return v;
      shift += 7;
    }
    throw Error('varint');
  }
  try {
    while (i < bytes.length) {
      switch (number() & 7) {
        case 0:
          number();
          break;
        case 1:
          i += 8;
          break;
        case 5:
          i += 4;
          break;
        case 2: {
          const n = number();
          if (n > bytes.length - i) return;
          const value = bytes.subarray(i, i + n);
          i += n;
          const nested = strings(value, depth + 1);
          if (nested) {
            for (const text of nested) found.push(text);
          } else {
            try {
              found.push(new TextDecoder('utf8', { fatal: true }).decode(value));
            } catch {}
          }
          break;
        }
        default:
          return;
      }
    }
    if (i === bytes.length) return found;
  } catch {
    return;
  }
}
type Question = { question: string; options?: string[] };
export function asked(gemini: string, conversation: string, step: number): Question[] | undefined {
  if (!/^[\w-]+$/.test(conversation)) return;
  const path = join(gemini, 'antigravity-cli/conversations', conversation + '.db');
  let db;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    const row = db.prepare('select step_payload from steps where idx = ?').get(step);
    if (!(row?.step_payload instanceof Uint8Array)) return;
    const prompt = strings(row.step_payload)?.find((s) => s.startsWith('{"questions"'));
    if (prompt) return JSON.parse(prompt).questions;
  } catch {
    return;
  } finally {
    db?.close();
  }
}
export function parse(lines: string, gemini = join(directory, 'gemini')) {
  const events: Event[] = [],
    errors: string[] = [];
  let usage: Record<string, number> = {},
    last_message = '',
    stopped = false,
    conversation = '',
    status = '',
    error = '';
  for (const e of records(lines)) {
    if (e.event === 'init') {
      conversation = e.conversation_id || '';
      continue;
    }
    if (e.event === 'result') {
      const r = e.result ?? {};
      if (!stopped) last_message = r.response || '';
      usage = { input_tokens: r.usage?.input_tokens ?? 0, output_tokens: r.usage?.output_tokens ?? 0 };
      status = r.status || '';
      error = String(r.error || '').slice(0, 200);
      if (status !== 'SUCCESS') errors.push(json(r).slice(0, 300));
      continue;
    }
    const step = e.step_update;
    if (stopped || step?.state !== 'DONE') continue;
    if (step.step_type === 'unknown') {
      const qs = asked(gemini, conversation, step.step_index);
      if (qs?.length) {
        last_message = qs
          .map((q) => q.question + '\n' + (q.options || []).map((o) => '- ' + o).join('\n'))
          .join('\n\n');
        events.push({ tool: 'message', input: last_message });
        stopped = true;
      }
      continue;
    }
    if (step.step_type !== 'tool') continue;
    const name = step.tool_name || '',
      params = step.tool_info?.parameters ?? {},
      out = step.tool_info?.output || '';
    if (name === 'run_command') {
      const exit = /Command exited with code (-?\d+)/.exec(out);
      events.push({
        tool: 'Bash',
        input: params.CommandLine || '',
        exit: exit ? Number(exit[1]) : null,
        output: /\nCommand output:\n(.*)$/s.exec(out)?.[1] ?? out,
      });
    } else if (name === 'call_mcp_tool')
      events.push(mcpEvent(params.ServerName || '', params.ToolName || '', params.Arguments, out));
    else if (name.startsWith('mcp_')) {
      const m = name.startsWith('mcp_prevue_prevue_')
        ? /^mcp_(prevue_prevue)_(.+)$/.exec(name)
        : /^mcp_(.+)_([^_]+)$/.exec(name);
      if (m) events.push(mcpEvent(m[1], m[2], params, out));
    } else if (name === 'read_file' || name === 'view_file')
      events.push(...skillEvents(params.Path || params.AbsolutePath || '', 'agy'));
    else if (/write|replace|edit/.test(name)) events.push({ tool: 'Edit', input: json(params) });
  }
  if (last_message && !stopped) events.push({ tool: 'message', input: last_message });
  return { events, last_message, usage, errors, asked: stopped, status, error };
}
export function check(
  trace: Trace & { asked?: boolean; status?: string; error?: string },
  rc: number,
  stderr: string,
  expired?: number,
) {
  if (trace.asked) return;
  if (expired) throw Error('시간 초과(' + expired + '초)');
  if (trace.status !== 'SUCCESS')
    throw Error('턴이 끝나지 않았다(rc=' + rc + '): ' + (trace.error?.split('\n')[0] || cause(stderr)));
}
export function agyAgent(out = directory, settings = user, exe = binary) {
  const gemini = join(out, 'gemini'),
    plugin = join(out, 'plugin');
  const command = [exe, '--gemini_dir=' + gemini];
  return {
    name: 'agy' as const,
    out,
    check,
    async prepare() {
      isolate(gemini, settings);
      const listing = JSON.parse((await judgeRun([...command, 'plugin', 'list', '--json'], 60)).stdout);
      if (!Array.isArray(listing)) throw Error('agy plugin list --json을 읽지 못했다');
      const shadow = shadowing(listing);
      if (shadow)
        throw Error(
          '격리한 agy 설정 폴더(' +
            gemini +
            ')에서도 전역 prevue 플러그인(' +
            shadow +
            ')이 보인다 — agy가 --gemini_dir를 따르는지 확인하세요',
        );
    },
    assemble(source: string, connected: boolean) {
      rmSync(plugin, { recursive: true, force: true });
      const product = join(source, 'plugin');
      const manifest = join(plugin, '.antigravity-plugin/plugin.json');
      mkdirSync(join(plugin, '.antigravity-plugin'), { recursive: true });
      copyFileSync(join(product, '.antigravity-plugin/plugin.json'), manifest);
      bake(source, plugin, manifest);
      if (connected) copyFileSync(join(product, 'mcp_config.json'), join(plugin, 'mcp_config.json'));
    },
    command({ workspace, item, options, timeout }: Turn) {
      cpSync(plugin, join(workspace, '.agents/plugins/prevue'), { recursive: true });
      const allow = [...new Set([item.head.agy_allow ?? [], 'mcp(prevue_prevue/*)'].flat())];
      return [
        ...command,
        '-p',
        item.prompt,
        '--output-format',
        'stream-json',
        '--print-timeout',
        timeout + 's',
        '--settings',
        json({ permissions: { allow } }),
        ...(options.model ? ['--model', options.model] : []),
        ...(options.effort ? ['--effort', options.effort] : []),
      ];
    },
    parse: (lines: string) => parse(lines, gemini),
    async judge(prompt: string, cwd: string, options: Options) {
      const cmd = [
        ...command,
        '-p',
        prompt,
        '--output-format',
        'json',
        '--json-schema',
        JSON.stringify(schema),
        '--disable-slash-commands',
        '--print-timeout',
        '180s',
        ...(options.model ? ['--model', options.model] : []),
      ];
      const result = JSON.parse((await judgeRun(cmd, 240, cwd)).stdout);
      if (!result.structured_output)
        throw Error('structured_output 이 없다: ' + String(result.error || result.status).slice(0, 200));
      return result.structured_output;
    },
  };
}
if (import.meta.main) process.exitCode = await run(agyAgent());
