import { readFileSync } from 'node:fs';
import JSZip from 'jszip';

export async function entries(file: string) {
  const zip = await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
  return new Map(
    Object.values(zip.files)
      .filter((item) => !item.dir)
      .map((item) => [item.unsafeOriginalName ?? item.name, item]),
  );
}

export async function differences(left: string, right: string) {
  const [a, b] = await Promise.all([entries(left), entries(right)]);
  const diff: string[] = [];
  for (const name of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const first = a.get(name),
      second = b.get(name);
    if (!first || !second) diff.push(name + (first ? ' only-left' : ' only-right'));
    else if (!(await first.async('nodebuffer')).equals(await second.async('nodebuffer'))) diff.push(name + ' content');
  }
  return diff;
}

if (import.meta.main) {
  const diff = await differences(process.argv[2], process.argv[3]);
  for (const line of diff.slice(0, 20)) console.log(line);
  process.exitCode = diff.length ? 1 : 0;
}
