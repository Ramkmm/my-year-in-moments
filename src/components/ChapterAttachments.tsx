import {
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Film,
  Maximize2,
  Presentation,
} from 'lucide-react';
import {
  attachmentBadgeLabel,
  formatBytes,
  getAttachmentDisplayName,
  getAttachmentKind,
  type AttachmentKind,
  type ChapterAttachment,
} from '../types/journal';

export type ResolvedChapterAttachment = ChapterAttachment & {
  url: string;
  kind: AttachmentKind;
  displayName: string;
};

export function resolveChapterAttachments(
  attachments: ChapterAttachment[],
  urlLookup: (storagePath: string) => string
): ResolvedChapterAttachment[] {
  return attachments.map((att) => ({
    ...att,
    url: urlLookup(att.storagePath),
    kind: getAttachmentKind(att.mimeType, att.name || att.storagePath),
    displayName: getAttachmentDisplayName(att),
  }));
}

function DocTypeIcon({ kind }: { kind: AttachmentKind }) {
  if (kind === 'excel') return <FileSpreadsheet size={18} />;
  if (kind === 'ppt') return <Presentation size={18} />;
  if (kind === 'video') return <Film size={18} />;
  return <FileText size={18} />;
}

export function AttachmentFileCard({
  attachment,
  onPreview,
  compact = false,
}: {
  attachment: ResolvedChapterAttachment;
  onPreview?: () => void;
  compact?: boolean;
}) {
  const badge = attachmentBadgeLabel(attachment.kind);
  const canPreviewInLightbox = attachment.kind === 'pdf' || attachment.kind === 'video' || attachment.kind === 'image';

  return (
    <div className={`doc-file-card ${compact ? 'doc-file-card-compact' : ''}`}>
      <div className="doc-file-card-top">
        <span className={`doc-badge doc-badge-${attachment.kind}`}>{badge}</span>
        <div className="doc-file-card-meta">
          <strong title={attachment.displayName}>{attachment.displayName}</strong>
          {attachment.sizeBytes ? <span>{formatBytes(attachment.sizeBytes)}</span> : null}
        </div>
        <span className="doc-file-icon" aria-hidden="true">
          <DocTypeIcon kind={attachment.kind} />
        </span>
      </div>
      <div className="doc-file-actions">
        {onPreview && (
          <button type="button" className="share-chip" onClick={onPreview}>
            {canPreviewInLightbox ? <Eye size={12} /> : <Maximize2 size={12} />}{' '}
            {attachment.kind === 'pdf' ? 'Preview' : 'View'}
          </button>
        )}
        {attachment.url && (
          <a
            href={attachment.url}
            download={attachment.displayName}
            target="_blank"
            rel="noopener noreferrer"
            className="share-chip"
          >
            <Download size={12} /> Download
          </a>
        )}
      </div>
    </div>
  );
}

export function ChapterAttachmentsStrip({
  attachments,
  onOpenAttachment,
  skipFirst = false,
}: {
  attachments: ResolvedChapterAttachment[];
  onOpenAttachment: (index: number) => void;
  skipFirst?: boolean;
}) {
  const entries = attachments
    .map((att, index) => ({ att, index }))
    .filter(({ index }) => !(skipFirst && index === 0));

  if (entries.length === 0) return null;

  return (
    <div className="chapter-attachments-strip">
      {entries.map(({ att, index }) => {
        if (att.kind === 'image') {
          return (
            <button
              type="button"
              key={`${att.storagePath}-${index}`}
              className="chapter-att-thumb"
              onClick={() => onOpenAttachment(index)}
              aria-label={`Enlarge ${att.displayName}`}
            >
              {att.url ? (
                <img src={att.url} alt={att.displayName} loading="lazy" />
              ) : (
                <span className="chapter-att-missing">IMG</span>
              )}
              <span className="chapter-att-zoom">
                <Maximize2 size={11} />
              </span>
            </button>
          );
        }

        if (att.kind === 'video') {
          return (
            <div className="chapter-att-video-tile" key={`${att.storagePath}-${index}`}>
              {att.url ? (
                <video src={att.url} controls playsInline preload="metadata" />
              ) : (
                <div className="chapter-att-missing">Video unavailable</div>
              )}
              <button
                type="button"
                className="chapter-att-enlarge-bar"
                onClick={() => onOpenAttachment(index)}
              >
                <Maximize2 size={11} /> Enlarge video
              </button>
            </div>
          );
        }

        return (
          <AttachmentFileCard
            key={`${att.storagePath}-${index}`}
            attachment={att}
            compact
            onPreview={() => onOpenAttachment(index)}
          />
        );
      })}
    </div>
  );
}
