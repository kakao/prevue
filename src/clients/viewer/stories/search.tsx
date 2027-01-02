import { FileSearch, type SearchFile } from '../src/features/quick-open';

export function Search({ files, ready, recent = [], query = '' }: { files: SearchFile[] | null; ready: boolean; recent?: string[]; query?: string }) {
  return <FileSearch files={files} status={ready ? 'ready' : 'loading'} recent={recent} initialQuery={query} />;
}
