import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png',
};

export async function serveViewer(directory, route) {
  const root = resolve(directory);
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (await route?.(path, request, response)) return;
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return; }
      const body = await readFile(file);
      response.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
      response.end(body);
    } catch (error) {
      if (response.headersSent) { response.destroy(error); return; }
      if (error.code === 'ENOENT' || error.code === 'EISDIR') { response.writeHead(404).end(); return; }
      console.error(error);
      response.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
  return { url: `http://127.0.0.1:${server.address().port}/`, close };
}
