import { createQuickOpen, recentFiles } from '../features/quick-open';
import { closeGallery } from './gallery';
import { previewFiles } from './preview-files';
import { store } from './runtime/store';
import { openPreview, type OpenRequest, type OpenSteps } from './workspace/open';

export const openFile = (request: OpenRequest, fn: string | null, steps: Partial<OpenSteps> = {}) =>
  openPreview(request, fn, { closeGallery, ...steps });

export const quickOpen = createQuickOpen({
  source: previewFiles,
  openPreview: ({ path, fn }, steps) => { openFile({ file: path }, fn, steps); },
  recent: recentFiles(() => store.st?.header.repo || ''),
});
