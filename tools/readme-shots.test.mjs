import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';

const fakeChromeSource = `#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const userDataArg = process.argv.find(a => a.startsWith('--user-data-dir='));
const profile = userDataArg.slice('--user-data-dir='.length);
const tmp = process.env.TMPDIR;
writeFileSync(join(tmp, 'chrome.pid'), String(process.pid));

const server = createServer((req, res) => {
  if (req.url === '/json/list') {
    const { port } = server.address();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([{ id: 'page-1', type: 'page', webSocketDebuggerUrl: \`ws://127.0.0.1:\${port}/devtools/page/1\` }]));
    return;
  }
  res.writeHead(404);
  res.end();
});

const sendText = (socket, text) => {
  const payload = Buffer.from(text);
  const header = payload.length < 126
    ? Buffer.from([0x81, payload.length])
    : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 0xff]);
  socket.write(Buffer.concat([header, payload]));
};

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write([
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    \`Sec-WebSocket-Accept: \${accept}\`,
    '', '',
  ].join('\\r\\n'));

  let buf = Buffer.alloc(0);
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      }
      const need = offset + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      const mask = masked ? buf.subarray(offset, offset + 4) : null;
      const data = Buffer.from(buf.subarray(offset + (masked ? 4 : 0), need));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      const opcode = buf[0] & 0x0f;
      buf = buf.subarray(need);
      if (opcode === 0x08) continue;
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch { continue; }
      if (msg.method === 'Page.enable' || msg.method === 'Runtime.enable' || msg.method === 'Emulation.setEmulatedMedia') {
        sendText(socket, JSON.stringify({ id: msg.id, result: {} }));
        if (msg.method === 'Emulation.setEmulatedMedia') writeFileSync(join(tmp, 'ready'), '1');
      }
    }
  });
});

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  writeFileSync(join(profile, 'DevToolsActivePort'), \`\${port}\\n/devtools/browser/1\\n\`);
});

process.on('SIGTERM', () => process.exit(0));
`;

const waitForFile = async (path, timeoutMs) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      await stat(path);
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await pause(30);
  }
  throw Error(`시간 초과: ${path}`);
};

test('readme-shots.mjs가 SIGINT로 중단되어도 띄운 Chrome과 임시 프로필이 남지 않는다', { timeout: 15000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'prevue-readme-shots-test-'));
  const chromePath = join(directory, 'chrome');
  const pidPath = join(directory, 'chrome.pid');
  const readyPath = join(directory, 'ready');
  let child;

  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    try {
      const pid = Number(await readFile(pidPath, 'utf8'));
      process.kill(pid, 'SIGKILL');
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  await writeFile(chromePath, fakeChromeSource, { mode: 0o700 });
  child = spawn(process.execPath, ['tools/readme-shots.mjs', 'bench'], {
    env: { ...process.env, CHROME: chromePath, TMPDIR: directory },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', d => { stderr += d; });

  await waitForFile(readyPath, 8000);
  const chromePid = Number(await readFile(pidPath, 'utf8'));

  child.kill('SIGINT');
  const [code, signal] = await once(child, 'exit');
  assert.equal(signal, null, stderr);
  assert.equal(code, 130, stderr);

  assert.throws(() => process.kill(chromePid, 0), { code: 'ESRCH' });
  const entries = (await readdir(directory)).filter(name => name.startsWith('prevue-viewer-'));
  assert.deepEqual(entries, []);
});
