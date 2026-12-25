import { useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  ImageOff,
  Presentation,
  X,
} from 'lucide-react';
import {
  attachmentBadgeLabel,
  formatBytes,
  pad2,
  type AttachmentKind,
} from '../types/journal';

export type LightboxAttachment = {
  url: string;
  kind: AttachmentKind;
  name: string;
  sizeBytes?: number;
  mimeType?: string;
};

export type LightboxChapterItem = {
  chapterNumber: number;
  title: string;
  meta: string;
  locationName?: string;
  description: string;
  attachments: LightboxAttachment[];
};

export function ChapterLightbox({
  items,
  activeChapterIndex,
  activeAttachmentIndex,
  onChangeChapter,
  onChangeAttachment,
  onClose,
}: {
  items: LightboxChapterItem[];
  activeChapterIndex: number;
  activeAttachmentIndex: number;
  onChangeChapter: (index: number) => void;
  onChangeAttachment: (index: number) => void;
  onClose: () => void;
}) {
  const safeChapterIdx = items.length > 0 ? ((activeChapterIndex % items.length) + items.length) % items.length : 0;
  const chapter = items[safeChapterIdx];
  const attachments = chapter?.attachments ?? [];
  const safeAttIdx =
    attachments.length > 0 ? ((activeAttachmentIndex % attachments.length) + attachments.length) % attachments.length : 0;
  const currentAtt = attachments[safeAttIdx];

  const stepBackward = () => {
    if (attachments.length > 1) {
      onChangeAttachment((safeAttIdx - 1 + attachments.length) % attachments.length);
      return;
    }
    if (items.length > 1) {
      const nextChapter = (safeChapterIdx - 1 + items.length) % items.length;
      onChangeChapter(nextChapter);
      onChangeAttachment(0);
    }
  };

  const stepForward = () => {
    if (attachments.length > 1) {
      onChangeAttachment((safeAttIdx + 1) % attachments.length);
      return;
    }
    if (items.length > 1) {
      const nextChapter = (safeChapterIdx + 1) % items.length;
      onChangeChapter(nextChapter);
      onChangeAttachment(0);
    }
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepBackward();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepForward();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [safeChapterIdx, safeAttIdx, items.length, attachments.length]);

  if (!chapter) return null;

  const badge = currentAtt ? attachmentBadgeLabel(currentAtt.kind) : '';

  const renderDocIcon = (kind: AttachmentKind) => {
    if (kind === 'excel') return <FileSpreadsheet size={34} />;
    if (kind === 'ppt') return <Presentation size={34} />;
    if (kind === 'video') return <Film size={34} />;
    return <FileText size={34} />;
  };

  return (
    <div
      className="chapter-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={chapter.title || `Chapter ${pad2(chapter.chapterNumber)}`}
      onClick={onClose}
    >
      <div className="chapter-lightbox" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="lightbox-close"
          aria-label="Close viewer"
          onClick={onClose}
        >
          <X size={18} />
        </button>

        <div className="chapter-lightbox-media">
          {currentAtt && currentAtt.url ? (
            <>
              {currentAtt.kind === 'image' && (
                <img
                  src={currentAtt.url}
                  alt={currentAtt.name || chapter.title || `Chapter ${pad2(chapter.chapterNumber)}`}
                  loading="lazy"
                  className="chapter-lightbox-img"
                />
              )}
              {currentAtt.kind === 'video' && (
                <video
                  src={currentAtt.url}
                  controls
                  autoPlay
                  playsInline
                  preload="none"
                  className="chapter-lightbox-video"
                />
              )}
              {currentAtt.kind === 'pdf' && (
                <div className="chapter-lightbox-pdf-wrap">
                  <iframe src={currentAtt.url} title={currentAtt.name || 'PDF document'} />
                  <a
                    href={currentAtt.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="share-chip"
                  >
                    <ExternalLink size={12} /> Open PDF in new tab
                  </a>
                </div>
              )}
              {(currentAtt.kind === 'word' ||
                currentAtt.kind === 'excel' ||
                currentAtt.kind === 'ppt' ||
                currentAtt.kind === 'file') && (
                <div className="chapter-lightbox-doc-card">
                  <span className={`doc-badge doc-badge-${currentAtt.kind}`}>{badge}</span>
                  <div className="chapter-lightbox-doc-icon">{renderDocIcon(currentAtt.kind)}</div>
                  <strong>{currentAtt.name}</strong>
                  {currentAtt.sizeBytes ? <span>{formatBytes(currentAtt.sizeBytes)}</span> : null}
                  <a
                    href={currentAtt.url}
                    download={currentAtt.name}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="button button-light"
                  >
                    <Download size={14} /> Download {badge}
                  </a>
                </div>
              )}
            </>
          ) : (
            <div className="chapter-lightbox-empty">
              <ImageOff size={28} />
              <span>No media attached to this chapter</span>
            </div>
          )}

          {attachments.length > 1 && (
            <div className="chapter-lightbox-att-nav">
              <button
                type="button"
                aria-label="Previous attachment"
                onClick={() => onChangeAttachment((safeAttIdx - 1 + attachments.length) % attachments.length)}
              >
                <ArrowLeft size={15} />
              </button>
              <span>
                File {pad2(safeAttIdx + 1)} / {pad2(attachments.length)}
              </span>
              <button
                type="button"
                aria-label="Next attachment"
                onClick={() => onChangeAttachment((safeAttIdx + 1) % attachments.length)}
              >
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </div>

        <div className="chapter-lightbox-body">
          <div className="chapter-lightbox-meta">
            <span>
              CHAPTER {pad2(chapter.chapterNumber)}
              {chapter.meta ? ` · ${chapter.meta}` : ''}
              {chapter.locationName ? ` · ${chapter.locationName.toUpperCase()}` : ''}
            </span>
            {currentAtt?.url && (
              <a
                href={currentAtt.url}
                download={currentAtt.name || undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="share-chip chapter-lightbox-dl"
              >
                <Download size={13} /> Download
              </a>
            )}
          </div>

          <h2>{chapter.title || 'Untitled chapter'}</h2>
          <p className="chapter-lightbox-story">
            {chapter.description || 'No memory note added for this chapter yet.'}
          </p>

          {items.length > 1 && (
            <div className="chapter-lightbox-footer">
              <button
                type="button"
                aria-label="Previous chapter"
                onClick={() => {
                  onChangeChapter((safeChapterIdx - 1 + items.length) % items.length);
                  onChangeAttachment(0);
                }}
              >
                <ArrowLeft size={16} />
              </button>
              <span>
                Chapter {pad2(safeChapterIdx + 1)} / {pad2(items.length)}
              </span>
              <button
                type="button"
                aria-label="Next chapter"
                onClick={() => {
                  onChangeChapter((safeChapterIdx + 1) % items.length);
                  onChangeAttachment(0);
                }}
              >
                <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
