import { useState, type ReactNode } from 'react';
import { Camera, ImageOff } from 'lucide-react';

export function PhotoSurface({
  src,
  alt,
  className = '',
  eager = false,
  fallbackText,
  children,
}: {
  src: string;
  alt: string;
  className?: string;
  eager?: boolean;
  fallbackText?: string;
  children?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string>('');
  const hasPhoto = Boolean(src) && failedSrc !== src;

  return (
    <div className={`${className} ${hasPhoto ? 'has-photo' : 'photo-empty'}`.trim()}>
      {hasPhoto ? (
        <img
          src={src}
          alt={alt}
          className="photo-img"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div className="photo-fallback" aria-hidden="true">
          {src ? <ImageOff size={18} strokeWidth={1.5} /> : <Camera size={18} strokeWidth={1.5} />}
          {fallbackText && <span>{fallbackText}</span>}
        </div>
      )}
      {children}
    </div>
  );
}

export function GalleryThumb({ src, alt }: { src: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || !src) {
    return (
      <div className="gallery-fallback photo-empty" aria-label={alt}>
        <ImageOff size={18} strokeWidth={1.5} />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}

export function EditorThumb({ src, alt }: { src: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div className="editor-thumb-fallback">
        <ImageOff size={16} /> <span>Preview unavailable</span>
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
}
