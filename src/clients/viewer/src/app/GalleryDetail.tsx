import { useMemo, useSyncExternalStore } from 'react';
import { GallerySheet } from '../components/GallerySheet';
import { useMessages } from '../messages';
import { detailText, type PreviewFile } from '../widgets/gallery';
import { attachPicture, gallery, openGalleryFile, useGallery } from './gallery';

export function GalleryDetail({ shown }: { shown: boolean }) {
  const { files, sheet } = useGallery();
  const file = shown && sheet && files?.find(f => f.path === sheet.path);
  return file && <Detail key={file.path} file={file} files={files!} closing={sheet.closing} byKey={sheet.byKey} />;
}

function Detail({ file, files, closing, byKey }: { file: PreviewFile; files: PreviewFile[]; closing: boolean; byKey: boolean }) {
  const messages = useMessages();
  const get = () => gallery.cards.get(file.path);
  const view = useSyncExternalStore(gallery.cards.subscribe, get, get);
  const text = useMemo(() => detailText(file, files), [file, files]);
  return <GallerySheet file={file} text={text} view={view} closing={closing} byKey={byKey} attach={attachPicture}
    onClose={gallery.closeSheet} onClosed={gallery.sheetClosed} onOpen={() => { openGalleryFile(file.path, messages); }} onReopen={gallery.reopenSheet} />;
}
