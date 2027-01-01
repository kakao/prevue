import { createPreviewFiles } from '../src/entities/preview-files';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, useState } from 'react';
import '../static/style.css';
import '../static/resize.css';
import { gallery } from '../src/app/gallery';
import { stemOf } from '../src/widgets/gallery';
import { capsuleContent, dismissToast } from '../src/app/runtime/capsule';
import type { ViewerState } from '../src/entities/session';
import { createQuickOpen } from '../src/features/quick-open';
import { ViewerRoot } from '../src/app/ViewerRoot';
import { examples } from './examples';
import { pearlBoard, pearlFiles, pearlRecent } from './pearl';

const meta = { title: '공통/ViewerRoot', parameters: { ownTooltips: true } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const state = examples[0];
const file = pearlFiles.find(f => f.path === pearlBoard.file)!;
const title = file.rel.split('/').pop()!;
const card = pearlBoard.groups.flatMap(group => group.cards).find(c => c.index === pearlBoard.focus)!;
const pearlState: ViewerState = {
  ...state, board: pearlBoard, who: null,
  selection: {
    ...state.selection, file: file.path, ref: '@' + file.path + '#L46', line: 46,
    image: card.imageUrl!, tree: card.treeUrl!,
    preview: { ...state.selection.preview, file: file.path, fqn: card.title.split('\n')[0], index: card.index, previewId: card.previewId },
  },
  header: { ...state.header, title, tabTitle: 'pearl · ' + title, module: file.module.replace(/^:+/, ''), repoLeaf: 'pearl', repoPrefix: '<repo>/fixtures/', repo: '<repo>/fixtures/pearl' },
  tabs: [{ ...state.tabs[0], key: file.path, name: stemOf(file), title: file.rel }],
  boardNote: { t: 'status.board', a: { n: pearlBoard.groups.flatMap(g => g.cards).length, file: title } },
};

function Example({ board = false }: { board?: boolean }) {
  const [source] = useState(() => createPreviewFiles<(typeof pearlFiles)[number]>(async () => ({ status: 'ready', files: pearlFiles })));
  const [quickOpen] = useState(() => createQuickOpen({
    source,
    openPreview: (_, steps) => steps.revealing(),
    recent: { read: () => pearlRecent, write() {} },
  }));
  const [version, setVersion] = useState<number | null>(null);
  const ready = useCallback(() => () => {
    quickOpen.reset();
    source.reset();
    gallery.reset();
    for (const toast of capsuleContent().toasts) dismissToast(toast.id);
  }, [quickOpen, source]);
  return <>
    <div className="story-viewer"><ViewerRoot app={board ? { name: 'Pearl' } : null} quickOpen={quickOpen} state={board ? pearlState : state} onReady={ready}
      onDraw={board ? undefined : value => setVersion(value.version)} /></div>
    {!board && <output data-version={version ?? ''}>apply(state): {version ?? '…'}</output>}
  </>;
}

export const Boundary: Story = { render: () => <Example /> };
export const Board: Story = { render: () => <Example board /> };
