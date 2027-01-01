import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';

export function differences(left: string, right: string) {
  const entries = (file: string) =>
    new Map(Object.entries(unzipSync(readFileSync(file), { filter: (entry) => !entry.name.endsWith('/') })));
  const a = entries(left),
    b = entries(right);
  return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap((name) => {
    const first = a.get(name),
      second = b.get(name);
    if (!first || !second) return [name + (first ? ' only-left' : ' only-right')];
    return Buffer.compare(first, second) ? [name + ' content'] : [];
  });
}

if (import.meta.main) {
  const diff = differences(process.argv[2], process.argv[3]);
  for (const line of diff.slice(0, 20)) console.log(line);
  process.exitCode = diff.length ? 1 : 0;
}
