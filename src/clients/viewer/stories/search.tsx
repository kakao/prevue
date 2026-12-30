import { FileSearch, type SearchFile } from '../src/features/quick-open';

export function Search({ files, ready, recent = [], query = '' }: { files: SearchFile[] | null; ready: boolean; recent?: string[]; query?: string }) {
  return <FileSearch files={files} ready={ready} recent={recent} initialQuery={query} />;
}
