import { runMeasurement, signal } from './measure.mts';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
const nap = {
  name: 'nap',
  description: 'Sleeps for the given seconds, then answers.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', properties: { seconds: { type: 'number' } }, required: ['seconds'] },
};
type Entry = { event: string; at: number; seconds?: number };
const clock = () => Date.now() / 1000;
async function serve(log: string) {
  const timers = new Map<string | number, NodeJS.Timeout>();
  const note = (event: string, seconds?: number) =>
    appendFileSync(log, JSON.stringify({ event, at: clock(), seconds }) + '\n');
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method, params } = JSON.parse(line);
      const reply = (result: object) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
      if (method === 'tools/call') {
        const { seconds } = params.arguments;
        note('start', seconds);
        timers.set(
          id,
          setTimeout(() => {
            timers.delete(id);
            note('end');
            reply({ content: [{ type: 'text', text: 'slept ' + seconds }] });
          }, seconds * 1000)
        );
      } else if (method === 'notifications/cancelled') {
        note('cancel');
        clearTimeout(timers.get(params.requestId));
        timers.delete(params.requestId);
      } else if (method === 'initialize')
        reply({
          protocolVersion: params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'nap', version: '1' },
        });
      else if (id != null) reply(method === 'tools/list' ? { tools: [nap] } : {});
    }
  } finally {
    for (const timer of timers.values()) clearTimeout(timer);
  }
}
const agents = ['claude', 'codex', 'agy'];
function argsFor(name: string, folder: string, log: string, seconds: number) {
  const prompt = `Call the nap tool of the nap MCP server exactly once with seconds=${seconds}. Do not retry. Then reply with one line: what the tool returned, or the exact error.`;
  const command = process.execPath,
    args = [import.meta.filename, '--serve', log];
  const config = JSON.stringify({ mcpServers: { nap: { command, args } } });
  if (name === 'claude')
    return [
      '-p',
      prompt,
      '--output-format',
      'stream-json',
      '--verbose',
      '--strict-mcp-config',
      '--mcp-config',
      config,
      '--allowedTools',
      'mcp__nap__nap',
      '--setting-sources',
      '',
      '--no-session-persistence',
    ];
  if (name === 'codex')
    return [
      'exec',
      '--json',
      '--ephemeral',
      '--ignore-user-config',
      '--disable',
      'hooks',
      '--approve-for-me',
      '-C',
      folder,
      '-c',
      `projects.${JSON.stringify(folder)}.trust_level="trusted"`,
      '-c',
      'mcp_servers.nap.command=' + JSON.stringify(command),
      '-c',
      'mcp_servers.nap.args=' + JSON.stringify(args),
      prompt,
    ];
  const plugin = join(folder, '.agents/plugins/nap');
  mkdirSync(join(plugin, '.antigravity-plugin'), { recursive: true });
  writeFileSync(
    join(plugin, '.antigravity-plugin/plugin.json'),
    JSON.stringify({ name: 'nap', version: '1.0.0', description: 'nap' })
  );
  writeFileSync(join(plugin, 'mcp_config.json'), config);
  return [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--settings',
    JSON.stringify({ permissions: { allow: ['mcp(nap_nap/*)'] } }),
  ];
}
export function isResult(name: string, line: string): boolean {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return false;
  }
  if (name === 'claude')
    return (
      event?.type === 'user' &&
      Array.isArray(event.message?.content) &&
      event.message.content.some((part: { type: string }) => part?.type === 'tool_result')
    );
  if (name === 'codex')
    return event?.type === 'item.completed' && event.item?.type === 'mcp_tool_call' && event.item.server === 'nap';
  const step = event?.step_update;
  return ['call_mcp_tool', 'mcp_nap_nap_nap'].includes(step?.tool_name) && step.state !== 'ACTIVE';
}
type Measurement = [seconds: number] | [after: number, cancelled: boolean];
export function measure(events: Entry[], results: number[], seconds: number, code: number | null): Measurement {
  const start = events.find((e) => e.event === 'start');
  if (!start) throw Error('도구 호출이 서버에 오지 않았다');
  if (start.seconds !== seconds) throw Error(`에이전트가 ${start.seconds}초를 넘겼다(${seconds}초여야 한다)`);
  if (code !== 0) throw Error('에이전트가 재는 도중 비정상으로 끝났다');
  const result = results.find((at) => at >= start.at);
  if (result === undefined) throw Error('에이전트가 도구 결과를 내지 않고 끝났다');
  if (events.some((e) => e.event === 'end' && e.at <= result)) return [seconds];
  return [result - start.at, events.some((e) => e.event === 'cancel')];
}
export function row(name: string, version: string, [duration, cancelled]: Measurement) {
  const cells =
    cancelled === undefined
      ? `${duration}초 통과 | -`
      : `${duration.toFixed(1)}초에 끊김 | ${cancelled ? '받음' : '없음'}`;
  return `| ${name} | ${version} | ${cells} |`;
}
async function run(name: string, seconds: number, folder: string) {
  const cwd = join(folder, name),
    log = cwd + '.log';
  mkdirSync(cwd);
  execFileSync('git', ['init', '-q', cwd]);
  const env = { ...process.env };
  for (const key of ['MCP_TOOL_TIMEOUT', 'CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT', 'CLAUDE_AUTO_BACKGROUND_TASKS'])
    delete env[key];
  const child = spawn(name, argsFor(name, cwd, log, seconds), {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  function stop() {
    if (child.pid)
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {}
  }
  const times: number[] = [];
  let last = '',
    errors = '';
  const timer = setTimeout(stop, (seconds + 180) * 1000);
  signal.addEventListener('abort', stop, { once: true });
  try {
    child.stderr.on('data', (data) => {
      errors = (errors + data).slice(-600);
    });
    createInterface({ input: child.stdout }).on('line', (line) => {
      last = line.trim() || last;
      if (isResult(name, line)) times.push(clock());
    });
    await once(child, 'close');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    stop();
  }
  signal.throwIfAborted();
  const events = existsSync(log)
    ? readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];
  const version =
    execFileSync(name, ['--version'], { encoding: 'utf8' })
      .split(/\s+/)
      .find((w) => /^\d/.test(w)) ?? '?';
  try {
    return row(name, version, measure(events, times, seconds, child.exitCode));
  } catch (e) {
    throw Error(`${e}(종료 ${child.exitCode ?? child.signalCode})\n${last.slice(-600)}\n${errors.trim()}`);
  }
}
async function main() {
  const { values } = parseArgs({
    options: {
      seconds: { type: 'string', default: '1900' },
      agent: { type: 'string', multiple: true },
      serve: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help)
    return console.log('에이전트마다 모델을 한 번 부른다. --seconds 1900 [--agent claude|codex|agy] ...');
  if (values.serve) return serve(values.serve);
  const seconds = Number(values.seconds),
    names = new Set(values.agent ?? agents);
  if (!Number.isInteger(seconds) || seconds < 0 || [...names].some((n) => !agents.includes(n)))
    throw Error('--seconds 또는 --agent 확인');
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'mcp-call-limit-')));
  console.log('| 에이전트 | 판 | 호출 하나 | 취소 알림 |\n|---|---|---|---|');
  await runMeasurement(async () => {
    try {
      await Promise.all(
        [...names].map(async (name) => {
          try {
            console.log(await run(name, seconds, folder));
          } catch (e) {
            if (signal.aborted) return;
            process.exitCode = 1;
            console.error('측정 실패', name, '—', String(e));
          }
        })
      );
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
if (import.meta.main) await main();
