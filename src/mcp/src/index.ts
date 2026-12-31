import { createInterface } from 'node:readline';
import { Server } from './server.ts';

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const server = new Server(reply => process.stdout.write(JSON.stringify(reply) + '\n'));

function stop() {
  lines.close();
  process.stdin.pause();
}

process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.stdout.on('error', stop);
try {
  for await (const line of lines) {
    let request;
    try { request = JSON.parse(line); } catch { continue; }
    server.handle(request);
  }
} finally {
  await server.close();
}
