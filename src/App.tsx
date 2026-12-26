import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { User } from '@supabase/supabase-js';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  Download,
  FilePlus2,
  Gift,
  Heart,
  Layers3,
  Lock,
  LogIn,
  LogOut,
  MapPin,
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
  User as UserIcon,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BrandLogo } from './components/BrandLogo';
import {
  AttachmentFileCard,
  ChapterAttachmentsStrip,
  resolveChapterAttachments,
} from './components/ChapterAttachments';
import { ChapterLightbox, type LightboxChapterItem } from './components/ChapterLightbox';
import { DemoTourModal } from './components/DemoTourModal';
import { GroupsModal } from './components/GroupsModal';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { EditorThumb, GalleryThumb, PhotoSurface } from './components/PhotoSurface';
import { PinLockOverlay } from './components/PinLockOverlay';
import { PlansModal } from './components/PlansModal';
import { ProfileModal } from './components/ProfileModal';
import { ShareControls } from './components/ShareControls';
import { ShareView } from './components/ShareView';
import {
  bundleToStory,
  captureReferralCodeFromUrl,
  clearSignedUrlCache,
  createCloudYearbook,
  deleteCloudYearbook,
  describePlanSummary,
  extractInviteToken,
  fetchGroupOccasionsToday,
  fetchProfileAndLimits,
  fetchUserGroups,
  fetchUserYearbooks,
  formatCloudError,
  getLocalTodayIsoDate,
  importLocalStoryToCloud,
  inferMimeType,
  normalizeGroupMeetingRow,
  normalizeGroupMomentPhotoRow,
  normalizeGroupMomentReplyRow,
  normalizeGroupMomentRow,
  saveCloudYearbook,
  signAvatarUrl,
  toggleYearbookPublicShare,
  type PendingCloudUpload,
} from './lib/cloudStore';
import {
  DEMO_STORY,
  createBlankStory,
  createEmptyChapter,
  isLocalUploadedPhotoId,
  loadLocalPhotos,
  normalizeMoments,
  readSavedStoryFromStorage,
  removeLocalPhoto,
  resolveImageUrl,
  saveLocalPhoto,
  saveStoryToStorage,
  verifyLocalPhotosInDb,
} from './lib/localBackup';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  CHAPTER_ATTACHMENT_ACCEPT,
  DEFAULT_PLAN_LIMITS,
  EVENT_CATEGORIES,
  MAX_CHAPTER_ATTACHMENT_BYTES,
  MOMENT_SCOPES,
  attachmentBadgeLabel,
  categoryLabel,
  formatBytes,
  generateShareSlug,
  getAttachmentDisplayName,
  getAttachmentKind,
  getMomentAttachments,
  isSupportedChapterAttachment,
  pad2,
  type ChapterAttachment,
  type CloudYearbookBundle,
  type EventCategory,
  type GroupOccasionToday,
  type GroupRealtimeEvent,
  type Moment,
  type MomentScope,
  type PlanLimitRow,
  type PlanTier,
  type ProfileRow,
  type Stat,
  type Story,
} from './types/journal';

const iconMap: Record<string, typeof Sparkles> = { '✳': Sparkles, '⌁': Compass, '♡': Heart, '✧': Star };

const CELEBRATIONS_SEEN_PREFIX = 'my_year_celebrations_seen';

function getCelebrationSeenItemKey(occ: GroupOccasionToday): string {
  return `${occ.group_id}:${occ.user_id}:${occ.occasion_type}:${occ.occasion_label}`;
}

function getCelebrationsSeenStorageKey(userId: string, dateStr: string): string {
  return `${CELEBRATIONS_SEEN_PREFIX}:${userId}:${dateStr}`;
}

function readSeenCelebrationsForDate(userId: string, dateStr: string): Record<string, boolean> {
  if (!userId || !dateStr) return {};
  try {
    const raw = window.localStorage.getItem(getCelebrationsSeenStorageKey(userId, dateStr));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const map: Record<string, boolean> = {};
    for (const item of parsed) {
      if (typeof item === 'string' && item) {
        map[item] = true;
      }
    }
    return map;
  } catch {
    return {};
  }
}

function writeSeenCelebrationsForDate(
  userId: string,
  dateStr: string,
  map: Record<string, boolean>
): void {
  if (!userId || !dateStr) return;
  try {
    const keys = Object.keys(map).filter((k) => map[k]);
    window.localStorage.setItem(getCelebrationsSeenStorageKey(userId, dateStr), JSON.stringify(keys));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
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
  const type = moment.category ? categoryLabel(moment.category) : moment.type.trim();
  if (type && formattedDate) return `${type} · ${formattedDate}`;
  return type || formattedDate || 'CHAPTER';
}

function loadInitialLocalState(): { story: Story; isDemo: boolean; hasSavedStory: boolean } {
  const saved = readSavedStoryFromStorage();
  if (saved) {
    return { story: saved, isDemo: false, hasSavedStory: true };
  }
  return { story: DEMO_STORY, isDemo: true, hasSavedStory: false };
}

const PENDING_INVITE_STORAGE_KEY = 'pending_group_invite_token';

function readStoredInviteToken(): string {
  try {
    return sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveStoredInviteToken(token: string) {
  try {
    if (token) {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
  } catch {
    /* ignore sessionStorage errors */
  }
}

function parseGroupMeetingHash(hash: string): { groupId: string; meetingId: string } | null {
  if (!hash || !hash.startsWith('#group=')) return null;
  const params = new URLSearchParams(hash.slice(1));
  const groupId = params.get('group')?.trim() ?? '';
  if (!groupId) return null;
  const meetingId = params.get('meeting')?.trim() ?? '';
  return { groupId, meetingId };
}

function parseRoutePath(pathname: string): {
  shareSlug: string;
  inviteToken: string;
  legalTab: LegalTab | null;
} {
  const shareMatch = /^\/share\/([^/]+)\/?$/.exec(pathname);
  if (shareMatch) {
    return { shareSlug: decodeURIComponent(shareMatch[1]), inviteToken: '', legalTab: null };
  }
  const inviteMatch = /^\/invite\/(.+)$/.exec(pathname);
  if (inviteMatch) {
    return {
      shareSlug: '',
      inviteToken: extractInviteToken(decodeURIComponent(inviteMatch[1])),
      legalTab: null,
    };
  }
  if (/^\/terms\/?$/i.test(pathname)) {
    return { shareSlug: '', inviteToken: '', legalTab: 'terms' };
  }
  if (/^\/privacy\/?$/i.test(pathname)) {
    return { shareSlug: '', inviteToken: '', legalTab: 'privacy' };
  }
  if (/^\/(refund|refund-policy|cancellation-refund)\/?$/i.test(pathname)) {
    return { shareSlug: '', inviteToken: '', legalTab: 'refund' };
  }
  return { shareSlug: '', inviteToken: '', legalTab: null };
}

function App() {
  const [route, setRoute] = useState(() => {
    const parsed = parseRoutePath(window.location.pathname);
    if (parsed.inviteToken) {
      saveStoredInviteToken(parsed.inviteToken);
    }
    return {
      shareSlug: parsed.shareSlug,
      inviteToken: parsed.inviteToken || readStoredInviteToken(),
      legalTab: parsed.legalTab,
    };
  });

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoutePath(window.location.pathname);
      if (parsed.inviteToken) {
        saveStoredInviteToken(parsed.inviteToken);
      }
      setRoute({
        shareSlug: parsed.shareSlug,
        inviteToken: parsed.inviteToken || readStoredInviteToken(),
        legalTab: parsed.legalTab,
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (route.shareSlug) {
    return (
      <ShareView
        slug={route.shareSlug}
        onGoHome={() => {
          window.history.pushState({}, '', '/');
          setRoute((prev) => ({ ...prev, shareSlug: '' }));
        }}
      />
    );
  }

  return (
    <MainApp
      initialInviteToken={route.inviteToken}
      initialLegalTab={route.legalTab}
      onConsumeInviteToken={() => {
        saveStoredInviteToken('');
        if (window.location.pathname.startsWith('/invite/')) {
          window.history.replaceState({}, '', '/');
        }
        setRoute((prev) => ({ ...prev, inviteToken: '' }));
      }}
    />
  );
}

function MainApp({
  initialInviteToken,
  initialLegalTab,
  onConsumeInviteToken,
}: {
  initialInviteToken: string;
  initialLegalTab: LegalTab | null;
  onConsumeInviteToken: () => void;
}) {
  const initialLocal = useMemo(() => loadInitialLocalState(), []);

  // Local / Demo state
  const [story, setStory] = useState<Story>(initialLocal.story);
  const [isDemo, setIsDemo] = useState<boolean>(initialLocal.isDemo);
  const [hasSavedStory, setHasSavedStory] = useState<boolean>(initialLocal.hasSavedStory);
  const [localPhotoUrls, setLocalPhotoUrls] = useState<Record<string, string>>({});
  const localPhotoUrlsRef = useRef<Record<string, string>>({});

  // Supabase Auth & Cloud state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isSupabaseConfigured);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [planLimits, setPlanLimits] = useState<Record<PlanTier, PlanLimitRow> | null>(null);
  const [cloudBundles, setCloudBundles] = useState<CloudYearbookBundle[]>([]);
  const [activeYearbookId, setActiveYearbookId] = useState<string>('');
  const [cloudSignedUrls, setCloudSignedUrls] = useState<Record<string, string>>({});
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);

  // Migration state
  const [pendingLocalDraft, setPendingLocalDraft] = useState<Story | null>(null);
  const [importingLocal, setImportingLocal] = useState<boolean>(false);
  const [migrationDismissed, setMigrationDismissed] = useState<boolean>(false);

  // Modals & UI state
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | 'mfa' | null>(null);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(initialLegalTab);
  const [mfaPending, setMfaPending] = useState<boolean>(false);
  const [pinUnlockedUserId, setPinUnlockedUserId] = useState<string>('');
  const [groupsOpen, setGroupsOpen] = useState<boolean>(false);
  const [pendingMeetingLink, setPendingMeetingLink] = useState<{
    groupId: string;
    meetingId: string;
  } | null>(() => parseGroupMeetingHash(window.location.hash));
  const [unreadGroupIds, setUnreadGroupIds] = useState<Record<string, boolean>>({});
  const [occasionsToday, setOccasionsToday] = useState<GroupOccasionToday[]>([]);
  const [seenCelebrationsState, setSeenCelebrationsState] = useState<{
    userId: string;
    date: string;
    keys: Record<string, boolean>;
  }>({ userId: '', date: '', keys: {} });
  const [lastGroupActivity, setLastGroupActivity] = useState<GroupRealtimeEvent | null>(null);
  const groupsOpenRef = useRef<boolean>(false);
  const activeViewedGroupIdRef = useRef<string>('');
  const userGroupIdsRef = useRef<Set<string>>(new Set());
  const momentToGroupRef = useRef<Map<string, string>>(new Map());
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [profileInitialSection, setProfileInitialSection] = useState<'profile' | 'referrals'>('profile');
  const [plansOpen, setPlansOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [demoTourOpen, setDemoTourOpen] = useState<boolean>(false);
  const [avatarSignedUrl, setAvatarSignedUrl] = useState<string>('');
  const [newYearbookOpen, setNewYearbookOpen] = useState<boolean>(false);
  const [newYbTitle, setNewYbTitle] = useState<string>('');
  const [newYbYear, setNewYbYear] = useState<string>('2026');
  const [newYbScope, setNewYbScope] = useState<MomentScope>('yearly');
  const [newYbSubtitle, setNewYbSubtitle] = useState<string>('');
  const [creatingYb, setCreatingYb] = useState<boolean>(false);
  const [confirmDeleteYb, setConfirmDeleteYb] = useState<boolean>(false);

  const [slide, setSlide] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [seedOnOpen, setSeedOnOpen] = useState(false);
  const [shareLabel, setShareLabel] = useState('Share story');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lightboxAttachmentIdx, setLightboxAttachmentIdx] = useState(0);
  const [saveNotice, setSaveNotice] = useState<string>('');
  const [storageWarning, setStorageWarning] = useState<string>('');
  const noticeTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    setLegalTab(initialLegalTab);
  }, [initialLegalTab]);

  useEffect(() => {
    captureReferralCodeFromUrl();
  }, []);

  useEffect(() => {
    localPhotoUrlsRef.current = localPhotoUrls;
  }, [localPhotoUrls]);

  useEffect(() => {
    const syncDemoHash = () => {
      if (window.location.hash === '#demo') {
        setHasSavedStory((prev) => prev || Boolean(readSavedStoryFromStorage()));
        setStory(DEMO_STORY);
        setIsDemo(true);
        setSlide(0);
        setIsFullscreen(false);
        return;
      }
      const callTarget = parseGroupMeetingHash(window.location.hash);
      if (callTarget) {
        setPendingMeetingLink(callTarget);
      }
    };
    syncDemoHash();
    window.addEventListener('hashchange', syncDemoHash);
    return () => window.removeEventListener('hashchange', syncDemoHash);
  }, []);

  useEffect(() => {
    if (pendingMeetingLink && authReady) {
      if (authUser) {
        setGroupsOpen(true);
      } else {
        setAuthModalMode('login');
      }
    }
  }, [pendingMeetingLink, authReady, authUser]);

  useEffect(() => {
    groupsOpenRef.current = groupsOpen;
    if (!groupsOpen) {
      activeViewedGroupIdRef.current = '';
    }
  }, [groupsOpen]);

  // Load local IndexedDB photos when signed out (or for fallback mode)
  useEffect(() => {
    let cancelled = false;
    loadLocalPhotos()
      .then((urls) => {
        if (cancelled) {
          Object.values(urls).forEach(URL.revokeObjectURL);
          return;
        }
        setLocalPhotoUrls(urls);
      })
      .catch(() => {
        if (!cancelled) setLocalPhotoUrls({});
      });
    return () => {
      cancelled = true;
      Object.values(localPhotoUrlsRef.current).forEach(URL.revokeObjectURL);
      if (noticeTimerRef.current !== undefined) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const showSaveNotice = (message: string) => {
    setSaveNotice(message);
    if (noticeTimerRef.current !== undefined) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSaveNotice('');
    }, 5500);
  };

  const loadCloudDataForUser = async (user: User, preferYearbookId?: string) => {
    setCloudLoading(true);
    setStorageWarning('');
    try {
      const [{ profile: prof, planLimits: limits }, { bundles, signedUrls }] = await Promise.all([
        fetchProfileAndLimits(user.id),
        fetchUserYearbooks(user.id),
      ]);
      void fetchUserGroups(user.id)
        .then((groupList) => {
          userGroupIdsRef.current = new Set(groupList.map((g) => g.id));
        })
        .catch(() => {});
      const signedAvatar = await signAvatarUrl(prof.avatar_url).catch(() => '');
      setProfile(prof);
      setAvatarSignedUrl(signedAvatar);
      setPlanLimits(limits);
      setCloudBundles(bundles);
      setCloudSignedUrls(signedUrls);

      const savedLocal = readSavedStoryFromStorage();
      setPendingLocalDraft(savedLocal);

      if (bundles.length > 0) {
        const chosen =
          (preferYearbookId && bundles.find((b) => b.yearbook.id === preferYearbookId)) ||
          bundles[0];
        setActiveYearbookId(chosen.yearbook.id);
        setStory(bundleToStory(chosen));
        setIsDemo(false);
        setHasSavedStory(true);
      } else {
        setActiveYearbookId('');
        setStory(createBlankStory());
        setIsDemo(false);
        setHasSavedStory(false);
      }
    } catch (err) {
      setStorageWarning(formatCloudError(err));
    } finally {
      setCloudLoading(false);
    }
  };

  // Subscribe to Supabase Auth session
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    const client = supabase;
    let mounted = true;

    const verifySessionAalAndLoad = async (user: User, promptMfaIfNeeded: boolean) => {
      try {
        const { data: aalData } = await client.auth.mfa.getAuthenticatorAssuranceLevel();
        if (!mounted) return;
        if (aalData?.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
          setMfaPending(true);
          if (promptMfaIfNeeded) {
            setAuthModalMode('mfa');
          }
          return;
        }
      } catch {
        // Proceed cleanly if MFA assurance check is unavailable.
      }
      setMfaPending(false);
      try {
        if (window.sessionStorage.getItem(`m365_pin_unlocked:${user.id}`) === 'true') {
          setPinUnlockedUserId(user.id);
        }
      } catch {
        /* ignore */
      }
      void loadCloudDataForUser(user);
      if (initialInviteToken) {
        setGroupsOpen(true);
      }
    };

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const user = data.session?.user ?? null;
        setAuthUser(user);
        setAuthReady(true);
        if (user) {
          void verifySessionAalAndLoad(user, true);
        }
      })
      .catch(() => {
        if (mounted) setAuthReady(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const nextUser = session?.user ?? null;
      setAuthUser(nextUser);

      if (event === 'SIGNED_OUT' || !nextUser) {
        // Strictly clear all authenticated state & signed URLs from memory on logout.
        clearSignedUrlCache();
        setProfile(null);
        setAvatarSignedUrl('');
        setPlanLimits(null);
        setCloudBundles([]);
        setActiveYearbookId('');
        setCloudSignedUrls({});
        setPendingLocalDraft(null);
        setMigrationDismissed(false);
        setGroupsOpen(false);
        setUnreadGroupIds({});
        setOccasionsToday([]);
        setSeenCelebrationsState({ userId: '', date: '', keys: {} });
        setLastGroupActivity(null);
        activeViewedGroupIdRef.current = '';
        userGroupIdsRef.current.clear();
        momentToGroupRef.current.clear();
        setProfileOpen(false);
        setPlansOpen(false);
        setEditorOpen(false);
        setIsFullscreen(false);
        setNewYearbookOpen(false);
        setMfaPending(false);
        setPinUnlockedUserId('');

        const local = loadInitialLocalState();
        setStory(local.story);
        setIsDemo(local.isDemo);
        setHasSavedStory(local.hasSavedStory);
        return;
      }

      if (event === 'SIGNED_IN') {
        void verifySessionAalAndLoad(nextUser, false);
      } else if (event === 'MFA_CHALLENGE_VERIFIED') {
        void verifySessionAalAndLoad(nextUser, false);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (story.moments.length === 0) {
      setSlide(0);
      setIsFullscreen(false);
      return;
    }
    setSlide((prev) => (prev >= story.moments.length ? story.moments.length - 1 : prev));
  }, [story.moments.length]);

  const activeBundle = useMemo(
    () => cloudBundles.find((b) => b.yearbook.id === activeYearbookId) ?? null,
    [cloudBundles, activeYearbookId]
  );

  const activePhotoUrls = authUser && !isDemo ? cloudSignedUrls : localPhotoUrls;
  const safeSlide = story.moments.length > 0 ? slide % story.moments.length : 0;
  const current = story.moments[safeSlide];

  const openChapterLightbox = (chapterIdx: number, attachmentIdx = 0) => {
    setSlide(chapterIdx);
    setLightboxAttachmentIdx(attachmentIdx);
    setIsFullscreen(true);
  };

  const heroMoment = useMemo(() => {
    if (story.moments.length === 0) return undefined;
    const hasHeroImg = (m?: Moment) => {
      if (!m) return false;
      const resolved = resolveChapterAttachments(getMomentAttachments(m), (ref) =>
        resolveImageUrl(ref, activePhotoUrls)
      );
      return resolved.some((att) => att.kind === 'image' && Boolean(att.url));
    };
    const preferred = story.moments[1];
    if (hasHeroImg(preferred)) return preferred;
    return story.moments.find(hasHeroImg) ?? story.moments[0];
  }, [story.moments, activePhotoUrls]);

  const heroPhotoUrl = useMemo(() => {
    if (!heroMoment) return '';
    const resolved = resolveChapterAttachments(getMomentAttachments(heroMoment), (ref) =>
      resolveImageUrl(ref, activePhotoUrls)
    );
    const firstImg = resolved.find((att) => att.kind === 'image' && Boolean(att.url));
    return firstImg?.url ?? '';
  }, [heroMoment, activePhotoUrls]);

  const momentsWithPhotos = useMemo(() => {
    const entries: { moment: Moment; index: number; attachmentIndex: number; url: string }[] = [];
    story.moments.forEach((m, idx) => {
      const resolved = resolveChapterAttachments(getMomentAttachments(m), (ref) =>
        resolveImageUrl(ref, activePhotoUrls)
      );
      resolved.forEach((att, attIdx) => {
        if (att.kind === 'image' && att.url) {
          entries.push({ moment: m, index: idx, attachmentIndex: attIdx, url: att.url });
        }
      });
    });
    return entries;
  }, [story.moments, activePhotoUrls]);

  const lightboxItems: LightboxChapterItem[] = useMemo(
    () =>
      story.moments.map((m, idx) => {
        const resolved = resolveChapterAttachments(getMomentAttachments(m), (ref) =>
          resolveImageUrl(ref, activePhotoUrls)
        );
        return {
          chapterNumber: idx + 1,
          title: m.title,
          meta: formatMomentMeta(m),
          locationName: m.locationName,
          description: m.description,
          attachments: resolved.map((att) => ({
            url: att.url,
            kind: att.kind,
            name: att.displayName,
            sizeBytes: att.sizeBytes,
            mimeType: att.mimeType,
          })),
        };
      }),
    [story.moments, activePhotoUrls]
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

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    showSaveNotice('Signed out. Private session and signed photo URLs cleared.');
  };

  const startBlankLocalJournal = () => {
    const blank = saveStoryToStorage(createBlankStory());
    setIsDemo(false);
    setHasSavedStory(true);
    setStory(blank);
    setSlide(0);
    setIsFullscreen(false);
    showSaveNotice('Started a blank journal saved in this browser.');
  };

  // Non-destructive demo preview for both local and signed-in users.
  const previewDemoJournal = () => {
    const savedExists = authUser ? cloudBundles.length > 0 : Boolean(readSavedStoryFromStorage());
    setHasSavedStory(savedExists);
    setStory(DEMO_STORY);
    setIsDemo(true);
    setSlide(0);
    setIsFullscreen(false);
  };

  const restoreSavedJournal = () => {
    if (authUser) {
      if (activeBundle) {
        setStory(bundleToStory(activeBundle));
        setIsDemo(false);
        setHasSavedStory(true);
      } else if (cloudBundles.length > 0) {
        setActiveYearbookId(cloudBundles[0].yearbook.id);
        setStory(bundleToStory(cloudBundles[0]));
        setIsDemo(false);
        setHasSavedStory(true);
      } else {
        setStory(createBlankStory());
        setIsDemo(false);
        setHasSavedStory(false);
      }
      setSlide(0);
      setIsFullscreen(false);
      setStorageWarning('');
      return;
    }

    const saved = readSavedStoryFromStorage();
    if (!saved) {
      setHasSavedStory(false);
      setStorageWarning('No saved journal was found in browser localStorage.');
      return;
    }
    setStory(saved);
    setIsDemo(false);
    setHasSavedStory(true);
    setSlide(0);
    setIsFullscreen(false);
    setStorageWarning('');
  };

  const handleSelectYearbook = (ybId: string) => {
    const found = cloudBundles.find((b) => b.yearbook.id === ybId);
    if (!found) return;
    setActiveYearbookId(found.yearbook.id);
    setStory(bundleToStory(found));
    setIsDemo(false);
    setConfirmDeleteYb(false);
    setSlide(0);
  };

  const handleCreateNewYearbook = async () => {
    if (!authUser) return;
    setCreatingYb(true);
    setStorageWarning('');
    try {
      const created = await createCloudYearbook(authUser.id, {
        title: newYbTitle.trim() || `${newYbYear} Moments`,
        subtitle: newYbSubtitle.trim() || 'A collection of chapters worth keeping.',
        year: Number.parseInt(newYbYear, 10) || 2026,
        scope: newYbScope,
      });
      setNewYearbookOpen(false);
      setNewYbTitle('');
      setNewYbSubtitle('');
      await loadCloudDataForUser(authUser, created.id);
      showSaveNotice(`Created ${created.scope === 'short_term' ? 'short-term' : 'yearly'} yearbook "${created.title}".`);
    } catch (err) {
      setStorageWarning(formatCloudError(err));
    } finally {
      setCreatingYb(false);
    }
  };

  const handleDeleteActiveYearbook = async () => {
    if (!authUser || !activeBundle) return;
    setStorageWarning('');
    try {
      await deleteCloudYearbook(activeBundle.yearbook.id, activeBundle.photos);
      setConfirmDeleteYb(false);
      await loadCloudDataForUser(authUser);
      showSaveNotice(`Deleted "${activeBundle.yearbook.title}" and freed its storage.`);
    } catch (err) {
      setStorageWarning(formatCloudError(err));
    }
  };

  const handleImportLocalToCloud = async () => {
    if (!authUser || !pendingLocalDraft) return;
    setImportingLocal(true);
    setStorageWarning('');
    try {
      const createdId = await importLocalStoryToCloud(authUser.id, pendingLocalDraft);
      setPendingLocalDraft(null);
      await loadCloudDataForUser(authUser, createdId);
      showSaveNotice('Imported your browser story and photos into Supabase!');
    } catch (err) {
      setStorageWarning(formatCloudError(err, 'upload'));
    } finally {
      setImportingLocal(false);
    }
  };

  const handleTogglePublicYearbook = async (nextPublic: boolean) => {
    if (!authUser || !activeBundle) return;
    setStorageWarning('');
    try {
      const updated = await toggleYearbookPublicShare(authUser.id, activeBundle.yearbook, nextPublic);
      setCloudBundles((prev) =>
        prev.map((b) => (b.yearbook.id === updated.id ? { ...b, yearbook: updated } : b))
      );
      setStory((prev) => ({
        ...prev,
        isPublic: updated.is_public,
        shareSlug: updated.share_slug ?? undefined,
      }));
      showSaveNotice(
        updated.is_public && updated.share_slug
          ? `Public link enabled: /share/${updated.share_slug}`
          : 'Yearbook set back to private.'
      );
    } catch (err) {
      setStorageWarning(formatCloudError(err));
    }
  };

  const share = async () => {
    const shareTargetUrl =
      story.isPublic && story.shareSlug ? `${window.location.origin}/share/${story.shareSlug}` : location.href;
    const text = `${story.name}'s ${story.year} Wrapped — ${story.tagline}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `My ${story.year} Wrapped`, text, url: shareTargetUrl });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${shareTargetUrl}`);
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

  const activePlanLimit = profile && planLimits ? planLimits[profile.plan] : null;

  // Handle /invite/:token opened directly: prompt login when signed out, then open GroupsModal once signed in.
  useEffect(() => {
    if (!isSupabaseConfigured || !authReady || !initialInviteToken) return;
    if (!authUser) {
      setAuthModalMode('login');
      return;
    }
    if (profile && activePlanLimit) {
      setGroupsOpen(true);
    }
  }, [authReady, authUser, profile, activePlanLimit, initialInviteToken]);

  useEffect(() => {
    if (!authUser?.id) {
      setSeenCelebrationsState({ userId: '', date: '', keys: {} });
      return;
    }
    const today = getLocalTodayIsoDate();
    setSeenCelebrationsState({
      userId: authUser.id,
      date: today,
      keys: readSeenCelebrationsForDate(authUser.id, today),
    });
  }, [authUser?.id]);

  const markGroupCelebrationsSeen = (groupId: string) => {
    if (!authUser?.id || !groupId) return;
    const matchingKeys = occasionsToday
      .filter((occ) => occ.group_id === groupId)
      .map(getCelebrationSeenItemKey);
    if (matchingKeys.length === 0) return;

    const today = getLocalTodayIsoDate();
    setSeenCelebrationsState((prev) => {
      const baseKeys =
        prev.userId === authUser.id && prev.date === today
          ? prev.keys
          : readSeenCelebrationsForDate(authUser.id, today);
      let changed = false;
      const nextKeys = { ...baseKeys };
      for (const k of matchingKeys) {
        if (!nextKeys[k]) {
          nextKeys[k] = true;
          changed = true;
        }
      }
      if (!changed && prev.userId === authUser.id && prev.date === today) {
        return prev;
      }
      writeSeenCelebrationsForDate(authUser.id, today, nextKeys);
      return { userId: authUser.id, date: today, keys: nextKeys };
    });
  };

  useEffect(() => {
    if (groupsOpen && activeViewedGroupIdRef.current && occasionsToday.length > 0) {
      markGroupCelebrationsSeen(activeViewedGroupIdRef.current);
    }
  }, [groupsOpen, occasionsToday]);

  const refreshOccasions = async () => {
    if (!supabase || !authUser || !profile) {
      setOccasionsToday([]);
      return;
    }
    const isProOrPrime = profile.plan === 'pro' || profile.plan === 'prime';
    if (isProOrPrime && !profile.group_notifications_enabled) {
      setOccasionsToday([]);
      return;
    }
    try {
      const list = await fetchGroupOccasionsToday();
      setOccasionsToday(list);
    } catch {
      // Ignore if occasions RPC is temporarily unavailable.
    }
  };

  // Realtime group-activity subscription & today's group occasions (respecting Pro/Prime group_notifications_enabled).
  useEffect(() => {
    if (!supabase || !authUser || !profile) return;
    const isProOrPrime = profile.plan === 'pro' || profile.plan === 'prime';
    if (isProOrPrime && !profile.group_notifications_enabled) {
      setUnreadGroupIds({});
      setOccasionsToday([]);
      return;
    }

    let cancelled = false;
    void fetchGroupOccasionsToday()
      .then((list) => {
        if (!cancelled) setOccasionsToday(list);
      })
      .catch(() => {});

    const client = supabase;
    const handleIncomingGroupActivity = async (
      groupId: string,
      authorId: string,
      realtimeEvent: GroupRealtimeEvent,
      markUnread = true
    ) => {
      if (!groupId || authorId === authUser.id) return;

      if (!userGroupIdsRef.current.has(groupId)) {
        try {
          const latestGroups = await fetchUserGroups(authUser.id);
          userGroupIdsRef.current = new Set(latestGroups.map((g) => g.id));
        } catch {
          return;
        }
      }

      if (!userGroupIdsRef.current.has(groupId)) return;

      setLastGroupActivity(realtimeEvent);
      if (markUnread) {
        const currentlyViewing = groupsOpenRef.current && activeViewedGroupIdRef.current === groupId;
        if (!currentlyViewing) {
          setUnreadGroupIds((prev) => (prev[groupId] ? prev : { ...prev, [groupId]: true }));
        }
      }
    };

    const channel = client
      .channel('group-activity')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_moments' },
        (payload) => {
          const row = (payload.new ?? {}) as Record<string, unknown>;
          const moment = normalizeGroupMomentRow(row);
          if (!moment.id || !moment.group_id) return;
          momentToGroupRef.current.set(moment.id, moment.group_id);
          void handleIncomingGroupActivity(
            moment.group_id,
            moment.author_id,
            {
              kind: 'moment_insert',
              groupId: moment.group_id,
              moment,
              ts: Date.now(),
            },
            true
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_moment_photos' },
        (payload) => {
          const row = (payload.new ?? {}) as Record<string, unknown>;
          const photo = normalizeGroupMomentPhotoRow(row);
          const ownerId = String(row.owner_id ?? row.uploaded_by ?? '');
          if (!photo.moment_id || !photo.storage_path || ownerId === authUser.id) return;

          const directGroupId = String(row.group_id ?? '');
          const cachedGroupId = directGroupId || momentToGroupRef.current.get(photo.moment_id) || '';
          if (cachedGroupId) {
            void handleIncomingGroupActivity(
              cachedGroupId,
              ownerId,
              {
                kind: 'moment_photo_insert',
                groupId: cachedGroupId,
                photo,
                ts: Date.now(),
              },
              false
            );
            return;
          }

          void client
            .from('group_moments')
            .select('group_id')
            .eq('id', photo.moment_id)
            .maybeSingle<{ group_id: string }>()
            .then(({ data }) => {
              if (data?.group_id) {
                momentToGroupRef.current.set(photo.moment_id, data.group_id);
                void handleIncomingGroupActivity(
                  data.group_id,
                  ownerId,
                  {
                    kind: 'moment_photo_insert',
                    groupId: data.group_id,
                    photo,
                    ts: Date.now(),
                  },
                  false
                );
              }
            });
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_moment_replies' },
        (payload) => {
          const row = (payload.new ?? {}) as Record<string, unknown>;
          const reply = normalizeGroupMomentReplyRow(row);
          if (!reply.moment_id || reply.author_id === authUser.id) return;

          const cachedGroupId = momentToGroupRef.current.get(reply.moment_id);
          if (cachedGroupId) {
            void handleIncomingGroupActivity(
              cachedGroupId,
              reply.author_id,
              {
                kind: 'reply_insert',
                groupId: cachedGroupId,
                reply,
                ts: Date.now(),
              },
              true
            );
            return;
          }

          void client
            .from('group_moments')
            .select('group_id')
            .eq('id', reply.moment_id)
            .maybeSingle<{ group_id: string }>()
            .then(({ data }) => {
              if (data?.group_id) {
                momentToGroupRef.current.set(reply.moment_id, data.group_id);
                void handleIncomingGroupActivity(
                  data.group_id,
                  reply.author_id,
                  {
                    kind: 'reply_insert',
                    groupId: data.group_id,
                    reply,
                    ts: Date.now(),
                  },
                  true
                );
              }
            });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_meetings' },
        (payload) => {
          const row = ((payload.new && Object.keys(payload.new).length > 0 ? payload.new : payload.old) ??
            {}) as Record<string, unknown>;
          const meeting = normalizeGroupMeetingRow(row);
          if (!meeting.group_id) return;
          const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
          const realtimeEvent: GroupRealtimeEvent = {
            kind: 'meeting_change',
            groupId: meeting.group_id,
            eventType,
            meeting,
            ts: Date.now(),
          };
          if (eventType === 'INSERT' && meeting.host_id !== authUser.id) {
            void handleIncomingGroupActivity(meeting.group_id, meeting.host_id, realtimeEvent, true);
          } else if (userGroupIdsRef.current.has(meeting.group_id)) {
            setLastGroupActivity(realtimeEvent);
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [
    authUser,
    profile?.id,
    profile?.plan,
    profile?.group_notifications_enabled,
    profile?.date_of_birth,
    profile?.marriage_anniversary,
    profile?.other_occasions,
  ]);

  const currentToday = getLocalTodayIsoDate();
  const seenCelebrationKeys =
    authUser?.id &&
    seenCelebrationsState.userId === authUser.id &&
    seenCelebrationsState.date === currentToday
      ? seenCelebrationsState.keys
      : {};

  const unseenOccasionsToday = useMemo(
    () => occasionsToday.filter((occ) => !seenCelebrationKeys[getCelebrationSeenItemKey(occ)]),
    [occasionsToday, seenCelebrationKeys]
  );

  const hasUnreadGroups =
    Object.values(unreadGroupIds).some(Boolean) || unseenOccasionsToday.length > 0;

  return (
    <main className="min-h-screen overflow-hidden">
      <nav className="site-nav page-pad" aria-label="Main navigation">
        <a className="brand" href="#home">
          <BrandLogo size={26} />
        </a>
        <div className="nav-links">
          <a href="#moments">the moments</a>
          <a href="#story">your story</a>
          <button onClick={() => setDemoTourOpen(true)} className="edit-link nav-subtle-action" type="button">
            <Play size={13} /> Watch demo
          </button>
          {!isDemo && (
            <button onClick={previewDemoJournal} className="edit-link nav-subtle-action" type="button">
              <RotateCcw size={13} /> View demo
            </button>
          )}
          <button onClick={() => openEditor(false)} className="edit-link" type="button">
            <Pencil size={14} /> Edit story
          </button>

          {isSupabaseConfigured && authReady && !authUser && (
            <div className="nav-auth-group">
              <button type="button" className="nav-auth-btn" onClick={() => setAuthModalMode('login')}>
                <LogIn size={13} /> Log in
              </button>
              <button type="button" className="nav-auth-btn nav-auth-signup" onClick={() => setAuthModalMode('signup')}>
                <UserPlus size={13} /> Sign up
              </button>
            </div>
          )}

          {isSupabaseConfigured && authUser && (
            <div className="nav-auth-group">
              {profile && activePlanLimit && (
                <button
                  type="button"
                  className="plan-pill plan-pill-btn"
                  title="Compare Free, Pro & Prime plans & storage"
                  onClick={() => setPlansOpen(true)}
                >
                  <Cloud size={12} /> {describePlanSummary(profile, planLimits!)}
                </button>
              )}
              <button type="button" className="nav-auth-btn nav-groups-btn" onClick={() => setGroupsOpen(true)}>
                <Users size={13} /> Groups
                {hasUnreadGroups && <span className="unread-green-dot" aria-label="New group activity" />}
              </button>
              <button
                type="button"
                className="nav-refer-pill"
                title="Share your referral link and earn 50% commission"
                onClick={() => {
                  setProfileInitialSection('referrals');
                  setProfileOpen(true);
                }}
              >
                <Gift size={12} /> Refer &amp; Earn 50%
              </button>
              <button
                type="button"
                className="nav-auth-btn"
                onClick={() => {
                  setProfileInitialSection('profile');
                  setProfileOpen(true);
                }}
              >
                {avatarSignedUrl ? (
                  <img src={avatarSignedUrl} alt="" className="nav-avatar-thumb" loading="lazy" />
                ) : (
                  <UserIcon size={13} />
                )}{' '}
                Profile
              </button>
              {profile?.pin_lock_enabled && profile?.security_pin_hash && (
                <button
                  type="button"
                  className="nav-auth-btn"
                  title="Lock vault with Security PIN"
                  onClick={() => {
                    try {
                      window.sessionStorage.removeItem(`m365_pin_unlocked:${authUser.id}`);
                    } catch {
                      /* ignore */
                    }
                    setPinUnlockedUserId('');
                  }}
                >
                  <Lock size={12} /> Lock Vault
                </button>
              )}
              <button type="button" className="nav-auth-btn" onClick={() => void handleSignOut()}>
                <LogOut size={13} /> Log out
              </button>
            </div>
          )}
        </div>

        <div className="nav-mobile-actions">
          <button type="button" className="mobile-edit-pill" onClick={() => setDemoTourOpen(true)}>
            <Play size={11} /> Demo
          </button>
          {isSupabaseConfigured && authReady && !authUser && (
            <button type="button" className="mobile-edit-pill" onClick={() => setAuthModalMode('login')}>
              <LogIn size={12} /> Log in
            </button>
          )}
          {isSupabaseConfigured && authUser && (
            <>
              {profile && activePlanLimit && (
                <button
                  type="button"
                  className="mobile-edit-pill"
                  onClick={() => setPlansOpen(true)}
                  title="Plans & Storage"
                >
                  <Cloud size={12} /> {profile.plan.toUpperCase()}
                </button>
              )}
              <button type="button" className="mobile-edit-pill nav-groups-btn" onClick={() => setGroupsOpen(true)}>
                <Users size={12} /> Groups
                {hasUnreadGroups && <span className="unread-green-dot" aria-label="New group activity" />}
              </button>
              <button
                type="button"
                className="mobile-edit-pill nav-refer-mobile"
                onClick={() => {
                  setProfileInitialSection('referrals');
                  setProfileOpen(true);
                }}
                aria-label="Refer and earn 50%"
              >
                <Gift size={12} /> 50%
              </button>
              <button
                type="button"
                className="mobile-edit-pill"
                onClick={() => {
                  setProfileInitialSection('profile');
                  setProfileOpen(true);
                }}
                aria-label="Profile"
              >
                <UserIcon size={12} />
              </button>
              {profile?.pin_lock_enabled && profile?.security_pin_hash && (
                <button
                  type="button"
                  className="mobile-edit-pill"
                  aria-label="Lock Vault"
                  onClick={() => {
                    try {
                      window.sessionStorage.removeItem(`m365_pin_unlocked:${authUser.id}`);
                    } catch {
                      /* ignore */
                    }
                    setPinUnlockedUserId('');
                  }}
                >
                  <Lock size={12} />
                </button>
              )}
              <button type="button" className="mobile-edit-pill" onClick={() => void handleSignOut()}>
                <LogOut size={12} />
              </button>
            </>
          )}
          <button onClick={() => openEditor(false)} className="mobile-edit-pill" type="button">
            <Pencil size={12} /> Edit
          </button>
          <button
            className="nav-mobile"
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div id="mobile-nav-drawer" className="mobile-drawer page-pad" role="navigation" aria-label="Mobile menu">
          <div className="mobile-drawer-links">
            <a
              href="#moments"
              onClick={() => setMobileMenuOpen(false)}
            >
              The moments
            </a>
            <a
              href="#story"
              onClick={() => setMobileMenuOpen(false)}
            >
              Your story
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setDemoTourOpen(true);
              }}
            >
              <Play size={13} /> Watch demo
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openEditor(false);
              }}
            >
              <Pencil size={13} /> Edit story
            </button>
            <button
              type="button"
              className="mobile-drawer-upgrade"
              onClick={() => {
                setMobileMenuOpen(false);
                setPlansOpen(true);
              }}
            >
              <Cloud size={13} />{' '}
              {profile && activePlanLimit
                ? `Upgrade / Plans (${profile.plan.toUpperCase()})`
                : 'Upgrade / Plans'}
            </button>
            {isSupabaseConfigured && authUser ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setGroupsOpen(true);
                  }}
                >
                  <Users size={13} /> Private Groups
                  {hasUnreadGroups && <span className="unread-green-dot" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileInitialSection('referrals');
                    setProfileOpen(true);
                  }}
                >
                  <Gift size={13} /> Refer &amp; Earn 50%
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileInitialSection('profile');
                    setProfileOpen(true);
                  }}
                >
                  <UserIcon size={13} /> Profile &amp; Security
                </button>
                {profile?.pin_lock_enabled && profile?.security_pin_hash && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      try {
                        window.sessionStorage.removeItem(`m365_pin_unlocked:${authUser.id}`);
                      } catch {
                        /* ignore */
                      }
                      setPinUnlockedUserId('');
                    }}
                  >
                    <Lock size={13} /> Lock Vault
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleSignOut();
                  }}
                >
                  <LogOut size={13} /> Log out
                </button>
              </>
            ) : isSupabaseConfigured && authReady ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalMode('login');
                  }}
                >
                  <LogIn size={13} /> Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalMode('signup');
                  }}
                >
                  <UserPlus size={13} /> Sign up
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}

      {!isSupabaseConfigured && (
        <aside className="status-banner status-banner-warn page-pad" role="status">
          <span>
            Cloud sync is offline: set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to
            enable Supabase Auth, PostgreSQL &amp; Storage. Running in demo/local browser mode.
          </span>
        </aside>
      )}

      {authUser && !cloudLoading && cloudBundles.length === 0 && pendingLocalDraft && !migrationDismissed && (
        <aside className="migration-banner page-pad" aria-label="Import saved browser story">
          <div className="demo-banner-copy">
            <span className="demo-badge">
              <Cloud size={11} /> LOCAL DRAFT FOUND
            </span>
            <p>
              Import your saved browser story (<strong>{pendingLocalDraft.name}</strong> ·{' '}
              {pendingLocalDraft.moments.length} chapters) into your Supabase account?
            </p>
          </div>
          <div className="demo-banner-actions">
            <button
              type="button"
              className="demo-btn demo-btn-primary"
              disabled={importingLocal}
              onClick={() => void handleImportLocalToCloud()}
            >
              <Upload size={13} /> {importingLocal ? 'Importing...' : 'Import saved browser story'}
            </button>
            <button
              type="button"
              className="demo-btn demo-btn-ghost"
              disabled={importingLocal}
              onClick={() => setMigrationDismissed(true)}
            >
              Later
            </button>
          </div>
        </aside>
      )}

      {isDemo && (
        <aside className="demo-banner page-pad" aria-label="Demo journal notice">
          <div className="demo-banner-copy">
            <span className="demo-badge">
              <Sparkles size={11} /> {hasSavedStory ? 'DEMO PREVIEW' : 'DEMO JOURNAL'}
            </span>
            <p>
              {hasSavedStory ? (
                <>
                  Previewing sample story for <strong>{story.name}</strong>. Your personal saved journal is safely
                  preserved.
                </>
              ) : (
                <>
                  Previewing sample story &amp; fictional chapters for <strong>{story.name}</strong>.{' '}
                  {authUser
                    ? 'Create your own yearbook or import a browser draft.'
                    : 'Your local edits stay in this browser, or sign up to sync with Supabase.'}
                </>
              )}
            </p>
          </div>
          <div className="demo-banner-actions">
            {hasSavedStory ? (
              <button type="button" className="demo-btn demo-btn-primary" onClick={restoreSavedJournal}>
                <RotateCcw size={13} /> Back to my saved story
              </button>
            ) : (
              <>
                <button type="button" className="demo-btn demo-btn-primary" onClick={() => openEditor(false)}>
                  <Pencil size={13} /> Customize story
                </button>
                {!authUser && (
                  <button
                    type="button"
                    className="demo-btn demo-btn-ghost"
                    onClick={() => {
                      try {
                        startBlankLocalJournal();
                      } catch (err) {
                        setStorageWarning(err instanceof Error ? err.message : 'Could not initialize blank journal.');
                      }
                    }}
                  >
                    <FilePlus2 size={13} /> Start blank journal
                  </button>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {authUser && !isDemo && (
        <section className="cloud-bar page-pad" aria-label="Cloud yearbook switcher">
          <div className="cloud-bar-left">
            <span className="cloud-user-chip">
              <Cloud size={13} /> {profile?.display_name || authUser.email}
            </span>
            {profile && activePlanLimit && (
              <button
                type="button"
                className="quota-meter quota-meter-btn"
                title="Open Plans & Storage"
                onClick={() => setPlansOpen(true)}
              >
                <span>
                  {profile.plan.toUpperCase()} · {formatBytes(profile.storage_used_bytes)} /{' '}
                  {formatBytes(activePlanLimit.storage_limit_bytes)}
                </span>
                <div className="quota-track" aria-hidden="true">
                  <div
                    className="quota-fill"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((profile.storage_used_bytes / Math.max(1, activePlanLimit.storage_limit_bytes)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </button>
            )}
          </div>

          <div className="cloud-bar-right">
            {cloudBundles.length > 0 && (
              <select
                className="cloud-select"
                aria-label="Select yearbook"
                value={activeYearbookId}
                onChange={(e) => handleSelectYearbook(e.target.value)}
              >
                {cloudBundles.map((b) => (
                  <option key={b.yearbook.id} value={b.yearbook.id}>
                    {b.yearbook.title} ({b.yearbook.year} · {b.yearbook.scope === 'short_term' ? 'Short-term' : 'Yearly'})
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="demo-btn demo-btn-ghost" onClick={() => setNewYearbookOpen((v) => !v)}>
              <Plus size={13} /> New yearbook
            </button>
            {activeBundle && (
              confirmDeleteYb ? (
                <>
                  <button
                    type="button"
                    className="demo-btn demo-btn-danger"
                    onClick={() => void handleDeleteActiveYearbook()}
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    className="demo-btn demo-btn-ghost"
                    onClick={() => setConfirmDeleteYb(false)}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="demo-btn demo-btn-ghost"
                  onClick={() => setConfirmDeleteYb(true)}
                  title="Delete current yearbook"
                >
                  <Trash2 size={13} />
                </button>
              )
            )}
          </div>
        </section>
      )}

      {authUser && newYearbookOpen && (
        <section className="new-yb-drawer page-pad">
          <input
            type="text"
            placeholder="Yearbook title (e.g. Goa Trip or 2026)"
            value={newYbTitle}
            onChange={(e) => setNewYbTitle(e.target.value)}
          />
          <input
            type="text"
            placeholder="Year (e.g. 2026)"
            value={newYbYear}
            onChange={(e) => setNewYbYear(e.target.value)}
            style={{ maxWidth: 100 }}
          />
          <select
            aria-label="Yearbook scope"
            value={newYbScope}
            onChange={(e) => setNewYbScope(e.target.value as MomentScope)}
          >
            {MOMENT_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Opening line"
            value={newYbSubtitle}
            onChange={(e) => setNewYbSubtitle(e.target.value)}
          />
          <button
            type="button"
            className="demo-btn demo-btn-primary"
            disabled={creatingYb}
            onClick={() => void handleCreateNewYearbook()}
          >
            {creatingYb ? 'Creating...' : 'Create'}
          </button>
          <button type="button" className="demo-btn demo-btn-ghost" onClick={() => setNewYearbookOpen(false)}>
            Cancel
          </button>
        </section>
      )}

      {(saveNotice || storageWarning || cloudLoading) && (
        <div
          className={`status-banner page-pad ${storageWarning ? 'status-banner-error' : 'status-banner-ok'}`}
          role="status"
        >
          <span>{storageWarning || (cloudLoading ? 'Syncing your Supabase yearbook...' : saveNotice)}</span>
          {!cloudLoading && (
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => {
                setSaveNotice('');
                setStorageWarning('');
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      <section className="hero page-pad" id="home">
        <div className="hero-copy">
          <motion.div
            className="eyebrow"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
          >
            <span className="live-dot" />{' '}
            {story.scope === 'short_term' ? 'A SHORT-TERM COLLECTION' : 'A PERSONAL YEAR IN REVIEW'}{' '}
            <span className="eyebrow-divider">/</span> {story.year}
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

          {authUser && !isDemo && activeBundle && (
            <div className="hero-share-inline">
              <ShareControls
                title={story.name}
                isPublic={Boolean(activeBundle.yearbook.is_public)}
                shareSlug={activeBundle.yearbook.share_slug ?? undefined}
                onTogglePublic={(next) => void handleTogglePublicYearbook(next)}
              />
            </div>
          )}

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
              const resolvedAtts = resolveChapterAttachments(getMomentAttachments(moment), (ref) =>
                resolveImageUrl(ref, activePhotoUrls)
              );
              const primary = resolvedAtts[0];
              return (
                <motion.article
                  className={`memory-card memory-${moment.color}`}
                  key={moment.id || `${i}-${moment.title}`}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ delay: (i % 2) * 0.12 }}
                >
                  {!primary || !primary.url || primary.kind === 'image' ? (
                    <div
                      className="media-clickable-wrap"
                      role="button"
                      tabIndex={0}
                      aria-label={`Open ${moment.title || `Chapter ${chapterNum}`}`}
                      onClick={() => openChapterLightbox(i, 0)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openChapterLightbox(i, 0);
                        }
                      }}
                    >
                      <PhotoSurface
                        src={primary?.url ?? ''}
                        alt={moment.title || `Chapter ${chapterNum}`}
                        className="memory-image"
                      >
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
                    </div>
                  ) : primary.kind === 'video' ? (
                    <div className="memory-video-wrap">
                      <span className="memory-number">{chapterNum}</span>
                      <video
                        src={primary.url}
                        controls
                        playsInline
                        preload="none"
                        className="memory-video"
                      />
                      <button
                        type="button"
                        className="chapter-att-enlarge-bar"
                        onClick={() => openChapterLightbox(i, 0)}
                      >
                        <Maximize2 size={12} /> Enlarge video
                      </button>
                    </div>
                  ) : (
                    <div className="memory-doc-wrap">
                      <span className="memory-doc-number">{chapterNum}</span>
                      <AttachmentFileCard
                        attachment={primary}
                        onPreview={() => openChapterLightbox(i, 0)}
                      />
                    </div>
                  )}

                  <div className="memory-meta">{formatMomentMeta(moment)}</div>
                  <div className="memory-title-row">
                    <button
                      type="button"
                      className="memory-title-btn"
                      onClick={() => openChapterLightbox(i, 0)}
                    >
                      <span className="memory-title">
                        {moment.title || 'Untitled chapter'}
                        <ArrowUpRight size={15} />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="memory-enlarge-chip"
                      aria-label={`Enlarge ${moment.title || `Chapter ${chapterNum}`}`}
                      onClick={() => openChapterLightbox(i, 0)}
                    >
                      <Maximize2 size={12} /> View
                    </button>
                  </div>
                  {moment.locationName && (
                    <div className="memory-location">
                      <MapPin size={10} /> {moment.locationName}
                    </div>
                  )}
                  <p>{moment.description || 'Tap to view this chapter or open the editor to add your memory.'}</p>
                  <ChapterAttachmentsStrip
                    attachments={resolvedAtts}
                    skipFirst
                    onOpenAttachment={(attIdx) => openChapterLightbox(i, attIdx)}
                  />
                  <span className="memory-line" />
                </motion.article>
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
              {authUser
                ? 'Add a title, category, date, location, story, and photograph—saved privately in Supabase.'
                : 'Add a title, a date, a short memory, and a photograph—saved right in your browser.'}
            </p>
            <div className="empty-chapters-actions">
              <button type="button" className="button button-light" onClick={() => openEditor(true)}>
                <Plus size={14} /> Add your first chapter
              </button>
              <button type="button" className="text-action" onClick={previewDemoJournal}>
                <RotateCcw size={14} /> View example journal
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
              {momentsWithPhotos.map(({ moment, index, attachmentIndex, url }) => (
                <button
                  type="button"
                  key={`${moment.id || index}-${attachmentIndex}-${url}`}
                  onClick={() => openChapterLightbox(index, attachmentIndex)}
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
                {(() => {
                  const slideAtts = resolveChapterAttachments(getMomentAttachments(current), (ref) =>
                    resolveImageUrl(ref, activePhotoUrls)
                  );
                  const slidePrimary = slideAtts[0];
                  return (
                <motion.article
                  key={`${isDemo ? 'demo' : 'user'}-${safeSlide}-${current.id || ''}-${current.title}`}
                  className="slide-card"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  transition={{ duration: 0.3 }}
                >
                  {!slidePrimary || !slidePrimary.url || slidePrimary.kind === 'image' ? (
                    <div
                      className="media-clickable-wrap"
                      role="button"
                      tabIndex={0}
                      aria-label={`Enlarge ${current.title || `Chapter ${pad2(safeSlide + 1)}`}`}
                      onClick={() => openChapterLightbox(safeSlide, 0)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openChapterLightbox(safeSlide, 0);
                        }
                      }}
                    >
                      <PhotoSurface
                        src={slidePrimary?.url ?? ''}
                        alt={current.title || `Chapter ${pad2(safeSlide + 1)}`}
                        className="slide-image"
                      >
                        <span className="slide-overline">{formatMomentMeta(current)}</span>
                        <span className="slide-big-number">{pad2(safeSlide + 1)}</span>
                        <span className="slide-corner">{story.year}</span>
                      </PhotoSurface>
                    </div>
                  ) : slidePrimary.kind === 'video' ? (
                    <div className="slide-video-wrap">
                      <video src={slidePrimary.url} controls playsInline preload="metadata" className="slide-video" />
                      <button
                        type="button"
                        className="chapter-att-enlarge-bar"
                        onClick={() => openChapterLightbox(safeSlide, 0)}
                      >
                        <Maximize2 size={12} /> Enlarge video
                      </button>
                    </div>
                  ) : (
                    <div className="slide-doc-wrap">
                      <AttachmentFileCard
                        attachment={slidePrimary}
                        onPreview={() => openChapterLightbox(safeSlide, 0)}
                      />
                    </div>
                  )}
                  <div className="slide-content">
                    <div>
                      <span className="slide-kicker">
                        CHAPTER {pad2(safeSlide + 1)} <i>✳</i>
                      </span>
                      <h3>{current.title || 'Untitled chapter'}</h3>
                      {current.locationName && (
                        <div className="slide-location">
                          <MapPin size={11} /> {current.locationName}
                        </div>
                      )}
                      <p>{current.description || 'Open the story editor to add a note for this chapter.'}</p>
                    </div>
                    <div className="slide-controls">
                      <button
                        type="button"
                        aria-label="Enlarge chapter"
                        title="Enlarge chapter"
                        onClick={() => openChapterLightbox(safeSlide, 0)}
                      >
                        <Maximize2 size={14} />
                      </button>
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
                  );
                })()}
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
          <BrandLogo size={22} />
        </a>
        <span>MADE OF THE MOMENTS YOU KEEP.</span>
        <nav className="footer-legal-nav" aria-label="Legal policies">
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/terms');
              setLegalTab('terms');
            }}
          >
            Terms &amp; Conditions
          </button>
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/privacy');
              setLegalTab('privacy');
            }}
          >
            Privacy Policy
          </button>
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/refund');
              setLegalTab('refund');
            }}
          >
            Cancellation &amp; Refund
          </button>
        </nav>
        <button type="button" onClick={() => openEditor(false)}>
          <Pencil size={12} /> YOUR YEAR, YOUR WORDS
        </button>
      </footer>

      <AnimatePresence>
        {legalTab && (
          <LegalModal
            activeTab={legalTab}
            onChangeTab={(next) => {
              const targetPath =
                next === 'terms' ? '/terms' : next === 'privacy' ? '/privacy' : '/refund';
              window.history.replaceState({}, '', targetPath);
              setLegalTab(next);
            }}
            onClose={() => {
              if (/^\/(terms|privacy|refund|refund-policy|cancellation-refund)\/?$/i.test(window.location.pathname)) {
                window.history.replaceState({}, '', '/');
              }
              setLegalTab(null);
            }}
          />
        )}
      </AnimatePresence>

      {authUser &&
        !mfaPending &&
        profile?.pin_lock_enabled &&
        profile?.security_pin_hash &&
        pinUnlockedUserId !== authUser.id && (
          <PinLockOverlay
            userDisplayName={profile.display_name || profile.email}
            pinHash={profile.security_pin_hash}
            onUnlock={() => {
              try {
                window.sessionStorage.setItem(`m365_pin_unlocked:${authUser.id}`, 'true');
              } catch {
                /* ignore */
              }
              setPinUnlockedUserId(authUser.id);
            }}
            onSignOut={() => void handleSignOut()}
          />
        )}

      <AnimatePresence>
        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            onClose={() => setAuthModalMode(null)}
            onOpenLegal={(tab) => {
              setLegalTab(tab);
            }}
            onSuccess={(msg) => {
              setAuthModalMode(null);
              setMfaPending(false);
              showSaveNotice(msg);
              if (authUser) {
                void loadCloudDataForUser(authUser);
              }
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {groupsOpen && authUser && profile && activePlanLimit && (
          <GroupsModal
            userId={authUser.id}
            profile={profile}
            planLimit={activePlanLimit}
            primeYearlyPriceInr={planLimits?.prime.yearly_price_inr ?? 749}
            primeMaxCallMinutes={planLimits?.prime.max_call_minutes ?? DEFAULT_PLAN_LIMITS.prime.max_call_minutes}
            initialInviteToken={initialInviteToken}
            initialGroupId={pendingMeetingLink?.groupId}
            initialMeetingId={pendingMeetingLink?.meetingId}
            onConsumeMeetingLink={() => {
              setPendingMeetingLink(null);
              if (window.location.hash.includes('meeting=')) {
                const params = new URLSearchParams(window.location.hash.slice(1));
                params.delete('meeting');
                const nextHash = params.toString() ? `#${params.toString()}` : '';
                window.history.replaceState(
                  {},
                  '',
                  `${window.location.pathname}${window.location.search}${nextHash}`
                );
              }
            }}
            unreadGroupIds={unreadGroupIds}
            occasionsToday={occasionsToday}
            seenCelebrationKeys={seenCelebrationKeys}
            lastGroupActivity={lastGroupActivity}
            onRefreshOccasions={() => void refreshOccasions()}
            onOpenPlans={() => setPlansOpen(true)}
            onMarkGroupCelebrationsSeen={markGroupCelebrationsSeen}
            onActiveGroupChange={(groupId) => {
              activeViewedGroupIdRef.current = groupId;
              if (groupId) {
                userGroupIdsRef.current.add(groupId);
                markGroupCelebrationsSeen(groupId);
                setUnreadGroupIds((prev) => {
                  if (!prev[groupId]) return prev;
                  const copy = { ...prev };
                  delete copy[groupId];
                  return copy;
                });
              }
            }}
            onMomentsLoaded={(groupId, momentIds) => {
              userGroupIdsRef.current.add(groupId);
              for (const mid of momentIds) {
                momentToGroupRef.current.set(mid, groupId);
              }
            }}
            onClose={() => setGroupsOpen(false)}
            onConsumeInviteToken={onConsumeInviteToken}
            onStorageChanged={() => {
              void fetchProfileAndLimits(authUser.id)
                .then(({ profile: refreshed }) => setProfile(refreshed))
                .catch(() => {});
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {profileOpen && authUser && profile && activePlanLimit && (
          <ProfileModal
            profile={profile}
            planLimit={activePlanLimit}
            initialAvatarSignedUrl={avatarSignedUrl}
            initialSection={profileInitialSection}
            onSecurityPinUpdated={(updated) => {
              setProfile(updated);
              if (updated.pin_lock_enabled) {
                setPinUnlockedUserId(authUser.id);
              }
            }}
            onClose={() => setProfileOpen(false)}
            onSaved={(updated, updatedAvatarUrl) => {
              setProfile(updated);
              setAvatarSignedUrl(updatedAvatarUrl);
              setProfileOpen(false);
              showSaveNotice('Profile updated.');
              void fetchProfileAndLimits(authUser.id)
                .then(({ profile: refreshed }) => setProfile(refreshed))
                .catch(() => {});
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {demoTourOpen && (
          <DemoTourModal
            planLimits={planLimits ?? DEFAULT_PLAN_LIMITS}
            onComparePlans={() => setPlansOpen(true)}
            onOpenLiveDemo={() => {
              setDemoTourOpen(false);
              previewDemoJournal();
              window.location.hash = '#demo';
            }}
            onClose={() => setDemoTourOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {plansOpen && (
          <PlansModal
            profile={profile}
            planLimits={planLimits ?? DEFAULT_PLAN_LIMITS}
            onRequireAuth={() => setAuthModalMode('login')}
            onOpenLegal={(tab) => setLegalTab(tab)}
            onUpgraded={async (newPlan) => {
              if (authUser) {
                await fetchProfileAndLimits(authUser.id)
                  .then(({ profile: refreshed, planLimits: nextLimits }) => {
                    setProfile(refreshed);
                    setPlanLimits(nextLimits);
                  })
                  .catch(() => {});
              }
              showSaveNotice(`Upgraded to Moments365days ${newPlan.toUpperCase()}!`);
            }}
            onClose={() => setPlansOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editorOpen && (
          <Editor
            story={story}
            isDemo={isDemo}
            isCloud={Boolean(authUser)}
            hasSavedStory={hasSavedStory}
            photoUrls={activePhotoUrls}
            profile={profile}
            planLimits={planLimits}
            pendingLocalDraft={cloudBundles.length > 0 ? pendingLocalDraft : null}
            onImportLocal={async () => {
              if (!authUser || !pendingLocalDraft) return;
              setImportingLocal(true);
              try {
                const createdId = await importLocalStoryToCloud(authUser.id, pendingLocalDraft);
                setPendingLocalDraft(null);
                await loadCloudDataForUser(authUser, createdId);
                setEditorOpen(false);
                showSaveNotice('Imported your browser story and photos into Supabase!');
              } finally {
                setImportingLocal(false);
              }
            }}
            seedChapterIfEmpty={seedOnOpen}
            onClose={() => setEditorOpen(false)}
            onRestoreSaved={() => {
              restoreSavedJournal();
              setEditorOpen(false);
            }}
            onSaveLocal={async (next, removedLocalIds) => {
              const normalizedDraft: Story = {
                ...next,
                moments: normalizeMoments(next.moments),
              };
              const requiredIdSet = new Set<string>();
              for (const m of normalizedDraft.moments) {
                if (isLocalUploadedPhotoId(m.image)) requiredIdSet.add(m.image);
                for (const att of getMomentAttachments(m)) {
                  if (isLocalUploadedPhotoId(att.storagePath)) {
                    requiredIdSet.add(att.storagePath);
                  }
                }
              }
              const requiredUploadedIds = Array.from(requiredIdSet);

              const missingIds = await verifyLocalPhotosInDb(requiredUploadedIds);
              if (missingIds.length > 0) {
                throw new Error(
                  'One or more uploaded attachments could not be verified in IndexedDB. Please re-select the file and save again.'
                );
              }

              const persisted = saveStoryToStorage(normalizedDraft);
              for (const id of removedLocalIds) {
                if (!requiredUploadedIds.includes(id)) {
                  await removeLocalPhoto(id).catch(() => {});
                }
              }
              if (removedLocalIds.length > 0) {
                setLocalPhotoUrls((prev) => {
                  const copy = { ...prev };
                  for (const id of removedLocalIds) {
                    if (!requiredUploadedIds.includes(id)) {
                      if (copy[id]) URL.revokeObjectURL(copy[id]);
                      delete copy[id];
                    }
                  }
                  return copy;
                });
              }

              setIsDemo(false);
              setHasSavedStory(true);
              setStory(persisted);
              setSlide(0);
              setStorageWarning('');
              setEditorOpen(false);
              const photoCount = requiredUploadedIds.length;
              showSaveNotice(
                photoCount > 0
                  ? `Saved ${persisted.moments.length} chapters and ${photoCount} uploaded ${photoCount === 1 ? 'photo' : 'photos'} to this browser.`
                  : `Saved ${persisted.moments.length} ${persisted.moments.length === 1 ? 'chapter' : 'chapters'} to this browser.`
              );
            }}
            onSaveCloud={async (next, pendingUploads, removedCloudPhotoIds) => {
              if (!authUser) throw new Error('Please log in to save to Supabase.');
              const targetBundle = isDemo ? null : activeBundle;
              const { bundle } = await saveCloudYearbook({
                userId: authUser.id,
                draft: next,
                existingBundle: targetBundle,
                pendingUploads,
                removedPhotoIds: removedCloudPhotoIds,
              });

              await loadCloudDataForUser(authUser, bundle.yearbook.id);
              setEditorOpen(false);
              showSaveNotice(`Saved "${bundle.yearbook.title}" (${bundle.chapters.length} chapters) to Supabase.`);
            }}
            onStartBlank={async () => {
              if (authUser) {
                const blank = createBlankStory();
                setStory(blank);
                setEditorOpen(false);
                return;
              }
              const oldIds = Array.from(
                new Set(
                  story.moments.flatMap((m) => [
                    ...(isLocalUploadedPhotoId(m.image) ? [m.image] : []),
                    ...getMomentAttachments(m)
                      .map((a) => a.storagePath)
                      .filter(isLocalUploadedPhotoId),
                  ])
                )
              );
              startBlankLocalJournal();
              for (const id of oldIds) {
                await removeLocalPhoto(id).catch(() => {});
              }
              if (oldIds.length > 0) {
                setLocalPhotoUrls((prev) => {
                  const copy = { ...prev };
                  for (const id of oldIds) {
                    if (copy[id]) URL.revokeObjectURL(copy[id]);
                    delete copy[id];
                  }
                  return copy;
                });
              }
              setEditorOpen(false);
            }}
            onPreviewDemo={() => {
              previewDemoJournal();
              setEditorOpen(false);
            }}
            onLocalPhoto={async (file) => {
              const id = crypto.randomUUID();
              await saveLocalPhoto(id, file);
              const objectUrl = URL.createObjectURL(file);
              setLocalPhotoUrls((prev) => ({ ...prev, [id]: objectUrl }));
              return id;
            }}
            onDiscardUnsavedLocalPhotos={async (ids) => {
              for (const id of ids) {
                await removeLocalPhoto(id).catch(() => {});
              }
              if (ids.length > 0) {
                setLocalPhotoUrls((prev) => {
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

      {isFullscreen && lightboxItems.length > 0 && (
        <ChapterLightbox
          items={lightboxItems}
          activeChapterIndex={safeSlide}
          activeAttachmentIndex={lightboxAttachmentIdx}
          onChangeChapter={(idx) => {
            setSlide(idx);
            setLightboxAttachmentIdx(0);
          }}
          onChangeAttachment={setLightboxAttachmentIdx}
          onClose={() => setIsFullscreen(false)}
        />
      )}
    </main>
  );
}

function Editor({
  story,
  isDemo,
  isCloud,
  hasSavedStory,
  photoUrls,
  profile,
  planLimits,
  pendingLocalDraft,
  onImportLocal,
  seedChapterIfEmpty,
  onClose,
  onRestoreSaved,
  onSaveLocal,
  onSaveCloud,
  onStartBlank,
  onPreviewDemo,
  onLocalPhoto,
  onDiscardUnsavedLocalPhotos,
}: {
  story: Story;
  isDemo: boolean;
  isCloud: boolean;
  hasSavedStory: boolean;
  photoUrls: Record<string, string>;
  profile: ProfileRow | null;
  planLimits: Record<PlanTier, PlanLimitRow> | null;
  pendingLocalDraft: Story | null;
  onImportLocal: () => Promise<void>;
  seedChapterIfEmpty: boolean;
  onClose: () => void;
  onRestoreSaved: () => void;
  onSaveLocal: (story: Story, removedLocalIds: string[]) => Promise<void>;
  onSaveCloud: (
    story: Story,
    pendingUploads: Record<string, PendingCloudUpload>,
    removedCloudPhotoIds: string[]
  ) => Promise<void>;
  onStartBlank: () => Promise<void>;
  onPreviewDemo: () => void;
  onLocalPhoto: (file: File) => Promise<string>;
  onDiscardUnsavedLocalPhotos: (ids: string[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<Story>(() => {
    const copy = structuredClone(story);
    copy.moments = normalizeMoments(copy.moments);
    if (seedChapterIfEmpty && copy.moments.length === 0) {
      copy.moments = [createEmptyChapter(0, copy.scope)];
    }
    return copy;
  });
  const [openChapterIndex, setOpenChapterIndex] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string>('');
  const [saveError, setSaveError] = useState<string>('');
  const [uploadingCount, setUploadingCount] = useState<number>(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [confirmBlank, setConfirmBlank] = useState(false);

  // Local mode photo tracking
  const pendingLocalDeleteRef = useRef<Set<string>>(new Set());
  const newlyUploadedLocalRef = useRef<Set<string>>(new Set());

  // Cloud mode photo tracking
  const [pendingCloudUploads, setPendingCloudUploads] = useState<Record<string, PendingCloudUpload>>({});
  const pendingCloudUploadsRef = useRef<Record<string, PendingCloudUpload>>({});
  const removedCloudPhotoIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pendingCloudUploadsRef.current = pendingCloudUploads;
  }, [pendingCloudUploads]);

  useEffect(() => {
    return () => {
      Object.values(pendingCloudUploadsRef.current).forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const updateMoment = <K extends keyof Moment>(index: number, key: K, value: Moment[K]) =>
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
      const nextMoments = [...prev.moments, createEmptyChapter(prev.moments.length, prev.scope)];
      setOpenChapterIndex(nextMoments.length - 1);
      return { ...prev, moments: normalizeMoments(nextMoments) };
    });
  };

  const moveChapter = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.moments.length) return;
    setDraft((prev) => {
      const next = [...prev.moments];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, moments: normalizeMoments(next) };
    });
    setOpenChapterIndex(target);
  };

  const syncChapterAttachments = (chapterIdx: number, nextList: ChapterAttachment[]) => {
    const normalized = nextList.map((att, idx) => ({ ...att, sortOrder: idx }));
    const firstVisual =
      normalized.find((att) => getAttachmentKind(att.mimeType, att.name || att.storagePath) === 'image') ??
      normalized[0];
    setDraft((prev) => ({
      ...prev,
      moments: prev.moments.map((m, idx) =>
        idx === chapterIdx
          ? {
              ...m,
              attachments: normalized,
              image: firstVisual?.storagePath ?? '',
              photoId: firstVisual?.id,
              photoMimeType: firstVisual?.mimeType,
              photoSizeBytes: firstVisual?.sizeBytes,
            }
          : m
      ),
    }));
  };

  const removeChapterAttachment = (chapterIdx: number, attIdx: number) => {
    const chapter = draft.moments[chapterIdx];
    if (!chapter) return;
    const currentList = getMomentAttachments(chapter);
    const target = currentList[attIdx];
    if (!target) return;

    if (isCloud) {
      if (target.id && !target.storagePath.startsWith('pending:')) {
        removedCloudPhotoIdsRef.current.add(target.id);
      }
      if (target.storagePath.startsWith('pending:')) {
        const oldPending = pendingCloudUploads[target.storagePath];
        if (oldPending) URL.revokeObjectURL(oldPending.previewUrl);
        setPendingCloudUploads((prev) => {
          const copy = { ...prev };
          delete copy[target.storagePath];
          return copy;
        });
      }
    } else if (isLocalUploadedPhotoId(target.storagePath)) {
      if (newlyUploadedLocalRef.current.has(target.storagePath)) {
        newlyUploadedLocalRef.current.delete(target.storagePath);
        void onDiscardUnsavedLocalPhotos([target.storagePath]);
      } else {
        pendingLocalDeleteRef.current.add(target.storagePath);
      }
    }

    syncChapterAttachments(
      chapterIdx,
      currentList.filter((_, idx) => idx !== attIdx)
    );
  };

  const deleteChapter = (index: number) => {
    const target = draft.moments[index];
    if (target) {
      const targetAtts = getMomentAttachments(target);
      for (const att of targetAtts) {
        if (isCloud) {
          if (att.id && !att.storagePath.startsWith('pending:')) {
            removedCloudPhotoIdsRef.current.add(att.id);
          }
          if (att.storagePath.startsWith('pending:')) {
            const entry = pendingCloudUploads[att.storagePath];
            if (entry) URL.revokeObjectURL(entry.previewUrl);
            setPendingCloudUploads((prev) => {
              const copy = { ...prev };
              delete copy[att.storagePath];
              return copy;
            });
          }
        } else if (att.storagePath && isLocalUploadedPhotoId(att.storagePath)) {
          if (newlyUploadedLocalRef.current.has(att.storagePath)) {
            newlyUploadedLocalRef.current.delete(att.storagePath);
            void onDiscardUnsavedLocalPhotos([att.storagePath]);
          } else {
            pendingLocalDeleteRef.current.add(att.storagePath);
          }
        }
      }
    }
    setDraft((prev) => ({
      ...prev,
      moments: normalizeMoments(prev.moments.filter((_, i) => i !== index)),
    }));
  };

  const handleClose = async () => {
    if (!isCloud) {
      const unsavedIds = Array.from(newlyUploadedLocalRef.current);
      if (unsavedIds.length > 0) {
        await onDiscardUnsavedLocalPhotos(unsavedIds);
      }
    }
    onClose();
  };

  const handleSave = async () => {
    if (uploadingCount > 0) return;
    setSaveError('');
    setIsSaving(true);
    try {
      if (isCloud) {
        await onSaveCloud(draft, pendingCloudUploads, Array.from(removedCloudPhotoIdsRef.current));
      } else {
        await onSaveLocal(draft, Array.from(pendingLocalDeleteRef.current));
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save your story.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartBlankClick = async () => {
    if (hasSavedStory && !confirmBlank) {
      setConfirmBlank(true);
      return;
    }
    setSaveError('');
    try {
      await onStartBlank();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not reset to blank journal.');
    }
  };

  const activeLimit = profile && planLimits ? planLimits[profile.plan] : null;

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
              <Pencil size={13} /> YOUR YEARBOOK {isCloud ? '· SUPABASE CLOUD' : isDemo ? '· DEMO PREVIEW' : ''}
            </div>
            <h2>
              Make it <em>yours.</em>
            </h2>
            <p>
              {isCloud
                ? 'Synced privately to your Supabase account and storage bucket.'
                : 'Your story and photographs stay right here in this browser.'}
            </p>
          </div>
          <button type="button" className="icon-button" onClick={() => void handleClose()} aria-label="Close editor">
            <X size={18} />
          </button>
        </div>

        {isCloud && profile && activeLimit && (
          <div className="editor-quota-strip">
            <span>
              Plan: <strong>{profile.plan.toUpperCase()}</strong>
            </span>
            <span>
              Storage: {formatBytes(profile.storage_used_bytes)} / {formatBytes(activeLimit.storage_limit_bytes)}
            </span>
          </div>
        )}

        {isCloud && pendingLocalDraft && (
          <div className="editor-import-strip">
            <span>
              Browser draft found (<strong>{pendingLocalDraft.name}</strong> · {pendingLocalDraft.moments.length}{' '}
              chapters).
            </span>
            <button
              type="button"
              disabled={isImporting || isSaving}
              onClick={async () => {
                setSaveError('');
                setIsImporting(true);
                try {
                  await onImportLocal();
                } catch (err) {
                  setSaveError(formatCloudError(err, 'upload'));
                } finally {
                  setIsImporting(false);
                }
              }}
            >
              <Upload size={12} /> {isImporting ? 'Importing...' : 'Import saved browser story'}
            </button>
          </div>
        )}

        {isDemo && (
          <div className="editor-demo-strip">
            {hasSavedStory ? (
              <>
                <span>You have a saved personal journal. Saving here will replace or create a new story.</span>
                <button type="button" onClick={onRestoreSaved}>
                  Back to my story
                </button>
              </>
            ) : (
              <>
                <span>Currently editing the demo journal. Save to keep as yours, or start blank.</span>
                <button type="button" onClick={() => void handleStartBlankClick()}>
                  Start blank
                </button>
              </>
            )}
          </div>
        )}

        <div className="editor-fields">
          <label>
            {isCloud ? 'Yearbook title / Your name' : 'Your name'}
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
          {isCloud && (
            <label className="field-wide">
              Yearbook scope
              <select
                value={draft.scope}
                onChange={(e) => setDraft({ ...draft, scope: e.target.value as MomentScope })}
              >
                {MOMENT_SCOPES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field-wide">
            Your opening line
            <textarea
              rows={2}
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
            />
          </label>

          {isCloud && (
            <div className="field-wide">
              <ShareControls
                title={draft.name}
                isPublic={Boolean(draft.isPublic)}
                shareSlug={draft.shareSlug || generateShareSlug(`${draft.name}-${draft.year}`)}
                onTogglePublic={(next) =>
                  setDraft((prev) => ({
                    ...prev,
                    isPublic: next,
                    shareSlug: prev.shareSlug || generateShareSlug(`${prev.name}-${prev.year}`),
                  }))
                }
              />
            </div>
          )}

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

          {(uploadError || saveError) && (
            <p className="editor-error field-wide" role="alert">
              {saveError || uploadError}
            </p>
          )}

          {draft.moments.map((item, i) => {
            const chapterNum = pad2(i + 1);
            const chapterAttachments = getMomentAttachments(item);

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
                    <select
                      value={item.category}
                      onChange={(e) => {
                        const cat = e.target.value as EventCategory;
                        setDraft((prev) => ({
                          ...prev,
                          moments: prev.moments.map((m, idx) =>
                            idx === i ? { ...m, category: cat, type: categoryLabel(cat) } : m
                          ),
                        }));
                      }}
                    >
                      {EVENT_CATEGORIES.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Chapter date
                    <input
                      type="date"
                      value={item.date ?? `2026-${pad2((i % 12) + 1)}-01`}
                      onChange={(e) => updateMoment(i, 'date', e.target.value)}
                    />
                  </label>
                  <label>
                    Scope
                    <select
                      value={item.scope}
                      onChange={(e) => updateMoment(i, 'scope', e.target.value as MomentScope)}
                    >
                      {MOMENT_SCOPES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-wide">
                    Location (optional)
                    <input
                      value={item.locationName ?? ''}
                      onChange={(e) => updateMoment(i, 'locationName', e.target.value)}
                      placeholder="e.g. Goa, Tokyo, Home"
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

                  {isCloud && (
                    <div className="field-wide">
                      <ShareControls
                        title={item.title || `Chapter ${chapterNum}`}
                        isPublic={Boolean(item.isPublic)}
                        shareSlug={item.shareSlug || generateShareSlug(item.title || `chapter-${chapterNum}`)}
                        onTogglePublic={(next) =>
                          setDraft((prev) => ({
                            ...prev,
                            moments: prev.moments.map((m, idx) =>
                              idx === i
                                ? {
                                    ...m,
                                    isPublic: next,
                                    shareSlug:
                                      m.shareSlug || generateShareSlug(m.title || `chapter-${chapterNum}`),
                                  }
                                : m
                            ),
                          }))
                        }
                      />
                    </div>
                  )}

                  <div className="photo-editor field-wide">
                    {chapterAttachments.length > 0 && (
                      <div className="editor-attachments-grid">
                        {chapterAttachments.map((att, attIdx) => {
                          const attUrl = att.storagePath.startsWith('pending:')
                            ? pendingCloudUploads[att.storagePath]?.previewUrl ?? ''
                            : resolveImageUrl(att.storagePath, photoUrls);
                          const kind = getAttachmentKind(att.mimeType, att.name || att.storagePath);
                          const displayName = getAttachmentDisplayName(att);
                          const badge = attachmentBadgeLabel(kind);

                          return (
                            <div className="editor-att-card" key={`${att.storagePath}-${attIdx}`}>
                              {kind === 'image' && attUrl ? (
                                <EditorThumb src={attUrl} alt={displayName} />
                              ) : kind === 'video' && attUrl ? (
                                <video src={attUrl} controls playsInline preload="metadata" className="editor-att-video" />
                              ) : (
                                <div className="editor-att-doc">
                                  <span className={`doc-badge doc-badge-${kind}`}>{badge}</span>
                                  <strong title={displayName}>{displayName}</strong>
                                  {att.sizeBytes ? <span>{formatBytes(att.sizeBytes)}</span> : null}
                                </div>
                              )}
                              <button
                                type="button"
                                className="remove-photo editor-att-remove"
                                onClick={() => removeChapterAttachment(i, attIdx)}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <label className="upload-button">
                      <Upload size={14} />
                      {chapterAttachments.length > 0
                        ? `Add more files (${chapterAttachments.length} attached)`
                        : 'Add photos, videos, PDF, Word, Excel, PPT'}
                      <input
                        type="file"
                        multiple
                        accept={CHAPTER_ATTACHMENT_ACCEPT}
                        onChange={async (e) => {
                          const input = e.currentTarget;
                          const files = Array.from(input.files ?? []);
                          if (files.length === 0) return;

                          const activeEditorLimit =
                            isCloud && profile && planLimits ? planLimits[profile.plan] : null;
                          const maxFileBytes =
                            activeEditorLimit?.max_file_size_bytes ?? MAX_CHAPTER_ATTACHMENT_BYTES;
                          const canUploadVideos = activeEditorLimit ? activeEditorLimit.can_upload_videos : true;
                          const validFiles: File[] = [];
                          for (const file of files) {
                            if (!isSupportedChapterAttachment(file)) {
                              setUploadError(
                                `${file.name}: supported formats are images, MP4, PDF, Word (.doc/.docx), Excel (.xls/.xlsx), and PPT (.ppt/.pptx).`
                              );
                              continue;
                            }
                            if (getAttachmentKind(file.type, file.name) === 'video' && !canUploadVideos) {
                              setUploadError(
                                `"${file.name}": Video uploads require a Pro or Prime plan.`
                              );
                              continue;
                            }
                            if (file.size > maxFileBytes) {
                              setUploadError(
                                `"${file.name}" exceeds your ${(profile?.plan ?? 'free').toUpperCase()} plan limit of ${formatBytes(maxFileBytes)} per file.`
                              );
                              continue;
                            }
                            validFiles.push(file);
                          }

                          if (validFiles.length === 0) {
                            input.value = '';
                            return;
                          }

                          setUploadError('');
                          setSaveError('');
                          setUploadingCount((c) => c + 1);
                          try {
                            const existing = getMomentAttachments(item);
                            const appended: ChapterAttachment[] = [];

                            for (const file of validFiles) {
                              const mimeType = inferMimeType(file);
                              if (isCloud) {
                                const buffer = await file.arrayBuffer();
                                const blob = new Blob([buffer], { type: mimeType });
                                const key = `pending:${crypto.randomUUID()}`;
                                const preview = URL.createObjectURL(blob);
                                setPendingCloudUploads((prev) => ({
                                  ...prev,
                                  [key]: {
                                    blob,
                                    name: file.name,
                                    mimeType,
                                    sizeBytes: file.size,
                                    previewUrl: preview,
                                  },
                                }));
                                appended.push({
                                  storagePath: key,
                                  mimeType,
                                  sizeBytes: file.size,
                                  name: file.name,
                                  sortOrder: existing.length + appended.length,
                                });
                              } else {
                                const id = await onLocalPhoto(file);
                                newlyUploadedLocalRef.current.add(id);
                                appended.push({
                                  id,
                                  storagePath: id,
                                  mimeType,
                                  sizeBytes: file.size,
                                  name: file.name,
                                  sortOrder: existing.length + appended.length,
                                });
                              }
                            }

                            syncChapterAttachments(i, [...existing, ...appended]);
                          } catch (err) {
                            setUploadError(
                              err instanceof Error ? err.message : 'Could not prepare selected files.'
                            );
                          } finally {
                            setUploadingCount((c) => Math.max(0, c - 1));
                            input.value = '';
                          }
                        }}
                      />
                    </label>
                    <div className="chapter-reorder-group">
                      <button
                        type="button"
                        className="remove-photo"
                        disabled={i === 0}
                        onClick={() => moveChapter(i, -1)}
                        title="Move chapter up"
                      >
                        <ArrowUp size={13} /> Up
                      </button>
                      <button
                        type="button"
                        className="remove-photo"
                        disabled={i === draft.moments.length - 1}
                        onClick={() => moveChapter(i, 1)}
                        title="Move chapter down"
                      >
                        <ArrowDown size={13} /> Down
                      </button>
                    </div>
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
            {!isCloud &&
              (confirmBlank ? (
                <>
                  <button
                    type="button"
                    className="reset-button reset-danger"
                    onClick={() => void handleStartBlankClick()}
                  >
                    Confirm clear &amp; start blank
                  </button>
                  <button type="button" className="reset-button" onClick={() => setConfirmBlank(false)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className="reset-button" onClick={() => void handleStartBlankClick()}>
                  Start blank journal
                </button>
              ))}
            {!isDemo && (
              <button type="button" className="reset-button" onClick={onPreviewDemo}>
                View demo
              </button>
            )}
          </div>
          <button
            type="button"
            className="button button-light"
            disabled={isSaving || uploadingCount > 0}
            onClick={() => void handleSave()}
          >
            <Check size={15} />{' '}
            {uploadingCount > 0 ? 'Preparing photo...' : isSaving ? 'Saving & verifying...' : 'Save your story'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default App;
