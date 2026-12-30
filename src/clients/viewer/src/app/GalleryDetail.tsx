import { useMemo, useSyncExternalStore } from 'react';
import { useMessages } from '../messages';
import { detailText, GallerySheet, type PreviewFile } from '../widgets/gallery';
import { attachPicture, gallery, openGalleryFile, useGallery } from './gallery';

export function GalleryDetail({ shown }: { shown: boolean }) {
  const { files, sheet } = useGallery();
  const file = shown && sheet && files?.find(f => f.path === sheet.path);
  return file && <Detail key={file.path} file={file} files={files!} byKey={sheet.byKey} />;
}

function Detail({ file, files, byKey }: { file: PreviewFile; files: PreviewFile[]; byKey: boolean }) {
  const messages = useMessages();
  const get = () => gallery.cards.get(file.path);
  const view = useSyncExternalStore(gallery.cards.subscribe, get, get);
  const text = useMemo(() => detailText(file, files), [file, files]);
  return <GallerySheet gallery={gallery} file={file} text={text} view={view} byKey={byKey} attach={attachPicture} onOpen={() => { openGalleryFile(file.path, messages); }} />;
}
