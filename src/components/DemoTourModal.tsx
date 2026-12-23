import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Copy,
  Crown,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  MapPin,
  Mic,
  MicOff,
  Pause,
  Play,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatBytes, pad2, type PlanLimitRow, type PlanTier } from '../types/journal';
import { BrandLogo } from './BrandLogo';

const SCENE_DURATION_MS = 6500;
const PENTATONIC_HZ = [261.63, 329.63, 392.0, 440.0, 587.33, 659.25, 783.99, 523.25];
const MELODY_PATTERN = [0, 2, 4, 5, 6, 4, 2, 3, 1, 2, 4, 7, 5, 4, 2, 0];

type DemoSlide = {
  id: string;
  shortLabel: string;
  title: string;
  location: string;
  dateStamp: string;
  caption: string;
};

const SLIDES: DemoSlide[] = [
  {
    id: 'temple',
    shortLabel: 'Heritage Tour',
    title: 'Sunrise Temple & Heritage Tour',
    location: 'Warangal & Ramappa',
    dateStamp: 'JAN 2026',
    caption:
      'Golden sunrise rays through carved stone arches on a peaceful family morning walk. Every temple step and candid smile preserved in sequential chapters.',
  },
  {
    id: 'hills',
    shortLabel: 'Tea Gardens',
    title: 'Misty Hill Station & Tea Gardens',
    location: 'Munnar / Coorg',
    dateStamp: 'APR 2026',
    caption:
      'Cool mist drifting over emerald tea slopes and winding mountain roads at dawn. Warm chai at the valley viewpoint while the whole family took in the view.',
  },
  {
    id: 'beach',
    shortLabel: 'Beach Sunset',
    title: 'Golden Beach Sunset Walk',
    location: 'Goa / Vizag Coast',
    dateStamp: 'JUL 2026',
    caption:
      'Palm silhouettes, amber ocean waves, and barefoot family walks along the shore. Sunset highlights saved as photos and MP4 clips in one click.',
  },
  {
    id: 'family',
    shortLabel: 'Family Circle',
    title: 'Grand Family Birthday & Anniversary Gathering',
    location: 'Family Group · Private Circle',
    dateStamp: 'SEP 2026',
    caption:
      'String lights, birthday cake, and automatic same-day celebration alerts across your circle. Send warm stickers, wishes, or hop on a family video call.',
  },
  {
    id: 'reunion',
    shortLabel: '10th Reunion',
    title: '10th Classmates & Alumni Reunion',
    location: 'Classmates Circle',
    dateStamp: 'NOV 2026',
    caption:
      'Returning to the school courtyard with decade-old friends and a shared reunion banner. Invite batchmates securely with private links and spam protection.',
  },
  {
    id: 'vault',
    shortLabel: '365 Vault',
    title: 'All 365 Days Saved & Shared Safely',
    location: 'Moments365days Cloud',
    dateStamp: '365 DAYS',
    caption:
      'Keep Photos, MP4 videos, PDFs, Word, and Excel memories safe, share live links to WhatsApp & LinkedIn, and scale from Free to Pro or Prime anytime.',
  },
];

function SlideIllustration({ id }: { id: DemoSlide['id'] }) {
  if (id === 'temple') {
    return (
      <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="Warangal and Ramappa sunrise heritage illustration">
        <defs>
          <linearGradient id="templeSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#261938" />
            <stop offset="55%" stopColor="#8a4b5d" />
            <stop offset="100%" stopColor="#f3b66f" />
          </linearGradient>
          <radialGradient id="templeSun" cx="50%" cy="68%" r="42%">
            <stop offset="0%" stopColor="#fff3c4" stopOpacity="1" />
            <stop offset="45%" stopColor="#f6bd60" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#f6bd60" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="640" height="230" fill="url(#templeSky)" />
        <circle cx="320" cy="148" r="95" fill="url(#templeSun)" />
        <circle cx="320" cy="148" r="32" fill="#ffe7a3" opacity="0.92" />
        {/* Sunrise rays */}
        <g stroke="#ffe3a3" strokeWidth="1.5" opacity="0.32">
          <line x1="320" y1="148" x2="170" y2="32" />
          <line x1="320" y1="148" x2="245" y2="18" />
          <line x1="320" y1="148" x2="320" y2="12" />
          <line x1="320" y1="148" x2="395" y2="18" />
          <line x1="320" y1="148" x2="470" y2="32" />
        </g>
        {/* Distant temple shikhara silhouette */}
        <path d="M276 168 L292 104 L305 104 L310 86 L320 74 L330 86 L335 104 L348 104 L364 168 Z" fill="#3b233d" opacity="0.72" />
        {/* Kakatiya-style Torana stone archway */}
        <g fill="#23162b">
          <rect x="190" y="72" width="22" height="106" rx="2" />
          <rect x="428" y="72" width="22" height="106" rx="2" />
          <rect x="166" y="64" width="308" height="14" rx="4" />
          <rect x="180" y="50" width="280" height="11" rx="3" />
          <path d="M225 64 Q320 40 415 64" fill="none" stroke="#f0bf78" strokeWidth="2.5" opacity="0.65" />
          <rect x="212" y="82" width="16" height="8" rx="2" />
          <rect x="412" y="82" width="16" height="8" rx="2" />
        </g>
        {/* Courtyard & sunlit path */}
        <rect x="0" y="176" width="640" height="54" fill="#1b1224" />
        <polygon points="245,176 395,176 470,230 170,230" fill="#d89d68" opacity="0.34" />
        {/* Family walking together */}
        <g fill="#160f1d">
          <circle cx="282" cy="154" r="7" />
          <path d="M273 163 Q282 161 291 163 L293 194 L271 194 Z" />
          <circle cx="306" cy="157" r="6.5" />
          <path d="M298 165 Q306 163 314 165 L317 194 L295 194 Z" />
          <circle cx="329" cy="166" r="5" />
          <path d="M323 172 L335 172 L336 194 L322 194 Z" />
          <circle cx="350" cy="168" r="4.8" />
          <path d="M344 174 L356 174 L357 194 L343 194 Z" />
        </g>
      </svg>
    );
  }

  if (id === 'hills') {
    return (
      <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="Munnar and Coorg tea garden misty hills illustration">
        <defs>
          <linearGradient id="hillSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b2c3b" />
            <stop offset="65%" stopColor="#4c7a7c" />
            <stop offset="100%" stopColor="#b7d8c5" />
          </linearGradient>
        </defs>
        <rect width="640" height="230" fill="url(#hillSky)" />
        <circle cx="510" cy="54" r="24" fill="#fef3c7" opacity="0.78" />
        {/* Misty back ridge */}
        <path d="M0 135 Q120 75 260 120 T520 105 L640 125 L640 230 L0 230 Z" fill="#2d5a4c" opacity="0.65" />
        {/* Translucent mist ribbon */}
        <ellipse cx="260" cy="134" rx="210" ry="16" fill="#e6f7ef" opacity="0.24" />
        {/* Tea plantation hills */}
        <path d="M0 160 Q140 105 320 154 T640 140 L640 230 L0 230 Z" fill="#1f5c43" />
        <path d="M0 185 Q190 140 390 182 T640 168 L640 230 L0 230 Z" fill="#174534" />
        {/* Winding hill road */}
        <path d="M475 230 C410 198, 495 178, 420 158 C365 144, 395 132, 348 124" fill="none" stroke="#d8cfc2" strokeWidth="7" strokeLinecap="round" opacity="0.72" />
        {/* Silver-oak / pine trees */}
        <g fill="#102b22">
          <polygon points="75,180 90,122 105,180" />
          <polygon points="105,186 118,136 131,186" />
          <polygon points="565,176 582,114 599,176" />
        </g>
        {/* Viewpoint railing & family */}
        <rect x="148" y="184" width="150" height="4" fill="#d9c6a3" />
        <rect x="156" y="184" width="4" height="30" fill="#a88c66" />
        <rect x="284" y="184" width="4" height="30" fill="#a88c66" />
        <g fill="#0e1b18">
          <circle cx="195" cy="166" r="6" />
          <rect x="188" y="173" width="14" height="24" rx="4" />
          <circle cx="218" cy="168" r="5.5" />
          <rect x="212" y="175" width="12" height="22" rx="4" />
          <circle cx="238" cy="174" r="4.5" />
          <rect x="233" y="179" width="10" height="18" rx="3" />
        </g>
      </svg>
    );
  }

  if (id === 'beach') {
    return (
      <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="Goa and Vizag golden beach sunset walk illustration">
        <defs>
          <linearGradient id="beachSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#26173d" />
            <stop offset="52%" stopColor="#b84a62" />
            <stop offset="100%" stopColor="#f5a962" />
          </linearGradient>
        </defs>
        <rect width="640" height="230" fill="url(#beachSky)" />
        <circle cx="385" cy="134" r="36" fill="#ffe6a1" />
        {/* Ocean */}
        <rect x="0" y="138" width="640" height="44" fill="#322b59" />
        <ellipse cx="385" cy="148" rx="85" ry="6" fill="#f7b677" opacity="0.55" />
        <path d="M0 158 Q80 152 160 158 T320 158 T480 158 T640 158" fill="none" stroke="#c8b4f4" strokeWidth="1.5" opacity="0.45" />
        {/* Golden shoreline */}
        <path d="M0 176 Q220 165 440 182 L640 176 L640 230 L0 230 Z" fill="#c78e59" />
        {/* Palm silhouettes */}
        <g fill="#191024">
          <path d="M88 215 Q96 140 112 76 L120 78 Q106 142 100 215 Z" />
          <path d="M114 78 Q72 68 48 92 Q80 86 114 82 Z" />
          <path d="M114 78 Q88 46 62 56 Q90 62 114 78 Z" />
          <path d="M116 78 Q144 48 172 66 Q142 68 116 78 Z" />
          <path d="M116 80 Q154 78 174 102 Q144 92 116 84 Z" />
        </g>
        {/* Family walking at shore */}
        <g fill="#1c1226">
          <circle cx="290" cy="164" r="6" />
          <rect x="284" y="171" width="12" height="24" rx="4" />
          <circle cx="312" cy="167" r="5.5" />
          <rect x="307" y="173" width="11" height="22" rx="4" />
          <circle cx="333" cy="173" r="4.5" />
          <rect x="329" y="178" width="9" height="17" rx="3" />
        </g>
      </svg>
    );
  }

  if (id === 'family') {
    return (
      <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="Grand family birthday and anniversary gathering illustration">
        <defs>
          <linearGradient id="partyBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#261936" />
            <stop offset="55%" stopColor="#4c2848" />
            <stop offset="100%" stopColor="#723a46" />
          </linearGradient>
        </defs>
        <rect width="640" height="230" fill="url(#partyBg)" />
        {/* Warm string lights */}
        <path d="M0 32 Q160 72 320 34 T640 32" fill="none" stroke="#a68eb8" strokeWidth="1.5" opacity="0.65" />
        {[65, 145, 230, 320, 410, 495, 575].map((x, idx) => (
          <g key={x}>
            <circle cx={x} cy={idx % 2 === 0 ? 48 : 38} r="12" fill="#fde68a" opacity="0.22" />
            <circle cx={x} cy={idx % 2 === 0 ? 48 : 38} r="4.5" fill="#fef08a" />
          </g>
        ))}
        {/* Balloons */}
        <g opacity="0.9">
          <ellipse cx="122" cy="108" rx="18" ry="23" fill="#f472b6" />
          <ellipse cx="152" cy="94" rx="17" ry="22" fill="#c084fc" />
          <ellipse cx="508" cy="102" rx="18" ry="23" fill="#fbbf24" />
          <ellipse cx="536" cy="116" rx="16" ry="20" fill="#60a5fa" />
          <line x1="122" y1="131" x2="132" y2="180" stroke="#e5d4f7" strokeWidth="1" opacity="0.5" />
          <line x1="508" y1="125" x2="500" y2="178" stroke="#e5d4f7" strokeWidth="1" opacity="0.5" />
        </g>
        {/* Celebration table & cake */}
        <rect x="200" y="176" width="240" height="54" rx="4" fill="#321e35" />
        <rect x="275" y="142" width="90" height="34" rx="6" fill="#fce7f3" />
        <rect x="288" y="118" width="64" height="24" rx="5" fill="#fbcfe8" />
        {/* Candles */}
        <rect x="306" y="102" width="4" height="16" fill="#f59e0b" />
        <rect x="318" y="100" width="4" height="18" fill="#ec4899" />
        <rect x="330" y="102" width="4" height="16" fill="#8b5cf6" />
        <circle cx="308" cy="98" r="4" fill="#fef08a" />
        <circle cx="320" cy="96" r="4.5" fill="#fde047" />
        <circle cx="332" cy="98" r="4" fill="#fef08a" />
        {/* Family Group alert badge */}
        <rect x="208" y="58" width="224" height="26" rx="13" fill="#16a34a" opacity="0.92" />
        <text x="320" y="75" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="700" fontFamily="Manrope, sans-serif">
          🎂 Family Group · Today is Ramu&apos;s Birthday!
        </text>
      </svg>
    );
  }

  if (id === 'reunion') {
    return (
      <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="10th Classmates and Alumni Reunion courtyard illustration">
        <defs>
          <linearGradient id="reunionSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1d2440" />
            <stop offset="65%" stopColor="#3c4673" />
            <stop offset="100%" stopColor="#947cb5" />
          </linearGradient>
        </defs>
        <rect width="640" height="230" fill="url(#reunionSky)" />
        {/* School building & clocktower */}
        <rect x="115" y="96" width="410" height="86" fill="#232842" />
        <rect x="292" y="42" width="56" height="58" fill="#2c3354" />
        <polygon points="286,42 320,18 354,42" fill="#e9c57f" opacity="0.88" />
        <circle cx="320" cy="68" r="11" fill="#f8f4ec" />
        <line x1="320" y1="68" x2="320" y2="61" stroke="#232842" strokeWidth="1.8" />
        <line x1="320" y1="68" x2="326" y2="68" stroke="#232842" strokeWidth="1.8" />
        {/* Reunion banner across courtyard */}
        <rect x="176" y="106" width="288" height="26" rx="4" fill="#f2c977" />
        <text x="320" y="123" textAnchor="middle" fill="#1b1526" fontSize="11" fontWeight="800" fontFamily="Manrope, sans-serif">
          🎓 10TH CLASSMATES &amp; ALUMNI REUNION
        </text>
        {/* Courtyard & group photo frame */}
        <rect x="0" y="180" width="640" height="50" fill="#17192b" />
        <g fill="#121423">
          {[220, 250, 280, 310, 340, 370, 400].map((cx, i) => (
            <g key={cx}>
              <circle cx={cx} cy={156 + (i % 2) * 3} r="7" />
              <rect x={cx - 8} y={165 + (i % 2) * 3} width="16" height="24" rx="4" />
            </g>
          ))}
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 640 230" className="demo-slide-svg" role="img" aria-label="Moments365days 365-day cloud vault illustration">
      <defs>
        <linearGradient id="vaultBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#191426" />
          <stop offset="60%" stopColor="#32234d" />
          <stop offset="100%" stopColor="#5b3b63" />
        </linearGradient>
      </defs>
      <rect width="640" height="230" fill="url(#vaultBg)" />
      <circle cx="320" cy="115" r="88" fill="none" stroke="#c8b4f4" strokeOpacity="0.22" strokeWidth="1.5" />
      <circle cx="320" cy="115" r="64" fill="none" stroke="#f2c977" strokeOpacity="0.35" strokeDasharray="5 5" strokeWidth="1.5" />
      <rect x="242" y="72" width="156" height="84" rx="10" fill="#1f192f" stroke="#f2c977" strokeWidth="1.5" />
      <text x="320" y="108" textAnchor="middle" fill="#f2c977" fontSize="26" fontWeight="800" fontFamily="Manrope, sans-serif">
        365
      </text>
      <text x="320" y="130" textAnchor="middle" fill="#e8dff7" fontSize="10.5" fontWeight="700" fontFamily="Manrope, sans-serif">
        MOMENTS365DAYS VAULT
      </text>
      <g fontFamily="Manrope, sans-serif" fontSize="9.5" fontWeight="700" textAnchor="middle">
        <rect x="92" y="42" width="84" height="24" rx="4" fill="#c8b4f4" />
        <text x="134" y="57" fill="#181422">PHOTOS</text>
        <rect x="464" y="42" width="84" height="24" rx="4" fill="#fde68a" />
        <text x="506" y="57" fill="#181422">MP4 VIDEOS</text>
        <rect x="74" y="156" width="96" height="24" rx="4" fill="#fecaca" />
        <text x="122" y="171" fill="#7f1d1d">PDF DOCS</text>
        <rect x="470" y="156" width="106" height="24" rx="4" fill="#bbf7d0" />
        <text x="523" y="171" fill="#14532d">WORD &amp; EXCEL</text>
      </g>
    </svg>
  );
}

export function DemoTourModal({
  planLimits,
  onComparePlans,
  onOpenLiveDemo,
  onClose,
}: {
  planLimits: Record<PlanTier, PlanLimitRow>;
  onComparePlans: () => void;
  onOpenLiveDemo: () => void;
  onClose: () => void;
}) {
  const [sceneIdx, setSceneIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [copiedDemoUrl, setCopiedDemoUrl] = useState(false);

  const liveOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://my-year-in-moments.vercel.app';
  const liveDemoUrl = `${liveOrigin}/#demo`;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const noteStepRef = useRef(0);

  const stopAmbientAudio = () => {
    if (masterGainRef.current && audioCtxRef.current) {
      try {
        const now = audioCtxRef.current.currentTime;
        masterGainRef.current.gain.cancelScheduledValues(now);
        masterGainRef.current.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      } catch {
        // Ignore audio node teardown errors.
      }
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      masterGainRef.current = null;
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 280);
    }
  };

  // Gentle Web Audio API pentatonic piano/chime loop while playing && musicEnabled
  useEffect(() => {
    if (!playing || !musicEnabled) {
      stopAmbientAudio();
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 0.6);
    master.connect(ctx.destination);

    audioCtxRef.current = ctx;
    masterGainRef.current = master;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const playChimeNote = () => {
      if (!audioCtxRef.current || !masterGainRef.current) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const freq = PENTATONIC_HZ[MELODY_PATTERN[noteStepRef.current % MELODY_PATTERN.length]];
      noteStepRef.current += 1;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, now);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.16, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.75, now + 0.06);
      env.gain.exponentialRampToValueAtTime(0.001, now + 1.55);

      osc.connect(env);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(env);
      env.connect(master);

      osc.start(now);
      harmonic.start(now);
      osc.stop(now + 1.65);
      harmonic.stop(now + 1.65);
    };

    playChimeNote();
    const timer = window.setInterval(playChimeNote, 920);

    return () => {
      window.clearInterval(timer);
      stopAmbientAudio();
    };
  }, [playing, musicEnabled]);

  // Optional AI Voice Narration per slide via window.speechSynthesis
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();

    if (!playing || !voiceEnabled) return;
    const currentSlide = SLIDES[sceneIdx];
    const utterance = new SpeechSynthesisUtterance(`${currentSlide.title}. ${currentSlide.caption}`);
    utterance.lang = 'en-US';
    utterance.rate = 0.96;
    utterance.pitch = 1.02;
    window.speechSynthesis.speak(utterance);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [playing, voiceEnabled, sceneIdx]);

  useEffect(() => {
    return () => {
      stopAmbientAudio();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        setSceneIdx((i) => (i + 1) % SLIDES.length);
        setProgress(0);
      } else if (e.key === 'ArrowLeft') {
        setSceneIdx((i) => (i - 1 + SLIDES.length) % SLIDES.length);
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
          setSceneIdx((idx) => (idx + 1) % SLIDES.length);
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

  const handleCopyDemoLink = async () => {
    try {
      await navigator.clipboard.writeText(liveDemoUrl);
      setCopiedDemoUrl(true);
      window.setTimeout(() => setCopiedDemoUrl(false), 1800);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const slide = SLIDES[sceneIdx];

  return (
    <div
      className="modal-backdrop demo-tour-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Moments365days Interactive Demo"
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
            <span className="demo-tour-pill">FAMILY &amp; TRAVEL TOUR</span>
          </div>
          <button type="button" className="icon-button" aria-label="Close interactive demo" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="demo-tour-progress-row demo-tour-progress-6" role="tablist" aria-label="Demo slides">
          {SLIDES.map((sc, idx) => {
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
              key={slide.id}
              className="demo-scene-canvas"
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -18 }}
              transition={{ duration: 0.3 }}
            >
              <div className="demo-slide-meta-bar">
                <span className="demo-scene-eyebrow">
                  SLIDE {pad2(sceneIdx + 1)} / {pad2(SLIDES.length)}
                </span>
                <span className="demo-slide-loc">
                  <MapPin size={12} /> {slide.location}
                </span>
                <span className="demo-slide-date">
                  <CalendarDays size={12} /> {slide.dateStamp}
                </span>
              </div>

              <h3>{slide.title}</h3>

              <div className="demo-slide-artwork-wrap">
                <SlideIllustration id={slide.id} />
              </div>

              {slide.id === 'vault' && (
                <div className="demo-vault-extras">
                  <div className="demo-live-link-card">
                    <div className="demo-live-link-copy">
                      <span className="demo-mock-badge">
                        <Sparkles size={12} /> LIVE DEMO LINK
                      </span>
                      <button
                        type="button"
                        className="demo-live-url-btn"
                        onClick={onOpenLiveDemo}
                        title="Open working View demo story preview"
                      >
                        {liveDemoUrl} <ExternalLink size={12} />
                      </button>
                    </div>
                    <div className="demo-live-link-actions">
                      <button type="button" className="share-chip" onClick={() => void handleCopyDemoLink()}>
                        {copiedDemoUrl ? <Check size={12} /> : <Copy size={12} />}{' '}
                        {copiedDemoUrl ? 'Copied' : 'Copy'}
                      </button>
                      <button type="button" className="share-chip" onClick={onOpenLiveDemo}>
                        Open Demo
                      </button>
                    </div>
                  </div>

                  <div className="demo-mock-share-chips">
                    <span>
                      <Share2 size={12} /> WhatsApp
                    </span>
                    <span>LinkedIn</span>
                    <span>X</span>
                    <span>Facebook</span>
                    <span>
                      <Film size={12} /> MP4
                    </span>
                    <span>
                      <FileText size={12} /> PDF / Word
                    </span>
                    <span>
                      <FileSpreadsheet size={12} /> Excel
                    </span>
                  </div>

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
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <p className="demo-tour-narration">{slide.caption}</p>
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
              aria-label="Previous slide"
              onClick={() => jumpToScene((sceneIdx - 1 + SLIDES.length) % SLIDES.length)}
            >
              <ArrowLeft size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next slide"
              onClick={() => jumpToScene((sceneIdx + 1) % SLIDES.length)}
            >
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className={`share-chip ${musicEnabled ? 'active' : ''}`}
              onClick={() => setMusicEnabled((m) => !m)}
              aria-pressed={musicEnabled}
            >
              {musicEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}{' '}
              {musicEnabled ? 'Music On' : 'Music Off'}
            </button>
            <button
              type="button"
              className={`share-chip ${voiceEnabled ? 'active' : ''}`}
              onClick={() => setVoiceEnabled((v) => !v)}
              aria-pressed={voiceEnabled}
            >
              {voiceEnabled ? <Mic size={13} /> : <MicOff size={13} />}{' '}
              {voiceEnabled ? 'Voice On' : 'Voice Off'}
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
