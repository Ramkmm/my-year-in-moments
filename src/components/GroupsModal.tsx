import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  Cake,
  Camera,
  Check,
  Copy,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flag,
  Globe,
  Lock,
  Mail,
  MapPin,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  PhoneOff,
  Plus,
  RefreshCw,
  Repeat2,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import {
  acceptGroupInvite,
  addGroupMomentAttachments,
  blockGroupMember,
  buildGroupMeetingShareUrl,
  canUserAccessMeeting,
  createGroupBusinessProduct,
  createGroupInvite,
  createGroupMeeting,
  createGroupMoment,
  createGroupMomentReply,
  createPrivateGroup,
  deleteGroupBusinessProduct,
  deleteGroupMoment,
  deleteGroupMomentAttachment,
  deleteGroupMomentReply,
  endGroupMeeting,
  fetchActiveGroupMeetings,
  fetchBlockedGroupUsers,
  fetchGroupBusinessProducts,
  fetchGroupContentReports,
  fetchGroupDetails,
  fetchGroupMeetingById,
  fetchGroupMembers,
  fetchUserGroups,
  formatCloudError,
  getLocalTodayIsoDate,
  inspectSuspiciousLinks,
  isGroupMeetingLive,
  regenerateGroupCommonInviteCode,
  removeGroupAvatar,
  removeGroupBanner,
  reorderGroupBusinessProducts,
  repostGroupMoment,
  reportGroupContent,
  signStoragePaths,
  unblockGroupUser,
  updateGroupBusinessProduct,
  updateGroupMoment,
  updateGroupReportStatus,
  uploadGroupAvatar,
  uploadGroupBanner,
} from '../lib/cloudStore';
import { GroupCallModal } from './GroupCallModal';
import {
  MEME_TEMPLATES,
  GROUP_EMOJIS,
  STICKER_BADGES,
  encodeMemeReply,
  encodeStickerReply,
  generateAiSuggestions,
  getMemeTemplateById,
  parseMemeReply,
  parseStickerReply,
  renderMemeCardToPngFile,
  renderStickerCardToPngFile,
  type AiSuggestionDraft,
  type StickerBadge,
} from '../lib/groupPrimeHelpers';
import {
  DEFAULT_MOMENT_TEXT_STYLE,
  GROUP_CATEGORIES,
  MAX_BUSINESS_GROUP_PRODUCTS,
  MAX_GROUP_ATTACHMENT_BYTES,
  REPORT_REASON_PRESETS,
  TEXT_STYLE_COLOR_SWATCHES,
  attachmentBadgeLabel,
  categoryLabel,
  formatBytes,
  getAttachmentKind,
  isSupportedGroupAttachment,
  pad2,
  type AttachmentKind,
  type EventCategory,
  type GroupBlockedUserRow,
  type GroupBusinessProductRow,
  type GroupContentReportRow,
  type GroupInviteRow,
  type GroupMeetingMode,
  type GroupMeetingRow,
  type GroupMemberProfile,
  type GroupMomentPhotoRow,
  type GroupMomentRow,
  type GroupMomentWithPhotos,
  type GroupOccasionToday,
  type GroupRealtimeEvent,
  type GroupType,
  type GroupWithRole,
  type MomentTextStyle,
  type PlanLimitRow,
  type ProductContactMode,
  type ProfileRow,
} from '../types/journal';

const PRODUCT_COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+61', label: 'Australia (+61)' },
];

function splitPhoneForWhatsapp(raw: string | null | undefined): { code: string; number: string } {
  const cleaned = (raw ?? '').trim().replace(/[\s()-]/g, '');
  if (!cleaned) return { code: '+91', number: '' };
  for (const item of PRODUCT_COUNTRY_CODES) {
    if (cleaned.startsWith(item.code)) {
      return { code: item.code, number: cleaned.slice(item.code.length).replace(/\D/g, '') };
    }
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.startsWith('91') && digits.length > 10) {
    return { code: '+91', number: digits.slice(2) };
  }
  return { code: '+91', number: digits };
}

type QueuedAttachment = {
  id: string;
  file: File;
  previewUrl: string;
  kind: AttachmentKind;
};

function readGroupBannerPositionPct(groupId: string): number {
  if (!groupId) return 25;
  try {
    const saved = window.localStorage.getItem(`my_year_group_banner_pos:${groupId}`);
    if (!saved) return 25;
    const match = /(\d+(?:\.\d+)?)%/.exec(saved);
    if (match) {
      return Math.max(0, Math.min(100, Math.round(Number(match[1]))));
    }
  } catch {
    // Ignore storage errors.
  }
  return 25;
}

function saveGroupBannerPositionPct(groupId: string, pct: number): void {
  if (!groupId) return;
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  try {
    window.localStorage.setItem(`my_year_group_banner_pos:${groupId}`, `center ${clamped}%`);
  } catch {
    // Ignore storage errors.
  }
}

function insertTextAtCursor(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  currentValue: string,
  textToInsert: string,
  applyValue: (next: string) => void
): void {
  if (!el) {
    applyValue(`${currentValue}${textToInsert}`);
    return;
  }
  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? start;
  const next = `${currentValue.slice(0, start)}${textToInsert}${currentValue.slice(end)}`;
  applyValue(next);
  const nextCaret = start + textToInsert.length;
  window.requestAnimationFrame(() => {
    el.focus();
    try {
      el.setSelectionRange(nextCaret, nextCaret);
    } catch {
      // Some input types do not support selection range.
    }
  });
}

function formatReplyTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getMomentTextInlineStyle(
  style: MomentTextStyle | null | undefined,
  variant: 'title' | 'story' | 'reply'
): CSSProperties {
  const s = style ?? DEFAULT_MOMENT_TEXT_STYLE;
  const fontFamily =
    s.font === 'serif'
      ? 'Georgia, Cambria, "Times New Roman", serif'
      : s.font === 'mono'
        ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
        : 'Manrope, system-ui, -apple-system, sans-serif';

  const fontSize =
    variant === 'title'
      ? s.size === 'small'
        ? '15px'
        : s.size === 'large'
          ? '20px'
          : '17px'
      : variant === 'reply'
        ? s.size === 'small'
          ? '12px'
          : s.size === 'large'
            ? '15.5px'
            : '13.5px'
        : s.size === 'small'
          ? '12.5px'
          : s.size === 'large'
            ? '16.5px'
            : '14px';

  const fontWeight =
    variant === 'title' ? (s.weight === 'bold' ? 800 : 700) : s.weight === 'bold' ? 700 : 400;

  return {
    fontFamily,
    fontSize,
    fontWeight,
    color: s.color || DEFAULT_MOMENT_TEXT_STYLE.color,
  };
}

function renderMessageTextWithLinks(
  text: string,
  isFlagged: boolean,
  openMeetingByLink?: (gid: string, mid: string) => void
) {
  const tokenRe = /(https?:\/\/[^\s<>"']+|\/#group=[^\s&]+&meeting=[^\s]+)/g;
  const parts = text.split(tokenRe);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (!isFlagged) {
      const hashIdx = part.indexOf('#group=');
      if (hashIdx !== -1 && openMeetingByLink) {
        const qs = new URLSearchParams(part.slice(hashIdx + 1));
        const gid = qs.get('group') ?? '';
        const mid = qs.get('meeting') ?? '';
        if (gid && mid) {
          return (
            <button
              key={idx}
              type="button"
              className="inline-call-link-btn"
              onClick={(e) => {
                e.stopPropagation();
                void openMeetingByLink(gid, mid);
              }}
            >
              Join Live Call
            </button>
          );
        }
      }

      if (part.toLowerCase().startsWith('https://')) {
        const cleanUrl = part.replace(/[.,!?;:)\]]+$/, '');
        const trailing = part.slice(cleanUrl.length);
        try {
          const parsed = new URL(cleanUrl);
          if (parsed.protocol === 'https:') {
            return (
              <span key={idx}>
                <a
                  href={cleanUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group-safe-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  {cleanUrl}
                </a>
                {trailing}
              </span>
            );
          }
        } catch {
          // Invalid URL; fall through to plain text.
        }
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

function TextStyleToolbar({
  value,
  onChange,
  compact = false,
}: {
  value: MomentTextStyle;
  onChange: (next: MomentTextStyle) => void;
  compact?: boolean;
}) {
  return (
    <div
      className={`text-style-toolbar ${compact ? 'is-compact' : ''}`}
      role="group"
      aria-label="Text formatting"
    >
      <div className="text-style-seg" title="Text weight">
        {(['normal', 'bold'] as const).map((w) => (
          <button
            key={w}
            type="button"
            className={`text-style-btn ${value.weight === w ? 'active' : ''}`}
            aria-pressed={value.weight === w}
            onClick={() => onChange({ ...value, weight: w })}
          >
            {w === 'bold' ? <strong>B · Bold</strong> : 'Normal'}
          </button>
        ))}
      </div>

      <div className="text-style-seg" title="Text size">
        {(['small', 'normal', 'large'] as const).map((sz) => (
          <button
            key={sz}
            type="button"
            className={`text-style-btn ${value.size === sz ? 'active' : ''}`}
            aria-pressed={value.size === sz}
            onClick={() => onChange({ ...value, size: sz })}
          >
            {sz === 'small' ? 'Small' : sz === 'large' ? 'Large' : 'Med'}
          </button>
        ))}
      </div>

      <div className="text-style-seg" title="Font family">
        {(
          [
            { id: 'sans', label: 'Sans' },
            { id: 'serif', label: 'Serif' },
            { id: 'mono', label: 'Mono' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            className={`text-style-btn ${value.font === f.id ? 'active' : ''}`}
            aria-pressed={value.font === f.id}
            onClick={() => onChange({ ...value, font: f.id })}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="text-style-swatches" role="radiogroup" aria-label="Text color">
        {TEXT_STYLE_COLOR_SWATCHES.map((sw) => {
          const selected = value.color.toLowerCase() === sw.color.toLowerCase();
          return (
            <button
              key={sw.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${sw.label} text color`}
              title={sw.label}
              className={`text-color-swatch ${selected ? 'active' : ''}`}
              style={{ backgroundColor: sw.color }}
              onClick={() => onChange({ ...value, color: sw.color })}
            />
          );
        })}
      </div>
    </div>
  );
}

export function GroupsModal({
  userId,
  profile,
  planLimit,
  primeYearlyPriceInr = 749,
  primeMaxCallMinutes = 60,
  initialInviteToken,
  initialGroupId,
  initialMeetingId,
  unreadGroupIds,
  occasionsToday,
  seenCelebrationKeys,
  lastGroupActivity,
  onActiveGroupChange,
  onMomentsLoaded,
  onRefreshOccasions,
  onOpenPlans,
  onMarkGroupCelebrationsSeen,
  onClose,
  onConsumeInviteToken,
  onConsumeMeetingLink,
  onStorageChanged,
}: {
  userId: string;
  profile: ProfileRow;
  planLimit: PlanLimitRow;
  primeYearlyPriceInr?: number;
  primeMaxCallMinutes?: number;
  initialInviteToken: string;
  initialGroupId?: string;
  initialMeetingId?: string;
  unreadGroupIds: Record<string, boolean>;
  occasionsToday: GroupOccasionToday[];
  seenCelebrationKeys: Record<string, boolean>;
  lastGroupActivity: GroupRealtimeEvent | null;
  onActiveGroupChange: (groupId: string) => void;
  onMomentsLoaded: (groupId: string, momentIds: string[]) => void;
  onRefreshOccasions?: () => void;
  onOpenPlans?: () => void;
  onMarkGroupCelebrationsSeen: (groupId: string) => void;
  onClose: () => void;
  onConsumeInviteToken: () => void;
  onConsumeMeetingLink?: () => void;
  onStorageChanged?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'my_groups' | 'create_join'>(
    initialInviteToken ? 'create_join' : 'my_groups'
  );
  const [groups, setGroups] = useState<GroupWithRole[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [avatarSignedUrls, setAvatarSignedUrls] = useState<Record<string, string>>({});
  const [groupMoments, setGroupMoments] = useState<GroupMomentWithPhotos[]>([]);
  const [invites, setInvites] = useState<GroupInviteRow[]>([]);
  const [momentPhotoUrls, setMomentPhotoUrls] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<GroupMemberProfile[]>([]);
  const [memberAvatarUrls, setMemberAvatarUrls] = useState<Record<string, string>>({});
  const [blockedUsers, setBlockedUsers] = useState<GroupBlockedUserRow[]>([]);
  const [openReports, setOpenReports] = useState<GroupContentReportRow[]>([]);
  const [reportedTargetKeys, setReportedTargetKeys] = useState<Record<string, boolean>>({});
  const [reportPickerKey, setReportPickerKey] = useState<string>('');
  const [submittingReportKey, setSubmittingReportKey] = useState<string>('');
  const [moderatingReportId, setModeratingReportId] = useState<string>('');
  const [knownUserLabels, setKnownUserLabels] = useState<Record<string, string>>({});
  const [confirmBlockUserId, setConfirmBlockUserId] = useState<string>('');
  const [blockingUserId, setBlockingUserId] = useState<string>('');
  const [unblockingUserId, setUnblockingUserId] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create group state
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupCategory, setGroupCategory] = useState<EventCategory>('personal');
  const [groupType, setGroupType] = useState<GroupType>('social');
  const [creating, setCreating] = useState(false);

  // Business Storefront catalog state
  const [businessProducts, setBusinessProducts] = useState<GroupBusinessProductRow[]>([]);
  const [productPhotoUrls, setProductPhotoUrls] = useState<Record<string, string>>({});
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState('');
  const [prodTitle, setProdTitle] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodContactMode, setProdContactMode] = useState<ProductContactMode>('external');
  const [prodUrl, setProdUrl] = useState('');
  const [prodWaCountry, setProdWaCountry] = useState('+91');
  const [prodWaNumber, setProdWaNumber] = useState('');
  const [prodSellerContact, setProdSellerContact] = useState('');
  const [prodPhotoFile, setProdPhotoFile] = useState<File | null>(null);
  const [prodPhotoPreview, setProdPhotoPreview] = useState('');
  const [prodExistingPhotoPath, setProdExistingPhotoPath] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProductId, setDeletingProductId] = useState('');
  const [reorderingProducts, setReorderingProducts] = useState(false);

  // Group profile photo & banner upload state
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [bannerPosPct, setBannerPosPct] = useState<number>(25);
  const [bannerDragging, setBannerDragging] = useState(false);
  const [bannerLightboxOpen, setBannerLightboxOpen] = useState(false);
  const bannerDragRef = useRef<{
    active: boolean;
    startY: number;
    startPct: number;
    moved: boolean;
    height: number;
  }>({ active: false, startY: 0, startPct: 25, moved: false, height: 150 });

  // Live meetings state (Prime hosts; group-wide or selected members)
  const [activeMeetings, setActiveMeetings] = useState<GroupMeetingRow[]>([]);
  const [meetingAudience, setMeetingAudience] = useState<'group' | 'selected'>('group');
  const [selectedMeetingMemberIds, setSelectedMeetingMemberIds] = useState<string[]>([]);
  const [startingMeetingMode, setStartingMeetingMode] = useState<GroupMeetingMode | ''>('');
  const [endingMeetingId, setEndingMeetingId] = useState<string>('');
  const [postingCallMomentId, setPostingCallMomentId] = useState<string>('');
  const [joinedMeeting, setJoinedMeeting] = useState<GroupMeetingRow | null>(null);
  const consumedMeetingKeyRef = useRef<string>('');

  // Composer interactive tools (Meme, Emoji, Sticker, AI)
  const [composerToolTab, setComposerToolTab] = useState<'' | 'meme' | 'emoji' | 'sticker' | 'ai'>('');
  const [memeTemplateId, setMemeTemplateId] = useState(MEME_TEMPLATES[0].id);
  const [memeTopText, setMemeTopText] = useState(MEME_TEMPLATES[0].defaultTop);
  const [memeBottomText, setMemeBottomText] = useState(MEME_TEMPLATES[0].defaultBottom);
  const [generatingMemePng, setGeneratingMemePng] = useState(false);
  const [generatingStickerId, setGeneratingStickerId] = useState('');

  const [aiKeywords, setAiKeywords] = useState('');
  const [composerAiDrafts, setComposerAiDrafts] = useState<AiSuggestionDraft[]>([]);

  // Reply interactive tools (Emoji, Sticker, Meme, AI)
  const [replyToolState, setReplyToolState] = useState<{
    momentId: string;
    tab: 'emoji' | 'sticker' | 'meme' | 'ai';
  } | null>(null);
  const [replyMemeTemplateId, setReplyMemeTemplateId] = useState(MEME_TEMPLATES[0].id);
  const [replyMemeTop, setReplyMemeTop] = useState(MEME_TEMPLATES[0].defaultTop);
  const [replyMemeBottom, setReplyMemeBottom] = useState(MEME_TEMPLATES[0].defaultBottom);
  const [replyAiDrafts, setReplyAiDrafts] = useState<AiSuggestionDraft[]>([]);

  // Group Moment composer state (multi-attachment)
  const [momentTitle, setMomentTitle] = useState('');
  const [momentStory, setMomentStory] = useState('');
  const [momentCategory, setMomentCategory] = useState<EventCategory>('personal');
  const [momentDate, setMomentDate] = useState('');
  const [momentLocation, setMomentLocation] = useState('');
  const [momentTextStyle, setMomentTextStyle] = useState<MomentTextStyle>({
    ...DEFAULT_MOMENT_TEXT_STYLE,
  });
  const [momentAttachments, setMomentAttachments] = useState<QueuedAttachment[]>([]);
  const attachmentsRef = useRef<QueuedAttachment[]>([]);
  const composerTitleRef = useRef<HTMLInputElement | null>(null);
  const composerStoryRef = useRef<HTMLTextAreaElement | null>(null);
  const replyInputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [postingMoment, setPostingMoment] = useState(false);

  // Replies & Moment Edit/Repost state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyTextStyles, setReplyTextStyles] = useState<Record<string, MomentTextStyle>>({});
  const [postingReplyId, setPostingReplyId] = useState<string>('');
  const [editingMomentId, setEditingMomentId] = useState<string>('');
  const [editMomentTitle, setEditMomentTitle] = useState<string>('');
  const [editMomentCategory, setEditMomentCategory] = useState<EventCategory>('personal');
  const [editMomentDate, setEditMomentDate] = useState<string>('');
  const [editMomentLocation, setEditMomentLocation] = useState<string>('');
  const [editMomentStory, setEditMomentStory] = useState<string>('');
  const [editMomentTextStyle, setEditMomentTextStyle] = useState<MomentTextStyle>({
    ...DEFAULT_MOMENT_TEXT_STYLE,
  });
  const [editAttachments, setEditAttachments] = useState<QueuedAttachment[]>([]);
  const editAttachmentsRef = useRef<QueuedAttachment[]>([]);
  const [removingEditPhotoId, setRemovingEditPhotoId] = useState<string>('');
  const [savingMomentEdit, setSavingMomentEdit] = useState<boolean>(false);
  const [repostingMomentId, setRepostingMomentId] = useState<string>('');
  const [regeneratingCommonCode, setRegeneratingCommonCode] = useState<boolean>(false);

  // Lightbox state
  const [lightboxState, setLightboxState] = useState<{ momentId: string; attachmentIndex: number } | null>(null);

  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  // Accept invite state
  const [joinToken, setJoinToken] = useState(initialInviteToken);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (initialInviteToken) {
      setJoinToken(initialInviteToken);
      setActiveTab('create_join');
    }
  }, [initialInviteToken]);

  useEffect(() => {
    attachmentsRef.current = momentAttachments;
  }, [momentAttachments]);

  useEffect(() => {
    editAttachmentsRef.current = editAttachments;
  }, [editAttachments]);

  useEffect(() => {
    return () => {
      attachmentsRef.current.forEach((a) => {
        if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      });
      editAttachmentsRef.current.forEach((a) => {
        if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      });
    };
  }, []);

  const ownedGroups = useMemo(
    () => groups.filter((g) => g.role === 'owner' || g.owner_id === userId),
    [groups, userId]
  );
  const joinedGroups = useMemo(
    () => groups.filter((g) => g.role !== 'owner' && g.owner_id !== userId),
    [groups, userId]
  );

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.user_id, m])),
    [members]
  );

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? null;
  const isSelectedExactOwner = Boolean(
    selectedGroup && (selectedGroup.role === 'owner' || selectedGroup.owner_id === userId)
  );
  const isBusinessGroup = Boolean(
    selectedGroup && (selectedGroup.group_type === 'business' || selectedGroup.category === 'business')
  );

  const occasionsByGroupId = useMemo(() => {
    const map: Record<string, GroupOccasionToday[]> = {};
    for (const occ of occasionsToday) {
      if (!occ.group_id) continue;
      if (!map[occ.group_id]) map[occ.group_id] = [];
      map[occ.group_id].push(occ);
    }
    return map;
  }, [occasionsToday]);

  const selectedGroupOccasions = useMemo(
    () => (selectedGroupId ? occasionsByGroupId[selectedGroupId] ?? [] : []),
    [occasionsByGroupId, selectedGroupId]
  );

  const formatOccasionLabel = (occ: GroupOccasionToday): string => {
    if (occ.occasion_type === 'birthday') return occ.occasion_label || 'Birthday';
    if (occ.occasion_type === 'marriage_anniversary') {
      return occ.occasion_label || 'Marriage Anniversary';
    }
    return occ.occasion_label || 'Special Occasion';
  };

  const handlePrefillWish = (occ: GroupOccasionToday) => {
    onMarkGroupCelebrationsSeen(occ.group_id);
    const who = occ.display_name || 'Friend';
    const label = formatOccasionLabel(occ);
    if (occ.occasion_type === 'birthday') {
      setMomentTitle(`Happy Birthday, ${who}!`);
      setMomentStory(`Wishing ${who} a wonderful Birthday today!`);
    } else if (occ.occasion_type === 'marriage_anniversary') {
      setMomentTitle(`Happy ${label}, ${who}!`);
      setMomentStory(`Wishing ${who} a joyful ${label} today!`);
    } else {
      setMomentTitle(`Congratulations on ${label}, ${who}!`);
      setMomentStory(`Celebrating ${label} with ${who} today!`);
    }
    setMomentDate(getLocalTodayIsoDate());
    setError('');
    setNotice(`Pre-filled a wish for ${who}. Add photos or customize before posting.`);
    window.requestAnimationFrame(() => {
      composerTitleRef.current?.focus();
      composerTitleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const loadGroups = async (preferId?: string) => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchUserGroups(userId);
      setGroups(list);
      const mediaPaths = list.flatMap((g) => [g.avatar_path ?? '', g.banner_path ?? '']).filter(Boolean);
      const signedMedia = await signStoragePaths(mediaPaths).catch(() => ({}));
      setAvatarSignedUrls(signedMedia);

      const targetId = preferId || initialGroupId;
      if (targetId && list.some((g) => g.id === targetId)) {
        setSelectedGroupId(targetId);
        if (!preferId && initialGroupId) {
          setActiveTab('my_groups');
        }
      } else if (list.length > 0 && !list.some((g) => g.id === selectedGroupId)) {
        setSelectedGroupId(list[0].id);
      }
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadGroups();
  }, [userId]);

  const loadDetails = async (groupId: string, ownerFlag: boolean, silent = false) => {
    if (!groupId) {
      setGroupMoments([]);
      setInvites([]);
      setMomentPhotoUrls({});
      setMembers([]);
      setMemberAvatarUrls({});
      setBlockedUsers([]);
      setOpenReports([]);
      setActiveMeetings([]);
      return;
    }
    if (!silent) setDetailsLoading(true);
    try {
      const [detailsRes, membersRes, blockedRes, reportsRes, meetingsRes, productsRes] =
        await Promise.allSettled([
          fetchGroupDetails(groupId),
          fetchGroupMembers(groupId),
          ownerFlag ? fetchBlockedGroupUsers(groupId) : Promise.resolve([] as GroupBlockedUserRow[]),
          ownerFlag
            ? fetchGroupContentReports(groupId)
            : Promise.resolve([] as GroupContentReportRow[]),
          fetchActiveGroupMeetings(groupId),
          fetchGroupBusinessProducts(groupId),
        ]);

      if (detailsRes.status === 'fulfilled') {
        setGroupMoments(detailsRes.value.moments);
        setInvites(detailsRes.value.invites);
        setMomentPhotoUrls(detailsRes.value.signedUrls);
        onMomentsLoaded(
          groupId,
          detailsRes.value.moments.map((m) => m.moment.id)
        );
      } else if (!silent) {
        setError(formatCloudError(detailsRes.reason, 'group'));
      }

      if (membersRes.status === 'fulfilled') {
        setMembers(membersRes.value.members);
        setMemberAvatarUrls(membersRes.value.avatarUrls);
        setKnownUserLabels((prev) => {
          const next = { ...prev };
          for (const m of membersRes.value.members) {
            next[m.user_id] = m.display_name || m.email || m.user_id;
          }
          return next;
        });
      } else if (!silent) {
        setMembers([]);
        setMemberAvatarUrls({});
      }

      if (blockedRes.status === 'fulfilled') {
        setBlockedUsers(blockedRes.value);
      } else if (!silent) {
        setBlockedUsers([]);
      }

      if (reportsRes.status === 'fulfilled') {
        setOpenReports(reportsRes.value);
        setReportedTargetKeys((prev) => {
          const next = { ...prev };
          for (const r of reportsRes.value) {
            if (r.reporter_id === userId) {
              if (r.moment_id) next[`moment:${r.moment_id}`] = true;
              if (r.reply_id) next[`reply:${r.reply_id}`] = true;
            }
          }
          return next;
        });
      } else if (!silent) {
        setOpenReports([]);
      }

      if (meetingsRes.status === 'fulfilled') {
        setActiveMeetings(meetingsRes.value);
      } else if (!silent) {
        setActiveMeetings([]);
      }

      if (productsRes.status === 'fulfilled') {
        setBusinessProducts(productsRes.value.products);
        setProductPhotoUrls(productsRes.value.signedUrls);
      } else if (!silent) {
        setBusinessProducts([]);
        setProductPhotoUrls({});
        setError(formatCloudError(productsRes.reason, 'group'));
      }
    } finally {
      if (!silent) setDetailsLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'my_groups' && selectedGroupId) {
      onActiveGroupChange(selectedGroupId);
    } else {
      onActiveGroupChange('');
    }
  }, [activeTab, selectedGroupId]);

  useEffect(() => {
    if (selectedGroupId) {
      const grp = groups.find((g) => g.id === selectedGroupId);
      const ownerFlag = Boolean(grp && (grp.role === 'owner' || grp.owner_id === userId));
      void loadDetails(selectedGroupId, ownerFlag);
      if (grp) {
        const allowed = GROUP_CATEGORIES.some((c) => c.value === grp.category);
        setMomentCategory(allowed ? grp.category : 'personal');
      }
      setConfirmBlockUserId('');
      setReportPickerKey('');
      setEditingMomentId('');
      setLightboxState(null);
      setBannerLightboxOpen(false);
      setBannerPosPct(readGroupBannerPositionPct(selectedGroupId));
      setJoinedMeeting((prev) => (prev && prev.group_id === selectedGroupId ? prev : null));
      setMeetingAudience('group');
      setSelectedMeetingMemberIds([]);
      setComposerToolTab('');
      setReplyToolState(null);
      setProductFormOpen(false);
      setEditingProductId('');
    }
  }, [selectedGroupId]);

  const openMeetingByLink = async (targetGroupId: string, targetMeetingId: string) => {
    setError('');
    setNotice('');
    setActiveTab('my_groups');

    if (targetGroupId && groups.some((g) => g.id === targetGroupId) && selectedGroupId !== targetGroupId) {
      setSelectedGroupId(targetGroupId);
    }

    onConsumeMeetingLink?.();

    try {
      const mtg = await fetchGroupMeetingById(targetMeetingId);
      if (!mtg) {
        setError('This meeting could not be found or has already ended.');
        return;
      }

      const resolvedGroupId = mtg.group_id || targetGroupId;
      const targetGroup = groups.find((g) => g.id === resolvedGroupId);
      if (!targetGroup) {
        setError('You are not a member of the group for this call link.');
        return;
      }
      if (selectedGroupId !== resolvedGroupId) {
        setSelectedGroupId(resolvedGroupId);
      }

      const statusLower = mtg.status.trim().toLowerCase();
      if (statusLower === 'ended' || Boolean(mtg.ended_at) || !isGroupMeetingLive(mtg)) {
        setError('This meeting has already ended.');
        return;
      }

      const isOwnerForTarget = Boolean(
        targetGroup.role === 'owner' || targetGroup.owner_id === userId
      );
      if (!canUserAccessMeeting(mtg, userId, isOwnerForTarget)) {
        setError('This private call is limited to selected group members.');
        return;
      }

      setActiveMeetings((prev) => [mtg, ...prev.filter((m) => m.id !== mtg.id)]);
      setJoinedMeeting(mtg);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  useEffect(() => {
    if (loading || !initialMeetingId) return;
    const key = `${initialGroupId || ''}:${initialMeetingId}`;
    if (consumedMeetingKeyRef.current === key) return;
    consumedMeetingKeyRef.current = key;

    if (initialGroupId && !groups.some((g) => g.id === initialGroupId)) {
      onConsumeMeetingLink?.();
      setError('You are not a member of the group for this call link.');
      return;
    }

    void openMeetingByLink(initialGroupId || selectedGroupId, initialMeetingId);
  }, [loading, initialGroupId, initialMeetingId, groups.length]);

  useEffect(() => {
    if (!bannerLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setBannerLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bannerLightboxOpen]);

  // Incrementally merge Realtime INSERT/change events into state without re-fetching or re-signing historical items.
  useEffect(() => {
    if (!lastGroupActivity || lastGroupActivity.groupId !== selectedGroupId) return;

    if (lastGroupActivity.kind === 'moment_insert') {
      const incoming = lastGroupActivity.moment;
      onMomentsLoaded(selectedGroupId, [incoming.id]);
      setGroupMoments((prev) => {
        if (prev.some((item) => item.moment.id === incoming.id)) return prev;
        return [{ moment: incoming, photos: [], replies: [] }, ...prev];
      });
      return;
    }

    if (lastGroupActivity.kind === 'moment_photo_insert') {
      const incomingPhoto = lastGroupActivity.photo;
      void signStoragePaths([incomingPhoto.storage_path])
        .then((signed) => {
          setMomentPhotoUrls((prev) => ({ ...prev, ...signed }));
        })
        .catch(() => {});
      setGroupMoments((prev) =>
        prev.map((item) => {
          if (item.moment.id !== incomingPhoto.moment_id) return item;
          if (item.photos.some((p) => p.id === incomingPhoto.id)) return item;
          const nextPhotos = [...item.photos, incomingPhoto].sort(
            (a, b) => a.sort_order - b.sort_order
          );
          return { ...item, photos: nextPhotos };
        })
      );
      return;
    }

    if (lastGroupActivity.kind === 'reply_insert') {
      const incomingReply = lastGroupActivity.reply;
      setGroupMoments((prev) =>
        prev.map((item) => {
          if (item.moment.id !== incomingReply.moment_id) return item;
          if (item.replies.some((r) => r.id === incomingReply.id)) return item;
          return { ...item, replies: [...item.replies, incomingReply] };
        })
      );
      return;
    }

    if (lastGroupActivity.kind === 'meeting_change') {
      const { eventType, meeting } = lastGroupActivity;
      if (eventType === 'DELETE' || !isGroupMeetingLive(meeting)) {
        setActiveMeetings((prev) => prev.filter((m) => m.id !== meeting.id));
      } else {
        setActiveMeetings((prev) => [meeting, ...prev.filter((m) => m.id !== meeting.id)]);
      }
    }
  }, [lastGroupActivity, selectedGroupId]);

  // Lightbox keyboard handling (Escape, ArrowLeft, ArrowRight)
  const lightboxItem = useMemo(
    () => (lightboxState ? groupMoments.find((item) => item.moment.id === lightboxState.momentId) ?? null : null),
    [lightboxState, groupMoments]
  );

  useEffect(() => {
    if (!lightboxState || !lightboxItem) return;
    const total = lightboxItem.photos.length;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setLightboxState(null);
      } else if (event.key === 'ArrowLeft' && total > 1) {
        setLightboxState((prev) =>
          prev ? { ...prev, attachmentIndex: (prev.attachmentIndex - 1 + total) % total } : null
        );
      } else if (event.key === 'ArrowRight' && total > 1) {
        setLightboxState((prev) =>
          prev ? { ...prev, attachmentIndex: (prev.attachmentIndex + 1) % total } : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState, lightboxItem]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!planLimit.can_create_groups || profile.plan === 'free') {
      setError(
        `Your ${profile.plan.toUpperCase()} plan cannot create private groups (limit: ${planLimit.max_private_groups}). Upgrade to Pro or Prime to create private groups.`
      );
      return;
    }

    if (groupType === 'business' && profile.plan !== 'prime') {
      setError(
        `Business Storefront Groups require a Prime plan (₹${primeYearlyPriceInr}/yr). Upgrade to Prime to open a storefront group.`
      );
      return;
    }

    if (!groupName.trim()) {
      setError('Enter a name for your private group.');
      return;
    }

    setCreating(true);
    try {
      const created = await createPrivateGroup(userId, {
        name: groupName,
        description: groupDesc,
        category: groupType === 'business' ? 'business' : groupCategory,
        groupType,
      });
      setGroupName('');
      setGroupDesc('');
      setGroupType('social');
      setNotice(`Created private group "${created.name}".`);
      setActiveTab('my_groups');
      await loadGroups(created.id);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setCreating(false);
    }
  };

  const resetProductForm = () => {
    if (prodPhotoPreview && prodPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(prodPhotoPreview);
    }
    setProductFormOpen(false);
    setEditingProductId('');
    setProdTitle('');
    setProdPrice('');
    setProdDesc('');
    setProdContactMode('external');
    setProdUrl('');
    const preWa = splitPhoneForWhatsapp(profile.phone);
    setProdWaCountry(preWa.code);
    setProdWaNumber(preWa.number);
    setProdSellerContact(profile.phone || profile.email || '');
    setProdPhotoFile(null);
    setProdPhotoPreview('');
    setProdExistingPhotoPath(null);
  };

  const openNewProductForm = () => {
    resetProductForm();
    const preWa = splitPhoneForWhatsapp(profile.phone);
    setProdWaCountry(preWa.code);
    setProdWaNumber(preWa.number);
    setProdSellerContact(profile.phone || profile.email || '');
    setProductFormOpen(true);
  };

  const startEditProduct = (prod: GroupBusinessProductRow) => {
    if (prodPhotoPreview && prodPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(prodPhotoPreview);
    }
    setError('');
    setNotice('');
    setProductFormOpen(true);
    setEditingProductId(prod.id);
    setProdTitle(prod.title);
    setProdPrice(String(prod.price_inr));
    setProdDesc(prod.description);
    const mode: ProductContactMode = prod.contact_mode ?? 'external';
    setProdContactMode(mode);
    setProdUrl(prod.external_buy_url || '');
    const defaultWa = splitPhoneForWhatsapp(
      mode === 'whatsapp' && prod.seller_contact ? prod.seller_contact : profile.phone
    );
    setProdWaCountry(defaultWa.code);
    setProdWaNumber(defaultWa.number);
    setProdSellerContact(
      mode === 'contact' && prod.seller_contact
        ? prod.seller_contact
        : profile.phone || profile.email || ''
    );
    setProdPhotoFile(null);
    setProdExistingPhotoPath(prod.photo_path);
    setProdPhotoPreview(prod.photo_path ? productPhotoUrls[prod.photo_path] ?? '' : '');
  };

  const handleSaveBusinessProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setSavingProduct(true);
    try {
      const existing = businessProducts.find((p) => p.id === editingProductId);
      const sortOrder = existing ? existing.sort_order : businessProducts.length;
      const sellerContact =
        prodContactMode === 'whatsapp'
          ? `${prodWaCountry}${prodWaNumber.replace(/\D/g, '')}`
          : prodContactMode === 'contact'
            ? prodSellerContact.trim()
            : '';

      if (editingProductId) {
        await updateGroupBusinessProduct({
          id: editingProductId,
          groupId: selectedGroup.id,
          ownerId: userId,
          title: prodTitle,
          priceInr: Number(prodPrice || 0),
          description: prodDesc,
          contactMode: prodContactMode,
          sellerContact,
          externalBuyUrl: prodContactMode === 'external' ? prodUrl : '',
          photoFile: prodPhotoFile,
          existingPhotoPath: prodExistingPhotoPath,
          sortOrder,
        });
      } else {
        await createGroupBusinessProduct({
          groupId: selectedGroup.id,
          ownerId: userId,
          title: prodTitle,
          priceInr: Number(prodPrice || 0),
          description: prodDesc,
          contactMode: prodContactMode,
          sellerContact,
          externalBuyUrl: prodContactMode === 'external' ? prodUrl : '',
          photoFile: prodPhotoFile,
          existingPhotoPath: prodExistingPhotoPath,
          sortOrder,
        });
      }
      resetProductForm();
      setNotice(editingProductId ? 'Updated storefront product.' : 'Added product to Business Storefront.');
      await loadDetails(selectedGroup.id, true, true);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setSavingProduct(false);
    }
  };

  const handleMoveBusinessProduct = async (index: number, delta: -1 | 1) => {
    if (!selectedGroup || !isSelectedExactOwner || reorderingProducts) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= businessProducts.length) return;
    const nextOrder = [...businessProducts];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    setBusinessProducts(nextOrder);
    setReorderingProducts(true);
    try {
      await reorderGroupBusinessProducts(
        selectedGroup.id,
        nextOrder.map((p) => p.id)
      );
    } catch (err) {
      setError(formatCloudError(err, 'group'));
      await loadDetails(selectedGroup.id, true, true);
    } finally {
      setReorderingProducts(false);
    }
  };

  const handleDeleteBusinessProduct = async (prod: GroupBusinessProductRow) => {
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setDeletingProductId(prod.id);
    try {
      await deleteGroupBusinessProduct(prod);
      if (editingProductId === prod.id) {
        resetProductForm();
      }
      setNotice(`Removed "${prod.title}" from storefront.`);
      await loadDetails(selectedGroup.id, true, true);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setDeletingProductId('');
    }
  };

  const handleGroupAvatarUpload = async (file: File) => {
    if (!selectedGroup) return;
    const validType =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) {
      setError('Please choose a JPG, PNG, or WebP photograph for the group photo.');
      return;
    }

    setError('');
    setNotice('');
    setUploadingAvatar(true);
    try {
      const { storagePath, signedUrl } = await uploadGroupAvatar(
        selectedGroup.id,
        file,
        file.name,
        selectedGroup.avatar_path
      );
      setGroups((prev) =>
        prev.map((g) => (g.id === selectedGroup.id ? { ...g, avatar_path: storagePath } : g))
      );
      setAvatarSignedUrls((prev) => ({ ...prev, [storagePath]: signedUrl }));
      setNotice('Updated group profile photograph.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveGroupAvatar = async () => {
    if (!selectedGroup || !selectedGroup.avatar_path) return;
    setError('');
    setNotice('');
    try {
      const oldPath = selectedGroup.avatar_path;
      await removeGroupAvatar(selectedGroup.id, oldPath);
      setGroups((prev) => prev.map((g) => (g.id === selectedGroup.id ? { ...g, avatar_path: null } : g)));
      setAvatarSignedUrls((prev) => {
        const copy = { ...prev };
        delete copy[oldPath];
        return copy;
      });
      setNotice('Removed group profile photograph.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const handleGroupBannerUpload = async (file: File) => {
    if (!selectedGroup || !isSelectedExactOwner || !planLimit.can_set_group_banner) return;
    const validType =
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!validType) {
      setError('Please choose a JPG, PNG, or WebP photograph for the group banner.');
      return;
    }

    setError('');
    setNotice('');
    setUploadingBanner(true);
    try {
      const { storagePath, signedUrl } = await uploadGroupBanner(
        selectedGroup.id,
        file,
        file.name,
        selectedGroup.banner_path
      );
      setGroups((prev) =>
        prev.map((g) => (g.id === selectedGroup.id ? { ...g, banner_path: storagePath } : g))
      );
      setAvatarSignedUrls((prev) => ({ ...prev, [storagePath]: signedUrl }));
      setNotice('Updated group cover banner.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleRemoveGroupBanner = async () => {
    if (!selectedGroup || !selectedGroup.banner_path || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    try {
      const oldPath = selectedGroup.banner_path;
      await removeGroupBanner(selectedGroup.id, oldPath);
      setGroups((prev) => prev.map((g) => (g.id === selectedGroup.id ? { ...g, banner_path: null } : g)));
      setAvatarSignedUrls((prev) => {
        const copy = { ...prev };
        delete copy[oldPath];
        return copy;
      });
      setNotice('Removed group cover banner.');
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const handleStartMeeting = async (mode: GroupMeetingMode) => {
    if (!selectedGroup || !planLimit.can_host_group_meetings) return;
    setError('');
    setNotice('');
    if (meetingAudience === 'selected' && selectedMeetingMemberIds.length === 0) {
      setError('Select at least one group member or switch the call audience to Whole Group.');
      return;
    }
    const invitedUserIds = meetingAudience === 'selected' ? selectedMeetingMemberIds : null;
    setStartingMeetingMode(mode);
    try {
      const created = await createGroupMeeting(
        selectedGroup.id,
        userId,
        mode,
        `${selectedGroup.name} ${mode === 'voice' ? 'Voice Call' : 'Video Meeting'}`,
        invitedUserIds
      );
      setActiveMeetings((prev) => [
        created,
        ...prev.filter((m) => m.id !== created.id && m.host_id !== userId),
      ]);
      setJoinedMeeting(created);
      if (invitedUserIds && invitedUserIds.length > 0) {
        setNotice(
          mode === 'voice'
            ? `Live voice call started for ${invitedUserIds.length} selected member(s).`
            : `Live video meeting started for ${invitedUserIds.length} selected member(s).`
        );
      } else {
        setNotice(
          mode === 'voice'
            ? 'Live voice call started for the whole group.'
            : 'Live video meeting started for the whole group.'
        );
      }
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setStartingMeetingMode('');
    }
  };

  const handlePostCallLinkToGroup = async (mtg: GroupMeetingRow) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    setPostingCallMomentId(mtg.id);
    try {
      const callUrl = buildGroupMeetingShareUrl(selectedGroup.id, mtg.id);
      const kindLabel = mtg.mode === 'voice' ? 'Voice Call' : 'Video Meeting';
      const audienceNote =
        mtg.invited_user_ids && mtg.invited_user_ids.length > 0
          ? `Invited ${mtg.invited_user_ids.length} selected member(s).`
          : 'Open to the whole group.';
      const allowedCategory = GROUP_CATEGORIES.some((c) => c.value === selectedGroup.category)
        ? selectedGroup.category
        : 'personal';
      await createGroupMoment(
        userId,
        selectedGroup.id,
        {
          title: mtg.title || `${selectedGroup.name} ${kindLabel}`,
          story: `Join our live ${kindLabel} now: ${callUrl}\n${audienceNote}`,
          category: allowedCategory,
          locationName: '',
          happenedOn: getLocalTodayIsoDate(),
        },
        []
      );
      setNotice('Posted call link to Group Moments.');
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setPostingCallMomentId('');
    }
  };

  const handleEndMeeting = async (meetingId: string, customNotice?: string) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    setEndingMeetingId(meetingId);
    try {
      await endGroupMeeting(meetingId);
      setActiveMeetings((prev) => prev.filter((m) => m.id !== meetingId));
      if (joinedMeeting?.id === meetingId) {
        setJoinedMeeting(null);
      }
      setNotice(customNotice || 'Meeting ended.');
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setEndingMeetingId('');
    }
  };

  const handleAttachMemePng = async () => {
    if (!planLimit.can_use_group_memes) return;
    setError('');
    setGeneratingMemePng(true);
    try {
      const file = await renderMemeCardToPngFile({
        templateId: memeTemplateId,
        topText: memeTopText,
        bottomText: memeBottomText,
      });
      const previewUrl = URL.createObjectURL(file);
      setMomentAttachments((prev) => [
        ...prev,
        { id: crypto.randomUUID(), file, previewUrl, kind: 'image' },
      ]);
      if (!momentTitle.trim()) {
        setMomentTitle(memeTopText.trim() || getMemeTemplateById(memeTemplateId).name);
      }
      setComposerToolTab('');
      setNotice('Attached meme card PNG to your moment.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not render meme card.');
    } finally {
      setGeneratingMemePng(false);
    }
  };

  const handleAttachStickerPng = async (sticker: StickerBadge) => {
    setError('');
    setGeneratingStickerId(sticker.id);
    try {
      const file = await renderStickerCardToPngFile(sticker);
      const previewUrl = URL.createObjectURL(file);
      setMomentAttachments((prev) => [
        ...prev,
        { id: crypto.randomUUID(), file, previewUrl, kind: 'image' },
      ]);
      if (!momentTitle.trim()) {
        setMomentTitle(`${sticker.emoji} ${sticker.label}`);
      }
      setComposerToolTab('');
      setNotice(`Attached "${sticker.label}" sticker card.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not render sticker card.');
    } finally {
      setGeneratingStickerId('');
    }
  };

  const handleSendMemeReply = async (momentId: string) => {
    if (!selectedGroup || !planLimit.can_use_group_memes) return;
    setError('');
    setPostingReplyId(momentId);
    try {
      const payload = encodeMemeReply(replyMemeTemplateId, replyMemeTop, replyMemeBottom);
      await createGroupMomentReply(userId, momentId, payload);
      setReplyToolState(null);
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setPostingReplyId('');
    }
  };

  const handleSendStickerReply = async (momentId: string, stickerId: string) => {
    if (!selectedGroup) return;
    setError('');
    setPostingReplyId(momentId);
    try {
      await createGroupMomentReply(userId, momentId, encodeStickerReply(stickerId));
      setReplyToolState(null);
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setPostingReplyId('');
    }
  };

  const openComposerAiSuggestions = () => {
    if (!selectedGroup || !planLimit.can_use_ai_suggestions) return;
    const nextTab = composerToolTab === 'ai' ? '' : 'ai';
    setComposerToolTab(nextTab);
    if (nextTab === 'ai') {
      setComposerAiDrafts(
        generateAiSuggestions({
          context: 'moment',
          groupName: selectedGroup.name,
          groupCategory: selectedGroup.category,
          keywords: aiKeywords,
          occasionsToday: selectedGroupOccasions,
        })
      );
    }
  };

  const refreshComposerAiSuggestions = () => {
    if (!selectedGroup) return;
    setComposerAiDrafts(
      generateAiSuggestions({
        context: 'moment',
        groupName: selectedGroup.name,
        groupCategory: selectedGroup.category,
        keywords: aiKeywords,
        occasionsToday: selectedGroupOccasions,
      })
    );
  };

  const openReplyAiSuggestions = (momentId: string, momentTitleVal: string, momentStoryVal: string) => {
    if (!selectedGroup || !planLimit.can_use_ai_suggestions) return;
    if (replyToolState?.momentId === momentId && replyToolState.tab === 'ai') {
      setReplyToolState(null);
      return;
    }
    setReplyToolState({ momentId, tab: 'ai' });
    setReplyAiDrafts(
      generateAiSuggestions({
        context: 'reply',
        groupName: selectedGroup.name,
        groupCategory: selectedGroup.category,
        keywords: replyDrafts[momentId] ?? '',
        occasionsToday: selectedGroupOccasions,
        momentTitle: momentTitleVal,
        momentStory: momentStoryVal,
      })
    );
  };

  const maxGroupFileBytes =
    planLimit.max_file_size_bytes > 0 ? planLimit.max_file_size_bytes : MAX_GROUP_ATTACHMENT_BYTES;

  const queueValidatedGroupFiles = (
    fileList: FileList | null,
    applyItems: React.Dispatch<React.SetStateAction<QueuedAttachment[]>>
  ) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    const nextItems: QueuedAttachment[] = [];
    for (const file of Array.from(fileList)) {
      if (!isSupportedGroupAttachment(file)) {
        setError(`"${file.name}" is not a supported image, MP4 video, PDF, Word, or Excel file.`);
        continue;
      }
      const kind = getAttachmentKind(file.type, file.name);
      if (kind === 'video' && !planLimit.can_upload_videos) {
        setError(`"${file.name}": Video uploads require a Pro or Prime plan.`);
        continue;
      }
      if (file.size > maxGroupFileBytes) {
        setError(
          `"${file.name}" exceeds your ${profile.plan.toUpperCase()} plan limit of ${formatBytes(
            maxGroupFileBytes
          )} per file.`
        );
        continue;
      }
      const previewUrl = kind === 'image' ? URL.createObjectURL(file) : '';
      nextItems.push({ id: crypto.randomUUID(), file, previewUrl, kind });
    }
    if (nextItems.length > 0) {
      applyItems((prev) => [...prev, ...nextItems]);
    }
  };

  const handlePickMomentFiles = (fileList: FileList | null) => {
    queueValidatedGroupFiles(fileList, setMomentAttachments);
  };

  const removeQueuedAttachment = (id: string) => {
    setMomentAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearQueuedAttachments = () => {
    setMomentAttachments((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      return [];
    });
  };

  const handlePostGroupMoment = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    if (!momentTitle.trim() && !momentStory.trim() && momentAttachments.length === 0) {
      setError('Add a title, memory, or attachment before posting.');
      return;
    }

    setError('');
    setNotice('');
    setPostingMoment(true);
    try {
      await createGroupMoment(
        userId,
        selectedGroup.id,
        {
          title: momentTitle,
          story: momentStory,
          category: momentCategory,
          locationName: momentLocation,
          happenedOn: momentDate,
          textStyle: momentTextStyle,
        },
        momentAttachments.map((a) => a.file)
      );
      setMomentTitle('');
      setMomentStory('');
      setMomentDate('');
      setMomentLocation('');
      setMomentTextStyle({ ...DEFAULT_MOMENT_TEXT_STYLE });
      clearQueuedAttachments();
      onMarkGroupCelebrationsSeen(selectedGroup.id);
      setNotice(`Posted moment to ${selectedGroup.name}.`);
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setPostingMoment(false);
    }
  };

  const handleDeleteGroupMoment = async (item: GroupMomentWithPhotos) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    try {
      await deleteGroupMoment(item.moment.id, item.photos);
      if (lightboxState?.momentId === item.moment.id) {
        setLightboxState(null);
      }
      setNotice('Deleted group moment.');
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const clearEditQueuedAttachments = () => {
    setEditAttachments((prev) => {
      prev.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      return [];
    });
  };

  const startEditingMoment = (moment: GroupMomentRow) => {
    setError('');
    setNotice('');
    clearEditQueuedAttachments();
    setEditingMomentId(moment.id);
    setEditMomentTitle(moment.title);
    setEditMomentCategory(moment.category);
    setEditMomentDate(moment.happened_on ?? '');
    setEditMomentLocation(moment.location_name ?? '');
    setEditMomentStory(moment.story ?? '');
    setEditMomentTextStyle(moment.text_style ?? { ...DEFAULT_MOMENT_TEXT_STYLE });
  };

  const cancelEditingMoment = () => {
    clearEditQueuedAttachments();
    setEditingMomentId('');
  };

  const handlePickEditFiles = (fileList: FileList | null) => {
    queueValidatedGroupFiles(fileList, setEditAttachments);
  };

  const removeQueuedEditAttachment = (id: string) => {
    setEditAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleRemoveExistingEditAttachment = async (photo: GroupMomentPhotoRow) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    setRemovingEditPhotoId(photo.id);
    try {
      await deleteGroupMomentAttachment(photo);
      setGroupMoments((prev) =>
        prev.map((item) =>
          item.moment.id === photo.moment_id
            ? { ...item, photos: item.photos.filter((p) => p.id !== photo.id) }
            : item
        )
      );
      setNotice('Removed attachment from moment.');
      await loadDetails(selectedGroup.id, isSelectedExactOwner, true);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setRemovingEditPhotoId('');
    }
  };

  const handleSaveMomentEdit = async (e: FormEvent, item: GroupMomentWithPhotos) => {
    e.preventDefault();
    const { moment, photos: existingPhotos } = item;
    if (!selectedGroup) return;
    if (
      !editMomentTitle.trim() &&
      !editMomentStory.trim() &&
      existingPhotos.length === 0 &&
      editAttachments.length === 0
    ) {
      setError('Add a title, memory text, or attachment before saving.');
      return;
    }
    setError('');
    setNotice('');
    setSavingMomentEdit(true);
    try {
      await updateGroupMoment(moment.id, {
        title: editMomentTitle,
        story: editMomentStory,
        category: editMomentCategory,
        locationName: editMomentLocation,
        happenedOn: editMomentDate,
        textStyle: editMomentTextStyle,
      });
      if (editAttachments.length > 0) {
        const nextSortStart =
          existingPhotos.reduce((max, ph) => Math.max(max, Number(ph.sort_order ?? 0)), -1) + 1;
        await addGroupMomentAttachments(
          userId,
          selectedGroup.id,
          moment.id,
          editAttachments.map((a) => a.file),
          nextSortStart
        );
      }
      clearEditQueuedAttachments();
      setEditingMomentId('');
      setNotice('Updated group moment.');
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'upload'));
    } finally {
      setSavingMomentEdit(false);
    }
  };

  const handleRepostMoment = async (item: GroupMomentWithPhotos, useEditDraft: boolean) => {
    if (!selectedGroup) return;
    setError('');
    setNotice('');
    setRepostingMomentId(item.moment.id);
    try {
      let combinedPhotos = item.photos;
      if (useEditDraft && editAttachments.length > 0) {
        const nextSortStart =
          item.photos.reduce((max, ph) => Math.max(max, Number(ph.sort_order ?? 0)), -1) + 1;
        const addedPhotos = await addGroupMomentAttachments(
          userId,
          selectedGroup.id,
          item.moment.id,
          editAttachments.map((a) => a.file),
          nextSortStart
        );
        combinedPhotos = [...item.photos, ...addedPhotos];
      }
      await repostGroupMoment(
        userId,
        selectedGroup.id,
        item.moment,
        combinedPhotos,
        useEditDraft
          ? {
              title: editMomentTitle,
              story: editMomentStory,
              category: editMomentCategory,
              locationName: editMomentLocation,
              happenedOn: editMomentDate,
              textStyle: editMomentTextStyle,
            }
          : undefined
      );
      clearEditQueuedAttachments();
      setEditingMomentId('');
      setNotice('Reposted moment to top of Group Moments.');
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
      onStorageChanged?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setRepostingMomentId('');
    }
  };

  const handleRegenerateCommonCode = async () => {
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setRegeneratingCommonCode(true);
    try {
      const nextCode = await regenerateGroupCommonInviteCode(selectedGroup.id);
      setGroups((prev) =>
        prev.map((g) => (g.id === selectedGroup.id ? { ...g, common_invite_code: nextCode } : g))
      );
      setNotice('Generated a fresh Common Group Invite Link.');
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setRegeneratingCommonCode(false);
    }
  };

  const handleSendReply = async (e: FormEvent, momentId: string) => {
    e.preventDefault();
    if (!selectedGroup) return;
    const text = (replyDrafts[momentId] ?? '').trim();
    if (!text) return;

    setError('');
    setPostingReplyId(momentId);
    try {
      await createGroupMomentReply(
        userId,
        momentId,
        text,
        replyTextStyles[momentId] ?? DEFAULT_MOMENT_TEXT_STYLE
      );
      setReplyDrafts((prev) => ({ ...prev, [momentId]: '' }));
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setPostingReplyId('');
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!selectedGroup) return;
    setError('');
    try {
      await deleteGroupMomentReply(replyId);
      await loadDetails(selectedGroup.id, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    }
  };

  const handleBlockMember = async (targetUserId: string) => {
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setBlockingUserId(targetUserId);
    try {
      await blockGroupMember(selectedGroup.id, targetUserId);
      setConfirmBlockUserId('');
      setNotice('Member blocked and removed from group.');
      await loadDetails(selectedGroup.id, true);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setBlockingUserId('');
    }
  };

  const handleUnblockUser = async (targetUserId: string) => {
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setUnblockingUserId(targetUserId);
    try {
      await unblockGroupUser(selectedGroup.id, targetUserId);
      setNotice('User unblocked.');
      await loadDetails(selectedGroup.id, true);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setUnblockingUserId('');
    }
  };

  const handleSubmitReport = async (
    target: { momentId?: string; replyId?: string },
    reason: string
  ) => {
    if (!selectedGroup) return;
    const key = target.momentId ? `moment:${target.momentId}` : `reply:${target.replyId ?? ''}`;
    setError('');
    setNotice('');
    setSubmittingReportKey(key);
    try {
      await reportGroupContent({
        groupId: selectedGroup.id,
        userId,
        momentId: target.momentId ?? null,
        replyId: target.replyId ?? null,
        reason,
      });
      setReportedTargetKeys((prev) => ({ ...prev, [key]: true }));
      setReportPickerKey('');
      setNotice('Report sent to the group owner for review.');
      if (isSelectedExactOwner) {
        await loadDetails(selectedGroup.id, true, true);
      }
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setSubmittingReportKey('');
    }
  };

  const resolveReportTarget = (report: GroupContentReportRow) => {
    if (report.moment_id) {
      const found = groupMoments.find((item) => item.moment.id === report.moment_id);
      const text = found
        ? [found.moment.title, found.moment.story].filter(Boolean).join(' — ')
        : 'Moment already deleted or unavailable.';
      return {
        kind: 'Moment' as const,
        preview: text,
        authorId: found?.moment.author_id ?? '',
        momentItem: found ?? null,
        replyId: null as string | null,
      };
    }

    if (report.reply_id) {
      for (const item of groupMoments) {
        const rep = item.replies.find((r) => r.id === report.reply_id);
        if (rep) {
          return {
            kind: 'Reply' as const,
            preview: rep.body,
            authorId: rep.author_id,
            momentItem: null as GroupMomentWithPhotos | null,
            replyId: rep.id,
          };
        }
      }
      return {
        kind: 'Reply' as const,
        preview: 'Reply already deleted or unavailable.',
        authorId: '',
        momentItem: null as GroupMomentWithPhotos | null,
        replyId: report.reply_id,
      };
    }

    return {
      kind: 'Content' as const,
      preview: 'Content unavailable.',
      authorId: '',
      momentItem: null as GroupMomentWithPhotos | null,
      replyId: null as string | null,
    };
  };

  const handleModerationAction = async (
    report: GroupContentReportRow,
    action: 'delete' | 'delete_block' | 'dismiss'
  ) => {
    if (!selectedGroup || !isSelectedExactOwner) return;
    setError('');
    setNotice('');
    setModeratingReportId(report.id);
    try {
      if (action === 'dismiss') {
        await updateGroupReportStatus(report.id, 'dismissed');
        setNotice('Report dismissed.');
        await loadDetails(selectedGroup.id, true, true);
        return;
      }

      const target = resolveReportTarget(report);
      if (target.momentItem) {
        await deleteGroupMoment(target.momentItem.moment.id, target.momentItem.photos);
      } else if (target.replyId) {
        await deleteGroupMomentReply(target.replyId);
      }

      if (action === 'delete_block' && target.authorId && target.authorId !== userId) {
        await blockGroupMember(selectedGroup.id, target.authorId);
      }

      await updateGroupReportStatus(report.id, 'removed');
      setNotice(
        action === 'delete_block' && target.authorId && target.authorId !== userId
          ? 'Reported content deleted and author blocked.'
          : 'Reported content deleted.'
      );
      await loadDetails(selectedGroup.id, true, true);
      if (target.momentItem) {
        onStorageChanged?.();
      }
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setModeratingReportId('');
    }
  };

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId || !inviteEmail.trim()) return;
    setError('');
    setNotice('');
    setInviting(true);
    try {
      const inv = await createGroupInvite(selectedGroupId, userId, inviteEmail);
      setInviteEmail('');
      setNotice(`Invite created for ${inv.invited_email}. Copy and share the invite link below.`);
      await loadDetails(selectedGroupId, isSelectedExactOwner);
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setInviting(false);
    }
  };

  const handleAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!joinToken.trim()) return;
    setError('');
    setNotice('');
    setJoining(true);
    try {
      const groupId = await acceptGroupInvite(joinToken);
      setJoinToken('');
      onConsumeInviteToken();
      setNotice('Joined private group!');
      setActiveTab('my_groups');
      await loadGroups(groupId ?? undefined);
      onRefreshOccasions?.();
    } catch (err) {
      setError(formatCloudError(err, 'group'));
    } finally {
      setJoining(false);
    }
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      /* ignore */
    }
  };

  const canCreate = planLimit.can_create_groups && profile.plan !== 'free';
  const canSetBanner = Boolean(planLimit.can_set_group_banner);
  const canHostMeetings = Boolean(planLimit.can_host_group_meetings);
  const canUseMemes = Boolean(planLimit.can_use_group_memes);
  const canUseAi = Boolean(planLimit.can_use_ai_suggestions);
  const selectedGroupAvatarUrl =
    selectedGroup?.avatar_path ? avatarSignedUrls[selectedGroup.avatar_path] ?? '' : '';
  const selectedGroupBannerUrl =
    selectedGroup?.banner_path ? avatarSignedUrls[selectedGroup.banner_path] ?? '' : '';

  const resolveAuthor = (authorId: string) => {
    const member = memberById.get(authorId);
    const label =
      member?.display_name ||
      member?.email ||
      knownUserLabels[authorId] ||
      (authorId === userId ? profile.display_name || profile.email : 'Group member');
    const avatarSrc = member?.avatar_url ? memberAvatarUrls[member.avatar_url] ?? '' : '';
    return { label, avatarSrc };
  };

  return (
    <motion.div
      className="modal-backdrop"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="modal-card groups-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Private groups"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">
              <Users size={12} /> PRIVATE CIRCLES · {profile.plan.toUpperCase()} PLAN
            </div>
            <h2>Private Groups</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close private groups">
            <X size={17} />
          </button>
        </div>

        <div className="auth-tabs groups-top-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'my_groups'}
            className={activeTab === 'my_groups' ? 'active' : ''}
            onClick={() => setActiveTab('my_groups')}
          >
            My Groups ({groups.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'create_join'}
            className={activeTab === 'create_join' ? 'active' : ''}
            onClick={() => setActiveTab('create_join')}
          >
            Create &amp; Join
          </button>
        </div>

        {error && (
          <p className="editor-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="editor-info" role="status">
            {notice}
          </p>
        )}

        {activeTab === 'create_join' ? (
          <div className="groups-create-join-grid">
            <div>
              <div className="groups-section-title">Create a private group</div>
              {!canCreate && (
                <div className="upgrade-callout">
                  <Lock size={14} />
                  <span>
                    Free plan accounts cannot create private groups. Upgrade to <strong>Pro</strong> or{' '}
                    <strong>Prime</strong> to create up to {planLimit.max_private_groups || 5}+ circles.
                  </span>
                </div>
              )}
              <form className="group-form" onSubmit={(e) => void handleCreateGroup(e)}>
                <div className="group-type-selector" role="radiogroup" aria-label="Group type">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={groupType === 'social'}
                    className={`share-chip ${groupType === 'social' ? 'active' : ''}`}
                    onClick={() => {
                      setGroupType('social');
                      if (groupCategory === 'business') setGroupCategory('personal');
                    }}
                  >
                    <Users size={12} /> Social Circle
                  </button>
                  {profile.plan === 'prime' ? (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={groupType === 'business'}
                      className={`share-chip ${groupType === 'business' ? 'active' : ''}`}
                      onClick={() => {
                        setGroupType('business');
                        setGroupCategory('business');
                      }}
                    >
                      <ShoppingBag size={12} /> Business Storefront Group (PRIME)
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="prime-lock-badge"
                      onClick={() => onOpenPlans?.()}
                      title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) to create Business Storefront Groups`}
                    >
                      <ShoppingBag size={12} /> Business Group <Crown size={11} /> PRIME
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  placeholder={
                    groupType === 'business'
                      ? 'Storefront / Brand name (e.g. Studio Crafts Store)'
                      : 'Group name (e.g. Family Reunion or Class of 2018)'
                  }
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Short description"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                />
                {groupType === 'social' ? (
                  <select
                    aria-label="Group category"
                    value={groupCategory}
                    onChange={(e) => setGroupCategory(e.target.value as EventCategory)}
                  >
                    {GROUP_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="business-group-hint">
                    Category: <strong>BUSINESS STOREFRONT</strong> · Showcase up to 15 products with
                    photos, ₹ prices &amp; external Buy links.
                  </div>
                )}
                <button type="submit" className="button button-dark" disabled={creating}>
                  <Plus size={14} />{' '}
                  {creating
                    ? 'Creating...'
                    : groupType === 'business'
                      ? 'Create Business Group'
                      : 'Create group'}
                </button>
              </form>
            </div>

            <div>
              <div className="groups-section-title">Join via invite link or token</div>
              <p className="groups-muted" style={{ marginBottom: 10 }}>
                Paste the invite link or token shared by a group owner to join their private circle. Invited members
                only see moments posted inside that group—never personal yearbooks.
              </p>
              <form className="group-invite-join" onSubmit={(e) => void handleAcceptInvite(e)}>
                <input
                  type="text"
                  placeholder="Paste invite link or token"
                  value={joinToken}
                  onChange={(e) => setJoinToken(e.target.value)}
                />
                <button type="submit" className="button button-dark" disabled={joining}>
                  {joining ? 'Joining...' : 'Join group'}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="groups-grid">
            <div className="groups-sidebar">
              {loading ? (
                <p className="groups-muted">Loading groups...</p>
              ) : groups.length === 0 ? (
                <div className="groups-empty" style={{ padding: 20 }}>
                  <p>You have no groups yet.</p>
                  <button
                    type="button"
                    className="button button-dark"
                    onClick={() => setActiveTab('create_join')}
                  >
                    Create or join a group
                  </button>
                </div>
              ) : (
                <>
                  <div className="groups-section-title">Owned Groups ({ownedGroups.length})</div>
                  {ownedGroups.length === 0 ? (
                    <p className="groups-muted">No owned groups.</p>
                  ) : (
                    <div className="groups-list">
                      {ownedGroups.map((g) => {
                        const groupOccs = occasionsByGroupId[g.id] ?? [];
                        const unseenGroupOccs = groupOccs.filter(
                          (occ) =>
                            !seenCelebrationKeys[
                              `${occ.group_id}:${occ.user_id}:${occ.occasion_type}:${occ.occasion_label}`
                            ]
                        );
                        const hasDot = Boolean(unreadGroupIds[g.id]) || unseenGroupOccs.length > 0;
                        const dotTitle =
                          unseenGroupOccs.length > 0
                            ? unseenGroupOccs
                                .map((o) => `Today is ${o.display_name}'s ${formatOccasionLabel(o)}`)
                                .join(' · ')
                            : 'Unread group activity';
                        return (
                        <button
                          type="button"
                          key={g.id}
                          className={`group-list-item ${g.id === selectedGroupId ? 'active' : ''}`}
                          onClick={() => setSelectedGroupId(g.id)}
                        >
                          <div className="group-list-row">
                            <div className="group-list-avatar">
                              {g.avatar_path && avatarSignedUrls[g.avatar_path] ? (
                                <img src={avatarSignedUrls[g.avatar_path]} alt="" loading="lazy" />
                              ) : (
                                <Users size={14} />
                              )}
                            </div>
                            <div>
                              <strong>
                                {g.name}
                                {hasDot && (
                                  <span
                                    className="unread-green-dot"
                                    title={dotTitle}
                                    aria-label={dotTitle}
                                  />
                                )}
                              </strong>
                              <span>
                                {categoryLabel(g.category)} · {g.role}
                              </span>
                            </div>
                          </div>
                        </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Joined Groups ({joinedGroups.length})
                  </div>
                  {joinedGroups.length === 0 ? (
                    <p className="groups-muted">No joined groups yet.</p>
                  ) : (
                    <div className="groups-list">
                      {joinedGroups.map((g) => {
                        const groupOccs = occasionsByGroupId[g.id] ?? [];
                        const unseenGroupOccs = groupOccs.filter(
                          (occ) =>
                            !seenCelebrationKeys[
                              `${occ.group_id}:${occ.user_id}:${occ.occasion_type}:${occ.occasion_label}`
                            ]
                        );
                        const hasDot = Boolean(unreadGroupIds[g.id]) || unseenGroupOccs.length > 0;
                        const dotTitle =
                          unseenGroupOccs.length > 0
                            ? unseenGroupOccs
                                .map((o) => `Today is ${o.display_name}'s ${formatOccasionLabel(o)}`)
                                .join(' · ')
                            : 'Unread group activity';
                        return (
                        <button
                          type="button"
                          key={g.id}
                          className={`group-list-item ${g.id === selectedGroupId ? 'active' : ''}`}
                          onClick={() => setSelectedGroupId(g.id)}
                        >
                          <div className="group-list-row">
                            <div className="group-list-avatar">
                              {g.avatar_path && avatarSignedUrls[g.avatar_path] ? (
                                <img src={avatarSignedUrls[g.avatar_path]} alt="" loading="lazy" />
                              ) : (
                                <Users size={14} />
                              )}
                            </div>
                            <div>
                              <strong>
                                {g.name}
                                {hasDot && (
                                  <span
                                    className="unread-green-dot"
                                    title={dotTitle}
                                    aria-label={dotTitle}
                                  />
                                )}
                              </strong>
                              <span>
                                {categoryLabel(g.category)} · {g.role}
                              </span>
                            </div>
                          </div>
                        </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="groups-main">
              {!selectedGroup ? (
                <div className="groups-empty">
                  <Sparkles size={18} />
                  <p>
                    Select a group to view its dedicated profile, post group moments, or invite members. Personal
                    yearbook photos are never shared here.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`group-banner-wrap ${selectedGroupBannerUrl ? 'is-draggable' : ''} ${
                      bannerDragging ? 'is-dragging' : ''
                    }`}
                    onPointerDown={(e) => {
                      if (!selectedGroupBannerUrl) return;
                      if ((e.target as HTMLElement).closest('.group-banner-controls')) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      bannerDragRef.current = {
                        active: true,
                        startY: e.clientY,
                        startPct: bannerPosPct,
                        moved: false,
                        height: e.currentTarget.getBoundingClientRect().height || 142,
                      };
                      setBannerDragging(true);
                    }}
                    onPointerMove={(e) => {
                      if (!bannerDragRef.current.active) return;
                      const deltaY = e.clientY - bannerDragRef.current.startY;
                      if (Math.abs(deltaY) > 4) {
                        bannerDragRef.current.moved = true;
                      }
                      const pctDelta = (deltaY / bannerDragRef.current.height) * 100;
                      const nextPct = Math.max(0, Math.min(100, Math.round(bannerDragRef.current.startPct - pctDelta)));
                      setBannerPosPct(nextPct);
                    }}
                    onPointerUp={(e) => {
                      if (!bannerDragRef.current.active) return;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // Ignore if not captured.
                      }
                      const wasMoved = bannerDragRef.current.moved;
                      bannerDragRef.current.active = false;
                      setBannerDragging(false);
                      if (wasMoved) {
                        saveGroupBannerPositionPct(selectedGroup.id, bannerPosPct);
                      } else if (selectedGroupBannerUrl) {
                        setBannerLightboxOpen(true);
                      }
                    }}
                    onPointerCancel={() => {
                      bannerDragRef.current.active = false;
                      setBannerDragging(false);
                    }}
                  >
                    {selectedGroupBannerUrl ? (
                      <>
                        <img
                          src={selectedGroupBannerUrl}
                          alt={`${selectedGroup.name} cover banner`}
                          className="group-banner-img"
                          loading="lazy"
                          draggable={false}
                          style={{ objectPosition: `center ${bannerPosPct}%` }}
                        />
                        <span className="group-banner-drag-hint">Drag vertically to frame · Click to enlarge</span>
                      </>
                    ) : (
                      <div className="group-banner-fallback">
                        <span>{categoryLabel(selectedGroup.category)} CIRCLE</span>
                        <strong>{selectedGroup.name}</strong>
                      </div>
                    )}
                    {(selectedGroupBannerUrl || isSelectedExactOwner) && (
                      <div className="group-banner-controls">
                        {selectedGroupBannerUrl && (
                          <>
                            <label className="group-banner-slider-wrap" title="Adjust vertical banner framing">
                              <span>{bannerPosPct}%</span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                aria-label="Banner vertical position"
                                value={bannerPosPct}
                                onChange={(e) => {
                                  const next = Number(e.target.value);
                                  setBannerPosPct(next);
                                  saveGroupBannerPositionPct(selectedGroup.id, next);
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              className="remove-photo group-banner-btn"
                              aria-label="Enlarge group banner"
                              onClick={() => setBannerLightboxOpen(true)}
                            >
                              <Maximize2 size={12} /> Enlarge
                            </button>
                          </>
                        )}
                        {isSelectedExactOwner &&
                          (canSetBanner ? (
                            <>
                              <label className="upload-button group-banner-btn">
                                <Camera size={12} />{' '}
                                {uploadingBanner
                                  ? 'Uploading...'
                                  : selectedGroup.banner_path
                                    ? 'Change Banner'
                                    : 'Upload Banner'}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                                  disabled={uploadingBanner}
                                  onChange={(e) => {
                                    const input = e.currentTarget;
                                    const file = input.files?.[0];
                                    input.value = '';
                                    if (file) void handleGroupBannerUpload(file);
                                  }}
                                />
                              </label>
                              {selectedGroup.banner_path && (
                                <button
                                  type="button"
                                  className="remove-photo group-banner-btn"
                                  onClick={() => void handleRemoveGroupBanner()}
                                >
                                  <Trash2 size={12} /> Remove Banner
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              className="prime-lock-badge"
                              onClick={() => onOpenPlans?.()}
                              title="Upgrade to Pro or Prime to set a group cover banner"
                            >
                              <Lock size={11} /> Cover Banner · Pro / Prime
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="group-detail-head">
                    <div className="group-profile-header">
                      <div className="group-avatar-circle">
                        {selectedGroupAvatarUrl ? (
                          <img src={selectedGroupAvatarUrl} alt={selectedGroup.name} loading="lazy" />
                        ) : (
                          <Users size={22} strokeWidth={1.6} />
                        )}
                      </div>
                      <div>
                        <h3>{selectedGroup.name}</h3>
                        {selectedGroup.description && <p>{selectedGroup.description}</p>}
                        {isSelectedExactOwner && (
                          <div className="group-avatar-actions">
                            <label className="upload-button">
                              <Camera size={12} />{' '}
                              {uploadingAvatar
                                ? 'Uploading...'
                                : selectedGroup.avatar_path
                                  ? 'Change group photo'
                                  : 'Add group photo'}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                                disabled={uploadingAvatar}
                                onChange={(e) => {
                                  const input = e.currentTarget;
                                  const file = input.files?.[0];
                                  input.value = '';
                                  if (file) void handleGroupAvatarUpload(file);
                                }}
                              />
                            </label>
                            {selectedGroup.avatar_path && (
                              <button
                                type="button"
                                className="remove-photo"
                                onClick={() => void handleRemoveGroupAvatar()}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="group-role-badge">
                      {categoryLabel(selectedGroup.category)} · {selectedGroup.role.toUpperCase()}
                    </span>
                  </div>

                  <div className="group-meetings-bar">
                    <div className="group-meetings-launchers">
                      {canHostMeetings ? (
                        <>
                          <div className="meeting-audience-toggle" role="group" aria-label="Call audience">
                            <button
                              type="button"
                              className={`share-chip ${meetingAudience === 'group' ? 'active' : ''}`}
                              onClick={() => setMeetingAudience('group')}
                            >
                              Whole Group
                            </button>
                            <button
                              type="button"
                              className={`share-chip ${meetingAudience === 'selected' ? 'active' : ''}`}
                              onClick={() => setMeetingAudience('selected')}
                            >
                              Selected Members
                              {selectedMeetingMemberIds.length > 0
                                ? ` (${selectedMeetingMemberIds.length})`
                                : ''}
                            </button>
                          </div>
                          <button
                            type="button"
                            className="share-chip group-call-btn"
                            disabled={startingMeetingMode !== ''}
                            onClick={() => void handleStartMeeting('voice')}
                          >
                            <Phone size={12} />{' '}
                            {startingMeetingMode === 'voice' ? 'Starting call...' : 'Start Voice Call'}
                          </button>
                          <button
                            type="button"
                            className="share-chip group-call-btn"
                            disabled={startingMeetingMode !== ''}
                            onClick={() => void handleStartMeeting('video')}
                          >
                            <Video size={12} />{' '}
                            {startingMeetingMode === 'video' ? 'Starting meeting...' : 'Start Video Meeting'}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="prime-lock-badge"
                            onClick={() => onOpenPlans?.()}
                            title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) to host Voice Calls`}
                          >
                            <Phone size={12} /> Start Voice Call <Crown size={11} /> PRIME · ₹{primeYearlyPriceInr}/yr
                          </button>
                          <button
                            type="button"
                            className="prime-lock-badge"
                            onClick={() => onOpenPlans?.()}
                            title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) to host Video Meetings`}
                          >
                            <Video size={12} /> Start Video Meeting <Crown size={11} /> PRIME · ₹{primeYearlyPriceInr}/yr
                          </button>
                        </>
                      )}
                    </div>

                    {canHostMeetings && meetingAudience === 'selected' && (() => {
                      const inviteCandidates = members.filter((m) => m.user_id !== userId);
                      return (
                        <div className="meeting-audience-picker">
                          <div className="meeting-audience-head">
                            <strong>Select members for this private call:</strong>
                            {inviteCandidates.length > 0 && (
                              <div className="meeting-audience-shortcuts">
                                <button
                                  type="button"
                                  className="share-chip"
                                  onClick={() =>
                                    setSelectedMeetingMemberIds(inviteCandidates.map((m) => m.user_id))
                                  }
                                >
                                  Select all
                                </button>
                                <button
                                  type="button"
                                  className="share-chip"
                                  onClick={() => setSelectedMeetingMemberIds([])}
                                >
                                  Clear
                                </button>
                              </div>
                            )}
                          </div>
                          {inviteCandidates.length === 0 ? (
                            <p className="groups-muted" style={{ margin: 0 }}>
                              No other members in this group yet. Invite members below or switch to Whole Group.
                            </p>
                          ) : (
                            <div className="meeting-audience-members">
                              {inviteCandidates.map((m) => {
                                const checked = selectedMeetingMemberIds.includes(m.user_id);
                                const label = m.display_name || m.email || 'Group member';
                                return (
                                  <label className="meeting-audience-chip" key={m.user_id}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const isOn = e.target.checked;
                                        setSelectedMeetingMemberIds((prev) =>
                                          isOn
                                            ? Array.from(new Set([...prev, m.user_id]))
                                            : prev.filter((id) => id !== m.user_id)
                                        );
                                      }}
                                    />
                                    <span>{label}</span>
                                    <em>{m.role.toUpperCase()}</em>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(() => {
                      const visibleMeetings = activeMeetings.filter((mtg) =>
                        canUserAccessMeeting(mtg, userId, isSelectedExactOwner)
                      );
                      if (visibleMeetings.length === 0) return null;
                      return (
                      <div className="group-live-meetings-list">
                        {visibleMeetings.map((mtg) => {
                          const hostInfo = resolveAuthor(mtg.host_id);
                          const canEnd =
                            mtg.host_id === userId ||
                            mtg.started_by === userId ||
                            isSelectedExactOwner;
                          const newTabHref = `${window.location.origin}/#story`;
                          const shareCallUrl = buildGroupMeetingShareUrl(selectedGroup.id, mtg.id);
                          const copyCallKey = `call-${mtg.id}`;
                          const isScopedCall = Boolean(
                            mtg.invited_user_ids && mtg.invited_user_ids.length > 0
                          );
                          return (
                            <div className="group-live-meeting-banner" key={mtg.id}>
                              <div className="group-live-meeting-info">
                                <span className="live-meeting-dot" aria-hidden="true" />
                                <div>
                                  <strong>
                                    Live {mtg.mode === 'voice' ? 'Voice Call' : 'Video Meeting'}
                                    {mtg.title ? `: ${mtg.title}` : ''}
                                  </strong>
                                  <span>
                                    Hosted by {hostInfo.label} ·{' '}
                                    {isScopedCall
                                      ? `${mtg.invited_user_ids!.length} selected member(s)`
                                      : 'Whole Group'}
                                  </span>
                                </div>
                              </div>
                              <div className="group-live-meeting-actions">
                                <button
                                  type="button"
                                  className="button button-dark group-join-call-btn"
                                  onClick={() => setJoinedMeeting(mtg)}
                                >
                                  {mtg.mode === 'voice' ? <Phone size={12} /> : <Video size={12} />} Join Meeting
                                </button>
                                <button
                                  type="button"
                                  className="share-chip"
                                  onClick={() => void copyText(shareCallUrl, copyCallKey)}
                                >
                                  {copiedId === copyCallKey ? <Check size={11} /> : <Copy size={11} />}{' '}
                                  {copiedId === copyCallKey ? 'Copied Call Link' : 'Copy Call Link'}
                                </button>
                                {canEnd && (
                                  <button
                                    type="button"
                                    className="share-chip"
                                    disabled={postingCallMomentId === mtg.id}
                                    onClick={() => void handlePostCallLinkToGroup(mtg)}
                                  >
                                    <Send size={11} />{' '}
                                    {postingCallMomentId === mtg.id
                                      ? 'Posting...'
                                      : 'Post Call Link to Group'}
                                  </button>
                                )}
                                <a
                                  href={newTabHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="share-chip"
                                >
                                  <ExternalLink size={11} /> Open in new tab
                                </a>
                                {canEnd && (
                                  <button
                                    type="button"
                                    className="remove-photo danger"
                                    disabled={endingMeetingId === mtg.id}
                                    onClick={() => void handleEndMeeting(mtg.id)}
                                  >
                                    <PhoneOff size={12} />{' '}
                                    {endingMeetingId === mtg.id ? 'Ending...' : 'End Meeting'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      );
                    })()}
                  </div>

                  {isBusinessGroup && (
                    <section className="business-storefront-panel" aria-label="Business Storefront Catalog">
                      <div className="business-safety-banner" role="note">
                        <div className="business-safety-item">
                          <ShieldAlert size={16} />
                          <p>
                            <strong>Buyer Caution:</strong> External website and affiliate Buy links are
                            posted by the group seller. Verify product details before paying—all purchases
                            on external sites are strictly at the buyer&apos;s own risk.
                          </p>
                        </div>
                        <div className="business-safety-item is-strict">
                          <Ban size={15} />
                          <p>
                            <strong>Strict Safety Policy:</strong> Selling or promoting harmful, illegal,
                            counterfeit, adult, or dangerous items is strictly prohibited. Violations result
                            in immediate permanent account ban.
                          </p>
                        </div>
                      </div>

                      <div className="business-store-head">
                        <div>
                          <div className="groups-section-title" style={{ marginBottom: 2 }}>
                            <ShoppingBag size={12} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                            Business Storefront Catalog
                          </div>
                          <span className="business-count-pill">
                            {businessProducts.length} / {MAX_BUSINESS_GROUP_PRODUCTS} products
                          </span>
                        </div>
                        {isSelectedExactOwner && (
                          businessProducts.length >= MAX_BUSINESS_GROUP_PRODUCTS && !editingProductId ? (
                            <span className="business-limit-badge">
                              {MAX_BUSINESS_GROUP_PRODUCTS} / {MAX_BUSINESS_GROUP_PRODUCTS} product limit reached
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="button button-dark"
                              onClick={() => {
                                if (productFormOpen) {
                                  resetProductForm();
                                } else {
                                  openNewProductForm();
                                }
                              }}
                            >
                              <Plus size={13} /> {productFormOpen ? 'Close Product Form' : 'Add Product'}
                            </button>
                          )
                        )}
                      </div>

                      {isSelectedExactOwner && productFormOpen && (
                        <form
                          className="business-product-form"
                          onSubmit={(e) => void handleSaveBusinessProduct(e)}
                        >
                          <div className="business-form-photo-row">
                            <div className="business-form-thumb">
                              {prodPhotoPreview ? (
                                <img src={prodPhotoPreview} alt="Product preview" />
                              ) : (
                                <ShoppingBag size={22} />
                              )}
                            </div>
                            <div className="business-form-photo-actions">
                              <label className="upload-button">
                                <Upload size={12} />{' '}
                                {prodPhotoPreview ? 'Change product photo' : 'Upload product photo'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.currentTarget.files?.[0] ?? null;
                                    e.currentTarget.value = '';
                                    if (!file) return;
                                    if (prodPhotoPreview && prodPhotoPreview.startsWith('blob:')) {
                                      URL.revokeObjectURL(prodPhotoPreview);
                                    }
                                    setProdPhotoFile(file);
                                    setProdPhotoPreview(URL.createObjectURL(file));
                                  }}
                                />
                              </label>
                              {(prodPhotoPreview || prodExistingPhotoPath) && (
                                <button
                                  type="button"
                                  className="remove-photo"
                                  onClick={() => {
                                    if (prodPhotoPreview && prodPhotoPreview.startsWith('blob:')) {
                                      URL.revokeObjectURL(prodPhotoPreview);
                                    }
                                    setProdPhotoFile(null);
                                    setProdPhotoPreview('');
                                    setProdExistingPhotoPath(null);
                                  }}
                                >
                                  <Trash2 size={11} /> Remove photo
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="group-moment-row">
                            <input
                              type="text"
                              placeholder="Product Title (e.g. Handcrafted Silk Saree)"
                              value={prodTitle}
                              onChange={(e) => setProdTitle(e.target.value)}
                              required
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder="Price in ₹ (e.g. 1499)"
                              value={prodPrice}
                              onChange={(e) => setProdPrice(e.target.value)}
                              required
                            />
                          </div>

                          <div className="business-contact-mode-box">
                            <span className="business-mode-label">Order / Inquiry Method</span>
                            <div
                              className="business-mode-tabs"
                              role="radiogroup"
                              aria-label="Product order or inquiry mode"
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={prodContactMode === 'external'}
                                className={`share-chip ${prodContactMode === 'external' ? 'active' : ''}`}
                                onClick={() => setProdContactMode('external')}
                              >
                                <Globe size={12} /> External Website / Affiliate Link
                              </button>
                              <button
                                type="button"
                                role="radio"
                                aria-checked={prodContactMode === 'whatsapp'}
                                className={`share-chip ${prodContactMode === 'whatsapp' ? 'active' : ''}`}
                                onClick={() => setProdContactMode('whatsapp')}
                              >
                                <MessageCircle size={12} /> WhatsApp Order
                              </button>
                              <button
                                type="button"
                                role="radio"
                                aria-checked={prodContactMode === 'contact'}
                                className={`share-chip ${prodContactMode === 'contact' ? 'active' : ''}`}
                                onClick={() => setProdContactMode('contact')}
                              >
                                <Phone size={12} /> Contact Us (Phone / Email)
                              </button>
                            </div>

                            {prodContactMode === 'external' ? (
                              <input
                                type="url"
                                placeholder="External Website / Affiliate Buy URL (https://...)"
                                value={prodUrl}
                                onChange={(e) => setProdUrl(e.target.value)}
                                required
                              />
                            ) : prodContactMode === 'whatsapp' ? (
                              <div className="auth-phone-row">
                                <select
                                  aria-label="WhatsApp country code"
                                  value={prodWaCountry}
                                  onChange={(e) => setProdWaCountry(e.target.value)}
                                >
                                  {PRODUCT_COUNTRY_CODES.map((c) => (
                                    <option key={c.code} value={c.code}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  placeholder="WhatsApp mobile number"
                                  value={prodWaNumber}
                                  onChange={(e) =>
                                    setProdWaNumber(e.target.value.replace(/\D/g, '').slice(0, 15))
                                  }
                                  required
                                />
                              </div>
                            ) : (
                              <input
                                type="text"
                                placeholder="Phone number (e.g. +919876543210) or Email address"
                                value={prodSellerContact}
                                onChange={(e) => setProdSellerContact(e.target.value)}
                                required
                              />
                            )}
                          </div>

                          <textarea
                            rows={2}
                            placeholder="Product description, specifications, delivery notes..."
                            value={prodDesc}
                            onChange={(e) => setProdDesc(e.target.value)}
                          />

                          <div className="security-card-actions">
                            <button
                              type="submit"
                              className="button button-dark"
                              disabled={savingProduct}
                            >
                              <Check size={13} />{' '}
                              {savingProduct
                                ? 'Saving product...'
                                : editingProductId
                                  ? 'Update Product'
                                  : 'Save Product'}
                            </button>
                            <button type="button" className="remove-photo" onClick={resetProductForm}>
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      {businessProducts.length === 0 ? (
                        <p className="groups-muted">
                          {isSelectedExactOwner
                            ? 'No products listed yet. Click "Add Product" to showcase up to 15 items.'
                            : 'The group seller has not listed any storefront products yet.'}
                        </p>
                      ) : (
                        <div className="business-products-grid">
                          {businessProducts.map((prod, idx) => {
                            const photoUrl = prod.photo_path ? productPhotoUrls[prod.photo_path] ?? '' : '';
                            const priceText = `₹${Number(prod.price_inr ?? 0).toLocaleString('en-IN')}`;
                            const contactMode: ProductContactMode = prod.contact_mode ?? 'external';
                            const urlScan =
                              contactMode === 'external'
                                ? inspectSuspiciousLinks(prod.external_buy_url)
                                : { flagged: false, isSuspicious: false, reasons: [] };
                            const waDigits = (prod.seller_contact || '').replace(/\D/g, '');
                            const waHref = waDigits
                              ? `https://wa.me/${waDigits}?text=${encodeURIComponent(
                                  `Hi! I am interested in "${prod.title}" (${priceText}) listed in ${selectedGroup.name} on Moments365days.`
                                )}`
                              : '';
                            const directContact = (prod.seller_contact || '').trim();
                            const isContactEmail = directContact.includes('@');
                            const directContactHref = directContact
                              ? isContactEmail
                                ? `mailto:${directContact}?subject=${encodeURIComponent(
                                    `Interested in "${prod.title}" (${priceText}) — ${selectedGroup.name}`
                                  )}`
                                : `tel:${directContact.replace(/[^+\d]/g, '')}`
                              : '';
                            return (
                              <article className="business-product-card" key={prod.id}>
                                <div className="business-product-media">
                                  {photoUrl ? (
                                    <img src={photoUrl} alt={prod.title} loading="lazy" />
                                  ) : (
                                    <div className="business-product-placeholder">
                                      <ShoppingBag size={24} />
                                    </div>
                                  )}
                                  <span className="business-price-badge">{priceText}</span>
                                </div>

                                <div className="business-product-body">
                                  <h4>{prod.title}</h4>
                                  {prod.description && <p>{prod.description}</p>}

                                  {contactMode === 'whatsapp' ? (
                                    <div className="business-buy-wrap">
                                      {waHref ? (
                                        <a
                                          href={waHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="button business-wa-btn"
                                        >
                                          <MessageCircle size={13} /> Order on WhatsApp{' '}
                                          <ExternalLink size={12} />
                                        </a>
                                      ) : (
                                        <span className="business-risk-caption">
                                          Seller WhatsApp number missing.
                                        </span>
                                      )}
                                      <span className="business-risk-caption">
                                        Direct seller WhatsApp — Deal at your own risk
                                      </span>
                                    </div>
                                  ) : contactMode === 'contact' ? (
                                    <div className="business-buy-wrap">
                                      {directContact && (
                                        <div className="business-contact-detail">
                                          {isContactEmail ? <Mail size={12} /> : <Phone size={12} />}
                                          <span>{directContact}</span>
                                        </div>
                                      )}
                                      {directContactHref && (
                                        <a href={directContactHref} className="button business-contact-btn">
                                          {isContactEmail ? <Mail size={13} /> : <Phone size={13} />} Contact
                                          Seller
                                        </a>
                                      )}
                                      <span className="business-risk-caption">
                                        Direct seller contact — Deal at your own risk
                                      </span>
                                    </div>
                                  ) : urlScan.flagged ? (
                                    <div className="suspicious-link-warning" role="alert">
                                      <ShieldAlert size={13} className="suspicious-shield-icon" />
                                      <span>
                                        External buy link flagged as suspicious and disabled for safety.
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="business-buy-wrap">
                                      <a
                                        href={prod.external_buy_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="button button-dark business-buy-btn"
                                      >
                                        Buy Now (External Site) <ExternalLink size={13} />
                                      </a>
                                      <span className="business-risk-caption">
                                        External site — Buy at your own risk
                                      </span>
                                    </div>
                                  )}

                                  {isSelectedExactOwner && (
                                    <div className="business-owner-actions">
                                      <button
                                        type="button"
                                        className="remove-photo"
                                        disabled={idx === 0 || reorderingProducts}
                                        aria-label={`Move ${prod.title} up`}
                                        onClick={() => void handleMoveBusinessProduct(idx, -1)}
                                      >
                                        <ArrowUp size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        className="remove-photo"
                                        disabled={
                                          idx === businessProducts.length - 1 || reorderingProducts
                                        }
                                        aria-label={`Move ${prod.title} down`}
                                        onClick={() => void handleMoveBusinessProduct(idx, 1)}
                                      >
                                        <ArrowDown size={12} />
                                      </button>
                                      <button
                                        type="button"
                                        className="remove-photo"
                                        onClick={() => startEditProduct(prod)}
                                      >
                                        <Pencil size={11} /> Edit
                                      </button>
                                      <button
                                        type="button"
                                        className="remove-photo danger"
                                        disabled={deletingProductId === prod.id}
                                        onClick={() => void handleDeleteBusinessProduct(prod)}
                                      >
                                        <Trash2 size={11} />{' '}
                                        {deletingProductId === prod.id ? '...' : 'Delete'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {selectedGroupOccasions.length > 0 && (
                    <div className="group-celebrations-card" role="region" aria-label="Today's Celebrations">
                      <div className="group-celebrations-head">
                        <Cake size={15} />
                        <span>Today&apos;s Celebrations ({selectedGroupOccasions.length})</span>
                      </div>
                      <div className="group-celebrations-list">
                        {selectedGroupOccasions.map((occ, idx) => {
                          const label = formatOccasionLabel(occ);
                          return (
                            <div
                              className="group-celebration-row"
                              key={`${occ.user_id}-${occ.occasion_type}-${occ.occasion_label}-${idx}`}
                            >
                              <div className="group-celebration-info">
                                <strong>
                                  Today is {occ.display_name}&apos;s {label}
                                </strong>
                                <span className="group-celebration-badge">{label}</span>
                              </div>
                              {(!isBusinessGroup || isSelectedExactOwner) && (
                                <button
                                  type="button"
                                  className="share-chip group-wish-btn"
                                  onClick={() => handlePrefillWish(occ)}
                                >
                                  <Sparkles size={12} /> Post wish
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(!isBusinessGroup || isSelectedExactOwner) && (
                    <>
                  <div className="groups-section-title">
                    {isBusinessGroup ? `Post an update to ${selectedGroup.name}` : `Post a moment to ${selectedGroup.name}`}
                  </div>
                  <form className="group-moment-composer" onSubmit={(e) => void handlePostGroupMoment(e)}>
                    <div className="group-moment-row">
                      <input
                        ref={composerTitleRef}
                        type="text"
                        placeholder="Moment title (e.g. Sunday dinner)"
                        value={momentTitle}
                        onChange={(e) => setMomentTitle(e.target.value)}
                        style={getMomentTextInlineStyle(momentTextStyle, 'title')}
                      />
                      <select
                        aria-label="Moment category"
                        value={momentCategory}
                        onChange={(e) => setMomentCategory(e.target.value as EventCategory)}
                      >
                        {GROUP_CATEGORIES.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="group-moment-row">
                      <input
                        type="date"
                        aria-label="Moment date"
                        value={momentDate}
                        onChange={(e) => setMomentDate(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="Location (optional)"
                        value={momentLocation}
                        onChange={(e) => setMomentLocation(e.target.value)}
                      />
                    </div>
                    <textarea
                      ref={composerStoryRef}
                      rows={3}
                      placeholder="Write a shared memory for this group..."
                      value={momentStory}
                      onChange={(e) => setMomentStory(e.target.value)}
                      style={getMomentTextInlineStyle(momentTextStyle, 'story')}
                    />
                    <TextStyleToolbar value={momentTextStyle} onChange={setMomentTextStyle} />
                    <div className="group-prime-tools-row">
                      {canUseMemes ? (
                        <button
                          type="button"
                          className={`share-chip ${composerToolTab === 'meme' ? 'active' : ''}`}
                          onClick={() => setComposerToolTab((t) => (t === 'meme' ? '' : 'meme'))}
                        >
                          <Smile size={12} /> Meme Card
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="prime-lock-badge"
                          onClick={() => onOpenPlans?.()}
                          title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) for Meme Cards`}
                        >
                          <Smile size={12} /> Meme Card <Crown size={11} /> PRIME · ₹{primeYearlyPriceInr}/yr
                        </button>
                      )}

                      <button
                        type="button"
                        className={`share-chip ${composerToolTab === 'emoji' ? 'active' : ''}`}
                        onClick={() => setComposerToolTab((t) => (t === 'emoji' ? '' : 'emoji'))}
                      >
                        🎉 Emoji
                      </button>

                      <button
                        type="button"
                        className={`share-chip ${composerToolTab === 'sticker' ? 'active' : ''}`}
                        onClick={() => setComposerToolTab((t) => (t === 'sticker' ? '' : 'sticker'))}
                      >
                        <Sparkles size={12} /> Stickers
                      </button>

                      {canUseAi ? (
                        <button
                          type="button"
                          className={`share-chip ${composerToolTab === 'ai' ? 'active' : ''}`}
                          onClick={openComposerAiSuggestions}
                        >
                          <Wand2 size={12} /> AI Suggest
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="prime-lock-badge"
                          onClick={() => onOpenPlans?.()}
                          title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) for AI Caption & Wish Suggestions`}
                        >
                          <Wand2 size={12} /> AI Suggest <Crown size={11} /> PRIME · ₹{primeYearlyPriceInr}/yr
                        </button>
                      )}
                    </div>

                    {composerToolTab === 'emoji' && (
                      <div className="prime-tool-drawer">
                        <div className="prime-tool-head">
                          <strong>Insert Emoji into Story</strong>
                          <button type="button" className="remove-photo" onClick={() => setComposerToolTab('')}>
                            Close
                          </button>
                        </div>
                        <div className="emoji-picker-grid">
                          {GROUP_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              className="emoji-picker-btn"
                              onClick={() =>
                                insertTextAtCursor(composerStoryRef.current, momentStory, em, setMomentStory)
                              }
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {composerToolTab === 'sticker' && (
                      <div className="prime-tool-drawer">
                        <div className="prime-tool-head">
                          <strong>Attach a Celebration Sticker Card</strong>
                          <button type="button" className="remove-photo" onClick={() => setComposerToolTab('')}>
                            Close
                          </button>
                        </div>
                        <div className="sticker-picker-grid">
                          {STICKER_BADGES.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              className="sticker-picker-card"
                              style={{ background: `linear-gradient(135deg, ${st.bgStart}, ${st.bgEnd})` }}
                              disabled={generatingStickerId === st.id}
                              onClick={() => void handleAttachStickerPng(st)}
                            >
                              <span className="sticker-picker-emoji">{st.emoji}</span>
                              <strong>{st.label}</strong>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {canUseMemes && composerToolTab === 'meme' && (
                      <div className="prime-tool-drawer">
                        <div className="prime-tool-head">
                          <strong>Meme &amp; Celebration Card Generator</strong>
                          <button type="button" className="remove-photo" onClick={() => setComposerToolTab('')}>
                            Close
                          </button>
                        </div>
                        <div className="meme-template-pills">
                          {MEME_TEMPLATES.map((tpl) => (
                            <button
                              type="button"
                              key={tpl.id}
                              className={`share-chip ${memeTemplateId === tpl.id ? 'active' : ''}`}
                              onClick={() => {
                                setMemeTemplateId(tpl.id);
                                setMemeTopText(tpl.defaultTop);
                                setMemeBottomText(tpl.defaultBottom);
                              }}
                            >
                              {tpl.category}
                            </button>
                          ))}
                        </div>
                        {(() => {
                          const tpl = getMemeTemplateById(memeTemplateId);
                          return (
                            <div
                              className="styled-meme-card"
                              style={{ background: `linear-gradient(135deg, ${tpl.bgStart}, ${tpl.bgEnd})` }}
                            >
                              <span className="styled-meme-kicker" style={{ color: tpl.accent }}>
                                ✦ {tpl.category.toUpperCase()} ✦
                              </span>
                              <strong className="styled-meme-top">{memeTopText || tpl.defaultTop}</strong>
                              <span className="styled-meme-bottom">{memeBottomText || tpl.defaultBottom}</span>
                            </div>
                          );
                        })()}
                        <div className="group-moment-row">
                          <input
                            type="text"
                            placeholder="Top caption text"
                            value={memeTopText}
                            onChange={(e) => setMemeTopText(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Bottom caption text"
                            value={memeBottomText}
                            onChange={(e) => setMemeBottomText(e.target.value)}
                          />
                        </div>
                        <div className="prime-tool-actions">
                          <button
                            type="button"
                            className="button button-dark"
                            disabled={generatingMemePng}
                            onClick={() => void handleAttachMemePng()}
                          >
                            <Smile size={13} /> {generatingMemePng ? 'Rendering PNG...' : 'Attach Meme Card PNG'}
                          </button>
                        </div>
                      </div>
                    )}

                    {canUseAi && composerToolTab === 'ai' && (
                      <div className="prime-tool-drawer">
                        <div className="prime-tool-head">
                          <strong>AI Caption &amp; Wish Suggestions</strong>
                          <button type="button" className="remove-photo" onClick={() => setComposerToolTab('')}>
                            Close
                          </button>
                        </div>
                        <div className="group-invite-join">
                          <input
                            type="text"
                            placeholder="Keywords (e.g. beach trip, batch 2018, birthday cake)"
                            value={aiKeywords}
                            onChange={(e) => setAiKeywords(e.target.value)}
                          />
                          <button type="button" className="share-chip" onClick={refreshComposerAiSuggestions}>
                            <Wand2 size={12} /> Refresh ideas
                          </button>
                        </div>
                        <div className="ai-suggestions-list">
                          {composerAiDrafts.map((draft, idx) => (
                            <div className="ai-suggestion-card" key={`${draft.label}-${idx}`}>
                              <div className="ai-suggestion-top">
                                <span>{draft.label}</span>
                                <button
                                  type="button"
                                  className="share-chip"
                                  onClick={() => {
                                    setMomentTitle(draft.title);
                                    setMomentStory(draft.body);
                                    setComposerToolTab('');
                                    setNotice('Inserted AI draft into your moment composer.');
                                  }}
                                >
                                  Use draft
                                </button>
                              </div>
                              <strong>{draft.title}</strong>
                              <p>{draft.body}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {momentAttachments.length > 0 && (
                      <div className="group-queued-grid">
                        {momentAttachments.map((att) => (
                          <div className="group-queued-item" key={att.id}>
                            {att.kind === 'image' && <img src={att.previewUrl} alt={att.file.name} loading="lazy" />}
                            {att.kind === 'video' && (
                              <div className="group-queued-badge">
                                <Film size={18} />
                                <span>MP4</span>
                              </div>
                            )}
                            {att.kind !== 'image' && att.kind !== 'video' && (
                              <div className="group-queued-badge">
                                <FileText size={18} />
                                <span>{attachmentBadgeLabel(att.kind)}</span>
                              </div>
                            )}
                            <div className="group-queued-meta">
                              <strong title={att.file.name}>{att.file.name}</strong>
                              <span>{formatBytes(att.file.size)}</span>
                            </div>
                            <button
                              type="button"
                              className="group-queued-remove"
                              aria-label={`Remove ${att.file.name}`}
                              onClick={() => removeQueuedAttachment(att.id)}
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="group-moment-actions">
                      <label className="upload-button">
                        <Upload size={13} />{' '}
                        {momentAttachments.length > 0
                          ? `Add more files (${momentAttachments.length} selected)`
                          : `Attach photos, ${planLimit.can_upload_videos ? 'MP4, ' : ''}PDF, Word, or Excel (max ${formatBytes(maxGroupFileBytes)} each)`}
                        <input
                          type="file"
                          multiple
                          accept="image/*,video/mp4,application/pdf,.doc,.docx,.xls,.xlsx"
                          onChange={(e) => {
                            const input = e.currentTarget;
                            handlePickMomentFiles(input.files);
                            input.value = '';
                          }}
                        />
                      </label>
                      <button type="submit" className="button button-dark" disabled={postingMoment}>
                        <Plus size={14} /> {postingMoment ? 'Posting...' : 'Post group moment'}
                      </button>
                    </div>
                  </form>
                    </>
                  )}

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Members ({members.length})
                  </div>
                  {detailsLoading && members.length === 0 ? (
                    <p className="groups-muted">Loading members...</p>
                  ) : members.length === 0 ? (
                    <p className="groups-muted">Member roster unavailable.</p>
                  ) : (
                    <div className="group-members-list">
                      {members.map((m) => {
                        const avatarSrc = m.avatar_url ? memberAvatarUrls[m.avatar_url] ?? '' : '';
                        const nameLabel = m.display_name || m.email || 'Member';
                        const canBlock = isSelectedExactOwner && m.role !== 'owner' && m.user_id !== userId;
                        const confirming = confirmBlockUserId === m.user_id;
                        return (
                          <div className="group-member-chip" key={m.user_id}>
                            <div className="group-member-avatar">
                              {avatarSrc ? <img src={avatarSrc} alt="" loading="lazy" /> : <UserIcon size={13} />}
                            </div>
                            <div className="group-member-info">
                              <strong>{nameLabel}</strong>
                              {m.display_name && m.email && <span>{m.email}</span>}
                            </div>
                            <em className={`group-member-role role-${m.role}`}>{m.role.toUpperCase()}</em>
                            {canBlock &&
                              (confirming ? (
                                <div className="group-block-confirm">
                                  <button
                                    type="button"
                                    className="remove-photo block-danger-btn"
                                    disabled={blockingUserId === m.user_id}
                                    onClick={() => void handleBlockMember(m.user_id)}
                                  >
                                    {blockingUserId === m.user_id ? 'Blocking...' : 'Confirm block'}
                                  </button>
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    onClick={() => setConfirmBlockUserId('')}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="remove-photo"
                                  onClick={() => setConfirmBlockUserId(m.user_id)}
                                  title={`Block ${nameLabel}`}
                                >
                                  <Ban size={11} /> Block
                                </button>
                              ))}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isSelectedExactOwner && (
                    <div className="group-moderation-section">
                      <div className="groups-section-title">
                        Reported Messages ({openReports.length})
                      </div>
                      {openReports.length === 0 ? (
                        <p className="groups-muted">No open reports in this group.</p>
                      ) : (
                        <div className="group-moderation-list">
                          {openReports.map((rep) => {
                            const target = resolveReportTarget(rep);
                            const reporterLabel = rep.reporter_id
                              ? resolveAuthor(rep.reporter_id).label
                              : 'Group member';
                            const canBlockAuthor = Boolean(target.authorId && target.authorId !== userId);
                            const busy = moderatingReportId === rep.id;
                            return (
                              <div className="group-moderation-card" key={rep.id}>
                                <div className="group-moderation-meta">
                                  <span className="group-moderation-type">{target.kind}</span>
                                  <span>
                                    Reported by <strong>{reporterLabel}</strong>
                                  </span>
                                  <span className="group-moderation-reason">Reason: {rep.reason}</span>
                                  {rep.created_at && <span>{formatReplyTime(rep.created_at)}</span>}
                                </div>
                                <p className="group-moderation-preview">
                                  {target.preview.length > 220
                                    ? `${target.preview.slice(0, 220)}…`
                                    : target.preview}
                                </p>
                                <div className="group-moderation-actions">
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    disabled={busy}
                                    onClick={() => void handleModerationAction(rep, 'delete')}
                                  >
                                    <Trash2 size={11} /> Delete content
                                  </button>
                                  <button
                                    type="button"
                                    className="remove-photo danger"
                                    disabled={busy || !canBlockAuthor}
                                    title={
                                      canBlockAuthor
                                        ? 'Delete content and block the author'
                                        : 'Author unavailable or is the group owner'
                                    }
                                    onClick={() => void handleModerationAction(rep, 'delete_block')}
                                  >
                                    <Ban size={11} /> Delete &amp; block author
                                  </button>
                                  <button
                                    type="button"
                                    className="share-chip"
                                    disabled={busy}
                                    onClick={() => void handleModerationAction(rep, 'dismiss')}
                                  >
                                    Dismiss
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {isSelectedExactOwner && (
                    <div className="group-blocked-section">
                      <div className="groups-section-title" style={{ marginTop: 14 }}>
                        Blocked users ({blockedUsers.length})
                      </div>
                      {blockedUsers.length === 0 ? (
                        <p className="groups-muted">No blocked users in this group.</p>
                      ) : (
                        <div className="group-blocked-list">
                          {blockedUsers.map((b) => {
                            const label = knownUserLabels[b.user_id] || `User ${b.user_id.slice(0, 8)}...`;
                            return (
                              <div className="group-blocked-row" key={b.user_id}>
                                <span>
                                  <Ban size={12} /> {label}
                                </span>
                                <button
                                  type="button"
                                  className="share-chip"
                                  disabled={unblockingUserId === b.user_id}
                                  onClick={() => void handleUnblockUser(b.user_id)}
                                >
                                  <ShieldCheck size={12} />{' '}
                                  {unblockingUserId === b.user_id ? 'Unblocking...' : 'Unblock'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="groups-section-title" style={{ marginTop: 18 }}>
                    Group moments ({groupMoments.length})
                  </div>
                  {detailsLoading ? (
                    <p className="groups-muted">Loading group moments...</p>
                  ) : groupMoments.length === 0 ? (
                    <p className="groups-muted">No moments posted in this group yet.</p>
                  ) : (
                    <div className="group-shared-feed">
                      {groupMoments.map((item) => {
                        const { moment, photos, replies } = item;
                        const canDelete = isSelectedExactOwner || moment.author_id === userId;
                        const { label: authorLabel, avatarSrc: authorAvatarSrc } = resolveAuthor(moment.author_id);
                        const momentLinkScan = inspectSuspiciousLinks(`${moment.title}\n${moment.story}`);

                        return (
                          <article
                            className={`group-moment-card ${momentLinkScan.isSuspicious ? 'has-suspicious-link' : ''}`}
                            key={moment.id}
                          >
                            <div className="group-shared-top">
                              <div className="group-shared-meta">
                                {categoryLabel(moment.category)}
                                {moment.happened_on ? ` · ${moment.happened_on}` : ''}
                                {moment.location_name ? (
                                  <>
                                    {' · '}
                                    <MapPin size={10} style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                                    {moment.location_name}
                                  </>
                                ) : null}
                              </div>
                              <div className="group-card-actions">
                                <button
                                  type="button"
                                  className="remove-photo"
                                  aria-label={`Open full details for ${moment.title}`}
                                  onClick={() => setLightboxState({ momentId: moment.id, attachmentIndex: 0 })}
                                >
                                  <Maximize2 size={12} /> View
                                </button>
                                {canDelete && (
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    aria-label={`Edit ${moment.title}`}
                                    onClick={() =>
                                      editingMomentId === moment.id
                                        ? cancelEditingMoment()
                                        : startEditingMoment(moment)
                                    }
                                  >
                                    <Pencil size={12} /> Edit
                                  </button>
                                )}
                                {moment.author_id !== userId &&
                                  (reportedTargetKeys[`moment:${moment.id}`] ? (
                                    <span className="reported-pill" aria-label="Moment reported">
                                      <Flag size={11} /> Reported
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="remove-photo report-trigger-btn"
                                      aria-label={`Report ${moment.title}`}
                                      onClick={() =>
                                        setReportPickerKey((prev) =>
                                          prev === `moment:${moment.id}` ? '' : `moment:${moment.id}`
                                        )
                                      }
                                    >
                                      <Flag size={12} /> Report
                                    </button>
                                  ))}
                                {canDelete && (
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    aria-label={`Delete ${moment.title}`}
                                    onClick={() => void handleDeleteGroupMoment(item)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {reportPickerKey === `moment:${moment.id}` && moment.author_id !== userId && (
                              <div className="report-reason-picker" role="group" aria-label="Report reason">
                                <span className="report-reason-label">Report:</span>
                                {REPORT_REASON_PRESETS.map((reason) => (
                                  <button
                                    key={reason}
                                    type="button"
                                    className="report-reason-chip"
                                    disabled={submittingReportKey === `moment:${moment.id}`}
                                    onClick={() => void handleSubmitReport({ momentId: moment.id }, reason)}
                                  >
                                    {reason}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  className="remove-photo"
                                  onClick={() => setReportPickerKey('')}
                                >
                                  Cancel
                                </button>
                              </div>
                            )}

                            {editingMomentId === moment.id && canDelete && (
                              <form
                                className="group-moment-edit-form"
                                onSubmit={(e) => void handleSaveMomentEdit(e, item)}
                              >
                                <div className="group-moment-row">
                                  <input
                                    type="text"
                                    placeholder="Moment title"
                                    value={editMomentTitle}
                                    onChange={(e) => setEditMomentTitle(e.target.value)}
                                  />
                                  <select
                                    value={editMomentCategory}
                                    onChange={(e) => setEditMomentCategory(e.target.value as EventCategory)}
                                  >
                                    {GROUP_CATEGORIES.map((c) => (
                                      <option key={c.value} value={c.value}>
                                        {c.label}
                                      </option>
                                    ))}
                                    {!GROUP_CATEGORIES.some((c) => c.value === editMomentCategory) && (
                                      <option value={editMomentCategory}>
                                        {categoryLabel(editMomentCategory)}
                                      </option>
                                    )}
                                  </select>
                                </div>
                                <div className="group-moment-row">
                                  <input
                                    type="date"
                                    value={editMomentDate}
                                    onChange={(e) => setEditMomentDate(e.target.value)}
                                  />
                                  <input
                                    type="text"
                                    placeholder="Location (optional)"
                                    value={editMomentLocation}
                                    onChange={(e) => setEditMomentLocation(e.target.value)}
                                  />
                                </div>
                                <textarea
                                  rows={3}
                                  placeholder="Update your story or celebration message..."
                                  value={editMomentStory}
                                  onChange={(e) => setEditMomentStory(e.target.value)}
                                  style={getMomentTextInlineStyle(editMomentTextStyle, 'story')}
                                />
                                <TextStyleToolbar
                                  value={editMomentTextStyle}
                                  onChange={setEditMomentTextStyle}
                                />

                                <div className="group-edit-attachments-box">
                                  <div className="group-edit-attachments-head">
                                    <strong>Attachments ({photos.length + editAttachments.length})</strong>
                                    <label className="upload-button">
                                      <Upload size={12} /> Add photos, MP4, PDF, Word, or Excel
                                      <input
                                        type="file"
                                        multiple
                                        accept="image/*,video/mp4,application/pdf,.doc,.docx,.xls,.xlsx"
                                        onChange={(e) => {
                                          const input = e.currentTarget;
                                          handlePickEditFiles(input.files);
                                          input.value = '';
                                        }}
                                      />
                                    </label>
                                  </div>

                                  {photos.length > 0 && (
                                    <div className="group-edit-files-list">
                                      {photos.map((att, idx) => {
                                        const url = momentPhotoUrls[att.storage_path] ?? '';
                                        const kind = getAttachmentKind(att.mime_type, att.storage_path);
                                        const name = att.caption || `Attachment ${idx + 1}`;
                                        return (
                                          <div className="group-edit-file-row" key={att.id}>
                                            <div className="group-edit-file-preview">
                                              {kind === 'image' && url ? (
                                                <img src={url} alt={name} loading="lazy" />
                                              ) : (
                                                <span className="group-edit-file-badge">
                                                  {attachmentBadgeLabel(kind)}
                                                </span>
                                              )}
                                              <div className="group-edit-file-meta">
                                                <strong title={name}>{name}</strong>
                                                <span>{formatBytes(att.size_bytes)}</span>
                                              </div>
                                            </div>
                                            <button
                                              type="button"
                                              className="remove-photo danger"
                                              disabled={removingEditPhotoId === att.id}
                                              onClick={() => void handleRemoveExistingEditAttachment(att)}
                                            >
                                              <Trash2 size={11} />{' '}
                                              {removingEditPhotoId === att.id ? 'Removing...' : 'Remove'}
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {editAttachments.length > 0 && (
                                    <div className="group-queued-grid">
                                      {editAttachments.map((att) => (
                                        <div className="group-queued-item" key={att.id}>
                                          {att.kind === 'image' ? (
                                            <img src={att.previewUrl} alt={att.file.name} loading="lazy" />
                                          ) : (
                                            <div className="group-queued-badge">
                                              {att.kind === 'video' ? <Film size={18} /> : <FileText size={18} />}
                                              <span>{attachmentBadgeLabel(att.kind)}</span>
                                            </div>
                                          )}
                                          <div className="group-queued-meta">
                                            <strong title={att.file.name}>{att.file.name}</strong>
                                            <span>New · {formatBytes(att.file.size)}</span>
                                          </div>
                                          <button
                                            type="button"
                                            className="group-queued-remove"
                                            aria-label={`Remove ${att.file.name}`}
                                            onClick={() => removeQueuedEditAttachment(att.id)}
                                          >
                                            <X size={12} />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                <div className="group-moment-edit-actions">
                                  <button
                                    type="submit"
                                    className="button button-dark"
                                    disabled={savingMomentEdit || repostingMomentId === moment.id}
                                  >
                                    {savingMomentEdit ? 'Saving...' : 'Save changes'}
                                  </button>
                                  <button
                                    type="button"
                                    className="share-chip"
                                    disabled={savingMomentEdit || repostingMomentId === moment.id}
                                    onClick={() => void handleRepostMoment(item, true)}
                                  >
                                    <Repeat2 size={12} />{' '}
                                    {repostingMomentId === moment.id ? 'Reposting...' : 'Repost to Top'}
                                  </button>
                                  <button
                                    type="button"
                                    className="remove-photo"
                                    onClick={cancelEditingMoment}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}

                            <button
                              type="button"
                              className="group-moment-title-btn"
                              onClick={() => setLightboxState({ momentId: moment.id, attachmentIndex: 0 })}
                            >
                              <h4 style={getMomentTextInlineStyle(moment.text_style, 'title')}>
                                {moment.title}
                              </h4>
                            </button>

                            <div className="group-moment-author">
                              <span className="group-author-avatar">
                                {authorAvatarSrc ? <img src={authorAvatarSrc} alt="" loading="lazy" /> : <UserIcon size={10} />}
                              </span>
                              <span>Shared by {authorLabel}</span>
                            </div>

                            {moment.story && (
                              <p
                                className="group-moment-story"
                                style={getMomentTextInlineStyle(moment.text_style, 'story')}
                                onClick={() => setLightboxState({ momentId: moment.id, attachmentIndex: 0 })}
                              >
                                {renderMessageTextWithLinks(
                                  moment.story,
                                  momentLinkScan.flagged,
                                  openMeetingByLink
                                )}
                              </p>
                            )}

                            {momentLinkScan.flagged && (
                              <div className="suspicious-link-warning" role="alert">
                                <span className="suspicious-red-dot" aria-hidden="true" />
                                <ShieldAlert size={14} className="suspicious-shield-icon" />
                                <div>
                                  <span>
                                    Warning: This message contains a suspicious or shortened link. Do not enter
                                    passwords, OTPs, or payment details.
                                  </span>
                                  {momentLinkScan.reasons.length > 0 && (
                                    <span className="suspicious-reasons-line">
                                      Flagged for: {momentLinkScan.reasons.join(' · ')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}

                            {photos.length > 0 && (
                              <div className="group-attachments-grid">
                                {photos.map((att, idx) => {
                                  const url = momentPhotoUrls[att.storage_path] ?? '';
                                  const kind = getAttachmentKind(att.mime_type, att.storage_path);
                                  if (!url) return null;

                                  if (kind === 'video') {
                                    return (
                                      <div className="group-attachment-tile group-attachment-video-wrap" key={att.id}>
                                        <video
                                          src={url}
                                          controls
                                          playsInline
                                          preload="none"
                                          className="group-attachment-video"
                                        />
                                        <button
                                          type="button"
                                          className="group-attachment-expand"
                                          onClick={() =>
                                            setLightboxState({ momentId: moment.id, attachmentIndex: idx })
                                          }
                                        >
                                          <Maximize2 size={11} /> Expand video
                                        </button>
                                      </div>
                                    );
                                  }

                                  if (kind !== 'image') {
                                    const badge = attachmentBadgeLabel(kind);
                                    const isPdf = kind === 'pdf';
                                    return (
                                      <div className="group-attachment-tile group-attachment-pdf-wrap" key={att.id}>
                                        <div className="group-pdf-info">
                                          <FileText size={16} />
                                          <span>
                                            <strong>{badge}</strong> · {att.caption || `Attachment ${idx + 1}`}
                                          </span>
                                        </div>
                                        <div className="group-pdf-actions">
                                          {isPdf && (
                                            <button
                                              type="button"
                                              className="share-chip"
                                              onClick={() =>
                                                setLightboxState({ momentId: moment.id, attachmentIndex: idx })
                                              }
                                            >
                                              <Maximize2 size={11} /> Preview
                                            </button>
                                          )}
                                          <a
                                            className="share-chip"
                                            href={url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            download={att.caption || `attachment-${idx + 1}`}
                                          >
                                            <Download size={11} /> {badge}
                                          </a>
                                        </div>
                                      </div>
                                    );
                                  }

                                  return (
                                    <button
                                      type="button"
                                      key={att.id}
                                      className="group-attachment-tile group-attachment-img-btn"
                                      onClick={() => setLightboxState({ momentId: moment.id, attachmentIndex: idx })}
                                      aria-label={`Enlarge photo ${idx + 1} of ${moment.title}`}
                                    >
                                      <img src={url} alt={att.caption || moment.title} loading="lazy" />
                                      <span className="group-attachment-zoom">
                                        <Maximize2 size={12} />
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <div className="group-replies-block">
                              <div className="group-replies-heading">
                                <MessageSquare size={11} /> Replies ({replies.length})
                              </div>
                              {replies.length > 0 && (
                                <div className="group-replies-list">
                                  {replies.map((rep) => {
                                    const { label: repAuthor } = resolveAuthor(rep.author_id);
                                    const canDeleteReply = isSelectedExactOwner || rep.author_id === userId;
                                    const replyScan = inspectSuspiciousLinks(rep.body);
                                    return (
                                      <div
                                        className={`group-reply-item ${replyScan.isSuspicious ? 'has-suspicious-link' : ''}`}
                                        key={rep.id}
                                      >
                                        <div className="group-reply-meta">
                                          {replyScan.flagged && (
                                            <span
                                              className="suspicious-red-dot"
                                              title="Suspicious link detected"
                                              aria-label="Suspicious link"
                                            />
                                          )}
                                          <strong>{repAuthor}</strong>
                                          <span>{formatReplyTime(rep.created_at)}</span>
                                          {rep.author_id !== userId &&
                                            (reportedTargetKeys[`reply:${rep.id}`] ? (
                                              <span className="reported-pill reported-pill-sm">
                                                <Flag size={10} /> Reported
                                              </span>
                                            ) : (
                                              <button
                                                type="button"
                                                className="group-reply-report"
                                                aria-label="Report reply"
                                                onClick={() =>
                                                  setReportPickerKey((prev) =>
                                                    prev === `reply:${rep.id}` ? '' : `reply:${rep.id}`
                                                  )
                                                }
                                              >
                                                <Flag size={10} /> Report
                                              </button>
                                            ))}
                                          {canDeleteReply && (
                                            <button
                                              type="button"
                                              className="group-reply-del"
                                              aria-label="Delete reply"
                                              onClick={() => void handleDeleteReply(rep.id)}
                                            >
                                              <Trash2 size={11} />
                                            </button>
                                          )}
                                        </div>
                                        {(() => {
                                          const parsedSticker = parseStickerReply(rep.body);
                                          if (parsedSticker) {
                                            return (
                                              <div
                                                className="styled-sticker-card"
                                                style={{
                                                  background: `linear-gradient(135deg, ${parsedSticker.bgStart}, ${parsedSticker.bgEnd})`,
                                                }}
                                              >
                                                <span className="sticker-picker-emoji">{parsedSticker.emoji}</span>
                                                <div>
                                                  <strong>{parsedSticker.label}</strong>
                                                  <span style={{ color: parsedSticker.accent }}>MOMENTS365DAYS STICKER</span>
                                                </div>
                                              </div>
                                            );
                                          }
                                          const parsedMeme = parseMemeReply(rep.body);
                                          if (!parsedMeme) {
                                            return (
                                              <p
                                                className="group-reply-body"
                                                style={getMomentTextInlineStyle(rep.text_style, 'reply')}
                                              >
                                                {renderMessageTextWithLinks(rep.body, replyScan.flagged)}
                                              </p>
                                            );
                                          }
                                          const tpl = getMemeTemplateById(parsedMeme.templateId);
                                          return (
                                            <div
                                              className="styled-meme-card styled-meme-card-sm"
                                              style={{
                                                background: `linear-gradient(135deg, ${tpl.bgStart}, ${tpl.bgEnd})`,
                                              }}
                                            >
                                              <span className="styled-meme-kicker" style={{ color: tpl.accent }}>
                                                ✦ {tpl.category.toUpperCase()} ✦
                                              </span>
                                              <strong className="styled-meme-top">{parsedMeme.topText}</strong>
                                              {parsedMeme.bottomText && (
                                                <span className="styled-meme-bottom">{parsedMeme.bottomText}</span>
                                              )}
                                            </div>
                                          );
                                        })()}
                                        {reportPickerKey === `reply:${rep.id}` && rep.author_id !== userId && (
                                          <div className="report-reason-picker" role="group" aria-label="Report reply reason">
                                            <span className="report-reason-label">Report:</span>
                                            {REPORT_REASON_PRESETS.map((reason) => (
                                              <button
                                                key={reason}
                                                type="button"
                                                className="report-reason-chip"
                                                disabled={submittingReportKey === `reply:${rep.id}`}
                                                onClick={() =>
                                                  void handleSubmitReport({ replyId: rep.id }, reason)
                                                }
                                              >
                                                {reason}
                                              </button>
                                            ))}
                                            <button
                                              type="button"
                                              className="remove-photo"
                                              onClick={() => setReportPickerKey('')}
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        )}
                                        {replyScan.flagged && (
                                          <div className="suspicious-link-warning suspicious-reply-warning" role="alert">
                                            <ShieldAlert size={13} className="suspicious-shield-icon" />
                                            <div>
                                              <span>
                                                Warning: This message contains a suspicious or shortened link. Do not
                                                enter passwords, OTPs, or payment details.
                                              </span>
                                              {replyScan.reasons.length > 0 && (
                                                <span className="suspicious-reasons-line">
                                                  Flagged for: {replyScan.reasons.join(' · ')}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              <form
                                className="group-reply-form"
                                onSubmit={(e) => void handleSendReply(e, moment.id)}
                              >
                                <textarea
                                  ref={(el) => {
                                    replyInputRefs.current[moment.id] = el;
                                  }}
                                  className="group-reply-textarea"
                                  rows={2}
                                  placeholder="Write a reply..."
                                  value={replyDrafts[moment.id] ?? ''}
                                  style={getMomentTextInlineStyle(
                                    replyTextStyles[moment.id] ?? DEFAULT_MOMENT_TEXT_STYLE,
                                    'reply'
                                  )}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({ ...prev, [moment.id]: e.target.value }))
                                  }
                                  onKeyDown={(e) => {
                                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                      e.preventDefault();
                                      e.currentTarget.form?.requestSubmit();
                                    }
                                  }}
                                />
                                <TextStyleToolbar
                                  compact
                                  value={replyTextStyles[moment.id] ?? DEFAULT_MOMENT_TEXT_STYLE}
                                  onChange={(nextStyle) =>
                                    setReplyTextStyles((prev) => ({ ...prev, [moment.id]: nextStyle }))
                                  }
                                />
                                <div className="group-reply-toolbar">
                                  <div className="group-reply-tools">
                                    <button
                                      type="button"
                                      className={`share-chip ${
                                        replyToolState?.momentId === moment.id && replyToolState.tab === 'emoji'
                                          ? 'active'
                                          : ''
                                      }`}
                                      title="Insert Emoji"
                                      onClick={() =>
                                        setReplyToolState((prev) =>
                                          prev?.momentId === moment.id && prev.tab === 'emoji'
                                            ? null
                                            : { momentId: moment.id, tab: 'emoji' }
                                        )
                                      }
                                    >
                                      🎉
                                    </button>
                                    <button
                                      type="button"
                                      className={`share-chip ${
                                        replyToolState?.momentId === moment.id && replyToolState.tab === 'sticker'
                                          ? 'active'
                                          : ''
                                      }`}
                                      title="Send Sticker Badge"
                                      onClick={() =>
                                        setReplyToolState((prev) =>
                                          prev?.momentId === moment.id && prev.tab === 'sticker'
                                            ? null
                                            : { momentId: moment.id, tab: 'sticker' }
                                        )
                                      }
                                    >
                                      <Sparkles size={11} /> Sticker
                                    </button>
                                    {canUseMemes ? (
                                      <button
                                        type="button"
                                        className={`share-chip ${
                                          replyToolState?.momentId === moment.id && replyToolState.tab === 'meme'
                                            ? 'active'
                                            : ''
                                        }`}
                                        title="Send a Meme or Celebration Card"
                                        onClick={() =>
                                          setReplyToolState((prev) =>
                                            prev?.momentId === moment.id && prev.tab === 'meme'
                                              ? null
                                              : { momentId: moment.id, tab: 'meme' }
                                          )
                                        }
                                      >
                                        <Smile size={11} /> Meme
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="prime-lock-badge prime-lock-sm"
                                        onClick={() => onOpenPlans?.()}
                                        title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) to send Meme Cards`}
                                      >
                                        <Crown size={10} /> PRIME
                                      </button>
                                    )}
                                    {canUseAi ? (
                                      <button
                                        type="button"
                                        className={`share-chip ${
                                          replyToolState?.momentId === moment.id && replyToolState.tab === 'ai'
                                            ? 'active'
                                            : ''
                                        }`}
                                        title="AI Reply Suggestions"
                                        onClick={() => openReplyAiSuggestions(moment.id, moment.title, moment.story)}
                                      >
                                        <Wand2 size={11} /> AI
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="prime-lock-badge prime-lock-sm"
                                        onClick={() => onOpenPlans?.()}
                                        title={`Upgrade to Prime (₹${primeYearlyPriceInr}/yr) for AI Reply Suggestions`}
                                      >
                                        <Wand2 size={10} /> PRIME
                                      </button>
                                    )}
                                  </div>
                                  <button
                                    type="submit"
                                    className="button button-dark group-reply-submit"
                                    disabled={postingReplyId === moment.id || !(replyDrafts[moment.id] ?? '').trim()}
                                  >
                                    <Send size={11} /> {postingReplyId === moment.id ? '...' : 'Reply'}
                                  </button>
                                </div>
                              </form>

                              {replyToolState?.momentId === moment.id && replyToolState.tab === 'emoji' && (
                                <div className="prime-tool-drawer prime-reply-drawer">
                                  <div className="emoji-picker-grid">
                                    {GROUP_EMOJIS.map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        className="emoji-picker-btn"
                                        onClick={() =>
                                          insertTextAtCursor(
                                            replyInputRefs.current[moment.id] ?? null,
                                            replyDrafts[moment.id] ?? '',
                                            em,
                                            (next) => setReplyDrafts((prev) => ({ ...prev, [moment.id]: next }))
                                          )
                                        }
                                      >
                                        {em}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {replyToolState?.momentId === moment.id && replyToolState.tab === 'sticker' && (
                                <div className="prime-tool-drawer prime-reply-drawer">
                                  <div className="sticker-picker-grid">
                                    {STICKER_BADGES.map((st) => (
                                      <button
                                        key={st.id}
                                        type="button"
                                        className="sticker-picker-card"
                                        style={{ background: `linear-gradient(135deg, ${st.bgStart}, ${st.bgEnd})` }}
                                        disabled={postingReplyId === moment.id}
                                        onClick={() => void handleSendStickerReply(moment.id, st.id)}
                                      >
                                        <span className="sticker-picker-emoji">{st.emoji}</span>
                                        <strong>{st.label}</strong>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {canUseMemes &&
                                replyToolState?.momentId === moment.id &&
                                replyToolState.tab === 'meme' && (
                                <div className="prime-tool-drawer prime-reply-drawer">
                                  <div className="meme-template-pills">
                                    {MEME_TEMPLATES.map((tpl) => (
                                      <button
                                        type="button"
                                        key={tpl.id}
                                        className={`share-chip ${replyMemeTemplateId === tpl.id ? 'active' : ''}`}
                                        onClick={() => {
                                          setReplyMemeTemplateId(tpl.id);
                                          setReplyMemeTop(tpl.defaultTop);
                                          setReplyMemeBottom(tpl.defaultBottom);
                                        }}
                                      >
                                        {tpl.category}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="group-moment-row">
                                    <input
                                      type="text"
                                      placeholder="Top caption"
                                      value={replyMemeTop}
                                      onChange={(e) => setReplyMemeTop(e.target.value)}
                                    />
                                    <input
                                      type="text"
                                      placeholder="Bottom caption"
                                      value={replyMemeBottom}
                                      onChange={(e) => setReplyMemeBottom(e.target.value)}
                                    />
                                  </div>
                                  <div className="prime-tool-actions">
                                    <button
                                      type="button"
                                      className="share-chip"
                                      disabled={postingReplyId === moment.id}
                                      onClick={() => void handleSendMemeReply(moment.id)}
                                    >
                                      <Smile size={11} /> Send Meme Card
                                    </button>
                                    <button
                                      type="button"
                                      className="remove-photo"
                                      onClick={() => setReplyToolState(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}

                              {canUseAi &&
                                replyToolState?.momentId === moment.id &&
                                replyToolState.tab === 'ai' && (
                                <div className="prime-tool-drawer prime-reply-drawer">
                                  <div className="ai-suggestions-list">
                                    {replyAiDrafts.map((draft, idx) => (
                                      <div className="ai-suggestion-card" key={`${draft.label}-${idx}`}>
                                        <div className="ai-suggestion-top">
                                          <span>{draft.label}</span>
                                          <button
                                            type="button"
                                            className="share-chip"
                                            onClick={() => {
                                              setReplyDrafts((prev) => ({ ...prev, [moment.id]: draft.body }));
                                              setReplyToolState(null);
                                            }}
                                          >
                                            Insert
                                          </button>
                                        </div>
                                        <p>{draft.body}</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {(selectedGroup.role === 'owner' || selectedGroup.role === 'admin') && (() => {
                    const commonCode = selectedGroup.common_invite_code?.trim() ?? '';
                    const commonInviteUrl = commonCode
                      ? `${window.location.origin}/invite/${commonCode}`
                      : '';
                    const commonShareBody = commonInviteUrl
                      ? `You're invited to join "${selectedGroup.name}" on Moments365days!\n\nOpen this group invite link: ${commonInviteUrl}\nOr paste group code: ${commonCode}`
                      : '';
                    const commonWaHref = commonShareBody
                      ? `https://wa.me/?text=${encodeURIComponent(commonShareBody)}`
                      : '';
                    const commonMailHref = commonShareBody
                      ? `mailto:?subject=${encodeURIComponent(
                          `Join "${selectedGroup.name}" on Moments365days`
                        )}&body=${encodeURIComponent(commonShareBody)}`
                      : '';

                    return (
                    <>
                      <div className="groups-section-title" style={{ marginTop: 18 }}>
                        Invite members
                      </div>

                      <div className="common-invite-card">
                        <div className="common-invite-head">
                          <strong>Common Group Invite Link</strong>
                          <span>Share one reusable link with family, classmates, or friends—no email needed.</span>
                        </div>
                        {commonInviteUrl ? (
                          <>
                            <div className="invite-code-line">
                              <span>Link:</span> <code>{commonInviteUrl}</code>
                            </div>
                            <div className="invite-code-line">
                              <span>Code:</span> <code>{commonCode}</code>
                            </div>
                            <div className="invite-row-actions">
                              <button
                                type="button"
                                className="share-chip"
                                onClick={() => void copyText(commonInviteUrl, 'common-link')}
                              >
                                {copiedId === 'common-link' ? <Check size={12} /> : <Copy size={12} />}
                                {copiedId === 'common-link' ? 'Copied link' : 'Copy link'}
                              </button>
                              <a
                                className="share-chip"
                                href={commonWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Share via WhatsApp
                              </a>
                              <a className="share-chip" href={commonMailHref}>
                                Share via Email
                              </a>
                              {isSelectedExactOwner && (
                                <button
                                  type="button"
                                  className="share-chip"
                                  disabled={regeneratingCommonCode}
                                  onClick={() => void handleRegenerateCommonCode()}
                                >
                                  <RefreshCw size={12} />{' '}
                                  {regeneratingCommonCode ? 'Rotating...' : 'Regenerate link'}
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="invite-row-actions" style={{ marginTop: 6 }}>
                            {isSelectedExactOwner ? (
                              <button
                                type="button"
                                className="button button-dark"
                                disabled={regeneratingCommonCode}
                                onClick={() => void handleRegenerateCommonCode()}
                              >
                                <RefreshCw size={13} />{' '}
                                {regeneratingCommonCode ? 'Generating...' : 'Generate common invite link'}
                              </button>
                            ) : (
                              <span className="groups-muted">Common invite link unavailable for this group.</span>
                            )}
                          </div>
                        )}
                      </div>

                      <details className="optional-individual-invite">
                        <summary>Optional: Create individual email invite</summary>
                        <p className="groups-muted" style={{ margin: '8px 0' }}>
                          Generate a single-recipient invite token tracked below (no automatic server email is sent).
                        </p>
                        <form className="group-invite-join" onSubmit={(e) => void handleSendInvite(e)}>
                          <input
                            type="email"
                            placeholder="friend@example.com"
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            required
                          />
                          <button type="submit" className="button button-dark" disabled={inviting}>
                            <Mail size={13} /> {inviting ? 'Creating...' : 'Create invite'}
                          </button>
                        </form>
                      </details>
                      {invites.length > 0 && (
                        <div className="invites-list">
                          {invites.map((inv) => {
                            const inviteLink = `${window.location.origin}/invite/${inv.invite_token}`;
                            const shareBody = `You're invited to join "${selectedGroup.name}" on Moments365days!\n\nOpen this invite link: ${inviteLink}\nOr paste invite token: ${inv.invite_token}`;
                            const waHref = `https://wa.me/?text=${encodeURIComponent(shareBody)}`;
                            const mailHref = `mailto:${encodeURIComponent(inv.invited_email)}?subject=${encodeURIComponent(
                              `Join "${selectedGroup.name}" on Moments365days`
                            )}&body=${encodeURIComponent(shareBody)}`;
                            return (
                              <div className="invite-row invite-row-rich" key={inv.id}>
                                <div className="invite-row-meta">
                                  <div>
                                    <strong>{inv.invited_email}</strong>
                                    <span className="invite-status-pill">{inv.status}</span>
                                  </div>
                                  <div className="invite-code-line">
                                    <span>Link:</span> <code>{inviteLink}</code>
                                  </div>
                                  <div className="invite-code-line">
                                    <span>Token:</span> <code>{inv.invite_token}</code>
                                  </div>
                                </div>
                                <div className="invite-row-actions">
                                  <button
                                    type="button"
                                    className="share-chip"
                                    onClick={() => void copyText(inviteLink, `link-${inv.id}`)}
                                  >
                                    {copiedId === `link-${inv.id}` ? <Check size={12} /> : <Copy size={12} />}
                                    {copiedId === `link-${inv.id}` ? 'Copied link' : 'Copy link'}
                                  </button>
                                  <button
                                    type="button"
                                    className="share-chip"
                                    onClick={() => void copyText(inv.invite_token, `token-${inv.id}`)}
                                  >
                                    {copiedId === `token-${inv.id}` ? <Check size={12} /> : <Copy size={12} />}
                                    {copiedId === `token-${inv.id}` ? 'Copied token' : 'Copy token'}
                                  </button>
                                  <a
                                    className="share-chip"
                                    href={waHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    Send via WhatsApp
                                  </a>
                                  <a className="share-chip" href={mailHref}>
                                    Send via Email
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        )}
      </motion.div>

      {lightboxState && lightboxItem && (
        <div
          className="group-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.moment.title}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxState(null);
          }}
        >
          <div className="group-lightbox" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close"
              aria-label="Close moment viewer"
              onClick={() => setLightboxState(null)}
            >
              <X size={18} />
            </button>

            {lightboxItem.photos.length > 0 && (() => {
              const total = lightboxItem.photos.length;
              const safeIdx = Math.min(lightboxState.attachmentIndex, total - 1);
              const att = lightboxItem.photos[safeIdx];
              const url = momentPhotoUrls[att.storage_path] ?? '';
              const kind = getAttachmentKind(att.mime_type, att.storage_path);
              return (
                <div className="group-lightbox-media">
                  {kind === 'video' ? (
                    <video
                      key={url}
                      src={url}
                      controls
                      playsInline
                      preload="none"
                      className="group-lightbox-video"
                    />
                  ) : kind === 'pdf' ? (
                    <div className="group-lightbox-pdf-wrap">
                      <iframe src={url} title={att.caption || lightboxItem.moment.title} />
                      <a
                        className="button button-light"
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={att.caption || 'document.pdf'}
                      >
                        <ExternalLink size={14} /> Open / Download PDF
                      </a>
                    </div>
                  ) : kind !== 'image' ? (
                    <div className="group-lightbox-pdf-wrap" style={{ justifyContent: 'center', padding: 24 }}>
                      <div className="group-pdf-info" style={{ color: '#fff', justifyContent: 'center' }}>
                        <FileText size={28} />
                        <span>
                          <strong>{attachmentBadgeLabel(kind)}</strong> · {att.caption || lightboxItem.moment.title}
                        </span>
                      </div>
                      <a
                        className="button button-light"
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={att.caption || 'attachment'}
                      >
                        <Download size={14} /> Download {attachmentBadgeLabel(kind)}
                      </a>
                    </div>
                  ) : (
                    <img
                      key={url}
                      src={url}
                      alt={att.caption || lightboxItem.moment.title}
                      loading="lazy"
                    />
                  )}

                  {total > 1 && (
                    <div className="group-lightbox-nav">
                      <button
                        type="button"
                        aria-label="Previous attachment"
                        onClick={() =>
                          setLightboxState((prev) =>
                            prev ? { ...prev, attachmentIndex: (safeIdx - 1 + total) % total } : null
                          )
                        }
                      >
                        <ArrowLeft size={16} />
                      </button>
                      <span>
                        {pad2(safeIdx + 1)} / {pad2(total)}
                      </span>
                      <button
                        type="button"
                        aria-label="Next attachment"
                        onClick={() =>
                          setLightboxState((prev) =>
                            prev ? { ...prev, attachmentIndex: (safeIdx + 1) % total } : null
                          )
                        }
                      >
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="group-lightbox-details">
              <div className="group-shared-meta">
                {categoryLabel(lightboxItem.moment.category)}
                {lightboxItem.moment.happened_on ? ` · ${lightboxItem.moment.happened_on}` : ''}
                {lightboxItem.moment.location_name ? ` · ${lightboxItem.moment.location_name}` : ''}
              </div>
              <h3 style={getMomentTextInlineStyle(lightboxItem.moment.text_style, 'title')}>
                {lightboxItem.moment.title}
              </h3>
              <div className="group-moment-author">
                <span>Shared by {resolveAuthor(lightboxItem.moment.author_id).label}</span>
              </div>
              {lightboxItem.moment.story && (
                <p
                  className="group-lightbox-story"
                  style={getMomentTextInlineStyle(lightboxItem.moment.text_style, 'story')}
                >
                  {renderMessageTextWithLinks(
                    lightboxItem.moment.story,
                    inspectSuspiciousLinks(
                      `${lightboxItem.moment.title}\n${lightboxItem.moment.story}`
                    ).flagged,
                    openMeetingByLink
                  )}
                </p>
              )}
              {(() => {
                const scan = inspectSuspiciousLinks(`${lightboxItem.moment.title}\n${lightboxItem.moment.story}`);
                if (!scan.flagged) return null;
                return (
                  <div className="suspicious-link-warning" style={{ marginTop: 12 }} role="alert">
                    <span className="suspicious-red-dot" aria-hidden="true" />
                    <ShieldAlert size={14} className="suspicious-shield-icon" />
                    <div>
                      <span>
                        Warning: This message contains a suspicious or shortened link. Do not enter passwords, OTPs, or
                        payment details.
                      </span>
                      {scan.reasons.length > 0 && (
                        <span className="suspicious-reasons-line">
                          Flagged for: {scan.reasons.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {bannerLightboxOpen && selectedGroupBannerUrl && selectedGroup && (
        <div
          className="group-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedGroup.name} cover banner`}
          onClick={(e) => {
            e.stopPropagation();
            setBannerLightboxOpen(false);
          }}
        >
          <div className="group-lightbox group-banner-lightbox" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="lightbox-close"
              aria-label="Close banner viewer"
              onClick={() => setBannerLightboxOpen(false)}
            >
              <X size={18} />
            </button>
            <div className="group-lightbox-media">
              <img
                src={selectedGroupBannerUrl}
                alt={`${selectedGroup.name} full cover banner`}
                className="group-banner-lightbox-img"
                loading="lazy"
              />
            </div>
            <div className="group-lightbox-details">
              <div className="group-shared-meta">{categoryLabel(selectedGroup.category)} CIRCLE BANNER</div>
              <h3>{selectedGroup.name}</h3>
            </div>
          </div>
        </div>
      )}

      {joinedMeeting && selectedGroup && (
        <GroupCallModal
          meeting={joinedMeeting}
          group={selectedGroup}
          currentUserId={userId}
          currentUserDisplayName={profile.display_name || profile.email || 'You'}
          currentUserAvatarUrl={resolveAuthor(userId).avatarSrc}
          isGroupOwner={isSelectedExactOwner}
          maxCallMinutes={primeMaxCallMinutes}
          canUploadVideos={planLimit.can_upload_videos}
          maxFileSizeBytes={maxGroupFileBytes}
          resolveParticipant={resolveAuthor}
          onEndMeeting={(meetingId, reason) => handleEndMeeting(meetingId, reason)}
          onLeave={(reason) => {
            setJoinedMeeting(null);
            if (reason) {
              setNotice(reason);
            }
          }}
          onOpenMeetingLink={(gid, mid) => void openMeetingByLink(gid, mid)}
        />
      )}
    </motion.div>
  );
}
