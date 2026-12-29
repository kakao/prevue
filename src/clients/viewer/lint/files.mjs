import fs from 'node:fs';
import path from 'node:path';

const SKIPPED = new Set(['node_modules', '.git']);
const EXTENSIONS = ['.css', '.js', '.html', '.ts', '.tsx'];

export function sources(dir) {
  const out = [];
  const walk = at => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) {
        if (at === dir && ['assets', 'storybook-static'].includes(entry.name)) continue;
        if (!SKIPPED.has(entry.name)) walk(full);
      } else if (/^(src|stories)\//.test(path.relative(dir, full)) && /\.(?:jsx|[cm][jt]s)$/.test(entry.name)) {
        out.push(full);
      } else if (EXTENSIONS.includes(path.extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}
