import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Compass,
  Download,
  FilePlus2,
  Heart,
  ImageOff,
  Layers3,
  Maximize2,
  Menu,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';

type Stat = { value: string; label: string; icon: string };
type Moment = {
  id?: string;
  month: string;
  date?: string;
  title: string;
  type: string;
  description: string;
  image: string;
  color: string;
};
type Story = {
  name: string;
  year: string;
  tagline: string;
  stats: Stat[];
  moments: Moment[];
};

const STORAGE_KEY = 'my-2026-wrapped';
const DB_NAME = 'my-2026-wrapped-photos';

const DEMO_STORY: Story = {
  name: 'Maya Lin',
  year: '2026',
  tagline: 'A year of quiet mornings, coastal detours, long tables, and late-night breakthroughs.',
  stats: [
    { value: '18', label: 'sunrises caught early', icon: '✳' },
    { value: '4', label: 'coastal towns explored', icon: '⌁' },
    { value: '365', label: 'days in my own orbit', icon: '♡' },
    { value: '42', label: 'film frames developed', icon: '✧' },
  ],
  moments: [
    {
      id: 'demo-1',
      month: '01',
      date: '2026-01-14',
      title: 'Quiet mornings at Cornerstone',
      type: 'PERSONAL',
      description:
        'January began with an empty linen notebook, stoneware coffee by a sunlit window, and a promise to move at a steadier pace.',
      image: '/moments/demo-1.jpg',
      color: 'coral',
    },
    {
      id: 'demo-2',
      month: '02',
      date: '2026-04-19',
      title: 'Dusk above the cliffs',
      type: 'TRAVEL',
      description:
        'A spontaneous spring train down the coast, salty wind on the stone terrace, and the horizon glowing amber before nightfall.',
      image: '/moments/demo-2.jpg',
      color: 'blue',
    },
    {
      id: 'demo-3',
      month: '03',
      date: '2026-07-26',
      title: 'Supper under string lights',
      type: 'FRIENDS & FAMILY',
      description:
        'Wildflowers in glass jars, warm bread passed across the wooden table, and six hours of unhurried laughter in the garden.',
      image: '/moments/demo-3.jpg',
      color: 'gold',
    },
    {
      id: 'demo-4',
      month: '04',
      date: '2026-10-08',
      title: 'After hours, in orbit',
      type: 'CREATIVE',
      description:
        'Midnight ink sketches under the brass lamp, city lights blurred past the windowpane, and the night the big project finally clicked.',
      image: '/moments/demo-4.jpg',
      color: 'purple',
    },
  ],
};

function createBlankStory(): Story {
  return {
    name: 'Your name',
    year: '2026',
    tagline: 'Your year, in your own words. Open the editor to add your first chapter and photos.',
    stats: [
      { value: '0', label: 'chapters captured', icon: '✳' },
      { value: '0', label: 'places visited', icon: '⌁' },
      { value: '365', label: 'days of showing up', icon: '♡' },
      { value: '0', label: 'moments kept', icon: '✧' },
    ],
    moments: [],
  };
}

function createEmptyChapter(index: number): Moment {
  const colors = ['coral', 'blue', 'gold', 'purple'];
  const monthNum = String(((index % 12) + 1)).padStart(2, '0');
  return {
    id: crypto.randomUUID(),
    month: pad2(index + 1),
    date: `2026-${monthNum}-01`,
    title: 'New chapter',
    type: 'PERSONAL',
    description: '',
    image: '',
    color: colors[index % colors.length],
  };
}

const iconMap: Record<string, typeof Sparkles> = { '✳': Sparkles, '⌁': Compass, '♡': Heart, '✧': Star };

function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, '0');
}

function chapterCountWord(count: number): string {
  const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
  return words[count] ?? String(count);
}

function formatMomentDate(dateStr?: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .toUpperCase();
}

function formatMomentMeta(moment: Moment): string {
  const formattedDate = formatMomentDate(moment.date);
  const type = moment.type.trim();
  if (type && formattedDate) return `${type} · ${formattedDate}`;
  return type || formattedDate || 'CHAPTER';
}

function sanitizeImageRef(image: string): string {
  if (image.startsWith('blob:') || image.startsWith('data:') || image.startsWith('http')) {
    return '';
  }
  return image;
}

function normalizeMoments(moments: Moment[]): Moment[] {
  return moments.map((item, idx) => ({
    ...item,
    id: item.id || `chapter-${idx}-${item.title}`,
    month: pad2(idx + 1),
    image: sanitizeImageRef(item.image),
  }));
}

function isUploadedPhotoId(imageRef: string): boolean {
  return Boolean(imageRef) && !imageRef.startsWith('/') && !imageRef.startsWith('./');
}

function resolveImageUrl(imageRef: string, photoUrls: Record<string, string>): string {
  if (!imageRef) return '';
  if (photoUrls[imageRef]) return photoUrls[imageRef];
  if (imageRef.startsWith('/') || imageRef.startsWith('./')) return imageRef;
  return '';
}

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('photos')) {
        request.result.createObjectStore('photos');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function savePhoto(id: string, file: Blob): Promise<void> {
  const db = await openPhotoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    tx.objectStore('photos').put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function removePhoto(id: string): Promise<void> {
  if (!isUploadedPhotoId(id)) return;
  const db = await openPhotoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    tx.objectStore('photos').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadPhotos(): Promise<Record<string, string>> {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly');
    const request = tx.objectStore('photos').getAllKeys();
    request.onsuccess = () => {
      const keys = request.result as string[];
      const urls: Record<string, string> = {};
      let left = keys.length;
      if (!left) {
        db.close();
        resolve(urls);
        return;
      }
      keys.forEach((key) => {
        const get = tx.objectStore('photos').get(key);
        get.onsuccess = () => {
          if (get.result instanceof Blob) {
            urls[key] = URL.createObjectURL(get.result);
          }
          if (!--left) {
            db.close();
            resolve(urls);
          }
        };
        get.onerror = () => {
          if (!--left) {
            db.close();
            resolve(urls);
          }
        };
      });
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

function loadInitialStory(): { story: Story; isDemo: boolean } {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return { story: DEMO_STORY, isDemo: true };
    const parsed: unknown = JSON.parse(saved);
    if (typeof parsed !== 'object' || parsed === null) return { story: DEMO_STORY, isDemo: true };
    const candidate = parsed as Partial<Story>;
    if (
      typeof candidate.name !== 'string' ||
      typeof candidate.year !== 'string' ||
      typeof candidate.tagline !== 'string' ||
      !Array.isArray(candidate.stats) ||
      candidate.stats.length === 0 ||
      !Array.isArray(candidate.moments) ||
      !candidate.stats.every(
        (item) => typeof item?.value === 'string' && typeof item.label === 'string' && typeof item.icon === 'string'
      ) ||
      !candidate.moments.every(
        (item) =>
          typeof item?.month === 'string' &&
          typeof item.title === 'string' &&
          typeof item.type === 'string' &&
          typeof item.description === 'string' &&
          typeof item.image === 'string' &&
          typeof item.color === 'string'
      )
    ) {
      return { story: DEMO_STORY, isDemo: true };
    }
    return {
      story: {
        name: candidate.name,
        year: candidate.year,
        tagline: candidate.tagline,
        stats: candidate.stats,
        moments: normalizeMoments(candidate.moments),
      },
      isDemo: false,
    };
  } catch {
    return { story: DEMO_STORY, isDemo: true };
  }
}

function PhotoSurface({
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

function App() {
  const initial = useMemo(() => loadInitialStory(), []);
  const [story, setStory] = useState<Story>(initial.story);
  const [isDemo, setIsDemo] = useState<boolean>(initial.isDemo);
  const [slide, setSlide] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [seedOnOpen, setSeedOnOpen] = useState(false);
  const [shareLabel, setShareLabel] = useState('Share story');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const photoUrlsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    photoUrlsRef.current = photoUrls;
  }, [photoUrls]);

  useEffect(() => {
    let cancelled = false;
    loadPhotos()
      .then((urls) => {
        if (cancelled) {
          Object.values(urls).forEach(URL.revokeObjectURL);
          return;
        }
        setPhotoUrls(urls);
      })
      .catch(() => {
        if (!cancelled) setPhotoUrls({});
      });
    return () => {
      cancelled = true;
      Object.values(photoUrlsRef.current).forEach(URL.revokeObjectURL);
    };
  }, []);

  useEffect(() => {
    if (isDemo) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(story));
    } catch {
      /* Storage can be unavailable in private or restricted browsing contexts. */
    }
  }, [story, isDemo]);

  useEffect(() => {
    if (story.moments.length === 0) {
      setSlide(0);
      setIsFullscreen(false);
      return;
    }
    setSlide((prev) => (prev >= story.moments.length ? story.moments.length - 1 : prev));
  }, [story.moments.length]);

  const safeSlide = story.moments.length > 0 ? slide % story.moments.length : 0;
  const current = story.moments[safeSlide];
  const imageUrl = (moment?: Moment) => (moment ? resolveImageUrl(moment.image, photoUrls) : '');

  const heroMoment = useMemo(() => {
    if (story.moments.length === 0) return undefined;
    const preferred = story.moments[1];
    if (preferred && imageUrl(preferred)) return preferred;
    return story.moments.find((m) => Boolean(imageUrl(m))) ?? story.moments[0];
  }, [story.moments, photoUrls]);

  const heroPhotoUrl = imageUrl(heroMoment);
  const momentsWithPhotos = useMemo(
    () => story.moments.map((m, idx) => ({ moment: m, index: idx, url: imageUrl(m) })).filter((entry) => Boolean(entry.url)),
    [story.moments, photoUrls]
  );

  const changeSlide = (n: number) => {
    if (story.moments.length === 0) return;
    setSlide((index) => (index + n + story.moments.length) % story.moments.length);
  };

  const stats = useMemo(() => story.stats, [story.stats]);

  const openEditor = (seedChapter = false) => {
    setSeedOnOpen(seedChapter);
    setEditorOpen(true);
  };

  const startBlankJournal = () => {
    const blank = createBlankStory();
    setIsDemo(false);
    setStory(blank);
    setSlide(0);
    setIsFullscreen(false);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(blank));
    } catch {
      /* Ignore storage quota errors. */
    }
  };

  const loadDemoJournal = () => {
    setStory(DEMO_STORY);
    setIsDemo(true);
    setSlide(0);
    setIsFullscreen(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* Ignore storage errors. */
    }
  };

  const share = async () => {
    const text = `${story.name}'s ${story.year} Wrapped — ${story.tagline}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `My ${story.year} Wrapped`, text, url: location.href });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${location.href}`);
      setShareLabel('Copied!');
      window.setTimeout(() => setShareLabel('Share story'), 1800);
    } catch {
      setShareLabel('Use your browser’s share menu');
      window.setTimeout(() => setShareLabel('Share story'), 2400);
    }
  };

  const download = () => {
    const exportPayload = {
      ...story,
      moments: normalizeMoments(story.moments),
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `my-${story.year}-wrapped.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false);
      if (event.key === 'ArrowLeft') changeSlide(-1);
      if (event.key === 'ArrowRight') changeSlide(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, story.moments.length]);

  const chapterCount = story.moments.length;
  const chapterHeading =
    chapterCount === 0 ? (
      <>
        Your blank <span>canvas.</span>
      </>
    ) : (
      <>
        {chapterCountWord(chapterCount)} little{' '}
        <span>{chapterCount === 1 ? 'chapter.' : 'chapters.'}</span>
      </>
    );

  return (
    <main className="min-h-screen overflow-hidden">
      <nav className="site-nav page-pad" aria-label="Main navigation">
        <a className="brand" href="#home">
          <span className="brand-mark">
            <Sparkles size={14} />
          </span>{' '}
          the yearbook <span className="brand-period">·</span>
        </a>
        <div className="nav-links">
          <a href="#moments">the moments</a>
          <a href="#story">your story</a>
          {!isDemo && (
            <button onClick={loadDemoJournal} className="edit-link nav-subtle-action" type="button">
              <RotateCcw size={13} /> View demo
            </button>
          )}
          <button onClick={() => openEditor(false)} className="edit-link" type="button">
            <Pencil size={14} /> Edit story
          </button>
        </div>
        <div className="nav-mobile-actions">
          <button onClick={() => openEditor(false)} className="mobile-edit-pill" type="button">
            <Pencil size={12} /> Edit
          </button>
          <button
            className="nav-mobile"
            type="button"
            onClick={() => document.getElementById('moments')?.scrollIntoView({ behavior: 'smooth' })}
            aria-label="Jump to moments"
          >
            <Menu size={19} />
          </button>
        </div>
      </nav>

      {isDemo && (
        <aside className="demo-banner page-pad" aria-label="Demo journal notice">
          <div className="demo-banner-copy">
            <span className="demo-badge">
              <Sparkles size={11} /> DEMO JOURNAL
            </span>
            <p>
              Previewing sample story &amp; fictional chapters for <strong>{story.name}</strong>. Your edits stay
              privately in this browser.
            </p>
          </div>
          <div className="demo-banner-actions">
            <button type="button" className="demo-btn demo-btn-primary" onClick={() => openEditor(false)}>
              <Pencil size={13} /> Customize story
            </button>
            <button type="button" className="demo-btn demo-btn-ghost" onClick={startBlankJournal}>
              <FilePlus2 size={13} /> Start blank journal
            </button>
          </div>
        </aside>
      )}

      <section className="hero page-pad" id="home">
        <div className="hero-copy">
          <motion.div
            className="eyebrow"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
          >
            <span className="live-dot" /> A PERSONAL YEAR IN REVIEW <span className="eyebrow-divider">/</span>{' '}
            {story.year}
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.25 }}
          >
            A year, in
            <br />
            your own{' '}
            <span className="orbit-word">
              orbit<span className="orbit-star">✳</span>
            </span>
            <span className="period">.</span>
          </motion.h1>
          <motion.p className="hero-deck" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
            {story.tagline}
          </motion.p>
          <motion.div
            className="hero-actions"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.85 }}
          >
            <a className="button button-light" href="#moments">
              Step into the year <ArrowDown size={15} />
            </a>
            <button className="text-action" type="button" onClick={() => openEditor(chapterCount === 0)}>
              <Pencil size={14} /> {chapterCount === 0 ? 'Add your first chapter' : 'Make it yours'}
            </button>
          </motion.div>
          <motion.div
            className="hero-footnote"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.1 }}
          >
            <span className="avatar-stack">
              <i>✿</i>
              <i>☼</i>
              <i>✳</i>
            </span>
            <span>
              A little look back at everything that made this year <em>yours.</em>
            </span>
          </motion.div>
        </div>
        <motion.div
          className="hero-art"
          initial={{ opacity: 0, scale: 0.96, rotate: 1.4 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 0.95, delay: 0.2 }}
        >
          <PhotoSurface
            src={heroPhotoUrl}
            alt={heroMoment?.title ?? 'Yearbook cover photograph'}
            className="hero-photo"
            eager
            fallbackText={chapterCount === 0 ? 'Add a photo to light up your cover' : undefined}
          />
          <div className="photo-grain" />
          <span className="image-label image-label-top">
            <span className="label-dot" /> {isDemo ? 'SAMPLE EDITION · ' : ''}
            {story.name.toUpperCase()}
          </span>
          <div className="photo-stamp">
            {story.year}
            <span>THE GOOD PARTS</span>
          </div>
          <motion.div
            className="floating-note"
            animate={{ y: [0, -7, 0], rotate: [-2, -1, -2] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <span className="note-flower">✿</span>
            <span>
              look how far
              <br />
              you came
            </span>
            <span className="note-heart">♡</span>
          </motion.div>
          <div className="image-counter">
            {chapterCount > 0 ? pad2(safeSlide + 1) : '00'} <span /> {pad2(chapterCount)}
          </div>
        </motion.div>
        <span className="hero-side-label">A YEARBOOK FOR THE LIFE YOU ACTUALLY LIVED</span>
      </section>

      <div className="chapter-ribbon">
        <span>01</span>
        <span>THE LITTLE THINGS ADD UP</span>
        <span>✳</span>
        <span>KEEP TURNING</span>
        <span>02</span>
      </div>

      <section className="stats-section page-pad" id="story">
        <div className="section-head">
          <div>
            <div className="eyebrow">
              <span className="mini-spark">✳</span> THE YEAR, IN A FEW FEELINGS
            </div>
            <h2>
              Look at you, <span>showing up.</span>
            </h2>
          </div>
          <div className="section-note">
            Not a scoreboard. Just little reminders
            <br />
            that a lot can happen in a year.
          </div>
        </div>
        {isDemo && (
          <p className="sample-note">
            Demo stats shown for illustration — edit every number and label to make them yours.
          </p>
        )}
        <div className="stats-grid">
          {stats.map((stat, i) => {
            const Icon = iconMap[stat.icon] ?? Sparkles;
            return (
              <motion.article
                className={`stat-card stat-${i % 4}`}
                key={`${i}-${stat.label}`}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.35 }}
                transition={{ delay: i * 0.1 }}
              >
                <div className="stat-top">
                  <Icon size={16} strokeWidth={1.6} />
                  <span>{pad2(i + 1)}</span>
                </div>
                <div className="stat-value">{stat.value}</div>
                <div className="stat-label">{stat.label}</div>
              </motion.article>
            );
          })}
        </div>
        <div className="stats-caption">
          <span className="caption-star">✳</span>
          <span>Every number starts somewhere. Yours start with the stories you choose to tell.</span>
          <button type="button" onClick={() => openEditor(chapterCount === 0)}>
            Add your moments <ArrowUpRight size={14} />
          </button>
        </div>
      </section>

      <section className="memories-section page-pad" id="moments">
        <div className="section-head memories-head">
          <div>
            <div className="eyebrow">
              <CalendarDays size={13} /> THE MOMENTS THAT MADE IT
            </div>
            <h2>{chapterHeading}</h2>
          </div>
          <p>
            Some days blur into each other.
            <br />
            These ones stayed.
          </p>
        </div>

        {chapterCount > 0 ? (
          <div className="memory-grid">
            {story.moments.map((moment, i) => {
              const chapterNum = pad2(i + 1);
              const url = imageUrl(moment);
              return (
                <motion.button
                  type="button"
                  className={`memory-card memory-${moment.color}`}
                  key={moment.id || `${i}-${moment.title}`}
                  onClick={() => {
                    setSlide(i);
                    setIsFullscreen(true);
                  }}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ delay: (i % 2) * 0.12 }}
                >
                  <PhotoSurface src={url} alt={moment.title || `Chapter ${chapterNum}`} className="memory-image">
                    <span className="memory-number">{chapterNum}</span>
                    <span className="memory-icon">
                      {i % 4 === 0 ? (
                        <Sun size={17} />
                      ) : i % 4 === 1 ? (
                        <Compass size={17} />
                      ) : i % 4 === 2 ? (
                        <Heart size={17} />
                      ) : (
                        <Zap size={17} />
                      )}
                    </span>
                    <span className="memory-view">
                      <Maximize2 size={14} />
                    </span>
                  </PhotoSurface>
                  <div className="memory-meta">{formatMomentMeta(moment)}</div>
                  <div className="memory-title">
                    {moment.title || 'Untitled chapter'}
                    <ArrowUpRight size={15} />
                  </div>
                  <p>{moment.description || 'Tap to view this chapter or open the editor to add your memory.'}</p>
                  <span className="memory-line" />
                </motion.button>
              );
            })}
          </div>
        ) : (
          <div className="empty-chapters-card">
            <div className="empty-chapters-icon">
              <Sparkles size={20} />
            </div>
            <h3>Your journal is ready for its first chapter.</h3>
            <p>
              Add a title, a date, a short memory, and a photograph—everything stays saved right in your browser.
            </p>
            <div className="empty-chapters-actions">
              <button type="button" className="button button-light" onClick={() => openEditor(true)}>
                <Plus size={14} /> Add your first chapter
              </button>
              <button type="button" className="text-action" onClick={loadDemoJournal}>
                <RotateCcw size={14} /> Load example journal
              </button>
            </div>
          </div>
        )}

        <section className="photo-gallery page-pad" aria-label="Personal photo gallery">
          <div className="eyebrow">
            <Camera size={13} /> {isDemo ? 'SAMPLE PHOTO ALBUM' : 'YOUR PHOTO ALBUM'}
          </div>
          <h2>
            Little moments, <span>kept close.</span>
          </h2>
          {momentsWithPhotos.length > 0 ? (
            <div className="gallery-grid">
              {momentsWithPhotos.map(({ moment, index, url }) => (
                <button
                  type="button"
                  key={moment.id || `${index}-${moment.image}`}
                  onClick={() => {
                    setSlide(index);
                    setIsFullscreen(true);
                  }}
                >
                  <GalleryThumb key={url} src={url} alt={moment.title || `Chapter ${pad2(index + 1)}`} />
                  <span>
                    <em className="gallery-num">{pad2(index + 1)}</em> {moment.title || 'Untitled chapter'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="gallery-empty">Your uploaded chapter photos will live here.</p>
          )}
        </section>

        <div className="memory-bottom">
          <span>MORE MOMENTS, MORE YOU.</span>
          <button type="button" onClick={() => openEditor(chapterCount === 0)}>
            <Camera size={14} /> Add to the album <ArrowUpRight size={14} />
          </button>
        </div>
      </section>

      <section className="slideshow-section page-pad">
        <div className="slide-intro">
          <div className="eyebrow">
            <Layers3 size={13} /> THE YEAR, TURNED INTO A STORY
          </div>
          <h2>
            Press play
            <br />
            on <span>your year.</span>
          </h2>
          <p>
            A few highlights. Plenty of heart.
            <br />
            All the good stuff in one place.
          </p>
          <button
            type="button"
            className="slide-play"
            onClick={() => {
              if (chapterCount > 0) {
                setSlide(0);
                setIsFullscreen(true);
              } else {
                openEditor(true);
              }
            }}
          >
            <Play size={14} fill="currentColor" />{' '}
            {chapterCount > 0 ? 'Start the slideshow' : 'Create a chapter to play'}
          </button>
        </div>
        <div className="slideshow-wrap">
          {chapterCount > 0 && current ? (
            <>
              <div className="slide-tabs">
                {story.moments.map((moment, i) => (
                  <button
                    type="button"
                    aria-label={`Show chapter ${pad2(i + 1)}: ${moment.title}`}
                    onClick={() => setSlide(i)}
                    className={i === safeSlide ? 'active' : ''}
                    key={moment.id || `${i}-${moment.title}`}
                  >
                    <span>{pad2(i + 1)}</span>
                    <i />
                  </button>
                ))}
              </div>
              <AnimatePresence mode="wait">
                <motion.article
                  key={`${safeSlide}-${current.id || current.title}`}
                  className="slide-card"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  transition={{ duration: 0.3 }}
                >
                  <PhotoSurface
                    src={imageUrl(current)}
                    alt={current.title || `Chapter ${pad2(safeSlide + 1)}`}
                    className="slide-image"
                  >
                    <span className="slide-overline">{formatMomentMeta(current)}</span>
                    <span className="slide-big-number">{pad2(safeSlide + 1)}</span>
                    <span className="slide-corner">{story.year}</span>
                  </PhotoSurface>
                  <div className="slide-content">
                    <div>
                      <span className="slide-kicker">
                        CHAPTER {pad2(safeSlide + 1)} <i>✳</i>
                      </span>
                      <h3>{current.title || 'Untitled chapter'}</h3>
                      <p>{current.description || 'Open the story editor to add a note for this chapter.'}</p>
                    </div>
                    <div className="slide-controls">
                      <button type="button" aria-label="Previous memory" onClick={() => changeSlide(-1)}>
                        <ArrowLeft size={16} />
                      </button>
                      <span>
                        {pad2(safeSlide + 1)} <i>/</i> {pad2(chapterCount)}
                      </span>
                      <button type="button" aria-label="Next memory" onClick={() => changeSlide(1)}>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                </motion.article>
              </AnimatePresence>
            </>
          ) : (
            <div className="slide-card slide-empty-card">
              <div className="slide-image photo-empty">
                <div className="photo-fallback" aria-hidden="true">
                  <Layers3 size={22} strokeWidth={1.5} />
                  <span>No chapters in slideshow yet</span>
                </div>
                <span className="slide-overline">BLANK JOURNAL</span>
                <span className="slide-big-number">00</span>
                <span className="slide-corner">{story.year}</span>
              </div>
              <div className="slide-content">
                <div>
                  <span className="slide-kicker">
                    READY WHEN YOU ARE <i>✳</i>
                  </span>
                  <h3>Add your first chapter</h3>
                  <p>Once you add a moment in the editor, your slideshow cards will appear right here.</p>
                </div>
                <button type="button" className="button button-light" onClick={() => openEditor(true)}>
                  Add chapter
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="closing-section page-pad">
        <div className="closing-scribble">✳ &nbsp; ✦ &nbsp; ✳</div>
        <motion.div
          className="closing-card"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <span className="closing-kicker">
            <span /> THAT WAS YOUR YEAR <span />
          </span>
          <h2>
            And the best
            <br />
            is still <em>unwritten.</em>
          </h2>
          <p>
            Keep the moments. Take the feeling.
            <br />
            There’s a whole new chapter waiting.
          </p>
          <button type="button" className="button button-lilac" onClick={share}>
            <Share2 size={15} />
            {shareLabel}
          </button>
          <button type="button" className="download-link" onClick={download}>
            <Download size={13} /> Download your story data
          </button>
        </motion.div>
        <div className="closing-orbit orbit-one" />
        <div className="closing-orbit orbit-two" />
        <span className="closing-spark spark-left">✳</span>
        <span className="closing-spark spark-right">✦</span>
      </section>

      <footer className="footer page-pad">
        <a className="brand" href="#home">
          <span className="brand-mark">
            <Sparkles size={13} />
          </span>{' '}
          the yearbook
        </a>
        <span>MADE OF THE MOMENTS YOU KEEP.</span>
        <button type="button" onClick={() => openEditor(false)}>
          <Pencil size={12} /> YOUR YEAR, YOUR WORDS
        </button>
      </footer>

      <AnimatePresence>
        {editorOpen && (
          <Editor
            story={story}
            isDemo={isDemo}
            photoUrls={photoUrls}
            seedChapterIfEmpty={seedOnOpen}
            onClose={() => setEditorOpen(false)}
            onSave={async (next, removedPhotoIds) => {
              for (const id of removedPhotoIds) {
                await removePhoto(id).catch(() => {});
              }
              if (removedPhotoIds.length > 0) {
                setPhotoUrls((prev) => {
                  const copy = { ...prev };
                  for (const id of removedPhotoIds) {
                    if (copy[id]) URL.revokeObjectURL(copy[id]);
                    delete copy[id];
                  }
                  return copy;
                });
              }
              const normalized: Story = {
                ...next,
                moments: normalizeMoments(next.moments),
              };
              setIsDemo(false);
              setStory(normalized);
              setSlide(0);
              setEditorOpen(false);
            }}
            onStartBlank={async () => {
              const oldIds = story.moments.map((m) => m.image).filter(isUploadedPhotoId);
              for (const id of oldIds) {
                await removePhoto(id).catch(() => {});
              }
              if (oldIds.length > 0) {
                setPhotoUrls((prev) => {
                  const copy = { ...prev };
                  for (const id of oldIds) {
                    if (copy[id]) URL.revokeObjectURL(copy[id]);
                    delete copy[id];
                  }
                  return copy;
                });
              }
              startBlankJournal();
              setEditorOpen(false);
            }}
            onLoadDemo={() => {
              loadDemoJournal();
              setEditorOpen(false);
            }}
            onPhoto={async (file) => {
              const id = crypto.randomUUID();
              await savePhoto(id, file);
              const objectUrl = URL.createObjectURL(file);
              setPhotoUrls((prev) => ({ ...prev, [id]: objectUrl }));
              return id;
            }}
            onDiscardUnsavedPhotos={async (ids) => {
              for (const id of ids) {
                await removePhoto(id).catch(() => {});
              }
              if (ids.length > 0) {
                setPhotoUrls((prev) => {
                  const copy = { ...prev };
                  for (const id of ids) {
                    if (copy[id]) URL.revokeObjectURL(copy[id]);
                    delete copy[id];
                  }
                  return copy;
                });
              }
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isFullscreen && current && (
          <div className="lightbox-backdrop" onClick={() => setIsFullscreen(false)}>
            <motion.div
              className="lightbox"
              role="dialog"
              aria-modal="true"
              aria-label="Chapter slideshow"
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
            >
              <button
                type="button"
                className="lightbox-close"
                aria-label="Close slideshow"
                onClick={() => setIsFullscreen(false)}
              >
                <X size={18} />
              </button>
              <PhotoSurface
                src={imageUrl(current)}
                alt={current.title || `Chapter ${pad2(safeSlide + 1)}`}
                className="lightbox-image"
                eager
              >
                <span>
                  CHAPTER {pad2(safeSlide + 1)} · {formatMomentMeta(current)}
                </span>
                <h2>{current.title || 'Untitled chapter'}</h2>
              </PhotoSurface>
              <div className="lightbox-bottom">
                <p>{current.description || 'No memory note added for this chapter yet.'}</p>
                <div>
                  <button type="button" aria-label="Previous" onClick={() => changeSlide(-1)}>
                    <ArrowLeft size={17} />
                  </button>
                  <span>
                    {pad2(safeSlide + 1)} / {pad2(chapterCount)}
                  </span>
                  <button type="button" aria-label="Next" onClick={() => changeSlide(1)}>
                    <ArrowRight size={17} />
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}

function GalleryThumb({ src, alt }: { src: string; alt: string }) {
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

function Editor({
  story,
  isDemo,
  photoUrls,
  seedChapterIfEmpty,
  onClose,
  onSave,
  onStartBlank,
  onLoadDemo,
  onPhoto,
  onDiscardUnsavedPhotos,
}: {
  story: Story;
  isDemo: boolean;
  photoUrls: Record<string, string>;
  seedChapterIfEmpty: boolean;
  onClose: () => void;
  onSave: (story: Story, removedPhotoIds: string[]) => Promise<void>;
  onStartBlank: () => Promise<void>;
  onLoadDemo: () => void;
  onPhoto: (file: File) => Promise<string>;
  onDiscardUnsavedPhotos: (ids: string[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Story>(() => {
    const copy = structuredClone(story);
    copy.moments = normalizeMoments(copy.moments);
    if (seedChapterIfEmpty && copy.moments.length === 0) {
      copy.moments = [createEmptyChapter(0)];
    }
    return copy;
  });
  const [openChapterIndex, setOpenChapterIndex] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const pendingDeleteRef = useRef<Set<string>>(new Set());
  const newlyUploadedRef = useRef<Set<string>>(new Set());

  const updateMoment = (index: number, key: keyof Moment, value: string) =>
    setDraft((prev) => ({
      ...prev,
      moments: prev.moments.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));

  const updateStat = (index: number, key: keyof Stat, value: string) =>
    setDraft((prev) => ({
      ...prev,
      stats: prev.stats.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));

  const addChapter = () => {
    setDraft((prev) => {
      const nextMoments = [...prev.moments, createEmptyChapter(prev.moments.length)];
      setOpenChapterIndex(nextMoments.length - 1);
      return { ...prev, moments: normalizeMoments(nextMoments) };
    });
  };

  const deleteChapter = (index: number) => {
    const target = draft.moments[index];
    if (target?.image && isUploadedPhotoId(target.image)) {
      if (newlyUploadedRef.current.has(target.image)) {
        newlyUploadedRef.current.delete(target.image);
        void onDiscardUnsavedPhotos([target.image]);
      } else {
        pendingDeleteRef.current.add(target.image);
      }
    }
    setDraft((prev) => ({
      ...prev,
      moments: normalizeMoments(prev.moments.filter((_, i) => i !== index)),
    }));
  };

  const handleClose = async () => {
    const unsavedIds = Array.from(newlyUploadedRef.current);
    if (unsavedIds.length > 0) {
      await onDiscardUnsavedPhotos(unsavedIds);
    }
    onClose();
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(draft, Array.from(pendingDeleteRef.current));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.div
      className="editor-backdrop"
      onClick={() => void handleClose()}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="editor-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Story editor"
        onClick={(e) => e.stopPropagation()}
        initial={{ x: 44 }}
        animate={{ x: 0 }}
        exit={{ x: 44 }}
      >
        <div className="editor-header">
          <div>
            <div className="eyebrow">
              <Pencil size={13} /> YOUR YEARBOOK {isDemo ? '· DEMO PREVIEW' : ''}
            </div>
            <h2>
              Make it <em>yours.</em>
            </h2>
            <p>Your story and photographs stay right here in this browser.</p>
          </div>
          <button type="button" className="icon-button" onClick={() => void handleClose()} aria-label="Close editor">
            <X size={18} />
          </button>
        </div>

        {isDemo && (
          <div className="editor-demo-strip">
            <span>Currently editing the demo journal. Save to keep as yours, or start blank.</span>
            <button type="button" onClick={() => void onStartBlank()}>
              Start blank
            </button>
          </div>
        )}

        <div className="editor-fields">
          <label>
            Your name
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g. Alex"
            />
          </label>
          <label>
            Year
            <input value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} />
          </label>
          <label className="field-wide">
            Your opening line
            <textarea
              rows={2}
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
            />
          </label>

          <div className="editor-subhead">
            <span>THE LITTLE THINGS ADD UP</span>
            <span>YOUR NUMBERS</span>
          </div>
          {draft.stats.map((item, i) => (
            <div className="editor-stat-row" key={i}>
              <input
                aria-label={`Number ${i + 1}`}
                value={item.value}
                onChange={(e) => updateStat(i, 'value', e.target.value)}
              />
              <input
                aria-label={`Number label ${i + 1}`}
                value={item.label}
                onChange={(e) => updateStat(i, 'label', e.target.value)}
              />
            </div>
          ))}

          <div className="editor-subhead">
            <span>THE MOMENTS THAT MADE IT</span>
            <span>
              {draft.moments.length} {draft.moments.length === 1 ? 'CHAPTER' : 'CHAPTERS'}
            </span>
          </div>

          {uploadError && <p className="editor-error field-wide">{uploadError}</p>}

          {draft.moments.map((item, i) => {
            const chapterNum = pad2(i + 1);
            const previewUrl = resolveImageUrl(item.image, photoUrls);
            return (
              <details
                className="editor-moment"
                key={item.id || `${i}-${item.title}`}
                open={i === openChapterIndex}
                onToggle={(e) => {
                  if (e.currentTarget.open) setOpenChapterIndex(i);
                  else if (openChapterIndex === i) setOpenChapterIndex(-1);
                }}
              >
                <summary>
                  <span>
                    {chapterNum} &nbsp; {item.title || 'Untitled chapter'}
                  </span>
                  <ChevronDown size={14} />
                </summary>
                <div className="editor-moment-fields">
                  <label>
                    Chapter title
                    <input
                      value={item.title}
                      onChange={(e) => updateMoment(i, 'title', e.target.value)}
                      placeholder="Give this chapter a title"
                    />
                  </label>
                  <label>
                    Category
                    <input
                      value={item.type}
                      onChange={(e) => updateMoment(i, 'type', e.target.value)}
                      placeholder="e.g. TRAVEL, FAMILY"
                    />
                  </label>
                  <label>
                    Chapter date
                    <input
                      type="date"
                      value={item.date ?? `2026-${pad2((i % 12) + 1)}-01`}
                      onChange={(e) => updateMoment(i, 'date', e.target.value)}
                    />
                  </label>
                  <label className="field-wide">
                    The memory
                    <textarea
                      rows={3}
                      value={item.description}
                      onChange={(e) => updateMoment(i, 'description', e.target.value)}
                      placeholder="Write a few lines about what made this moment stay..."
                    />
                  </label>
                  <div className="photo-editor field-wide">
                    {previewUrl && <EditorThumb key={previewUrl} src={previewUrl} alt={`Selected chapter ${chapterNum}`} />}
                    <label className="upload-button">
                      <Upload size={14} />
                      {item.image ? 'Replace photograph' : 'Add a photograph'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          const file = input.files?.[0];
                          if (!file) return;
                          const validType =
                            ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
                            /\.(jpe?g|png|webp)$/i.test(file.name);
                          if (!validType) {
                            setUploadError('Please choose a JPG, PNG, or WebP photograph.');
                            input.value = '';
                            return;
                          }
                          setUploadError('');
                          try {
                            const id = await onPhoto(file);
                            newlyUploadedRef.current.add(id);
                            if (item.image && isUploadedPhotoId(item.image)) {
                              if (newlyUploadedRef.current.has(item.image)) {
                                newlyUploadedRef.current.delete(item.image);
                                await onDiscardUnsavedPhotos([item.image]);
                              } else {
                                pendingDeleteRef.current.add(item.image);
                              }
                            }
                            updateMoment(i, 'image', id);
                          } catch {
                            setUploadError('Could not save that photograph in this browser.');
                          } finally {
                            input.value = '';
                          }
                        }}
                      />
                    </label>
                    {item.image && (
                      <button
                        type="button"
                        className="remove-photo"
                        onClick={() => {
                          if (isUploadedPhotoId(item.image)) {
                            if (newlyUploadedRef.current.has(item.image)) {
                              newlyUploadedRef.current.delete(item.image);
                              void onDiscardUnsavedPhotos([item.image]);
                            } else {
                              pendingDeleteRef.current.add(item.image);
                            }
                          }
                          updateMoment(i, 'image', '');
                        }}
                      >
                        <Trash2 size={13} /> Remove photo
                      </button>
                    )}
                    <button type="button" className="remove-photo" onClick={() => deleteChapter(i)}>
                      <Trash2 size={13} /> Delete chapter
                    </button>
                  </div>
                </div>
              </details>
            );
          })}

          <button type="button" className="add-chapter" onClick={addChapter}>
            <Plus size={14} /> Add a chapter
          </button>
        </div>

        <div className="editor-footer">
          <div className="editor-footer-links">
            <button type="button" className="reset-button" onClick={() => void onStartBlank()}>
              Start blank journal
            </button>
            {!isDemo && (
              <button type="button" className="reset-button" onClick={onLoadDemo}>
                Reset to demo
              </button>
            )}
          </div>
          <button type="button" className="button button-light" disabled={isSaving} onClick={() => void handleSave()}>
            <Check size={15} /> {isSaving ? 'Saving...' : 'Save your story'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function EditorThumb({ src, alt }: { src: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div className="editor-thumb-fallback">
        <ImageOff size={16} /> <span>Preview unavailable</span>
      </div>
    );
  }
  return <img src={src} alt={alt} onError={() => setBroken(true)} />;
}

export default App;
