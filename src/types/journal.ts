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
  | 'other';
export type GroupRole = 'owner' | 'admin' | 'member';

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
}

export interface OtherOccasion {
  label: string;
  date: string;
}

export interface ProfileRow {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  date_of_birth: string | null;
  marriage_anniversary: string | null;
  other_occasions: OtherOccasion[] | null;
  group_notifications_enabled: boolean | null;
  plan: PlanTier;
  storage_used_bytes: number;
  created_at: string;
  updated_at: string;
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
  avatar_path: string | null;
  created_at: string;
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

export interface GroupMomentRow {
  id: string;
  group_id: string;
  author_id: string;
  title: string;
  story: string;
  category: EventCategory;
  location_name: string | null;
  happened_on: string | null;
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

export type Stat = { value: string; label: string; icon: string };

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
  image: string; // Local IndexedDB key, /moments/... path, or cloud storage_path
  photoId?: string; // Cloud moment_photos.id
  photoMimeType?: string;
  photoSizeBytes?: number;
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

export function getAttachmentKind(mimeType: string, pathOrName = ''): 'image' | 'video' | 'pdf' {
  const lowerMime = mimeType.toLowerCase();
  const lowerPath = pathOrName.toLowerCase();
  if (lowerMime.startsWith('video/') || lowerPath.endsWith('.mp4')) return 'video';
  if (lowerMime === 'application/pdf' || lowerPath.endsWith('.pdf')) return 'pdf';
  return 'image';
}

export function isSupportedGroupAttachment(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('image/') || mime === 'video/mp4' || mime === 'application/pdf') return true;
  return /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|svg|mp4|pdf)$/i.test(file.name);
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
