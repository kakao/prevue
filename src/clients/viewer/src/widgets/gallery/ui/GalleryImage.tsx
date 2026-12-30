import { useCallback, type ComponentProps } from 'react';

export type AttachImage = (image: HTMLImageElement, src: string) => () => void;

export function GalleryImage({ src, alt, attach, ...props }: ComponentProps<'img'> & { attach?: AttachImage }) {
  const connect = useCallback((image: HTMLImageElement | null) => {
    if (image && src) return attach?.(image, src);
  }, [src, attach]);
  return <img {...props} ref={connect} src={attach ? undefined : src} alt={alt} />;
}
