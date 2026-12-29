import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../src/clients/mcp/bin/prevue-mcp', import.meta.url));

export async function prevue(name, args) {
  const started = Date.now();
  const child = spawn(launcher, [], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 360_000 });
  const lines = createInterface({ input: child.stdout });
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  let failure;
  child.on('error', error => { failure = error; lines.close(); });
  child.stdin.on('error', error => { failure = error; });
  try {
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'prevue-dev', version: '1' } } });
    for await (const line of lines) {
      const { id, result, error } = JSON.parse(line);
      if (error) throw new Error(error.message);
      if (id === 1) {
        send({ method: 'notifications/initialized' });
        send({ id: 2, method: 'tools/call', params: { name, arguments: args } });
      }
      if (id !== 2) continue;
      const text = result.content[0].text;
      if (result.isError) throw new Error(name + ' ' + text);
      const json = JSON.parse(text.trim().split('\n').at(-1));
      if (!Number.isInteger(json.exitCode)) throw new Error(name + ' missing exitCode');
      return { json, code: json.exitCode, text, ms: Date.now() - started };
    }
    throw failure ?? new Error(name + ' did not receive an MCP response');
  } finally {
    child.stdin.end();
    lines.close();
  }
}

export async function previewCards(name, args) {
  if (!['show', 'wait', 'board'].includes(name)) throw new Error(name);
  const started = Date.now();
  const code = [
    'import json, sys',
    'from dev_client import checkout',
    'answer = checkout(sys.argv[1], json.load(sys.stdin))',
    'print(json.dumps(answer._asdict(), ensure_ascii=False))',
  ].join('\n');
  const child = spawn('python3', ['-c', code, name], { cwd: import.meta.dirname, timeout: 360_000, stdio: ['pipe', 'pipe', 'inherit'] });
  const out = await new Promise((resolve, reject) => {
    let data = '';
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.stdout.setEncoding('utf8').on('data', chunk => { data += chunk; });
    child.on('close', (status, signal) => {
      if (status === 0) resolve(data);
      else reject(new Error(name + ' SDK failed: ' + (signal ?? status)));
    });
    child.stdin.end(JSON.stringify(args));
  });
  const answer = JSON.parse(out);
  return { json: answer.data, code: answer.code, text: answer.text || answer.log || out, ms: Date.now() - started };
}
