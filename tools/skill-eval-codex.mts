import { cpSync, existsSync, globSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { bake, load, mcpEvent, read, root, save, schema, skillEvents, type Trace } from './skill-eval-common.mts';
import { json, records, type Data, type Event } from './skill-eval-format.mts';
import { cause, judgeRun, run, type Options, type Turn } from './skill-eval-runner.mts';
import { codex, content } from './skill-eval-usage.mts';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
const directory = join(root, 'build/eval-codex');
const binary = process.env.PREVUE_EVAL_CODEX || 'codex';
export function parse(lines: string) {
  const events: Event[] = [],
    usage: Record<string, number> = {},
    errors: string[] = [],
    other_items: Record<string, number> = {},
    mcp_raw: Data = {};
  let thread = '',
    last_message = '',
    failed = '',
    completed = false;
  for (const e of records(lines)) {
    switch (e.type) {
      case 'thread.started':
        thread = e.thread_id ?? '';
        break;
      case 'turn.completed':
        completed = true;
        for (const [k, v] of Object.entries(e.usage ?? {})) usage[k] = (usage[k] ?? 0) + Number(v || 0);
        break;
      case 'turn.failed':
      case 'error':
        if (e.type === 'turn.failed') failed = String(e.error?.message || '이유 없음').slice(0, 200);
        errors.push(json(e).slice(0, 300));
        break;
      case 'item.completed': {
        const it = e.item ?? {};
        switch (it.type) {
          case 'command_execution': {
            const cmd = it.command ?? '';
            events.push(
              { tool: 'Bash', input: cmd, exit: it.exit_code ?? null, output: it.aggregated_output || '' },
              ...skillEvents(cmd, 'codex'),
            );
            break;
          }
          case 'file_change':
            events.push({ tool: 'Edit', input: json(it.changes ?? []) });
            break;
          case 'agent_message':
            last_message = it.text ?? '';
            events.push({ tool: 'message', input: last_message });
            break;
          case 'mcp_tool_call':
            mcp_raw[events.length] = content(it.result?.content);
            events.push(mcpEvent(it.server ?? '', it.tool ?? '', it.arguments, it.result));
            break;
          default:
            if (it.type) other_items[it.type] = (other_items[it.type] ?? 0) + 1;
        }
      }
    }
  }
  return { events, last_message, usage, errors, thread, other_items, mcp_raw, completed, failed };
}
export function check(
  trace: Trace & { failed?: string; completed?: boolean },
  rc: number,
  stderr: string,
  expired?: number,
) {
  if (expired) throw Error('시간 초과(' + expired + '초)');
  if (trace.failed) throw Error('턴이 끊겼다(rc=' + rc + '): ' + trace.failed);
  if (!trace.completed) throw Error('턴이 끝나지 않았다(rc=' + rc + '): ' + cause(stderr));
}
function traces(path: string) {
  return existsSync(path) ? read(path).split('prevue-eval-').length - 1 : 0;
}
export function codexAgent(out = directory, codexHome = home, exe = binary) {
  const market = join(out, 'market'),
    cache = join(codexHome, 'plugins/cache/prevue-eval'),
    config = join(codexHome, 'config.toml');
  const judgeSchema = join(out, 'judge.schema.json');
  let before = 0;
  return {
    name: 'codex' as const,
    out,
    check,
    clean() {
      rmSync(cache, { recursive: true, force: true });
      console.log('지웠다: ' + cache);
    },
    prepare() {
      save(judgeSchema, schema);
      before = traces(config);
    },
    finish() {
      if (traces(config) > before)
        console.log(
          '경고: 사용자 Codex 설정(' +
            config +
            ')에 평가 작업 디렉터리(prevue-eval-…) 항목이 새로 생겼다 — 지워야 한다',
        );
    },
    assemble(source: string, connected: boolean) {
      rmSync(market, { recursive: true, force: true });
      const plugin = join(market, 'prevue');
      save(join(market, '.agents/plugins/marketplace.json'), {
        name: 'prevue-eval',
        interface: { displayName: 'Prevue (eval)' },
        plugins: [
          {
            name: 'prevue',
            source: { source: 'local', path: './prevue' },
            policy: { installation: 'AVAILABLE', authentication: 'ON_USE' },
            category: 'Developer Tools',
          },
        ],
      });
      const product = existsSync(join(source, 'plugin')) ? join(source, 'plugin') : source;
      const manifest = load(join(product, '.codex-plugin/plugin.json'));
      if (connected) {
        const config = load(join(product, '.mcp.json'));
        for (const server of Object.values<Data>(config.mcpServers))
          server.env_vars = [...(server.env_vars ?? []), 'EVAL_PREVUE_SCENARIO', 'EVAL_PREVUE_LOG', 'TMPDIR'];
        save(join(plugin, '.mcp.json'), config);
      } else delete manifest.mcpServers;
      if (!/^[\w-][\w.+-]*$/.test(manifest.version)) throw Error('잘못된 평가 플러그인 버전');
      const target = join(plugin, '.codex-plugin/plugin.json');
      save(target, manifest);
      bake(source, plugin, target);
      rmSync(cache, { recursive: true, force: true });
      cpSync(plugin, join(cache, 'prevue', manifest.version), { recursive: true });
    },
    command({ workspace, logdir, item, options }: Turn) {
      return [
        exe,
        'exec',
        '--json',
        ...(options.usage ? [] : ['--ephemeral']),
        '--ignore-user-config',
        '--disable',
        'hooks',
        '--approve-for-me',
        '-C',
        workspace,
        '--add-dir',
        logdir,
        '-m',
        options.model!,
        '-c',
        'projects.' + realpathSync(workspace) + '.trust_level="trusted"',
        '-c',
        'model_reasoning_effort=' + JSON.stringify(options.effort),
        '-c',
        'marketplaces.prevue-eval.source_type="local"',
        '-c',
        'marketplaces.prevue-eval.source=' + JSON.stringify(market),
        '-c',
        'plugins.prevue@prevue-eval.enabled=true',
        item.prompt,
      ];
    },
    parse(stdout: string, base: string, options: Options) {
      const trace = parse(stdout);
      let rollout = '';
      if (options.usage && /^[\w-]+$/.test(trace.thread)) {
        const found = globSync('sessions/*/*/*/rollout-*-' + trace.thread + '.jsonl', { cwd: codexHome });
        if (found.length === 1) {
          const path = resolve(codexHome, found[0]);
          cpSync(path, base + '.rollout.jsonl');
          rollout = readFileSync(base + '.rollout.jsonl', 'utf8');
          rmSync(path);
        }
      }
      return { ...trace, detail: codex(trace, rollout) };
    },
    async judge(prompt: string, cwd: string, options: Options) {
      const result = join(cwd, 'verdict.json');
      const { stderr } = await judgeRun(
        [
          exe,
          'exec',
          '--ephemeral',
          '--ignore-user-config',
          '--disable',
          'hooks',
          '--skip-git-repo-check',
          '-C',
          cwd,
          '-s',
          'read-only',
          '-m',
          options.model!,
          '-c',
          'model_reasoning_effort="medium"',
          '--output-schema',
          judgeSchema,
          '-o',
          result,
          prompt,
        ],
        180,
      );
      try {
        return load(result);
      } catch (e) {
        throw Error(
          '종료 코드 0, 판정을 읽지 못했다(' +
            ((e as NodeJS.ErrnoException).code ?? (e as Error).name) +
            '): ' +
            cause(stderr),
        );
      }
    },
  };
}
if (import.meta.main) process.exitCode = await run(codexAgent());
