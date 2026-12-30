import type { RecentFiles } from '../model/quick-open';

export function recentFiles(repo: () => string): RecentFiles {
  const slot = () => 'prevue.recent:' + repo();
  return {
    read() { try { return JSON.parse(localStorage.getItem(slot()) || '[]'); } catch { return []; } },
    write(paths) { try { localStorage.setItem(slot(), JSON.stringify(paths)); } catch {} },
  };
}
