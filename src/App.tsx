import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Camera, Check, ChevronDown, Compass, Download, Heart, Layers3, Maximize2, Menu, Pencil, Play, Share2, Sparkles, Star, Sun, X, Zap, Upload, Trash2, Plus } from 'lucide-react';

type Stat = { value: string; label: string; icon: string };
type Moment = { month: string; date?: string; title: string; type: string; description: string; image: string; color: string };
type Story = { name: string; year: string; tagline: string; stats: Stat[]; moments: Moment[] };

const starter: Story = {
  name: 'Your name', year: '2026', tagline: 'A year of becoming, collecting little moments, and finding your own way.',
  stats: [
    { value: '12', label: 'little adventures', icon: '✳' }, { value: '4', label: 'new places', icon: '⌁' },
    { value: '365', label: 'days of showing up', icon: '♡' }, { value: '∞', label: 'moments worth keeping', icon: '✧' },
  ],
  moments: [
    { month: '01', title: 'A fresh page', type: 'PERSONAL · JANUARY', description: 'The year began with a little more intention and a lot of room to grow.', image: '', color: 'coral' },
    { month: '04', title: 'Out of office', type: 'TRAVEL · APRIL', description: 'New streets, slower mornings, and that feeling of being somewhere completely different.', image: '', color: 'blue' },
    { month: '07', title: 'The good old days', type: 'FAMILY · JULY', description: 'A long table, familiar faces, and the kind of afternoon you wish you could bottle.', image: '', color: 'gold' },
    { month: '10', title: 'Made it happen', type: 'WORK · OCTOBER', description: 'One brave idea, some patient work, and the satisfaction of seeing it take shape.', image: '', color: 'purple' },
  ],
};

const iconMap: Record<string, typeof Sparkles> = { '✳': Sparkles, '⌁': Compass, '♡': Heart, '✧': Star };
const photo = (url: string) => ({ backgroundImage: `url("${url}")` });
const DB_NAME = 'my-2026-wrapped-photos';
function openPhotoDb(): Promise<IDBDatabase> { return new Promise((resolve, reject) => { const request = indexedDB.open(DB_NAME, 1); request.onupgradeneeded = () => request.result.createObjectStore('photos'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
async function savePhoto(id: string, file: Blob) { const db = await openPhotoDb(); await new Promise<void>((resolve, reject) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').put(file, id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close(); }
async function removePhoto(id: string) { const db = await openPhotoDb(); await new Promise<void>((resolve, reject) => { const tx = db.transaction('photos', 'readwrite'); tx.objectStore('photos').delete(id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close(); }
async function loadPhotos(): Promise<Record<string, string>> { const db = await openPhotoDb(); return new Promise((resolve, reject) => { const tx = db.transaction('photos', 'readonly'); const request = tx.objectStore('photos').getAllKeys(); request.onsuccess = () => { const keys = request.result as string[]; const urls: Record<string, string> = {}; let left = keys.length; if (!left) { db.close(); resolve(urls); return; } keys.forEach((key) => { const get = tx.objectStore('photos').get(key); get.onsuccess = () => { urls[key] = URL.createObjectURL(get.result as Blob); if (!--left) { db.close(); resolve(urls); } }; }); }; request.onerror = () => { db.close(); reject(request.error); }; }); }

function readStory(): Story {
  try {
    const saved = localStorage.getItem('my-2026-wrapped');
    if (!saved) return starter;
    const parsed: unknown = JSON.parse(saved);
    if (typeof parsed !== 'object' || parsed === null) return starter;
    const candidate = parsed as Partial<Story>;
    if (typeof candidate.name !== 'string' || typeof candidate.year !== 'string' || typeof candidate.tagline !== 'string' ||
        !Array.isArray(candidate.stats) || candidate.stats.length === 0 || !Array.isArray(candidate.moments) || candidate.moments.length === 0 ||
        !candidate.stats.every((item) => typeof item?.value === 'string' && typeof item.label === 'string' && typeof item.icon === 'string') ||
        !candidate.moments.every((item) => typeof item?.month === 'string' && typeof item.title === 'string' && typeof item.type === 'string' && typeof item.description === 'string' && typeof item.image === 'string' && typeof item.color === 'string')) return starter;
    candidate.moments = candidate.moments.map((item) => ({ ...item, image: item.image.startsWith('blob:') || item.image.startsWith('data:') ? '' : item.image.startsWith('http') ? '' : item.image }));
    return candidate as Story;
  } catch { return starter; }
}

function App() {
  const [story, setStory] = useState<Story>(readStory);
  const [slide, setSlide] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [shareLabel, setShareLabel] = useState('Share story');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  currentPhotoUrls = photoUrls;

  useEffect(() => { loadPhotos().then(setPhotoUrls).catch(() => setPhotoUrls({})); return () => Object.values(photoUrls).forEach(URL.revokeObjectURL); }, []);

  useEffect(() => {
    try { localStorage.setItem('my-2026-wrapped', JSON.stringify(story)); }
    catch { /* Storage can be unavailable in private or restricted browsing contexts. */ }
  }, [story]);
  const current = story.moments[slide % Math.max(story.moments.length, 1)] ?? starter.moments[0];
  const imageUrl = (moment: Moment) => photoUrls[moment.image] ?? '';
  const changeSlide = (n: number) => setSlide((index) => (index + n + Math.max(story.moments.length, 1)) % Math.max(story.moments.length, 1));
  const stats = useMemo(() => story.stats, [story.stats]);

  const share = async () => {
    const text = `${story.name}'s ${story.year} Wrapped — ${story.tagline}`;
    if (navigator.share) {
      try { await navigator.share({ title: `My ${story.year} Wrapped`, text, url: location.href }); return; }
      catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text}\n${location.href}`); setShareLabel('Copied!'); window.setTimeout(() => setShareLabel('Share story'), 1800); }
    catch { setShareLabel('Use your browser’s share menu'); window.setTimeout(() => setShareLabel('Share story'), 2400); }
  };

  const download = () => {
    const blob = new Blob([JSON.stringify(story, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `my-${story.year}-wrapped.json`; link.click();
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

  return (
    <main className="min-h-screen overflow-hidden">
      <nav className="site-nav page-pad" aria-label="Main navigation">
        <a className="brand" href="#home"><span className="brand-mark"><Sparkles size={14}/></span> the yearbook <span className="brand-period">·</span></a>
        <div className="nav-links"><a href="#moments">the moments</a><a href="#story">your story</a><button onClick={() => setEditorOpen(true)} className="edit-link"><Pencil size={14}/> Edit story</button></div>
        <button className="nav-mobile" onClick={() => document.getElementById('moments')?.scrollIntoView({ behavior: 'smooth' })} aria-label="Jump to moments"><Menu size={19}/></button>
      </nav>

      <section className="hero page-pad" id="home">
        <div className="hero-copy">
          <motion.div className="eyebrow" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .15 }}><span className="live-dot"/> A PERSONAL YEAR IN REVIEW <span className="eyebrow-divider">/</span> {story.year}</motion.div>
          <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, delay: .25 }}>A year, in<br/>your own <span className="orbit-word">orbit<span className="orbit-star">✳</span></span><span className="period">.</span></motion.h1>
          <motion.p className="hero-deck" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .7 }}>{story.tagline}</motion.p>
          <motion.div className="hero-actions" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .85 }}>
            <a className="button button-light" href="#moments">Step into the year <ArrowDown size={15}/></a><button className="text-action" onClick={() => setEditorOpen(true)}><Pencil size={14}/> Make it yours</button>
          </motion.div>
          <motion.div className="hero-footnote" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}><span className="avatar-stack"><i>✿</i><i>☼</i><i>✳</i></span><span>A little look back at everything that made this year <em>yours.</em></span></motion.div>
        </div>
        <motion.div className="hero-art" initial={{ opacity: 0, scale: .96, rotate: 1.4 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: .95, delay: .2 }}>
          <div className="hero-photo" style={photo(imageUrl(story.moments[1] ?? starter.moments[1]))}></div><div className="photo-grain"/>
          <span className="image-label image-label-top"><span className="label-dot"/> SOMEWHERE, SOMETIME</span><div className="photo-stamp">{story.year}<span>THE GOOD PARTS</span></div>
          <motion.div className="floating-note" animate={{ y: [0, -7, 0], rotate: [-2, -1, -2] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}><span className="note-flower">✿</span><span>look how far<br/>you came</span><span className="note-heart">♡</span></motion.div>
          <div className="image-counter">01 <span/> 04</div>
        </motion.div>
        <span className="hero-side-label">A YEARBOOK FOR THE LIFE YOU ACTUALLY LIVED</span>
      </section>

      <div className="chapter-ribbon"><span>01</span><span>THE LITTLE THINGS ADD UP</span><span>✳</span><span>KEEP TURNING</span><span>02</span></div>

      <section className="stats-section page-pad" id="story">
        <div className="section-head"><div><div className="eyebrow"><span className="mini-spark">✳</span> THE YEAR, IN A FEW FEELINGS</div><h2>Look at you, <span>showing up.</span></h2></div><div className="section-note">Not a scoreboard. Just little reminders<br/>that a lot can happen in a year.</div></div>
        <p className="sample-note">Sample stats to get you started — edit every number and label to make them yours.</p>
        <div className="stats-grid">{stats.map((stat, i) => { const Icon = iconMap[stat.icon] ?? Sparkles; return <motion.article className={`stat-card stat-${i}`} key={`${stat.value}-${stat.label}`} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .35 }} transition={{ delay: i * .1 }}><div className="stat-top"><Icon size={16} strokeWidth={1.6}/><span>0{i + 1}</span></div><div className="stat-value">{stat.value}</div><div className="stat-label">{stat.label}</div></motion.article>; })}</div>
        <div className="stats-caption"><span className="caption-star">✳</span><span>Every number starts somewhere. Yours start with the stories you choose to tell.</span><button onClick={() => setEditorOpen(true)}>Add your moments <ArrowUpRight size={14}/></button></div>
      </section>

      <section className="memories-section page-pad" id="moments">
        <div className="section-head memories-head"><div><div className="eyebrow"><CalendarDays size={13}/> THE MOMENTS THAT MADE IT</div><h2>Four little <span>chapters.</span></h2></div><p>Some days blur into each other.<br/>These ones stayed.</p></div>
          <div className="memory-grid">{story.moments.map((moment, i) => <motion.button type="button" className={`memory-card memory-${moment.color}`} key={`${moment.month}-${moment.title}`} onClick={() => { setSlide(i); setIsFullscreen(true); }} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: .15 }} transition={{ delay: (i % 2) * .12 }}><div className={`memory-image ${imageUrl(moment) ? '' : 'photo-empty'}`} style={photo(imageUrl(moment))}><span className="memory-number">{moment.month}</span><span className="memory-icon">{i === 0 ? <Sun size={17}/> : i === 1 ? <Compass size={17}/> : i === 2 ? <Heart size={17}/> : <Zap size={17}/>}</span><span className="memory-view"><Maximize2 size={14}/></span></div><div className="memory-meta">{moment.type}</div><div className="memory-title">{moment.title}<ArrowUpRight size={15}/></div><p>{moment.description}</p><span className="memory-line"/></motion.button>)}</div>
        <section className="photo-gallery page-pad" aria-label="Personal photo gallery"><div className="eyebrow"><Camera size={13}/> YOUR PHOTO ALBUM</div><h2>Little moments, <span>kept close.</span></h2>{story.moments.some((m) => imageUrl(m)) ? <div className="gallery-grid">{story.moments.filter((m) => imageUrl(m)).map((m) => <button key={m.image} onClick={() => { setSlide(story.moments.indexOf(m)); setIsFullscreen(true); }}><img src={imageUrl(m)} alt={m.title}/><span>{m.title}</span></button>)}</div> : <p className="gallery-empty">Your uploaded chapter photos will live here.</p>}</section>
        <div className="memory-bottom"><span>MORE MOMENTS, MORE YOU.</span><button onClick={() => setEditorOpen(true)}><Camera size={14}/> Add to the album <ArrowUpRight size={14}/></button></div>
      </section>

      <section className="slideshow-section page-pad">
        <div className="slide-intro"><div className="eyebrow"><Layers3 size={13}/> THE YEAR, TURNED INTO A STORY</div><h2>Press play<br/>on <span>your year.</span></h2><p>A few highlights. Plenty of heart.<br/>All the good stuff in one place.</p><button className="slide-play" onClick={() => { setSlide(0); setIsFullscreen(true); }}><Play size={14} fill="currentColor"/> Start the slideshow</button></div>
        <div className="slideshow-wrap"><div className="slide-tabs">{story.moments.map((moment, i) => <button aria-label={`Show ${moment.title}`} onClick={() => setSlide(i)} className={i === slide ? 'active' : ''} key={moment.month}><span>{moment.month}</span><i/></button>)}</div><AnimatePresence mode="wait"><motion.article key={current.month + current.title} className="slide-card" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: .3 }}><div className={`slide-image ${imageUrl(current) ? '' : 'photo-empty'}`} style={photo(imageUrl(current))}><span className="slide-overline">{current.type}</span><span className="slide-big-number">{current.month}</span><span className="slide-corner">{story.year}</span></div><div className="slide-content"><div><span className="slide-kicker">CHAPTER {String(slide + 1).padStart(2, '0')} <i>✳</i></span><h3>{current.title}</h3><p>{current.description}</p></div><div className="slide-controls"><button aria-label="Previous memory" onClick={() => changeSlide(-1)}><ArrowLeft size={16}/></button><span>0{slide + 1} <i>/</i> 0{story.moments.length}</span><button aria-label="Next memory" onClick={() => changeSlide(1)}><ArrowRight size={16}/></button></div></div></motion.article></AnimatePresence></div>
      </section>

      <section className="closing-section page-pad"><div className="closing-scribble">✳ &nbsp; ✦ &nbsp; ✳</div><motion.div className="closing-card" initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}><span className="closing-kicker"><span/> THAT WAS YOUR YEAR <span/></span><h2>And the best<br/>is still <em>unwritten.</em></h2><p>Keep the moments. Take the feeling.<br/>There’s a whole new chapter waiting.</p><button className="button button-lilac" onClick={share}><Share2 size={15}/>{shareLabel}</button><button className="download-link" onClick={download}><Download size={13}/> Download your story data</button></motion.div><div className="closing-orbit orbit-one"/><div className="closing-orbit orbit-two"/><span className="closing-spark spark-left">✳</span><span className="closing-spark spark-right">✦</span></section>

      <footer className="footer page-pad"><a className="brand" href="#home"><span className="brand-mark"><Sparkles size={13}/></span> the yearbook</a><span>MADE OF THE MOMENTS YOU KEEP.</span><button onClick={() => setEditorOpen(true)}><Pencil size={12}/> YOUR YEAR, YOUR WORDS</button></footer>

      <AnimatePresence>{editorOpen && <Editor story={story} onClose={() => setEditorOpen(false)} onSave={(next) => { setStory(next); setSlide(0); setEditorOpen(false); }} onPhoto={async (file) => { const id = crypto.randomUUID(); await savePhoto(id, file); setPhotoUrls((prev) => ({ ...prev, [id]: URL.createObjectURL(file) })); return id; }} onRemovePhoto={async (id) => { await removePhoto(id); setPhotoUrls((prev) => { const next = { ...prev }; if (next[id]) URL.revokeObjectURL(next[id]); delete next[id]; return next; }); }} />}</AnimatePresence>
      <AnimatePresence>{isFullscreen && <div className="lightbox-backdrop" onClick={() => setIsFullscreen(false)}><motion.div className="lightbox" onClick={(e) => e.stopPropagation()} initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .96 }}><button className="lightbox-close" aria-label="Close slideshow" onClick={() => setIsFullscreen(false)}><X size={18}/></button><div className={`lightbox-image ${imageUrl(current) ? '' : 'photo-empty'}`} style={photo(imageUrl(current))}><span>{current.type}</span><h2>{current.title}</h2></div><div className="lightbox-bottom"><p>{current.description}</p><div><button aria-label="Previous" onClick={() => changeSlide(-1)}><ArrowLeft size={17}/></button><span>0{slide + 1} / 0{story.moments.length}</span><button aria-label="Next" onClick={() => changeSlide(1)}><ArrowRight size={17}/></button></div></div></motion.div></div>}</AnimatePresence>
    </main>
  );
}

function Editor({ story, onClose, onSave, onPhoto, onRemovePhoto }: { story: Story; onClose: () => void; onSave: (story: Story) => void; onPhoto: (file: File) => Promise<string>; onRemovePhoto: (id: string) => Promise<void> }) {
  const [draft, setDraft] = useState<Story>(() => structuredClone(story));
  const updateMoment = (index: number, key: keyof Moment, value: string) => setDraft((prev) => ({ ...prev, moments: prev.moments.map((item, i) => i === index ? { ...item, [key]: value } : item) }));
  const updateStat = (index: number, key: keyof Stat, value: string) => setDraft((prev) => ({ ...prev, stats: prev.stats.map((item, i) => i === index ? { ...item, [key]: value } : item) }));
  const addChapter = () => setDraft((prev) => ({ ...prev, moments: [...prev.moments, { month: String(prev.moments.length + 1).padStart(2, '0'), title: 'New chapter', type: 'PERSONAL · NEW MEMORY', description: '', image: '', color: ['coral', 'blue', 'gold', 'purple'][prev.moments.length % 4] }] }));
  const deleteChapter = async (index: number) => { const moment = draft.moments[index]; if (moment.image) await onRemovePhoto(moment.image); setDraft((prev) => ({ ...prev, moments: prev.moments.filter((_, i) => i !== index) })); };
  return <motion.div className="editor-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><motion.div className="editor-panel" onClick={(e) => e.stopPropagation()} initial={{ x: 44 }} animate={{ x: 0 }} exit={{ x: 44 }}><div className="editor-header"><div><div className="eyebrow"><Pencil size={13}/> YOUR YEARBOOK</div><h2>Make it <em>yours.</em></h2><p>Your story stays right here in this browser.</p></div><button className="icon-button" onClick={onClose} aria-label="Close editor"><X size={18}/></button></div>
    <div className="editor-fields"><label>Your name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Alex"/></label><label>Year<input value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })}/></label><label className="field-wide">Your opening line<textarea rows={2} value={draft.tagline} onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}/></label>
    <div className="editor-subhead"><span>THE LITTLE THINGS ADD UP</span><span>YOUR NUMBERS</span></div>{draft.stats.map((item, i) => <div className="editor-stat-row" key={i}><input aria-label={`Number ${i + 1}`} value={item.value} onChange={(e) => updateStat(i, 'value', e.target.value)}/><input aria-label={`Number label ${i + 1}`} value={item.label} onChange={(e) => updateStat(i, 'label', e.target.value)}/></div>)}
    <div className="editor-subhead"><span>THE MOMENTS THAT MADE IT</span><span>{draft.moments.length} CHAPTERS</span></div>{draft.moments.map((item, i) => <details className="editor-moment" key={i} open={i === 0}><summary><span>{String(i + 1).padStart(2, '0')} &nbsp; {item.title}</span><ChevronDown size={14}/></summary><div className="editor-moment-fields"><label>Chapter title<input value={item.title} onChange={(e) => updateMoment(i, 'title', e.target.value)}/></label><label>Category<input value={item.type} onChange={(e) => updateMoment(i, 'type', e.target.value)}/></label><label>Chapter date<input type="date" value={item.date ?? `2026-${item.month}-01`} onChange={(e) => updateMoment(i, 'date', e.target.value)}/></label><label className="field-wide">The memory<textarea rows={3} value={item.description} onChange={(e) => updateMoment(i, 'description', e.target.value)}/></label><div className="photo-editor field-wide">{item.image && <img src={photoUrlFor(item.image)} alt="Selected chapter"/>}<label className="upload-button"><Upload size={14}/>{item.image ? 'Replace photograph' : 'Add a photograph'}<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { alert('Choose a JPG, PNG or WebP photograph.'); return; } const id = await onPhoto(file); if (item.image) await onRemovePhoto(item.image); updateMoment(i, 'image', id); e.currentTarget.value = ''; }}/></label>{item.image && <button className="remove-photo" onClick={async () => { await onRemovePhoto(item.image); updateMoment(i, 'image', ''); }}><Trash2 size={13}/> Remove photo</button>}<button className="remove-photo" onClick={() => void deleteChapter(i)}><Trash2 size={13}/> Delete chapter</button></div></div></details>)}<button className="add-chapter" onClick={addChapter}><Plus size={14}/> Add a chapter</button>
    </div><div className="editor-footer"><button className="reset-button" onClick={() => { localStorage.removeItem('my-2026-wrapped'); onSave(starter); }}>Reset starter story</button><button className="button button-light" onClick={() => onSave(draft)}><Check size={15}/> Save your story</button></div></motion.div></motion.div>;
}

let currentPhotoUrls: Record<string, string> = {};
function photoUrlFor(id: string) { return currentPhotoUrls[id] ?? ''; }

export default App;
