import type { CardAnswer } from './gallery/queue';

export type PreviewFile = { path: string; rel: string; module: string; mtime: number; functions: string[]; shots?: CardAnswer | null };
