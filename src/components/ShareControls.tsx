import { useState } from 'react';
import { Check, Copy, Globe, Share2 } from 'lucide-react';

export function ShareControls({
  title,
  shareSlug,
  isPublic,
  disabled = false,
  onTogglePublic,
}: {
  title: string;
  shareSlug?: string;
  isPublic: boolean;
  disabled?: boolean;
  onTogglePublic: (next: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);

  const shareUrl = shareSlug ? `${window.location.origin}/share/${shareSlug}` : '';
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${title} — Moments365days`);

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <div className="share-box">
      <label className="share-toggle">
        <input
          type="checkbox"
          checked={isPublic}
          disabled={disabled}
          onChange={(e) => onTogglePublic(e.target.checked)}
        />
        <span>
          <Globe size={13} /> Public share link {isPublic ? '(live)' : '(private)'}
        </span>
      </label>

      {isPublic && shareSlug && (
        <div className="share-links-row">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Public share URL"
            onClick={(e) => e.currentTarget.select()}
          />
          <button type="button" className="share-chip" onClick={() => void copyLink()}>
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
          </button>
          <a
            className="share-chip"
            href={`https://wa.me/?text=${encodedText}%20${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Share2 size={12} /> WhatsApp
          </a>
          <a
            className="share-chip"
            href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn
          </a>
          <a
            className="share-chip"
            href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            X
          </a>
          <a
            className="share-chip"
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Facebook
          </a>
        </div>
      )}
    </div>
  );
}
