import { useMemo, useState, useEffect } from 'react';
import { ArrowLeft, CalendarDays, Check, Copy, MapPin, Maximize2, Share2, Sparkles } from 'lucide-react';
import { fetchPublicShareBySlug, type PublicShareResult } from '../lib/cloudStore';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  categoryLabel,
  getAttachmentDisplayName,
  getAttachmentKind,
  getMomentAttachments,
  pad2,
} from '../types/journal';
import {
  AttachmentFileCard,
  ChapterAttachmentsStrip,
  resolveChapterAttachments,
  type ResolvedChapterAttachment,
} from './ChapterAttachments';
import { BrandLogo } from './BrandLogo';
import { ChapterLightbox, type LightboxChapterItem } from './ChapterLightbox';
import { PhotoSurface } from './PhotoSurface';

export function ShareView({ slug, onGoHome }: { slug: string; onGoHome: () => void }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicShareResult | null>(null);
  const [lightbox, setLightbox] = useState<{ chapterIndex: number; attachmentIndex: number } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const publicUrl = typeof window !== 'undefined' ? window.location.href : '';
  const encodedPublicUrl = encodeURIComponent(publicUrl);
  const shareTitle =
    result?.kind === 'yearbook'
      ? result.story.name
      : result?.kind === 'chapter'
        ? result.chapter.title
        : 'Shared Story';
  const encodedShareText = encodeURIComponent(`${shareTitle} — Moments365days`);

  const copyPublicUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const renderSocialShareBar = () => (
    <div className="share-public-social-bar" aria-label="Share this link">
      <button type="button" className="share-chip" onClick={() => void copyPublicUrl()}>
        {copiedLink ? <Check size={12} /> : <Copy size={12} />} {copiedLink ? 'Copied Link' : 'Copy Link'}
      </button>
      <a
        className="share-chip"
        href={`https://wa.me/?text=${encodedShareText}%20${encodedPublicUrl}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Share2 size={12} /> WhatsApp
      </a>
      <a
        className="share-chip"
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedPublicUrl}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        LinkedIn
      </a>
      <a
        className="share-chip"
        href={`https://twitter.com/intent/tweet?text=${encodedShareText}&url=${encodedPublicUrl}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        X
      </a>
      <a
        className="share-chip"
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedPublicUrl}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Facebook
      </a>
    </div>
  );

  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured) {
      setLoading(false);
      setError('Public cloud share links require Supabase configuration.');
      return;
    }

    setLoading(true);
    setError('');
    setLightbox(null);
    fetchPublicShareBySlug(slug)
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load shared story.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const lightboxItems: LightboxChapterItem[] = useMemo(() => {
    if (!result) return [];
    if (result.kind === 'yearbook') {
      return result.story.moments.map((moment, i) => {
        const resolved = resolveChapterAttachments(
          getMomentAttachments(moment),
          (path) => result.signedUrls[path] ?? ''
        );
        return {
          chapterNumber: i + 1,
          title: moment.title,
          meta: `${categoryLabel(moment.category)}${moment.date ? ` · ${moment.date}` : ''}`,
          locationName: moment.locationName,
          description: moment.description,
          attachments: resolved.map((att) => ({
            url: att.url,
            kind: att.kind,
            name: att.displayName,
            sizeBytes: att.sizeBytes,
            mimeType: att.mimeType,
          })),
        };
      });
    }

    const ch = result.chapter;
    const attachments = result.photos.map((p) => {
      const kind = getAttachmentKind(p.mime_type, p.caption || p.storage_path);
      return {
        url: result.signedUrls[p.storage_path] ?? '',
        kind,
        name: getAttachmentDisplayName({ name: p.caption ?? undefined, storagePath: p.storage_path }),
        sizeBytes: p.size_bytes,
        mimeType: p.mime_type,
      };
    });
    return [
      {
        chapterNumber: ch.chapter_number,
        title: ch.title,
        meta: `${categoryLabel(ch.category)}${ch.happened_on ? ` · ${ch.happened_on}` : ''}`,
        locationName: ch.location_name ?? undefined,
        description: ch.story ?? '',
        attachments,
      },
    ];
  }, [result]);

  const singleChapterAttachments: ResolvedChapterAttachment[] = useMemo(() => {
    if (!result || result.kind !== 'chapter') return [];
    return result.photos.map((p, idx) => ({
      id: p.id,
      storagePath: p.storage_path,
      mimeType: p.mime_type,
      sizeBytes: p.size_bytes,
      name: p.caption ?? undefined,
      sortOrder: p.sort_order ?? idx,
      url: result.signedUrls[p.storage_path] ?? '',
      kind: getAttachmentKind(p.mime_type, p.caption || p.storage_path),
      displayName: getAttachmentDisplayName({ name: p.caption ?? undefined, storagePath: p.storage_path }),
    }));
  }, [result]);

  const renderPrimaryMedia = (
    primary: ResolvedChapterAttachment | undefined,
    title: string,
    chapterIdx: number,
    badgeNumber?: string,
    heroMode = false
  ) => {
    if (!primary || !primary.url) {
      return (
        <PhotoSurface
          src=""
          alt={title}
          className={heroMode ? 'share-hero-image' : 'memory-image'}
          eager={heroMode}
        >
          {badgeNumber && <span className="memory-number">{badgeNumber}</span>}
        </PhotoSurface>
      );
    }

    if (primary.kind === 'image') {
      return (
        <div
          className="media-clickable-wrap"
          role="button"
          tabIndex={0}
          aria-label={`Enlarge ${title}`}
          onClick={() => setLightbox({ chapterIndex: chapterIdx, attachmentIndex: 0 })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setLightbox({ chapterIndex: chapterIdx, attachmentIndex: 0 });
            }
          }}
        >
          <PhotoSurface
            src={primary.url}
            alt={title}
            className={heroMode ? 'share-hero-image' : 'memory-image'}
            eager={heroMode}
          >
            {badgeNumber && <span className="memory-number">{badgeNumber}</span>}
            <span className="memory-view">
              <Maximize2 size={14} />
            </span>
          </PhotoSurface>
        </div>
      );
    }

    if (primary.kind === 'video') {
      return (
        <div className={heroMode ? 'share-hero-video-wrap' : 'memory-video-wrap'}>
          {badgeNumber && <span className="memory-number">{badgeNumber}</span>}
          <video
            src={primary.url}
            controls
            playsInline
            preload="metadata"
            className={heroMode ? 'share-hero-video' : 'memory-video'}
          />
          <button
            type="button"
            className="chapter-att-enlarge-bar"
            onClick={() => setLightbox({ chapterIndex: chapterIdx, attachmentIndex: 0 })}
          >
            <Maximize2 size={12} /> Enlarge video
          </button>
        </div>
      );
    }

    return (
      <div className={heroMode ? 'share-hero-doc-wrap' : 'memory-doc-wrap'}>
        {badgeNumber && <span className="memory-doc-number">{badgeNumber}</span>}
        <AttachmentFileCard
          attachment={primary}
          onPreview={() => setLightbox({ chapterIndex: chapterIdx, attachmentIndex: 0 })}
        />
      </div>
    );
  };

  return (
    <main className="min-h-screen share-page">
      <nav className="site-nav page-pad">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onGoHome();
          }}
        >
          <BrandLogo size={24} />
        </a>
        <button type="button" className="edit-link" onClick={onGoHome}>
          <ArrowLeft size={14} /> Back to Moments365days
        </button>
      </nav>

      <section className="share-page-body page-pad">
        {loading && <p className="share-status">Loading shared moments...</p>}
        {!loading && error && (
          <div className="empty-chapters-card">
            <h3>Shared story unavailable</h3>
            <p>{error}</p>
            <button type="button" className="button button-light" onClick={onGoHome}>
              Return home
            </button>
          </div>
        )}
        {!loading && !error && !result && (
          <div className="empty-chapters-card">
            <h3>Nothing shared at this link</h3>
            <p>This yearbook or chapter may be private or no longer available.</p>
            <button type="button" className="button button-light" onClick={onGoHome}>
              Explore Moments365days
            </button>
          </div>
        )}

        {!loading && !error && result?.kind === 'yearbook' && (
          <>
            <header className="share-header">
              <div className="eyebrow">
                <Sparkles size={12} /> SHARED {result.story.scope.toUpperCase()} YEARBOOK · {result.story.year}
              </div>
              <h1>{result.story.name}</h1>
              {result.story.tagline && <p className="hero-deck">{result.story.tagline}</p>}
              {renderSocialShareBar()}
              {result.story.coverPhotoPath && result.signedUrls[result.story.coverPhotoPath] && (
                <PhotoSurface
                  src={result.signedUrls[result.story.coverPhotoPath]}
                  alt={`${result.story.name} cover`}
                  className="share-cover-banner"
                  eager
                />
              )}
            </header>

            <div className="memory-grid">
              {result.story.moments.map((moment, i) => {
                const resolved = resolveChapterAttachments(
                  getMomentAttachments(moment),
                  (path) => result.signedUrls[path] ?? ''
                );
                const primary = resolved[0];
                const chapterNum = pad2(i + 1);

                return (
                  <article className={`memory-card memory-${moment.color}`} key={moment.id ?? i}>
                    {renderPrimaryMedia(primary, moment.title || `Chapter ${chapterNum}`, i, chapterNum, false)}
                    <div className="memory-meta">
                      {categoryLabel(moment.category)}
                      {moment.date ? ` · ${moment.date}` : ''}
                    </div>
                    <div className="memory-title-row">
                      <button
                        type="button"
                        className="memory-title-btn"
                        onClick={() => setLightbox({ chapterIndex: i, attachmentIndex: 0 })}
                      >
                        <span className="memory-title">{moment.title || 'Untitled chapter'}</span>
                      </button>
                      <button
                        type="button"
                        className="memory-enlarge-chip"
                        aria-label={`Enlarge ${moment.title || `Chapter ${chapterNum}`}`}
                        onClick={() => setLightbox({ chapterIndex: i, attachmentIndex: 0 })}
                      >
                        <Maximize2 size={12} /> View
                      </button>
                    </div>
                    {moment.locationName && (
                      <div className="share-location">
                        <MapPin size={12} /> {moment.locationName}
                      </div>
                    )}
                    <p>{moment.description}</p>
                    <ChapterAttachmentsStrip
                      attachments={resolved}
                      skipFirst
                      onOpenAttachment={(attIdx) => setLightbox({ chapterIndex: i, attachmentIndex: attIdx })}
                    />
                  </article>
                );
              })}
            </div>
          </>
        )}

        {!loading && !error && result?.kind === 'chapter' && (
          <article className="share-single-chapter">
            <div className="eyebrow">
              <CalendarDays size={12} /> CHAPTER {pad2(result.chapter.chapter_number)} ·{' '}
              {categoryLabel(result.chapter.category)}
              {result.chapter.happened_on ? ` · ${result.chapter.happened_on}` : ''}
            </div>
            <h1>{result.chapter.title}</h1>
            <div className="share-single-chapter-bar">
              {result.chapter.location_name && (
                <p className="share-location">
                  <MapPin size={13} /> {result.chapter.location_name}
                </p>
              )}
              <button
                type="button"
                className="share-chip"
                onClick={() => setLightbox({ chapterIndex: 0, attachmentIndex: 0 })}
              >
                <Maximize2 size={12} /> Enlarge view
              </button>
            </div>
            {renderSocialShareBar()}
            {renderPrimaryMedia(
              singleChapterAttachments[0],
              result.chapter.title,
              0,
              undefined,
              true
            )}
            {result.chapter.story && <p className="share-story-body">{result.chapter.story}</p>}
            <ChapterAttachmentsStrip
              attachments={singleChapterAttachments}
              skipFirst
              onOpenAttachment={(attIdx) => setLightbox({ chapterIndex: 0, attachmentIndex: attIdx })}
            />
          </article>
        )}
      </section>

      {lightbox && lightboxItems.length > 0 && (
        <ChapterLightbox
          items={lightboxItems}
          activeChapterIndex={lightbox.chapterIndex}
          activeAttachmentIndex={lightbox.attachmentIndex}
          onChangeChapter={(chapterIndex) => setLightbox({ chapterIndex, attachmentIndex: 0 })}
          onChangeAttachment={(attachmentIndex) =>
            setLightbox((prev) => (prev ? { ...prev, attachmentIndex } : null))
          }
          onClose={() => setLightbox(null)}
        />
      )}
    </main>
  );
}
