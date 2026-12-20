import { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, MapPin, Sparkles } from 'lucide-react';
import { fetchPublicShareBySlug, type PublicShareResult } from '../lib/cloudStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { categoryLabel, pad2 } from '../types/journal';
import { PhotoSurface } from './PhotoSurface';

export function ShareView({ slug, onGoHome }: { slug: string; onGoHome: () => void }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicShareResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!isSupabaseConfigured) {
      setLoading(false);
      setError('Public cloud share links require Supabase configuration.');
      return;
    }

    setLoading(true);
    setError('');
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
          <span className="brand-mark">
            <Sparkles size={14} />
          </span>{' '}
          the yearbook <span className="brand-period">·</span>
        </a>
        <button type="button" className="edit-link" onClick={onGoHome}>
          <ArrowLeft size={14} /> Back to My Year in Moments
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
              Explore My Year in Moments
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
            </header>

            <div className="memory-grid">
              {result.story.moments.map((moment, i) => {
                const url = result.signedUrls[moment.image] ?? '';
                return (
                  <article className={`memory-card memory-${moment.color}`} key={moment.id ?? i}>
                    <PhotoSurface src={url} alt={moment.title} className="memory-image">
                      <span className="memory-number">{pad2(i + 1)}</span>
                    </PhotoSurface>
                    <div className="memory-meta">
                      {categoryLabel(moment.category)}
                      {moment.date ? ` · ${moment.date}` : ''}
                    </div>
                    <div className="memory-title">{moment.title}</div>
                    {moment.locationName && (
                      <div className="share-location">
                        <MapPin size={12} /> {moment.locationName}
                      </div>
                    )}
                    <p>{moment.description}</p>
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
            {result.chapter.location_name && (
              <p className="share-location">
                <MapPin size={13} /> {result.chapter.location_name}
              </p>
            )}
            <PhotoSurface
              src={
                result.photos[0]?.storage_path
                  ? result.signedUrls[result.photos[0].storage_path] ?? ''
                  : ''
              }
              alt={result.chapter.title}
              className="share-hero-image"
              eager
            />
            {result.chapter.story && <p className="share-story-body">{result.chapter.story}</p>}
          </article>
        )}
      </section>
    </main>
  );
}
