import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { secret, sign, write } from '../../src/launcher/src/auth.ts';

const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
const folder = process.env.PREVUE_SESSION!;
const key = secret(join(folder, 'agent'));
const pending = new Set<string>();

setTimeout(() => process.exit(1), 30000).unref();
write(join(folder, 'owner'), String(process.pid));
write(join(dirname(folder), String(port)), basename(folder));
console.log(process.cwd());

createServer(async (request, response) => {
  const nonce = request.headers['x-prevue-challenge'];
  if (nonce) {
    const challenge = randomBytes(32).toString('hex');
    pending.add(challenge);
    response.end(challenge + ':' + sign(key, ['hello', port, nonce, challenge].join('\n')));
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const input = Buffer.concat(chunks);
  const [challenge, proof] = String(request.headers['x-prevue-proof']).split(':');
  const expected = sign(key, ['request', port, challenge, request.method, request.url, ''].join('\n'), input);
  if (!pending.delete(challenge) || proof !== expected) {
    response.writeHead(401).end();
    return;
  }
  const shutdown = request.method === 'POST' && request.url === '/shutdown';
  const data =
    shutdown ? { ok: true } : request.method === 'GET' && request.url === '/status'
      ? { ok: true, exitCode: 0, pid: process.pid }
      : request.method === 'POST' && request.url === '/show'
      ? {
          ok: true,
          outcome: 'BoardDone',
          exitCode: 0,
          rendered: true,
          fresh: true,
          cards: [],
          asked: [request.url, JSON.parse(input.toString()).target],
        }
      : null;
  const body = Buffer.from(JSON.stringify(data));
  response.statusCode = data ? 200 : 404;
  response.setHeader('X-Prevue-Reply', sign(key, ['response', challenge, response.statusCode, ''].join('\n'), body));
  if (shutdown && JSON.parse(input.toString()).restart) write(join(folder, 'restart'), 'restart');
  response.end(body, () => {
    if (shutdown) process.exit(0);
  });
}).listen(port, '127.0.0.1');
