import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Cake,
  Camera,
  Copy,
  Crown,
  FileSpreadsheet,
  FileText,
  Film,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { formatBytes, pad2, type PlanLimitRow, type PlanTier } from '../types/journal';
import { BrandLogo } from './BrandLogo';

const SCENE_DURATION_MS = 5500;

type DemoScene = {
  id: string;
  shortLabel: string;
  title: string;
  narration: string;
};

const SCENES: DemoScene[] = [
  {
    id: 'chapters',
    shortLabel: 'Chapters & Media',
    title: 'Personal 365 Chapters & Multi-Format Memories',
    narration:
      'Capture your year in numbered 01–04+ chapters with crisp photography, MP4 video clips, PDFs, Word docs, and Excel sheets—all opening in a click-to-enlarge lightbox.',
  },
  {
    id: 'sharing',
    shortLabel: 'Social Sharing',
    title: 'One-Click Social Sharing with Live Link Previews',
    narration:
      'Flip any chapter or full yearbook public and share a clean /share/ link directly to WhatsApp, LinkedIn, X, Facebook, or Copy Link for friends and family.',
  },
  {
    id: 'circles',
    shortLabel: 'Private Circles',
    title: 'Private Circles for Family, Classmates & Relatives',
    narration:
      'Invite loved ones with shareable tokens, frame custom cover banners, stay protected with phishing link alerts, and celebrate birthdays and anniversaries together.',
  },
  {
    id: 'plans',
    shortLabel: 'Plans & Storage',
    title: 'Flexible Annual Plans That Grow With Your Archive',
    narration:
      'Start free forever, step up to Pro for private circles & custom banners, or unlock Prime for live voice/video calls, meme & sticker cards, and AI writing help.',
  },
];

export function DemoTourModal({
  planLimits,
  onComparePlans,
  onClose,
}: {
  planLimits: Record<PlanTier, PlanLimitRow>;
  onComparePlans: () => void;
  onClose: () => void;
}) {
  const [sceneIdx, setSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        setSceneIdx((i) => (i + 1) % SCENES.length);
        setProgress(0);
      } else if (e.key === 'ArrowLeft') {
        setSceneIdx((i) => (i - 1 + SCENES.length) % SCENES.length);
        setProgress(0);
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!playing) return;
    const stepMs = 50;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / SCENE_DURATION_MS) * 100;
        if (next >= 100) {
          setSceneIdx((idx) => (idx + 1) % SCENES.length);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [playing, sceneIdx]);

  const jumpToScene = (idx: number) => {
    setSceneIdx(idx);
    setProgress(0);
  };

  const scene = SCENES[sceneIdx];

  return (
    <div
      className="modal-backdrop demo-tour-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Moments 365 Interactive Demo"
      onClick={onClose}
    >
      <motion.div
        className="modal-card demo-tour-modal"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
      >
        <div className="demo-tour-top">
          <div className="demo-tour-brand">
            <BrandLogo size={24} />
            <span className="demo-tour-pill">INTERACTIVE TOUR</span>
          </div>
          <button type="button" className="icon-button" aria-label="Close interactive demo" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="demo-tour-progress-row" role="tablist" aria-label="Demo chapters">
          {SCENES.map((sc, idx) => {
            const pct = idx < sceneIdx ? 100 : idx === sceneIdx ? progress : 0;
            return (
              <button
                key={sc.id}
                type="button"
                role="tab"
                aria-selected={idx === sceneIdx}
                className={`demo-tour-step ${idx === sceneIdx ? 'active' : ''}`}
                onClick={() => jumpToScene(idx)}
              >
                <span className="demo-tour-step-meta">
                  <em>{pad2(idx + 1)}</em> {sc.shortLabel}
                </span>
                <span className="demo-tour-track">
                  <span className="demo-tour-fill" style={{ width: `${pct}%` }} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="demo-tour-stage">
          <AnimatePresence mode="wait">
            <motion.div
              key={scene.id}
              className="demo-scene-canvas"
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.28 }}
            >
              <div className="demo-scene-eyebrow">
                SCENE {pad2(sceneIdx + 1)} / {pad2(SCENES.length)}
              </div>
              <h3>{scene.title}</h3>

              {scene.id === 'chapters' && (
                <div className="demo-mock-grid">
                  <div className="demo-mock-card">
                    <span className="demo-mock-num">01</span>
                    <div className="demo-mock-badge">
                      <Camera size={14} /> PHOTO CHAPTER
                    </div>
                    <strong>Coastal Sunrise</strong>
                    <p>Numbered 01–04+ timeline with click-to-enlarge full-screen viewer.</p>
                  </div>
                  <div className="demo-mock-card">
                    <span className="demo-mock-num">02</span>
                    <div className="demo-mock-badge">
                      <Film size={14} /> MP4 VIDEO
                    </div>
                    <strong>Evening Reel</strong>
                    <p>Inline HTML5 playback + lightbox player up to 50 MB per file.</p>
                  </div>
                  <div className="demo-mock-card">
                    <span className="demo-mock-num">03</span>
                    <div className="demo-mock-badge">
                      <FileText size={14} /> PDF &amp; WORD
                    </div>
                    <strong>Travel Itinerary.pdf</strong>
                    <p>One-click PDF preview, Word notes, and Excel memory logs.</p>
                  </div>
                  <div className="demo-mock-card">
                    <span className="demo-mock-num">04</span>
                    <div className="demo-mock-badge">
                      <FileSpreadsheet size={14} /> EXCEL &amp; PPT
                    </div>
                    <strong>Trip Budget.xlsx</strong>
                    <p>Preserve every meaningful attachment safely in one place.</p>
                  </div>
                </div>
              )}

              {scene.id === 'sharing' && (
                <div className="demo-mock-share">
                  <div className="demo-mock-share-preview">
                    <span className="demo-mock-badge">
                      <Sparkles size={13} /> LIVE PUBLIC LINK PREVIEW
                    </span>
                    <strong>moments365.app/share/goa-sunrise-2026</strong>
                    <p>Visitors opening from WhatsApp or LinkedIn see every photo, video, and story immediately.</p>
                  </div>
                  <div className="demo-mock-share-chips">
                    <span>
                      <Share2 size={12} /> WhatsApp
                    </span>
                    <span>LinkedIn</span>
                    <span>X</span>
                    <span>Facebook</span>
                    <span>
                      <Copy size={12} /> Copy Link
                    </span>
                  </div>
                </div>
              )}

              {scene.id === 'circles' && (
                <div className="demo-mock-circles">
                  <div className="demo-mock-circle-banner">
                    <span>FAMILY &amp; CLASSMATES CIRCLE</span>
                    <strong>Class of 2018 · Custom Draggable Cover Banner</strong>
                  </div>
                  <div className="demo-mock-alerts-row">
                    <div className="demo-mock-alert ok">
                      <Cake size={15} />
                      <div>
                        <strong>Today is Ramu&apos;s Birthday!</strong>
                        <span>One-click Post Wish + Birthday Stickers</span>
                      </div>
                    </div>
                    <div className="demo-mock-alert warn">
                      <ShieldAlert size={15} />
                      <div>
                        <strong>Phishing &amp; Spam Link Shield</strong>
                        <span>Automatic scam link detection + member reporting</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {scene.id === 'plans' && (
                <div className="demo-mock-plans">
                  {(['free', 'pro', 'prime'] as PlanTier[]).map((tier) => {
                    const lim = planLimits[tier];
                    return (
                      <div key={tier} className={`demo-mock-plan-card ${tier === 'prime' ? 'prime' : ''}`}>
                        <span className="demo-mock-plan-tier">{tier.toUpperCase()}</span>
                        <strong>
                          ₹{lim.yearly_price_inr}
                          <em>/yr</em>
                        </strong>
                        <span>{formatBytes(lim.storage_limit_bytes)} storage</span>
                        <span className="demo-mock-plan-perk">
                          {tier === 'free'
                            ? 'Personal 365 & Circle viewer'
                            : tier === 'pro'
                              ? 'Private Circles & Banners'
                              : 'Voice/Video Calls, Memes & AI'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <p className="demo-tour-narration">{scene.narration}</p>
        </div>

        <div className="demo-tour-controls">
          <div className="demo-tour-play-group">
            <button
              type="button"
              className="share-chip"
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />} {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Previous scene"
              onClick={() => jumpToScene((sceneIdx - 1 + SCENES.length) % SCENES.length)}
            >
              <ArrowLeft size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next scene"
              onClick={() => jumpToScene((sceneIdx + 1) % SCENES.length)}
            >
              <ArrowRight size={15} />
            </button>
          </div>

          <div className="demo-tour-cta-group">
            <button
              type="button"
              className="button button-dark"
              onClick={() => {
                onClose();
                onComparePlans();
              }}
            >
              <Crown size={14} /> Compare Plans
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
