export type PlanTier = 'free' | 'pro' | 'prime';
export type MomentScope = 'yearly' | 'short_term';
export type EventCategory =
  | 'personal'
  | 'travel'
  | 'birthday'
  | 'marriage'
  | 'family'
  | 'relatives'
  | 'office_event'
  | 'festival'
  | 'classmates'
  | 'alumni'
  | 'business'
  | 'other';
export type GroupRole = 'owner' | 'admin' | 'member';
export type GroupType = 'social' | 'business';

export const EVENT_CATEGORIES: { value: EventCategory; label: string }[] = [
  { value: 'personal', label: 'Personal' },
  { value: 'travel', label: 'Travel' },
  { value: 'birthday', label: 'Birthday' },
  { value: 'marriage', label: 'Marriage' },
  { value: 'family', label: 'Family' },
  { value: 'relatives', label: 'Relatives' },
  { value: 'office_event', label: 'Office Event' },
  { value: 'festival', label: 'Festival' },
  { value: 'classmates', label: 'Classmates' },
  { value: 'alumni', label: 'Alumni' },
  { value: 'business', label: 'Business' },
  { value: 'other', label: 'Other' },
];

export const GROUP_CATEGORIES: { value: EventCategory; label: string }[] = [
  { value: 'personal', label: 'Personal' },
  { value: 'travel', label: 'Travel' },
  { value: 'family', label: 'Family' },
  { value: 'relatives', label: 'Relatives' },
  { value: 'office_event', label: 'Office Event' },
  { value: 'festival', label: 'Festival' },
  { value: 'classmates', label: 'Classmates' },
  { value: 'alumni', label: 'Alumni' },
  { value: 'other', label: 'Other' },
];

export const MOMENT_SCOPES: { value: MomentScope; label: string }[] = [
  { value: 'yearly', label: 'Yearly' },
  { value: 'short_term', label: 'Short-term' },
];

export interface PlanLimitRow {
  tier: PlanTier;
  storage_limit_bytes: number;
  max_private_groups: number;
  can_create_groups: boolean;
  monthly_price_inr: number;
  yearly_price_inr: number;
  original_yearly_price_inr: number;
  can_set_group_banner: boolean;
  can_host_group_meetings: boolean;
  can_use_group_memes: boolean;
  can_use_ai_suggestions: boolean;
  max_call_minutes: number;
  can_upload_videos: boolean;
  max_file_size_bytes: number;
}

export const DEFAULT_PLAN_LIMITS: Record<PlanTier, PlanLimitRow> = {
  free: {
    tier: 'free',
    storage_limit_bytes: 50 * 1024 * 1024,
    max_private_groups: 0,
    can_create_groups: false,
    monthly_price_inr: 0,
    yearly_price_inr: 0,
    original_yearly_price_inr: 0,
    can_set_group_banner: false,
    can_host_group_meetings: false,
    can_use_group_memes: false,
    can_use_ai_suggestions: false,
    max_call_minutes: 0,
    can_upload_videos: false,
    max_file_size_bytes: 5 * 1024 * 1024,
  },
  pro: {
    tier: 'pro',
    storage_limit_bytes: 1024 * 1024 * 1024,
    max_private_groups: 5,
    can_create_groups: true,
    monthly_price_inr: 39,
    yearly_price_inr: 365,
    original_yearly_price_inr: 730,
    can_set_group_banner: true,
    can_host_group_meetings: false,
    can_use_group_memes: false,
    can_use_ai_suggestions: false,
    max_call_minutes: 0,
    can_upload_videos: true,
    max_file_size_bytes: 15 * 1024 * 1024,
  },
  prime: {
    tier: 'prime',
    storage_limit_bytes: 10 * 1024 * 1024 * 1024,
    max_private_groups: 25,
    can_create_groups: true,
    monthly_price_inr: 79,
    yearly_price_inr: 749,
    original_yearly_price_inr: 1500,
    can_set_group_banner: true,
    can_host_group_meetings: true,
    can_use_group_memes: true,
    can_use_ai_suggestions: true,
    max_call_minutes: 60,
    can_upload_videos: true,
    max_file_size_bytes: 50 * 1024 * 1024,
  },
};

export interface OtherOccasion {
  label: string;
  date: string;
}

export interface ProfileRow {
  id: string;
  email: string;
  phone?: string | null;
  display_name: string | null;
  avatar_url: string | null;
  date_of_birth: string | null;
  marriage_anniversary: string | null;
  other_occasions: OtherOccasion[] | null;
  group_notifications_enabled: boolean | null;
  plan: PlanTier;
  storage_used_bytes: number;
  affiliate_code?: string | null;
  referred_by?: string | null;
  security_pin_hash?: string | null;
  pin_lock_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface AffiliateReferralRow {
  id: string;
  referrer_id: string;
  referred_user_id: string;
  referred_email?: string | null;
  plan_purchased?: string | null;
  status?: string | null;
  commission_inr: number;
  created_at: string;
}

export interface AffiliateSummary {
  totalInvitedSignups: number;
  convertedUpgrades: number;
  proConversions: number;
  primeConversions: number;
  totalCommissionInr: number;
  referrals: AffiliateReferralRow[];
}

export type PayoutStatus = 'pending' | 'approved' | 'paid' | 'rejected';

export interface AffiliatePayoutRequestRow {
  id: string;
  user_id: string;
  amount_inr: number;
  payout_method: 'upi' | 'bank';
  upi_id: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  account_holder_name?: string | null;
  status: PayoutStatus;
  created_at: string;
  processed_at?: string | null;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  plan: PlanTier;
  status: string;
  provider: string;
  provider_subscription_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  created_at: string;
}

export interface YearbookRow {
  id: string;
  owner_id: string;
  title: string;
  subtitle: string | null;
  year: number;
  scope: MomentScope;
  cover_photo_path: string | null;
  stat_1_value: string | null;
  stat_1_label: string | null;
  stat_2_value: string | null;
  stat_2_label: string | null;
  stat_3_value: string | null;
  stat_3_label: string | null;
  stat_4_value: string | null;
  stat_4_label: string | null;
  is_public: boolean;
  share_slug: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChapterRow {
  id: string;
  yearbook_id: string;
  owner_id: string;
  chapter_number: number;
  title: string;
  story: string | null;
  category: EventCategory;
  scope: MomentScope;
  location_name: string | null;
  happened_on: string | null;
  is_public: boolean;
  share_slug: string | null;
  created_at: string;
  updated_at: string;
}

export interface MomentPhotoRow {
  id: string;
  chapter_id: string;
  owner_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
  sort_order: number;
  created_at: string;
}

export interface PrivateGroupRow {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  category: EventCategory;
  group_type?: GroupType | null;
  avatar_path: string | null;
  banner_path?: string | null;
  common_invite_code?: string | null;
  created_at: string;
}

export const MAX_BUSINESS_GROUP_PRODUCTS = 15;

export type ProductContactMode = 'external' | 'whatsapp' | 'contact';

export interface GroupBusinessProductRow {
  id: string;
  group_id: string;
  owner_id: string;
  title: string;
  price_inr: number;
  description: string;
  photo_path: string | null;
  external_buy_url: string;
  contact_mode: ProductContactMode;
  seller_contact: string;
  sort_order: number;
  created_at: string;
  updated_at?: string;
}

export type GroupMeetingMode = 'voice' | 'video';

export interface GroupMeetingRow {
  id: string;
  group_id: string;
  host_id: string;
  started_by?: string | null;
  invited_user_ids?: string[] | null;
  mode: GroupMeetingMode;
  room_slug: string;
  title?: string | null;
  status: string;
  started_at?: string | null;
  created_at: string;
  ended_at?: string | null;
}

export interface GroupMemberRow {
  group_id: string;
  user_id: string;
  role: GroupRole;
  joined_at: string;
}

export interface GroupInviteRow {
  id: string;
  group_id: string;
  invited_by: string;
  invited_email: string;
  invite_token: string;
  status: string;
  expires_at: string | null;
  created_at: string;
}

export type TextStyleWeight = 'bold' | 'normal';
export type TextStyleSize = 'small' | 'normal' | 'large';
export type TextStyleFont = 'sans' | 'serif' | 'mono';

export interface MomentTextStyle {
  weight: TextStyleWeight;
  size: TextStyleSize;
  font: TextStyleFont;
  color: string;
}

export const DEFAULT_MOMENT_TEXT_STYLE: MomentTextStyle = {
  weight: 'normal',
  size: 'normal',
  font: 'sans',
  color: '#16111f',
};

export const TEXT_STYLE_COLOR_SWATCHES: { id: string; label: string; color: string }[] = [
  { id: 'ink', label: 'Bright Ink', color: '#16111f' },
  { id: 'gold', label: 'Gold', color: '#b45309' },
  { id: 'emerald', label: 'Emerald', color: '#047857' },
  { id: 'sky', label: 'Sky Blue', color: '#0369a1' },
  { id: 'rose', label: 'Rose', color: '#be123c' },
  { id: 'violet', label: 'Violet', color: '#6d28d9' },
];

export function normalizeMomentTextStyle(raw: unknown): MomentTextStyle | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const weight: TextStyleWeight = obj.weight === 'bold' ? 'bold' : 'normal';
  const size: TextStyleSize =
    obj.size === 'small' || obj.size === 'large' ? obj.size : 'normal';
  const font: TextStyleFont =
    obj.font === 'serif' || obj.font === 'mono' ? obj.font : 'sans';
  const rawColor = typeof obj.color === 'string' ? obj.color.trim() : '';
  const color =
    /^#[0-9a-fA-F]{3,8}$/.test(rawColor) && rawColor.toLowerCase() !== '#ffffff' && rawColor.toLowerCase() !== '#fff'
      ? rawColor
      : DEFAULT_MOMENT_TEXT_STYLE.color;
  return { weight, size, font, color };
}

export interface GroupMomentRow {
  id: string;
  group_id: string;
  author_id: string;
  title: string;
  story: string;
  category: EventCategory;
  location_name: string | null;
  happened_on: string | null;
  text_style?: MomentTextStyle | null;
  created_at: string;
}

export interface GroupMomentPhotoRow {
  id: string;
  moment_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
  sort_order: number;
  created_at: string;
}

export interface GroupMomentReplyRow {
  id: string;
  moment_id: string;
  author_id: string;
  body: string;
  text_style?: MomentTextStyle | null;
  created_at: string;
}

export interface GroupBlockedUserRow {
  id?: string;
  group_id: string;
  user_id: string;
  blocked_by?: string;
  created_at?: string;
}

export const REPORT_REASON_PRESETS = [
  'Suspicious link',
  'Scam / forward spam',
  'Harassment / unwanted',
  'Other',
] as const;

export type ReportReasonPreset = (typeof REPORT_REASON_PRESETS)[number];

export interface GroupContentReportRow {
  id: string;
  group_id: string;
  moment_id?: string | null;
  reply_id?: string | null;
  reporter_id?: string | null;
  reason: string;
  status: string;
  created_at?: string;
}

export type OccasionType = 'birthday' | 'marriage_anniversary' | 'other';

export interface GroupOccasionToday {
  group_id: string;
  group_name: string;
  user_id: string;
  display_name: string;
  occasion_type: OccasionType;
  occasion_label: string;
  event_date: string;
}

export type GroupMomentWithPhotos = {
  moment: GroupMomentRow;
  photos: GroupMomentPhotoRow[];
  replies: GroupMomentReplyRow[];
};

export type GroupRealtimeEvent =
  | {
      kind: 'moment_insert';
      groupId: string;
      moment: GroupMomentRow;
      ts: number;
    }
  | {
      kind: 'moment_photo_insert';
      groupId: string;
      photo: GroupMomentPhotoRow;
      ts: number;
    }
  | {
      kind: 'reply_insert';
      groupId: string;
      reply: GroupMomentReplyRow;
      ts: number;
    }
  | {
      kind: 'meeting_change';
      groupId: string;
      eventType: 'INSERT' | 'UPDATE' | 'DELETE';
      meeting: GroupMeetingRow;
      ts: number;
    };

export type Stat = { value: string; label: string; icon: string };

export type AttachmentKind = 'image' | 'video' | 'pdf' | 'word' | 'excel' | 'ppt' | 'file';

export interface ChapterAttachment {
  id?: string; // Cloud moment_photos.id or local photo UUID
  storagePath: string; // Cloud storage_path, IndexedDB key, /moments/... path, or pending:... key
  mimeType: string;
  sizeBytes?: number;
  name?: string;
  sortOrder: number;
}

export type Moment = {
  id?: string;
  month: string;
  date?: string;
  title: string;
  type: string;
  category: EventCategory;
  scope: MomentScope;
  locationName?: string;
  description: string;
  image: string; // Primary visual ref: IndexedDB key, /moments/... path, cloud storage_path, or pending:...
  photoId?: string; // Cloud moment_photos.id
  photoMimeType?: string;
  photoSizeBytes?: number;
  attachments?: ChapterAttachment[];
  isPublic?: boolean;
  shareSlug?: string;
  color: string;
  isNew?: boolean;
};

export type Story = {
  id?: string; // Cloud yearbooks.id
  name: string;
  year: string;
  scope: MomentScope;
  tagline: string;
  coverPhotoPath?: string | null;
  isPublic?: boolean;
  shareSlug?: string;
  stats: Stat[];
  moments: Moment[];
};

export type CloudYearbookBundle = {
  yearbook: YearbookRow;
  chapters: ChapterRow[];
  photos: MomentPhotoRow[];
};

export type GroupWithRole = PrivateGroupRow & {
  role: GroupRole;
};

export type GroupMemberProfile = {
  user_id: string;
  role: GroupRole;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  joined_at?: string;
};

export const MAX_GROUP_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const MAX_CHAPTER_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const CHAPTER_ATTACHMENT_ACCEPT =
  'image/*,video/mp4,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function getAttachmentKind(mimeType: string, pathOrName = ''): AttachmentKind {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerPath = (pathOrName || '').toLowerCase().split('?')[0];
  if (lowerMime.startsWith('video/') || lowerPath.endsWith('.mp4')) return 'video';
  if (lowerMime === 'application/pdf' || lowerPath.endsWith('.pdf')) return 'pdf';
  if (
    lowerMime === 'application/msword' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    /\.(docx?)$/i.test(lowerPath)
  ) {
    return 'word';
  }
  if (
    lowerMime === 'application/vnd.ms-excel' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    /\.(xlsx?)$/i.test(lowerPath)
  ) {
    return 'excel';
  }
  if (
    lowerMime === 'application/vnd.ms-powerpoint' ||
    lowerMime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    /\.(pptx?)$/i.test(lowerPath)
  ) {
    return 'ppt';
  }
  if (
    lowerMime.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|svg)$/i.test(lowerPath)
  ) {
    return 'image';
  }
  if (!lowerMime && !/\.[a-z0-9]{2,5}$/i.test(lowerPath)) {
    return 'image';
  }
  return 'file';
}

export function attachmentBadgeLabel(kind: AttachmentKind): string {
  switch (kind) {
    case 'word':
      return 'WORD';
    case 'excel':
      return 'EXCEL';
    case 'ppt':
      return 'PPT';
    case 'pdf':
      return 'PDF';
    case 'video':
      return 'MP4';
    case 'image':
      return 'PHOTO';
    default:
      return 'FILE';
  }
}

export function getAttachmentDisplayName(att: { name?: string; storagePath?: string }): string {
  if (att.name && att.name.trim()) return att.name.trim();
  const raw = att.storagePath ?? '';
  const clean = raw.split('?')[0];
  const segment = clean.split('/').pop() ?? '';
  return segment || 'Attachment';
}

export function getMomentAttachments(moment: Moment): ChapterAttachment[] {
  if (moment.attachments && moment.attachments.length > 0) {
    return moment.attachments;
  }
  if (moment.image) {
    return [
      {
        id: moment.photoId,
        storagePath: moment.image,
        mimeType: moment.photoMimeType ?? '',
        sizeBytes: moment.photoSizeBytes,
        sortOrder: 0,
      },
    ];
  }
  return [];
}

export function isSupportedGroupAttachment(file: File): boolean {
  return isSupportedChapterAttachment(file);
}

export function isSupportedChapterAttachment(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (
    mime.startsWith('image/') ||
    mime === 'video/mp4' ||
    mime === 'application/pdf' ||
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return true;
  }
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|svg|mp4|pdf|docx?|xlsx?|pptx?)$/i.test(file.name);
}

export function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, '0');
}

export function normalizeEventCategory(raw?: string | null): EventCategory {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower.includes('travel')) return 'travel';
  if (lower.includes('birth')) return 'birthday';
  if (lower.includes('marri') || lower.includes('wedd')) return 'marriage';
  if (lower.includes('family')) return 'family';
  if (lower.includes('relative')) return 'relatives';
  if (lower.includes('office') || lower.includes('work') || lower.includes('career')) return 'office_event';
  if (lower.includes('fest') || lower.includes('holiday')) return 'festival';
  if (lower.includes('classmate') || lower.includes('school') || lower.includes('college')) return 'classmates';
  if (lower.includes('alumni') || lower.includes('reunion')) return 'alumni';
  if (lower.includes('busi') || lower.includes('store') || lower.includes('shop')) return 'business';
  if (lower.includes('other') || lower.includes('creative')) return 'other';
  return 'personal';
}

export function categoryLabel(category: EventCategory): string {
  return EVENT_CATEGORIES.find((c) => c.value === category)?.label.toUpperCase() ?? 'PERSONAL';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function generateShareSlug(seed: string): string {
  const clean = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = crypto.randomUUID().slice(0, 6);
  return `${clean || 'moments'}-${rand}`;
}
