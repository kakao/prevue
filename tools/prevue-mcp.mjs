import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../src/clients/cli/bin/prevue-mcp', import.meta.url));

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
