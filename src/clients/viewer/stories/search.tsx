import { useState } from 'react';
import { FileSearch } from '../src/components/QuickOpen';
import type { PreviewFile } from '../src/match';

export function Search({ files, ready, recent = [], query: initial = '' }: { files: PreviewFile[] | null; ready: boolean; recent?: string[]; query?: string }) {
  const [query, setQuery] = useState(initial), [sel, setSel] = useState(initial ? 0 : -1);
  return <FileSearch files={files} ready={ready} query={query} sel={sel} recent={recent}
    fieldRef={el => { if (el && initial && !el.dataset.seeded) { el.value = initial; el.dataset.seeded = '1'; } }}
    onQuery={(q, s) => { setQuery(q); setSel(s); }} onSelect={setSel} />;
}
