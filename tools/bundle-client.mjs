import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const outdir = process.argv[2];
await build({
  absWorkingDir: join(import.meta.dirname, '..'),
  entryPoints: {
    'mcp/index': 'src/mcp/src/index.ts',
    'mcp/worker': 'src/mcp/src/worker.ts',
    'clients/agent': 'src/clients/agent/src/index.ts',
    'launcher/index': 'src/launcher/src/index.ts',
    'launcher/worker': 'src/launcher/src/worker.ts',
    'launcher/windowsPermissions': 'src/launcher/src/windowsPermissions.ts',
  },
  outdir,
  bundle: true,
  splitting: true,
  chunkNames: 'shared/[hash]',
  platform: 'node',
  target: 'node24',
  format: 'esm',
});
await writeFile(join(outdir, 'package.json'), '{"type":"module"}\n');
