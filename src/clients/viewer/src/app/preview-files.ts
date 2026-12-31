import { createPreviewFiles } from '../entities/preview-files';
import type { PreviewFile } from '../widgets/gallery';
import { fetchPreviewFiles } from './runtime/api';

export const previewFiles = createPreviewFiles<PreviewFile>(fetchPreviewFiles);
