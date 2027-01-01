import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as listen, type Server } from 'node:net';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import type { TestContext } from 'node:test';
import { secret, session, sign, write } from '../../src/launcher/src/auth.ts';

type Options = {
  home: string;
  root: string;
  previous?: string;
  ignoreTerm?: boolean;
  card?: Record<string, unknown>;
  unknown?: boolean;
};

export async function fixture(t: TestContext, options: Options) {
  const listener = listen();
  t.after(() => listener.close());
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw Error('Missing TCP listener');
  const { port } = address;
  const args = [options.unknown ? 'another.Main' : 'prevue.server.MainKt', '--port', String(port)];
  if (options.previous)
    args.push('--classpath', '/tmp/.prevue/projects/' + options.previous + '/app.json', '--root', options.root);
  const child = fork(import.meta.filename, args, { execArgv: [], timeout: 90000 });
  const exit = once(child, 'exit');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exit;
  });
  const ready = once(child, 'message', { signal: AbortSignal.timeout(10000) });
  child.send(options, listener);
  await Promise.race([
    ready,
    exit.then(() => {
      throw Error('Server exited during setup');
    }),
  ]);
  listener.close();
  return { child, port, exit };
}

if (import.meta.main) {
  process.once('message', (options: Options, handle) => {
    const socket = handle as Server;
    const port = Number(process.argv[4]);
    const directory = join(options.home, 'servers');
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(join(directory, 'server-' + port + '.pid'), String(process.pid));
    if (options.ignoreTerm) process.on('SIGTERM', () => {});
    if (options.previous) {
      writeFileSync(join(directory, 'recent-' + options.previous), String(port));
      socket.on('connection', (conn) =>
        conn.on('data', () => writeFileSync(join(directory, 'unexpected-' + port), '1')),
      );
    } else {
      const folder = session(directory, port, 'test');
      write(join(dirname(folder), String(port)), basename(folder));
      const key = secret(join(folder, 'agent'));
      const http = createServer(async (req, res) => {
        const nonce = req.headers['x-prevue-challenge'];
        if (nonce) {
          const challenge = randomBytes(32).toString('hex');
          res.end(challenge + ':' + sign(key, ['hello', port, nonce, challenge].join('\n')));
          return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk);
        const [challenge, proof] = String(req.headers['x-prevue-proof']).split(':');
        const expected = sign(
          key,
          ['request', port, challenge, req.method, req.url, ''].join('\n'),
          Buffer.concat(chunks),
        );
        if (proof !== expected) {
          res.writeHead(401).end();
          return;
        }
        const value =
          req.url === '/status'
            ? { repo: '/r', root: options.root, overlay: '/h/.prevue/projects/r/overlay/app' }
            : req.url === '/card'
            ? options.card
            : null;
        const body = Buffer.from(value ? JSON.stringify(value) : 'java.lang.NoClassDefFoundError');
        res.statusCode = value ? 200 : 500;
        res.setHeader('X-Prevue-Reply', sign(key, ['response', challenge, res.statusCode, ''].join('\n'), body));
        res.end(body);
      });
      socket.on('connection', (conn) => http.emit('connection', conn));
    }
    process.send!('ready');
  });
}
