import {
  DEFAULT_MOMENT_TEXT_STYLE,
  MAX_BUSINESS_GROUP_PRODUCTS,
  MAX_GROUP_ATTACHMENT_BYTES,
  categoryLabel,
  formatBytes,
  generateShareSlug,
  getAttachmentKind,
  getMomentAttachments,
  normalizeEventCategory,
  normalizeMomentTextStyle,
  pad2,
  type AffiliatePayoutRequestRow,
  type AffiliateReferralRow,
  type AffiliateSummary,
  type ChapterAttachment,
  type ChapterRow,
  type CloudYearbookBundle,
  type EventCategory,
  type GroupBlockedUserRow,
  type GroupBusinessProductRow,
  type GroupContentReportRow,
  type GroupInviteRow,
  type GroupMeetingMode,
  type GroupMeetingRow,
  type GroupMemberProfile,
  type GroupMemberRow,
  type GroupMomentPhotoRow,
  type GroupMomentReplyRow,
  type GroupMomentRow,
  type GroupMomentWithPhotos,
  type GroupOccasionToday,
  type GroupRole,
  type GroupType,
  type GroupWithRole,
  type Moment,
  type MomentPhotoRow,
  type MomentScope,
  type MomentTextStyle,
  type OccasionType,
  type OtherOccasion,
  type PayoutStatus,
  type PlanLimitRow,
  type PlanTier,
  type PrivateGroupRow,
  type ProductContactMode,
  type ProfileRow,
  type Story,
  type YearbookRow,
} from '../types/journal';
import {
  clearAllLocalStorageAndPhotos,
  getLocalPhotoBlobs,
  isLocalUploadedPhotoId,
  isStaticDemoImage,
  normalizeMoments,
} from './localBackup';
import { requireSupabase } from './supabase';

const BUCKET = 'moments';
const BASE_PROFILE_SELECT =
  'id, email, display_name, avatar_url, date_of_birth, marriage_anniversary, other_occasions, group_notifications_enabled, plan, storage_used_bytes, created_at, updated_at';
const PROFILE_SELECT = `${BASE_PROFILE_SELECT}, affiliate_code, referred_by, security_pin_hash, pin_lock_enabled`;
const REFERRAL_STORAGE_KEY = 'm365_ref_code';

export function captureReferralCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref')?.trim() ?? '';
    if (raw) {
      localStorage.setItem(REFERRAL_STORAGE_KEY, raw);
      return raw;
    }
    return localStorage.getItem(REFERRAL_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function getStoredReferralCode(): string {
  try {
    return localStorage.getItem(REFERRAL_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function clearStoredReferralCode(): void {
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function normalizeProfileRow(raw: ProfileRow): ProfileRow {
  const rawOccasions = Array.isArray(raw.other_occasions) ? raw.other_occasions : [];
  const other_occasions: OtherOccasion[] = rawOccasions
    .filter((item): item is OtherOccasion => typeof item === 'object' && item !== null)
    .map((item) => ({
      label: typeof item.label === 'string' ? item.label : '',
      date: typeof item.date === 'string' ? item.date : '',
    }));

  return {
    ...raw,
    date_of_birth: raw.date_of_birth ?? null,
    marriage_anniversary: raw.marriage_anniversary ?? null,
    other_occasions,
    group_notifications_enabled: Boolean(raw.group_notifications_enabled),
    affiliate_code: raw.affiliate_code ?? null,
    referred_by: raw.referred_by ?? null,
    security_pin_hash: raw.security_pin_hash ?? null,
    pin_lock_enabled: Boolean(raw.pin_lock_enabled),
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashSecurityPin(pin: string): Promise<string> {
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('Security PIN must be 4 to 6 digits.');
  }
  const saltBytes = new Uint8Array(16);
  window.crypto.getRandomValues(saltBytes);
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hashHex = await sha256Hex(`${saltHex}:${cleanPin}`);
  return `${saltHex}:${hashHex}`;
}

export async function verifySecurityPinHash(
  pin: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash) return false;
  const cleanPin = pin.trim();
  if (!/^\d{4,6}$/.test(cleanPin)) return false;
  const sep = storedHash.indexOf(':');
  if (sep > 0) {
    const salt = storedHash.slice(0, sep);
    const expected = storedHash.slice(sep + 1);
    const actual = await sha256Hex(`${salt}:${cleanPin}`);
    return actual === expected;
  }
  const actual = await sha256Hex(cleanPin);
  return actual === storedHash;
}

export function formatCloudError(
  err: unknown,
  context: 'upload' | 'group' | 'group_create' | 'general' = 'general'
): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err ?? 'Unexpected error');

  const lower = message.toLowerCase();

  if (
    err instanceof TypeError ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed')
  ) {
    return 'Network request to Supabase failed. Refresh the page and verify you are signed in.';
  }

  if (
    context === 'upload' &&
    (lower.includes('storage') ||
      lower.includes('quota') ||
      lower.includes('limit') ||
      lower.includes('exceed') ||
      lower.includes('plan'))
  ) {
    return `Storage quota exceeded for your current plan (${message}). Delete unused photos or upgrade to Pro or Prime for more storage.`;
  }

  if (
    context === 'group_create' &&
    (lower.includes('free') ||
      lower.includes('plan') ||
      lower.includes('limit') ||
      lower.includes('can_create_groups') ||
      lower.includes('max_private_groups') ||
      lower.includes('row-level security') ||
      lower.includes('permission') ||
      lower.includes('policy'))
  ) {
    return `Private groups require a Pro or Prime plan, or you have reached your plan's group limit (${message}). Upgrade your plan to create more private groups.`;
  }

  if (
    context === 'group' &&
    (lower.includes('can_create_groups') ||
      lower.includes('max_private_groups') ||
      lower.includes('pro or prime') ||
      lower.includes('free plan'))
  ) {
    return `Private groups require a Pro or Prime plan, or you have reached your plan's group limit (${message}). Upgrade your plan to create more private groups.`;
  }

  return message || 'Request failed. Please try again.';
}

const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'rb.gy', 'is.gd'];
const HIGH_RISK_TLDS = ['.zip', '.mov', '.top', '.click', '.xyz', '.loan'];
const SUSPICIOUS_HTTP_KEYWORDS =
  /\b(login|signin|sign-in|bank|kyc|otp|upi|pin|password|prize|claim|reward|bonus|refund|bill|electricity|challan|update|verify|urgent|suspended|blocked|apk)\b/i;
const CHAT_SCAM_LINKS = /(?:chat\.whatsapp\.com|whatsapp\.com|t\.me\/\+|t\.me\/joinchat\/|telegram\.me)/i;
const CHAT_SCAM_TOPICS = /\b(money|job|jobs|task|tasks|crypto|investment|invest|loan|loans|giveaway)\b/i;
const FORWARD_BAIT_PHRASES =
  /(?:\bforward\s+to\s+\d+|\bshare\s+with\s+\d+|\bfree\s+recharge\b|\bpart[-\s]?time\s+job\b|\bdaily\s+income\b|\bguaranteed\s+return\b|\bkyc\s+expire[sd]?\b|\baccount\s+will\s+be\s+blocked\b)/i;

export type LinkScanResult = {
  flagged: boolean;
  isSuspicious: boolean;
  reasons: string[];
  flaggedUrls: string[];
};

export function inspectSuspiciousLinks(text: string): LinkScanResult {
  if (!text || !text.trim()) {
    return { flagged: false, isSuspicious: false, reasons: [], flaggedUrls: [] };
  }

  const candidates = new Set<string>();
  const schemeMatches = text.match(/\bhttps?:\/\/[^\s<>"')\]}]+/gi) ?? [];
  for (const m of schemeMatches) candidates.add(m);

  const bareMatches =
    text.match(
      /\b(?:www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|io|me|ly|co|gd|gy|in|app|info|site|online|zip|mov|top|click|xyz|loan))(?:\/[^\s<>"')\]}]*)?/gi
    ) ?? [];
  for (const m of bareMatches) {
    if (!Array.from(candidates).some((c) => c.includes(m))) {
      candidates.add(`https://${m}`);
    }
  }

  const reasons = new Set<string>();
  const flaggedUrls = new Set<string>();
  const allUrls = Array.from(candidates);

  for (const rawUrl of allUrls) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }

    const host = parsed.hostname.toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    const isShortener = URL_SHORTENERS.some((d) => host === d || host.endsWith(`.${d}`));
    const isRawIp =
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
      (host.startsWith('[') && host.endsWith(']')) ||
      host.includes(':');
    const isPunycode = host.split('.').some((label) => label.startsWith('xn--'));
    const hasHighRiskTld = HIGH_RISK_TLDS.some((tld) => host.endsWith(tld));
    const isInsecureHttpWithSensitiveWord =
      parsed.protocol === 'http:' &&
      !isLocalHost &&
      (SUSPICIOUS_HTTP_KEYWORDS.test(rawUrl) || SUSPICIOUS_HTTP_KEYWORDS.test(text));
    const isApkDownload =
      parsed.pathname.toLowerCase().endsWith('.apk') || /\.apk(?:$|[?#])/i.test(rawUrl);
    const isChatInviteScam =
      CHAT_SCAM_LINKS.test(rawUrl) && CHAT_SCAM_TOPICS.test(text);

    let urlFlagged = false;
    if (isShortener) {
      reasons.add('Shortened URL (hides final destination)');
      urlFlagged = true;
    }
    if (isRawIp) {
      reasons.add('Raw IP-address URL');
      urlFlagged = true;
    }
    if (isPunycode) {
      reasons.add('Punycode domain (xn--)');
      urlFlagged = true;
    }
    if (hasHighRiskTld) {
      reasons.add('High-risk domain TLD');
      urlFlagged = true;
    }
    if (isInsecureHttpWithSensitiveWord) {
      reasons.add('Unencrypted http:// link with sensitive action or account keywords');
      urlFlagged = true;
    }
    if (isApkDownload) {
      reasons.add('Direct Android package (.apk) download link');
      urlFlagged = true;
    }
    if (isChatInviteScam) {
      reasons.add('External chat/invite link paired with money, job, crypto, or giveaway terms');
      urlFlagged = true;
    }

    if (urlFlagged) {
      flaggedUrls.add(rawUrl);
    }
  }

  if (allUrls.length > 0 && FORWARD_BAIT_PHRASES.test(text)) {
    reasons.add('Common forward-scam or urgency bait paired with a link');
    for (const url of allUrls) {
      flaggedUrls.add(url);
    }
  }

  const flagged = reasons.size > 0 || flaggedUrls.size > 0;
  return {
    flagged,
    isSuspicious: flagged,
    reasons: Array.from(reasons),
    flaggedUrls: Array.from(flaggedUrls),
  };
}

function extensionForMime(mime: string, fallbackName?: string): string {
  const lower = mime.toLowerCase();
  if (lower === 'image/png') return 'png';
  if (lower === 'image/webp') return 'webp';
  if (lower === 'image/gif') return 'gif';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'jpg';
  if (lower === 'video/mp4') return 'mp4';
  if (lower === 'application/pdf') return 'pdf';
  if (lower === 'application/msword') return 'doc';
  if (lower === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (lower === 'application/vnd.ms-excel') return 'xls';
  if (lower === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'xlsx';
  if (lower === 'application/vnd.ms-powerpoint') return 'ppt';
  if (lower === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return 'pptx';
  const match = fallbackName ? /\.([a-zA-Z0-9]+)$/.exec(fallbackName) : null;
  return match ? match[1].toLowerCase() : 'bin';
}

export function inferMimeTypeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (/\.(jpe?g|heic|heif|bmp)$/i.test(lower)) return 'image/jpeg';
  return 'application/octet-stream';
}

export function inferMimeType(file: File): string {
  if (file.type) return file.type;
  return inferMimeTypeFromName(file.name);
}

const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export function clearSignedUrlCache(): void {
  signedUrlCache.clear();
}

function isIkStoragePath(path: string | null | undefined): boolean {
  return Boolean(path && path.startsWith('ik:'));
}

function extractIkNormalizedPath(path: string): string {
  const body = path.startsWith('ik:') ? path.slice(3) : path;
  const sepIdx = body.indexOf('|');
  const rawFilePath = (sepIdx >= 0 ? body.slice(sepIdx + 1) : body).trim();
  return `/${rawFilePath.replace(/^\/+/, '')}`;
}

function isOwnedStoragePath(
  path: string | null | undefined,
  legacyPrefix: string,
  ikPrefix: string
): path is string {
  if (!path) return false;
  if (isIkStoragePath(path)) {
    return extractIkNormalizedPath(path).startsWith(ikPrefix);
  }
  return path.startsWith(legacyPrefix);
}

async function getSupabaseAccessToken(): Promise<string> {
  const supabase = requireSupabase();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}

type ImageKitAuthResponse = {
  token: string;
  expire: number;
  signature: string;
  publicKey: string;
  urlEndpoint: string;
  uploadUrl: string;
};

async function readStorageApiResponse<T>(
  res: Response,
  fallbackLabel: string
): Promise<{ data: T | null; errorMessage: string }> {
  const rawText = await res.text().catch(() => '');
  let parsed: (T & { error?: string; message?: string }) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as T & { error?: string; message?: string };
    } catch {
      parsed = null;
    }
  }
  if (res.ok) {
    return { data: parsed, errorMessage: '' };
  }
  const detail = parsed?.error || parsed?.message || rawText.trim().slice(0, 300);
  return {
    data: parsed,
    errorMessage: detail ? `${fallbackLabel} (${res.status}): ${detail}` : `${fallbackLabel} (${res.status}).`,
  };
}

async function uploadStorageObject(params: {
  file: Blob;
  originalName?: string;
  legacyStoragePath: string;
  ikFolder: string;
  maxDimension: number;
}): Promise<{
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  name: string;
}> {
  const supabase = requireSupabase();
  const prepared = await prepareImageUpload(params.file, params.originalName, params.maxDimension);
  const accessToken = await getSupabaseAccessToken();

  if (accessToken) {
    const authRes = await fetch('/api/storage/imagekit-auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        mimeType: prepared.mimeType,
        sizeBytes: prepared.blob.size,
        folder: params.ikFolder,
        fileName: prepared.name,
      }),
    });

    if (authRes.status !== 503) {
      const { data: authJson, errorMessage } =
        await readStorageApiResponse<Partial<ImageKitAuthResponse>>(
          authRes,
          'Upload authorization failed'
        );
      if (!authRes.ok) {
        throw new Error(errorMessage);
      }
      if (!authJson?.uploadUrl || !authJson.signature || !authJson.token || !authJson.publicKey) {
        throw new Error('Invalid ImageKit authorization payload.');
      }

      const form = new FormData();
      form.append('file', prepared.blob, prepared.name);
      form.append('fileName', prepared.name);
      form.append('folder', params.ikFolder);
      form.append('useUniqueFileName', 'true');
      form.append('isPrivateFile', 'true');
      form.append('token', authJson.token);
      form.append('expire', String(authJson.expire ?? ''));
      form.append('signature', authJson.signature);
      form.append('publicKey', authJson.publicKey);

      const ikRes = await fetch(authJson.uploadUrl, {
        method: 'POST',
        body: form,
      });

      const { data: ikData, errorMessage: ikError } = await readStorageApiResponse<{
        fileId?: string;
        filePath?: string;
        size?: number;
      }>(ikRes, 'ImageKit upload failed');

      if (!ikRes.ok || !ikData?.fileId || !ikData.filePath) {
        throw new Error(ikError || `ImageKit upload failed (${ikRes.status}).`);
      }

      return {
        storagePath: `ik:${ikData.fileId}|${ikData.filePath}`,
        mimeType: prepared.mimeType,
        sizeBytes: prepared.blob.size,
        name: prepared.name,
      };
    }
  }

  // Graceful fallback to legacy Supabase Storage only when ImageKit is not configured on the server (503).
  const ext = extensionForMime(prepared.mimeType, prepared.name);
  const legacyPath = params.legacyStoragePath.includes('.')
    ? params.legacyStoragePath
    : `${params.legacyStoragePath}.${ext}`;

  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(legacyPath, prepared.blob, {
    contentType: prepared.mimeType,
    upsert: false,
  });

  if (uploadErr) {
    throw new Error(formatCloudError(uploadErr, 'upload'));
  }

  return {
    storagePath: legacyPath,
    mimeType: prepared.mimeType,
    sizeBytes: prepared.blob.size,
    name: prepared.name,
  };
}

async function deleteStorageObjectPaths(paths: string[]): Promise<void> {
  const unique = Array.from(new Set(paths.filter((p) => Boolean(p) && !isStaticDemoImage(p))));
  if (unique.length === 0) return;

  for (const p of unique) {
    signedUrlCache.delete(p);
  }

  const ikPaths = unique.filter(isIkStoragePath);
  const legacyPaths = unique.filter((p) => !isIkStoragePath(p));

  if (ikPaths.length > 0) {
    const accessToken = await getSupabaseAccessToken();
    const res = await fetch('/api/storage/imagekit-delete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ paths: ikPaths }),
    });
    if (!res.ok && res.status !== 503) {
      const { errorMessage } = await readStorageApiResponse<Record<string, unknown>>(
        res,
        'Failed to delete media'
      );
      throw new Error(errorMessage);
    }
  }

  if (legacyPaths.length > 0) {
    const supabase = requireSupabase();
    const { error } = await supabase.storage.from(BUCKET).remove(legacyPaths);
    if (error) {
      throw new Error(formatCloudError(error));
    }
  }
}

function replaceFileExtension(name: string | undefined, mimeType: string): string {
  const ext = extensionForMime(mimeType, name);
  if (!name || !name.trim()) return `upload.${ext}`;
  const clean = name.trim();
  if (/\.[a-z0-9]{1,8}$/i.test(clean)) {
    return clean.replace(/\.[a-z0-9]{1,8}$/i, `.${ext}`);
  }
  return `${clean}.${ext}`;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function prepareImageUpload(
  input: Blob,
  originalName?: string,
  maxDimension = 1600
): Promise<{ blob: Blob; mimeType: string; name: string }> {
  const rawMime =
    input.type || (originalName ? inferMimeTypeFromName(originalName) : 'application/octet-stream');
  const lowerMime = rawMime.toLowerCase();
  const baseName = originalName || 'attachment';

  // Skip non-images, GIFs (preserve animation), SVGs, or non-DOM environments.
  if (
    !lowerMime.startsWith('image/') ||
    lowerMime === 'image/gif' ||
    lowerMime === 'image/svg+xml' ||
    typeof document === 'undefined'
  ) {
    const buffer = await input.arrayBuffer();
    return {
      blob: new Blob([buffer], { type: rawMime }),
      mimeType: rawMime,
      name: baseName,
    };
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl = '';
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(input);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(input);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image for compression.'));
        el.src = objectUrl;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!sourceWidth || !sourceHeight) {
      const buffer = await input.arrayBuffer();
      return { blob: new Blob([buffer], { type: rawMime }), mimeType: rawMime, name: baseName };
    }

    const largest = Math.max(sourceWidth, sourceHeight);
    const scale = largest > maxDimension ? maxDimension / largest : 1;
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const buffer = await input.arrayBuffer();
      return { blob: new Blob([buffer], { type: rawMime }), mimeType: rawMime, name: baseName };
    }

    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

    let encoded = await canvasToBlob(canvas, 'image/webp', 0.82);
    if (!encoded || encoded.type !== 'image/webp') {
      encoded = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    }

    if (encoded && (scale < 1 || encoded.size < input.size)) {
      const nextMime = encoded.type || 'image/jpeg';
      return {
        blob: encoded,
        mimeType: nextMime,
        name: replaceFileExtension(originalName, nextMime),
      };
    }
  } catch {
    // Fall back to original bytes if a browser cannot decode a niche image codec.
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const buffer = await input.arrayBuffer();
  return {
    blob: new Blob([buffer], { type: rawMime }),
    mimeType: rawMime,
    name: baseName,
  };
}

export async function signStoragePaths(paths: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter((p) => Boolean(p) && !isStaticDemoImage(p))));
  if (unique.length === 0) return {};

  const now = Date.now();
  const signedMap: Record<string, string> = {};
  const uncached: string[] = [];

  for (const path of unique) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt > now) {
      signedMap[path] = cached.url;
    } else {
      uncached.push(path);
    }
  }

  if (uncached.length === 0) {
    return signedMap;
  }

  const ikUncached = uncached.filter(isIkStoragePath);
  const legacyUncached = uncached.filter((p) => !isIkStoragePath(p));

  if (ikUncached.length > 0) {
    try {
      const accessToken = await getSupabaseAccessToken();
      const signRes = await fetch('/api/storage/imagekit-sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ paths: ikUncached }),
      });
      if (signRes.ok) {
        const signJson = (await signRes.json().catch(() => ({}))) as {
          signedUrls?: Record<string, string>;
        };
        const cacheUntil = Date.now() + SIGNED_URL_CACHE_MS;
        for (const [k, url] of Object.entries(signJson.signedUrls ?? {})) {
          if (k && url) {
            signedMap[k] = url;
            signedUrlCache.set(k, { url, expiresAt: cacheUntil });
          }
        }
      }
    } catch {
      // Ignore transient ImageKit signing failures so remaining cards still render.
    }
  }

  if (legacyUncached.length === 0) {
    return signedMap;
  }

  const supabase = requireSupabase();

  try {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrls(legacyUncached, SIGNED_URL_TTL_SECONDS);
    if (!error && Array.isArray(data)) {
      const cacheUntil = Date.now() + SIGNED_URL_CACHE_MS;
      data.forEach((item, idx) => {
        const key = item.path || legacyUncached[idx];
        if (key && item.signedUrl) {
          signedMap[key] = item.signedUrl;
          signedUrlCache.set(key, { url: item.signedUrl, expiresAt: cacheUntil });
        }
      });
    }
  } catch {
    // Fall through to individual per-path signed URL requests below.
  }

  // Fallback to individual createSignedUrl calls for any path that failed batch signing,
  // so one missing/corrupted object never blanks out other cards.
  const missing = legacyUncached.filter((path) => !signedMap[path]);
  if (missing.length > 0) {
    await Promise.all(
      missing.map(async (path) => {
        try {
          const res = await supabase.storage
            .from(BUCKET)
            .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
          if (!res.error && res.data?.signedUrl) {
            signedMap[path] = res.data.signedUrl;
            signedUrlCache.set(path, {
              url: res.data.signedUrl,
              expiresAt: Date.now() + SIGNED_URL_CACHE_MS,
            });
          }
        } catch {
          // Ignore individual missing object errors.
        }
      })
    );
  }

  return signedMap;
}

export async function fetchProfileAndLimits(userId: string): Promise<{
  profile: ProfileRow;
  planLimits: Record<PlanTier, PlanLimitRow>;
}> {
  const supabase = requireSupabase();

  let { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', userId)
    .maybeSingle<ProfileRow>();

  if (profileErr && isMissingColumnError(profileErr)) {
    const fallbackRes = await supabase
      .from('profiles')
      .select(BASE_PROFILE_SELECT)
      .eq('id', userId)
      .maybeSingle<ProfileRow>();
    profile = fallbackRes.data;
    profileErr = fallbackRes.error;
  }

  // Signup trigger creates profiles asynchronously; retry briefly once if not visible yet.
  if (!profile && !profileErr) {
    await new Promise((r) => setTimeout(r, 450));
    const retry = await supabase
      .from('profiles')
      .select(PROFILE_SELECT)
      .eq('id', userId)
      .maybeSingle<ProfileRow>();
    if (retry.error && isMissingColumnError(retry.error)) {
      const retryBase = await supabase
        .from('profiles')
        .select(BASE_PROFILE_SELECT)
        .eq('id', userId)
        .maybeSingle<ProfileRow>();
      profile = retryBase.data;
      profileErr = retryBase.error;
    } else {
      profile = retry.data;
      profileErr = retry.error;
    }
  }

  if (profileErr) throw new Error(formatCloudError(profileErr));
  if (!profile) {
    throw new Error('User profile row was not found. Ensure the Supabase signup trigger is active.');
  }

  profile = normalizeProfileRow(profile);
  if (!profile.phone) {
    const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const authPhone = sessionData.session?.user?.phone ?? null;
    if (authPhone) {
      profile = { ...profile, phone: authPhone };
    }
  }

  const { data: limitsData, error: limitsErr } = await supabase
    .from('plan_limits')
    .select('*');

  if (limitsErr) throw new Error(formatCloudError(limitsErr));

  const fallbackLimits: Record<PlanTier, PlanLimitRow> = {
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

  for (const raw of (limitsData ?? []) as Record<string, unknown>[]) {
    const tier = raw.tier as PlanTier;
    if (tier !== 'free' && tier !== 'pro' && tier !== 'prime') continue;
    const base = fallbackLimits[tier];
    const parsedMaxCall =
      raw.max_call_minutes !== undefined &&
      raw.max_call_minutes !== null &&
      !Number.isNaN(Number(raw.max_call_minutes))
        ? Number(raw.max_call_minutes)
        : base.max_call_minutes;
    const parsedMaxFile =
      raw.max_file_size_bytes !== undefined &&
      raw.max_file_size_bytes !== null &&
      !Number.isNaN(Number(raw.max_file_size_bytes))
        ? Number(raw.max_file_size_bytes)
        : base.max_file_size_bytes;
    const parsedYearly =
      raw.yearly_price_inr !== undefined &&
      raw.yearly_price_inr !== null &&
      !Number.isNaN(Number(raw.yearly_price_inr))
        ? Number(raw.yearly_price_inr)
        : base.yearly_price_inr;
    const parsedOrigYearly =
      raw.original_yearly_price_inr !== undefined &&
      raw.original_yearly_price_inr !== null &&
      !Number.isNaN(Number(raw.original_yearly_price_inr))
        ? Number(raw.original_yearly_price_inr)
        : base.original_yearly_price_inr;
    fallbackLimits[tier] = {
      tier,
      storage_limit_bytes:
        typeof raw.storage_limit_bytes === 'number' ? raw.storage_limit_bytes : base.storage_limit_bytes,
      max_private_groups:
        typeof raw.max_private_groups === 'number' ? raw.max_private_groups : base.max_private_groups,
      can_create_groups:
        typeof raw.can_create_groups === 'boolean' ? raw.can_create_groups : base.can_create_groups,
      monthly_price_inr:
        typeof raw.monthly_price_inr === 'number' ? raw.monthly_price_inr : base.monthly_price_inr,
      yearly_price_inr: parsedYearly,
      original_yearly_price_inr: parsedOrigYearly,
      can_set_group_banner:
        typeof raw.can_set_group_banner === 'boolean'
          ? raw.can_set_group_banner
          : base.can_set_group_banner,
      can_host_group_meetings:
        typeof raw.can_host_group_meetings === 'boolean'
          ? raw.can_host_group_meetings
          : base.can_host_group_meetings,
      can_use_group_memes:
        typeof raw.can_use_group_memes === 'boolean' ? raw.can_use_group_memes : base.can_use_group_memes,
      can_use_ai_suggestions:
        typeof raw.can_use_ai_suggestions === 'boolean'
          ? raw.can_use_ai_suggestions
          : base.can_use_ai_suggestions,
      max_call_minutes: parsedMaxCall,
      can_upload_videos:
        typeof raw.can_upload_videos === 'boolean' ? raw.can_upload_videos : base.can_upload_videos,
      max_file_size_bytes: parsedMaxFile,
    };
  }

  return { profile, planLimits: fallbackLimits };
}

export async function signAvatarUrl(avatarUrl: string | null): Promise<string> {
  if (!avatarUrl) return '';
  if (avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://') || avatarUrl.startsWith('blob:')) {
    return avatarUrl;
  }
  const signed = await signStoragePaths([avatarUrl]);
  return signed[avatarUrl] ?? '';
}

export async function uploadProfileAvatar(
  userId: string,
  file: Blob,
  originalName?: string,
  previousAvatarUrl?: string | null
): Promise<{ storagePath: string; signedUrl: string }> {
  const uploaded = await uploadStorageObject({
    file,
    originalName,
    legacyStoragePath: `${userId}/profile/${crypto.randomUUID()}`,
    ikFolder: `/moments365days/${userId}/profile`,
    maxDimension: 1200,
  });

  if (
    isOwnedStoragePath(
      previousAvatarUrl,
      `${userId}/profile/`,
      `/moments365days/${userId}/profile/`
    )
  ) {
    await deleteStorageObjectPaths([previousAvatarUrl]).catch(() => {});
  }

  const signedUrl = await signAvatarUrl(uploaded.storagePath);
  return { storagePath: uploaded.storagePath, signedUrl };
}

export async function removeProfileAvatarObject(userId: string, avatarPath: string | null): Promise<void> {
  if (!isOwnedStoragePath(avatarPath, `${userId}/profile/`, `/moments365days/${userId}/profile/`)) {
    return;
  }
  await deleteStorageObjectPaths([avatarPath]).catch(() => {});
}

export async function updateUserProfile(
  userId: string,
  plan: PlanTier,
  payload: {
    display_name: string | null;
    avatar_url: string | null;
    date_of_birth: string | null;
    marriage_anniversary: string | null;
    other_occasions: OtherOccasion[];
    group_notifications_enabled: boolean;
  }
): Promise<ProfileRow> {
  const supabase = requireSupabase();
  const sanitizedOccasions = payload.other_occasions
    .map((item) => ({ label: item.label.trim(), date: item.date.trim() }))
    .filter((item) => item.label || item.date);

  const updateFields: Record<string, unknown> = {
    display_name: payload.display_name?.trim() || null,
    avatar_url: payload.avatar_url || null,
    date_of_birth: payload.date_of_birth?.trim() || null,
    marriage_anniversary: payload.marriage_anniversary?.trim() || null,
    other_occasions: sanitizedOccasions,
  };

  if (plan === 'pro' || plan === 'prime') {
    updateFields.group_notifications_enabled = Boolean(payload.group_notifications_enabled);
  }

  // Never update plan or storage_used_bytes from the client.
  let { data, error } = await supabase
    .from('profiles')
    .update(updateFields)
    .eq('id', userId)
    .select(PROFILE_SELECT)
    .single<ProfileRow>();

  if (error && isMissingColumnError(error)) {
    const retry = await supabase
      .from('profiles')
      .update(updateFields)
      .eq('id', userId)
      .select(BASE_PROFILE_SELECT)
      .single<ProfileRow>();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) throw new Error(formatCloudError(error));
  return normalizeProfileRow(data);
}

export async function updateProfileSecurityPin(
  userId: string,
  payload: {
    security_pin_hash: string | null;
    pin_lock_enabled: boolean;
  }
): Promise<ProfileRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('profiles')
    .update({
      security_pin_hash: payload.security_pin_hash,
      pin_lock_enabled: payload.pin_lock_enabled,
    })
    .eq('id', userId)
    .select(PROFILE_SELECT)
    .single<ProfileRow>();

  if (error || !data) throw new Error(formatCloudError(error));
  return normalizeProfileRow(data);
}

export async function createRazorpayOrder(plan: 'pro' | 'prime'): Promise<{
  orderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  plan: string;
}> {
  const accessToken = await getSupabaseAccessToken();
  if (!accessToken) {
    throw new Error('Please log in before upgrading your plan.');
  }
  const res = await fetch('/api/razorpay/create-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ plan }),
  });
  const { data, errorMessage } = await readStorageApiResponse<{
    orderId: string;
    amountPaise: number;
    currency: string;
    keyId: string;
    plan: string;
  }>(res, 'Could not start Razorpay checkout');
  if (!res.ok || !data?.orderId || !data?.keyId) {
    throw new Error(errorMessage || 'Could not create Razorpay order.');
  }
  return data;
}

export async function verifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  plan: 'pro' | 'prime';
}): Promise<{ verified: boolean; plan: PlanTier }> {
  const accessToken = await getSupabaseAccessToken();
  if (!accessToken) {
    throw new Error('Session expired before payment verification. Please contact support with your Payment ID.');
  }
  const res = await fetch('/api/razorpay/verify-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const { data, errorMessage } = await readStorageApiResponse<{
    verified: boolean;
    plan: PlanTier;
  }>(res, 'Payment verification failed');
  if (!res.ok || !data?.verified) {
    throw new Error(errorMessage || 'Could not verify Razorpay payment.');
  }
  return data;
}

export async function fetchAffiliateSummary(userId: string): Promise<AffiliateSummary> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('affiliate_referrals')
    .select('*')
    .eq('referrer_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    if (
      isMissingColumnError(error) ||
      String(error.message ?? '').toLowerCase().includes('affiliate_referrals')
    ) {
      return {
        totalInvitedSignups: 0,
        convertedUpgrades: 0,
        proConversions: 0,
        primeConversions: 0,
        totalCommissionInr: 0,
        referrals: [],
      };
    }
    throw new Error(formatCloudError(error));
  }

  let proConversions = 0;
  let primeConversions = 0;
  let convertedUpgrades = 0;
  let totalCommissionInr = 0;

  const referrals: AffiliateReferralRow[] = ((data ?? []) as Record<string, unknown>[]).map((raw) => {
    const planRaw = String(raw.plan_purchased ?? raw.upgraded_plan ?? raw.plan ?? raw.tier ?? '')
      .trim()
      .toLowerCase();
    const statusRaw = String(raw.status ?? '').trim().toLowerCase();
    const dbComm = Number(raw.commission_inr ?? raw.commission_amount_inr ?? 0);
    const isPro = planRaw === 'pro';
    const isPrime = planRaw === 'prime';
    const isConverted =
      isPro ||
      isPrime ||
      statusRaw === 'converted' ||
      statusRaw === 'paid' ||
      (Number.isFinite(dbComm) && dbComm > 0);

    const computedComm =
      Number.isFinite(dbComm) && dbComm > 0 ? dbComm : isPro ? 182.5 : isPrime ? 374.5 : 0;

    if (isConverted) convertedUpgrades += 1;
    if (isPro) proConversions += 1;
    if (isPrime) primeConversions += 1;
    totalCommissionInr += computedComm;

    return {
      id: String(raw.id ?? ''),
      referrer_id: String(raw.referrer_id ?? userId),
      referred_user_id: String(raw.referred_user_id ?? raw.referee_id ?? ''),
      referred_email:
        typeof raw.referred_email === 'string'
          ? raw.referred_email
          : typeof raw.referee_email === 'string'
            ? raw.referee_email
            : null,
      plan_purchased: planRaw || null,
      status: statusRaw || (isConverted ? 'converted' : 'signed_up'),
      commission_inr: computedComm,
      created_at: String(raw.created_at ?? ''),
    };
  });

  return {
    totalInvitedSignups: referrals.length,
    convertedUpgrades,
    proConversions,
    primeConversions,
    totalCommissionInr: Math.round(totalCommissionInr * 100) / 100,
    referrals,
  };
}

export async function fetchUserYearbooks(userId: string): Promise<{
  bundles: CloudYearbookBundle[];
  signedUrls: Record<string, string>;
}> {
  const supabase = requireSupabase();

  const { data: yearbooksData, error: ybErr } = await supabase
    .from('yearbooks')
    .select(
      'id, owner_id, title, subtitle, year, scope, cover_photo_path, stat_1_value, stat_1_label, stat_2_value, stat_2_label, stat_3_value, stat_3_label, stat_4_value, stat_4_label, is_public, share_slug, created_at, updated_at'
    )
    .eq('owner_id', userId)
    .order('created_at', { ascending: true });

  if (ybErr) throw new Error(formatCloudError(ybErr));
  const yearbooks = (yearbooksData ?? []) as YearbookRow[];
  if (yearbooks.length === 0) {
    return { bundles: [], signedUrls: {} };
  }

  const yearbookIds = yearbooks.map((y) => y.id);
  const { data: chaptersData, error: chErr } = await supabase
    .from('chapters')
    .select(
      'id, yearbook_id, owner_id, chapter_number, title, story, category, scope, location_name, happened_on, is_public, share_slug, created_at, updated_at'
    )
    .in('yearbook_id', yearbookIds)
    .order('chapter_number', { ascending: true });

  if (chErr) throw new Error(formatCloudError(chErr));
  const chapters = (chaptersData ?? []) as ChapterRow[];

  const chapterIds = chapters.map((c) => c.id);
  let photos: MomentPhotoRow[] = [];
  if (chapterIds.length > 0) {
    const { data: photosData, error: phErr } = await supabase
      .from('moment_photos')
      .select('id, chapter_id, owner_id, storage_path, mime_type, size_bytes, caption, sort_order, created_at')
      .in('chapter_id', chapterIds)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (phErr) throw new Error(formatCloudError(phErr));
    photos = (photosData ?? []) as MomentPhotoRow[];
  }

  const pathsToSign: string[] = [
    ...yearbooks.map((y) => y.cover_photo_path ?? ''),
    ...photos.map((p) => p.storage_path),
  ];
  const signedUrls = await signStoragePaths(pathsToSign);

  const bundles: CloudYearbookBundle[] = yearbooks.map((yearbook) => {
    const ybChapters = chapters
      .filter((c) => c.yearbook_id === yearbook.id)
      .sort((a, b) => a.chapter_number - b.chapter_number);
    const ybChapterIds = new Set(ybChapters.map((c) => c.id));
    const ybPhotos = photos.filter((p) => ybChapterIds.has(p.chapter_id));
    return { yearbook, chapters: ybChapters, photos: ybPhotos };
  });

  return { bundles, signedUrls };
}

export function bundleToStory(bundle: CloudYearbookBundle): Story {
  const { yearbook, chapters, photos } = bundle;
  const colors = ['coral', 'blue', 'gold', 'purple'];
  const photosByChapter = new Map<string, MomentPhotoRow[]>();
  for (const p of photos) {
    const list = photosByChapter.get(p.chapter_id) ?? [];
    list.push(p);
    photosByChapter.set(p.chapter_id, list);
  }

  const moments: Moment[] = chapters
    .slice()
    .sort((a, b) => a.chapter_number - b.chapter_number)
    .map((ch, idx) => {
      const chPhotos = (photosByChapter.get(ch.id) ?? [])
        .slice()
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      const attachments: ChapterAttachment[] = chPhotos.map((p, pIdx) => ({
        id: p.id,
        storagePath: p.storage_path,
        mimeType: p.mime_type,
        sizeBytes: p.size_bytes,
        name: p.caption ?? undefined,
        sortOrder: p.sort_order ?? pIdx,
      }));
      const primary =
        chPhotos.find((p) => getAttachmentKind(p.mime_type, p.storage_path) === 'image') ?? chPhotos[0];
      return {
        id: ch.id,
        month: pad2(idx + 1),
        date: ch.happened_on ?? undefined,
        title: ch.title,
        type: categoryLabel(ch.category),
        category: ch.category,
        scope: ch.scope,
        locationName: ch.location_name ?? '',
        description: ch.story ?? '',
        image: primary?.storage_path ?? '',
        photoId: primary?.id,
        photoMimeType: primary?.mime_type,
        photoSizeBytes: primary?.size_bytes,
        attachments: attachments.length > 0 ? attachments : undefined,
        isPublic: ch.is_public,
        shareSlug: ch.share_slug ?? undefined,
        color: colors[idx % colors.length],
        isNew: false,
      };
    });

  return {
    id: yearbook.id,
    name: yearbook.title,
    year: String(yearbook.year ?? 2026),
    scope: yearbook.scope,
    tagline: yearbook.subtitle ?? '',
    coverPhotoPath: yearbook.cover_photo_path,
    isPublic: yearbook.is_public,
    shareSlug: yearbook.share_slug ?? undefined,
    stats: [
      { value: yearbook.stat_1_value ?? '0', label: yearbook.stat_1_label ?? 'chapters captured', icon: '✳' },
      { value: yearbook.stat_2_value ?? '0', label: yearbook.stat_2_label ?? 'places visited', icon: '⌁' },
      { value: yearbook.stat_3_value ?? '365', label: yearbook.stat_3_label ?? 'days of showing up', icon: '♡' },
      { value: yearbook.stat_4_value ?? '0', label: yearbook.stat_4_label ?? 'moments kept', icon: '✧' },
    ],
    moments,
  };
}

async function uploadPhotoAndRecord(
  userId: string,
  chapterId: string,
  file: Blob,
  originalName?: string,
  sortOrder = 0,
  caption?: string | null
): Promise<MomentPhotoRow> {
  const supabase = requireSupabase();
  const uploaded = await uploadStorageObject({
    file,
    originalName,
    legacyStoragePath: `${userId}/${chapterId}/${crypto.randomUUID()}`,
    ikFolder: `/moments365days/${userId}/${chapterId}`,
    maxDimension: 1600,
  });

  const { data: photoRow, error: insertErr } = await supabase
    .from('moment_photos')
    .insert({
      chapter_id: chapterId,
      owner_id: userId,
      storage_path: uploaded.storagePath,
      mime_type: uploaded.mimeType,
      size_bytes: uploaded.sizeBytes,
      caption: caption ?? originalName ?? null,
      sort_order: sortOrder,
    })
    .select('id, chapter_id, owner_id, storage_path, mime_type, size_bytes, caption, sort_order, created_at')
    .single<MomentPhotoRow>();

  if (insertErr || !photoRow) {
    // Roll back uploaded storage object so orphaned files never remain on quota rejection.
    await deleteStorageObjectPaths([uploaded.storagePath]).catch(() => {});
    throw new Error(formatCloudError(insertErr ?? new Error('Could not save photo metadata.'), 'upload'));
  }

  return photoRow;
}

async function deletePhotoRecordAndObject(photo: Pick<MomentPhotoRow, 'id' | 'storage_path'>): Promise<void> {
  const supabase = requireSupabase();
  const { error: rowErr } = await supabase.from('moment_photos').delete().eq('id', photo.id);
  if (rowErr) throw new Error(formatCloudError(rowErr));

  await deleteStorageObjectPaths([photo.storage_path]);
}

export type PendingCloudUpload = {
  blob: Blob;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl: string;
};

export async function createCloudYearbook(
  userId: string,
  params: { title: string; subtitle: string; year: number; scope: MomentScope }
): Promise<YearbookRow> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('yearbooks')
    .insert({
      owner_id: userId,
      title: params.title.trim() || 'My Yearbook',
      subtitle: params.subtitle.trim() || null,
      year: params.year || 2026,
      scope: params.scope,
      stat_1_value: '0',
      stat_1_label: 'chapters captured',
      stat_2_value: '0',
      stat_2_label: 'places visited',
      stat_3_value: '365',
      stat_3_label: 'days of showing up',
      stat_4_value: '0',
      stat_4_label: 'moments kept',
      is_public: false,
      share_slug: generateShareSlug(params.title || `year-${params.year}`),
    })
    .select(
      'id, owner_id, title, subtitle, year, scope, cover_photo_path, stat_1_value, stat_1_label, stat_2_value, stat_2_label, stat_3_value, stat_3_label, stat_4_value, stat_4_label, is_public, share_slug, created_at, updated_at'
    )
    .single<YearbookRow>();

  if (error || !data) throw new Error(formatCloudError(error));
  return data;
}

export async function deleteCloudYearbook(yearbookId: string, existingPhotos: MomentPhotoRow[]): Promise<void> {
  const supabase = requireSupabase();

  for (const photo of existingPhotos) {
    await deletePhotoRecordAndObject(photo);
  }

  const { error } = await supabase.from('yearbooks').delete().eq('id', yearbookId);
  if (error) throw new Error(formatCloudError(error));
}

function buildChapterFields(moment: Moment, chapterNumber: number, fallbackScope: MomentScope) {
  const chSlug = moment.shareSlug || generateShareSlug(moment.title || `chapter-${chapterNumber}`);
  return {
    chapter_number: chapterNumber,
    title: moment.title?.trim() || 'New chapter',
    story: (moment.description ?? '').trim(),
    category: moment.category ?? normalizeEventCategory(moment.type),
    scope: moment.scope ?? fallbackScope,
    location_name: moment.locationName?.trim() || null,
    happened_on: moment.date?.trim() || null,
    is_public: Boolean(moment.isPublic),
    share_slug: chSlug,
  };
}

export async function saveCloudYearbook(params: {
  userId: string;
  draft: Story;
  existingBundle: CloudYearbookBundle | null;
  pendingUploads: Record<string, PendingCloudUpload>;
  removedPhotoIds: string[];
}): Promise<{ bundle: CloudYearbookBundle; signedUrls: Record<string, string> }> {
  const supabase = requireSupabase();
  const { userId, draft, existingBundle, pendingUploads, removedPhotoIds } = params;

  const yearNum = Number.parseInt(draft.year, 10) || 2026;
  const yearbookSlug = draft.shareSlug || generateShareSlug(`${draft.name}-${yearNum}`);

  let yearbookId = existingBundle?.yearbook.id ?? draft.id;
  if (!yearbookId) {
    const created = await createCloudYearbook(userId, {
      title: draft.name,
      subtitle: draft.tagline,
      year: yearNum,
      scope: draft.scope,
    });
    yearbookId = created.id;
  }

  const { error: ybUpdateErr } = await supabase
    .from('yearbooks')
    .update({
      title: draft.name.trim() || 'My Yearbook',
      subtitle: draft.tagline.trim() || null,
      year: yearNum,
      scope: draft.scope,
      stat_1_value: draft.stats[0]?.value ?? '0',
      stat_1_label: draft.stats[0]?.label ?? 'chapters captured',
      stat_2_value: draft.stats[1]?.value ?? '0',
      stat_2_label: draft.stats[1]?.label ?? 'places visited',
      stat_3_value: draft.stats[2]?.value ?? '365',
      stat_3_label: draft.stats[2]?.label ?? 'days of showing up',
      stat_4_value: draft.stats[3]?.value ?? '0',
      stat_4_label: draft.stats[3]?.label ?? 'moments kept',
      is_public: Boolean(draft.isPublic),
      share_slug: yearbookSlug,
    })
    .eq('id', yearbookId)
    .eq('owner_id', userId);

  if (ybUpdateErr) throw new Error(formatCloudError(ybUpdateErr));

  const existingChapters = existingBundle?.chapters ?? [];
  const existingPhotos = existingBundle?.photos ?? [];
  const existingChapterIds = new Set(existingChapters.map((c) => c.id));
  const keptExistingIds = new Set(
    draft.moments.filter((m) => !m.isNew && m.id && existingChapterIds.has(m.id)).map((m) => m.id!)
  );

  // 1. Delete removed chapters and their storage objects first so storage_used_bytes frees up.
  const deletedChapterIds = existingChapters.filter((c) => !keptExistingIds.has(c.id)).map((c) => c.id);
  if (deletedChapterIds.length > 0) {
    const photosOfDeleted = existingPhotos.filter((p) => deletedChapterIds.includes(p.chapter_id));
    for (const p of photosOfDeleted) {
      await deletePhotoRecordAndObject(p);
    }
    const { error: delChErr } = await supabase.from('chapters').delete().in('id', deletedChapterIds);
    if (delChErr) throw new Error(formatCloudError(delChErr));
  }

  // 2. Delete replaced or explicitly removed photos on surviving chapters before uploading new ones.
  const removedPhotoSet = new Set(removedPhotoIds);
  for (const p of existingPhotos) {
    if (removedPhotoSet.has(p.id) && keptExistingIds.has(p.chapter_id)) {
      await deletePhotoRecordAndObject(p);
    }
  }

  // 3. Temporarily shift surviving chapters to high chapter_numbers to prevent unique index collisions on reorder.
  const survivingExisting = draft.moments.filter((m) => !m.isNew && m.id && existingChapterIds.has(m.id));
  for (let idx = 0; idx < survivingExisting.length; idx++) {
    const chId = survivingExisting[idx].id!;
    const { error: shiftErr } = await supabase
      .from('chapters')
      .update({ chapter_number: 10000 + idx })
      .eq('id', chId)
      .eq('owner_id', userId);
    if (shiftErr) throw new Error(formatCloudError(shiftErr));
  }

  // 4. Upsert chapters sequentially (1..N) and upload any pending attachments for each chapter.
  const coverImagePathsByIndex: string[] = [];
  for (let idx = 0; idx < draft.moments.length; idx++) {
    const m = draft.moments[idx];
    const chapterNumber = idx + 1;
    const fields = buildChapterFields(m, chapterNumber, draft.scope);
    const isExisting = !m.isNew && Boolean(m.id) && existingChapterIds.has(m.id!);

    let savedChapterId: string;
    if (isExisting) {
      const { error: upErr } = await supabase
        .from('chapters')
        .update(fields)
        .eq('id', m.id!)
        .eq('owner_id', userId);
      if (upErr) throw new Error(formatCloudError(upErr));
      savedChapterId = m.id!;
    } else {
      const { data: insCh, error: insErr } = await supabase
        .from('chapters')
        .insert({
          yearbook_id: yearbookId,
          owner_id: userId,
          ...fields,
        })
        .select('id')
        .single<{ id: string }>();
      if (insErr || !insCh) throw new Error(formatCloudError(insErr));
      savedChapterId = insCh.id;
    }

    const chapterAttachments = getMomentAttachments(m);
    let chapterCoverImage = '';

    for (let attIdx = 0; attIdx < chapterAttachments.length; attIdx++) {
      const att = chapterAttachments[attIdx];
      if (att.storagePath.startsWith('pending:') && pendingUploads[att.storagePath]) {
        const pending = pendingUploads[att.storagePath];
        const photoRow = await uploadPhotoAndRecord(
          userId,
          savedChapterId,
          pending.blob,
          pending.name,
          attIdx,
          pending.name
        );
        if (!chapterCoverImage && getAttachmentKind(photoRow.mime_type, photoRow.storage_path) === 'image') {
          chapterCoverImage = photoRow.storage_path;
        }
      } else if (att.storagePath && !isStaticDemoImage(att.storagePath)) {
        if (att.id && att.sortOrder !== attIdx) {
          await supabase
            .from('moment_photos')
            .update({ sort_order: attIdx })
            .eq('id', att.id)
            .eq('owner_id', userId);
        }
        if (!chapterCoverImage && getAttachmentKind(att.mimeType, att.storagePath) === 'image') {
          chapterCoverImage = att.storagePath;
        }
      }
    }

    coverImagePathsByIndex[idx] = chapterCoverImage;
  }

  // 5. Update cover_photo_path on the yearbook (prefer chapter 2 image, else first non-empty image).
  const coverPath =
    coverImagePathsByIndex[1] || coverImagePathsByIndex.find((p) => Boolean(p)) || null;
  await supabase
    .from('yearbooks')
    .update({ cover_photo_path: coverPath })
    .eq('id', yearbookId)
    .eq('owner_id', userId);

  const { bundles, signedUrls } = await fetchUserYearbooks(userId);
  const updated = bundles.find((b) => b.yearbook.id === yearbookId);
  if (!updated) {
    throw new Error('Yearbook was saved but could not be reloaded from Supabase.');
  }

  return { bundle: updated, signedUrls };
}

export async function toggleYearbookPublicShare(
  userId: string,
  yearbook: YearbookRow,
  isPublic: boolean
): Promise<YearbookRow> {
  const supabase = requireSupabase();
  const slug = yearbook.share_slug || generateShareSlug(`${yearbook.title}-${yearbook.year}`);
  const { data, error } = await supabase
    .from('yearbooks')
    .update({ is_public: isPublic, share_slug: slug })
    .eq('id', yearbook.id)
    .eq('owner_id', userId)
    .select(
      'id, owner_id, title, subtitle, year, scope, cover_photo_path, stat_1_value, stat_1_label, stat_2_value, stat_2_label, stat_3_value, stat_3_label, stat_4_value, stat_4_label, is_public, share_slug, created_at, updated_at'
    )
    .single<YearbookRow>();

  if (error || !data) throw new Error(formatCloudError(error));
  return data;
}

export async function importLocalStoryToCloud(userId: string, localStory: Story): Promise<string> {
  const supabase = requireSupabase();
  const localBlobs = await getLocalPhotoBlobs().catch(() => ({} as Record<string, Blob>));
  const moments = normalizeMoments(localStory.moments);
  const yearNum = Number.parseInt(localStory.year, 10) || 2026;

  // Step 1: Create yearbooks row.
  const { data: yearbook, error: ybErr } = await supabase
    .from('yearbooks')
    .insert({
      owner_id: userId,
      title: localStory.name.trim() || 'My Yearbook',
      subtitle: localStory.tagline.trim() || null,
      year: yearNum,
      scope: localStory.scope ?? 'yearly',
      stat_1_value: localStory.stats[0]?.value ?? '0',
      stat_1_label: localStory.stats[0]?.label ?? 'chapters captured',
      stat_2_value: localStory.stats[1]?.value ?? '0',
      stat_2_label: localStory.stats[1]?.label ?? 'places visited',
      stat_3_value: localStory.stats[2]?.value ?? '365',
      stat_3_label: localStory.stats[2]?.label ?? 'days of showing up',
      stat_4_value: localStory.stats[3]?.value ?? '0',
      stat_4_label: localStory.stats[3]?.label ?? 'moments kept',
      is_public: false,
      share_slug: generateShareSlug(`${localStory.name}-${yearNum}`),
    })
    .select('id')
    .single<{ id: string }>();

  if (ybErr || !yearbook) throw new Error(formatCloudError(ybErr));

  const uploadedPaths: string[] = [];
  const uploadedCoverPaths: string[] = [];
  const uploadedPhotoIds: string[] = [];
  try {
    for (let idx = 0; idx < moments.length; idx++) {
      const m = moments[idx];
      const fields = buildChapterFields(m, idx + 1, localStory.scope ?? 'yearly');
      const { data: ch, error: chErr } = await supabase
        .from('chapters')
        .insert({
          yearbook_id: yearbook.id,
          owner_id: userId,
          ...fields,
          is_public: false,
        })
        .select('id')
        .single<{ id: string }>();

      if (chErr || !ch) throw new Error(formatCloudError(chErr));

      const localAtts = getMomentAttachments(m);
      for (let attIdx = 0; attIdx < localAtts.length; attIdx++) {
        const att = localAtts[attIdx];
        if (isLocalUploadedPhotoId(att.storagePath) && localBlobs[att.storagePath]) {
          const photoRow = await uploadPhotoAndRecord(
            userId,
            ch.id,
            localBlobs[att.storagePath],
            att.name,
            attIdx,
            att.name ?? null
          );
          uploadedPhotoIds.push(photoRow.id);
          uploadedPaths.push(photoRow.storage_path);
          if (getAttachmentKind(photoRow.mime_type, photoRow.storage_path) === 'image') {
            uploadedCoverPaths.push(photoRow.storage_path);
          }
        }
      }
    }

    if (uploadedCoverPaths.length > 0) {
      const { error: coverErr } = await supabase
        .from('yearbooks')
        .update({ cover_photo_path: uploadedCoverPaths[1] ?? uploadedCoverPaths[0] })
        .eq('id', yearbook.id)
        .eq('owner_id', userId);
      if (coverErr) throw new Error(formatCloudError(coverErr));
    }
  } catch (err) {
    // Roll back partial import so failed attempts leave zero orphan photos, chapters, or inflated storage_used_bytes.
    if (uploadedPhotoIds.length > 0) {
      await supabase.from('moment_photos').delete().in('id', uploadedPhotoIds);
    }
    if (uploadedPaths.length > 0) {
      await deleteStorageObjectPaths(uploadedPaths).catch(() => {});
    }
    await supabase.from('chapters').delete().eq('yearbook_id', yearbook.id).eq('owner_id', userId);
    await supabase.from('yearbooks').delete().eq('id', yearbook.id).eq('owner_id', userId);
    throw err;
  }

  // Only clear local draft after all Supabase inserts and uploads succeed.
  await clearAllLocalStorageAndPhotos();
  return yearbook.id;
}

const GROUP_SELECT =
  'id, owner_id, name, description, category, group_type, avatar_path, banner_path, common_invite_code, created_at';
const GROUP_SELECT_MID =
  'id, owner_id, name, description, category, avatar_path, banner_path, common_invite_code, created_at';
const GROUP_SELECT_FALLBACK =
  'id, owner_id, name, description, category, avatar_path, banner_path, created_at';

function normalizePrivateGroupRow(g: PrivateGroupRow): PrivateGroupRow {
  const inferredType: GroupType =
    g.group_type === 'business' || g.category === 'business' ? 'business' : 'social';
  return {
    ...g,
    group_type: inferredType,
  };
}

export async function fetchUserGroups(userId: string): Promise<GroupWithRole[]> {
  const supabase = requireSupabase();

  const { data: memberships, error: memErr } = await supabase
    .from('group_members')
    .select('group_id, user_id, role, joined_at')
    .eq('user_id', userId);

  if (memErr) throw new Error(formatCloudError(memErr));
  const memberRows = (memberships ?? []) as GroupMemberRow[];

  let ownRes = await supabase
    .from('private_groups')
    .select(GROUP_SELECT)
    .eq('owner_id', userId)
    .returns<PrivateGroupRow[]>();
  if (ownRes.error && isMissingColumnError(ownRes.error)) {
    ownRes = await supabase
      .from('private_groups')
      .select(GROUP_SELECT_MID)
      .eq('owner_id', userId)
      .returns<PrivateGroupRow[]>();
  }
  if (ownRes.error && isMissingColumnError(ownRes.error)) {
    ownRes = await supabase
      .from('private_groups')
      .select(GROUP_SELECT_FALLBACK)
      .eq('owner_id', userId)
      .returns<PrivateGroupRow[]>();
  }
  if (ownRes.error) throw new Error(formatCloudError(ownRes.error));
  const ownedGroups = (ownRes.data ?? []).map(normalizePrivateGroupRow);

  const memberGroupIds = memberRows.map((m) => m.group_id);
  let joinedGroups: PrivateGroupRow[] = [];
  if (memberGroupIds.length > 0) {
    let joinRes = await supabase
      .from('private_groups')
      .select(GROUP_SELECT)
      .in('id', memberGroupIds)
      .returns<PrivateGroupRow[]>();
    if (joinRes.error && isMissingColumnError(joinRes.error)) {
      joinRes = await supabase
        .from('private_groups')
        .select(GROUP_SELECT_MID)
        .in('id', memberGroupIds)
        .returns<PrivateGroupRow[]>();
    }
    if (joinRes.error && isMissingColumnError(joinRes.error)) {
      joinRes = await supabase
        .from('private_groups')
        .select(GROUP_SELECT_FALLBACK)
        .in('id', memberGroupIds)
        .returns<PrivateGroupRow[]>();
    }
    if (joinRes.error) throw new Error(formatCloudError(joinRes.error));
    joinedGroups = (joinRes.data ?? []).map(normalizePrivateGroupRow);
  }

  const byId = new Map<string, GroupWithRole>();
  for (const g of ownedGroups) {
    byId.set(g.id, { ...g, role: 'owner' });
  }
  for (const g of joinedGroups) {
    const mem = memberRows.find((m) => m.group_id === g.id);
    if (!byId.has(g.id)) {
      byId.set(g.id, { ...g, role: mem?.role ?? 'member' });
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function createPrivateGroup(
  userId: string,
  params: {
    name: string;
    description: string;
    category: EventCategory;
    groupType?: GroupType;
  }
): Promise<PrivateGroupRow> {
  const supabase = requireSupabase();
  const groupType: GroupType = params.groupType === 'business' ? 'business' : 'social';
  const effectiveCategory: EventCategory = groupType === 'business' ? 'business' : params.category;

  let groupRes = await supabase
    .from('private_groups')
    .insert({
      owner_id: userId,
      name: params.name.trim(),
      description: params.description.trim() || null,
      category: effectiveCategory,
      group_type: groupType,
    })
    .select(GROUP_SELECT)
    .single<PrivateGroupRow>();

  if (groupRes.error && isMissingColumnError(groupRes.error)) {
    groupRes = await supabase
      .from('private_groups')
      .insert({
        owner_id: userId,
        name: params.name.trim(),
        description: params.description.trim() || null,
        category: effectiveCategory,
      })
      .select(GROUP_SELECT_MID)
      .single<PrivateGroupRow>();
  }

  if (groupRes.error && isMissingColumnError(groupRes.error)) {
    groupRes = await supabase
      .from('private_groups')
      .insert({
        owner_id: userId,
        name: params.name.trim(),
        description: params.description.trim() || null,
        category: effectiveCategory,
      })
      .select(GROUP_SELECT_FALLBACK)
      .single<PrivateGroupRow>();
  }

  if (groupRes.error || !groupRes.data) {
    throw new Error(formatCloudError(groupRes.error, 'group_create'));
  }

  // Database trigger on_private_group_created automatically inserts (group_id, owner_id, 'owner') into group_members.
  return normalizePrivateGroupRow(groupRes.data);
}

export async function regenerateGroupCommonInviteCode(groupId: string): Promise<string> {
  const supabase = requireSupabase();
  const nextCode = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const { data, error } = await supabase
    .from('private_groups')
    .update({ common_invite_code: nextCode })
    .eq('id', groupId)
    .select('common_invite_code')
    .single<{ common_invite_code: string | null }>();

  if (error) throw new Error(formatCloudError(error, 'group'));
  return data?.common_invite_code || nextCode;
}

export async function uploadGroupAvatar(
  groupId: string,
  file: Blob,
  originalName?: string,
  previousAvatarPath?: string | null
): Promise<{ storagePath: string; signedUrl: string }> {
  const supabase = requireSupabase();
  const uploaded = await uploadStorageObject({
    file,
    originalName,
    legacyStoragePath: `groups/${groupId}/profile/${crypto.randomUUID()}`,
    ikFolder: `/moments365days/groups/${groupId}/profile`,
    maxDimension: 1200,
  });

  const { error: dbErr } = await supabase
    .from('private_groups')
    .update({ avatar_path: uploaded.storagePath })
    .eq('id', groupId);

  if (dbErr) {
    await deleteStorageObjectPaths([uploaded.storagePath]).catch(() => {});
    throw new Error(formatCloudError(dbErr, 'group'));
  }

  if (
    isOwnedStoragePath(
      previousAvatarPath,
      `groups/${groupId}/profile/`,
      `/moments365days/groups/${groupId}/profile/`
    )
  ) {
    await deleteStorageObjectPaths([previousAvatarPath]).catch(() => {});
  }

  const signed = await signStoragePaths([uploaded.storagePath]);
  return { storagePath: uploaded.storagePath, signedUrl: signed[uploaded.storagePath] ?? '' };
}

export async function removeGroupAvatar(groupId: string, avatarPath: string | null): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('private_groups')
    .update({ avatar_path: null })
    .eq('id', groupId);
  if (error) throw new Error(formatCloudError(error, 'group'));

  if (
    isOwnedStoragePath(
      avatarPath,
      `groups/${groupId}/profile/`,
      `/moments365days/groups/${groupId}/profile/`
    )
  ) {
    await deleteStorageObjectPaths([avatarPath]).catch(() => {});
  }
}

export async function uploadGroupBanner(
  groupId: string,
  file: Blob,
  originalName?: string,
  previousBannerPath?: string | null
): Promise<{ storagePath: string; signedUrl: string }> {
  const supabase = requireSupabase();
  const uploaded = await uploadStorageObject({
    file,
    originalName,
    legacyStoragePath: `groups/${groupId}/banner/${crypto.randomUUID()}`,
    ikFolder: `/moments365days/groups/${groupId}/banner`,
    maxDimension: 1200,
  });

  const { error: dbErr } = await supabase
    .from('private_groups')
    .update({ banner_path: uploaded.storagePath })
    .eq('id', groupId);

  if (dbErr) {
    await deleteStorageObjectPaths([uploaded.storagePath]).catch(() => {});
    throw new Error(formatCloudError(dbErr, 'group'));
  }

  if (
    isOwnedStoragePath(
      previousBannerPath,
      `groups/${groupId}/banner/`,
      `/moments365days/groups/${groupId}/banner/`
    )
  ) {
    await deleteStorageObjectPaths([previousBannerPath]).catch(() => {});
  }

  const signed = await signStoragePaths([uploaded.storagePath]);
  return { storagePath: uploaded.storagePath, signedUrl: signed[uploaded.storagePath] ?? '' };
}

export async function removeGroupBanner(groupId: string, bannerPath: string | null): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('private_groups')
    .update({ banner_path: null })
    .eq('id', groupId);
  if (error) throw new Error(formatCloudError(error, 'group'));

  if (
    isOwnedStoragePath(
      bannerPath,
      `groups/${groupId}/banner/`,
      `/moments365days/groups/${groupId}/banner/`
    )
  ) {
    await deleteStorageObjectPaths([bannerPath]).catch(() => {});
  }
}

export function buildGroupMeetingShareUrl(groupId: string, meetingId: string): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://my-year-in-moments.vercel.app';
  return `${origin}/#group=${encodeURIComponent(groupId)}&meeting=${encodeURIComponent(meetingId)}`;
}

export function normalizeGroupMeetingRow(raw: Record<string, unknown>): GroupMeetingRow {
  const rawMode = String(raw.mode ?? 'video').toLowerCase();
  const mode: GroupMeetingMode = rawMode === 'voice' ? 'voice' : 'video';
  const rawInvited = Array.isArray(raw.invited_user_ids)
    ? raw.invited_user_ids.map((id) => String(id)).filter(Boolean)
    : null;
  const createdAt = String(raw.created_at ?? '');
  const startedAt =
    typeof raw.started_at === 'string' && raw.started_at ? raw.started_at : createdAt || null;
  return {
    id: String(raw.id ?? ''),
    group_id: String(raw.group_id ?? ''),
    host_id: String(raw.host_id ?? raw.started_by ?? raw.created_by ?? raw.user_id ?? ''),
    started_by: typeof raw.started_by === 'string' ? raw.started_by : null,
    invited_user_ids: rawInvited,
    mode,
    room_slug: String(raw.room_slug ?? ''),
    title: typeof raw.title === 'string' ? raw.title : null,
    status: String(raw.status ?? 'live'),
    started_at: startedAt,
    created_at: createdAt,
    ended_at: typeof raw.ended_at === 'string' ? raw.ended_at : null,
  };
}

export async function fetchMeetingMaxMinutes(meetingStartedBy?: string | null): Promise<number> {
  const supabase = requireSupabase();
  try {
    let targetTier: PlanTier = 'prime';
    if (meetingStartedBy) {
      const { data: hostProfile } = await supabase
        .from('profiles')
        .select('plan')
        .eq('id', meetingStartedBy)
        .maybeSingle<{ plan?: PlanTier | null }>();
      if (hostProfile?.plan === 'free' || hostProfile?.plan === 'pro' || hostProfile?.plan === 'prime') {
        targetTier = hostProfile.plan;
      }
    }

    const { data, error } = await supabase
      .from('plan_limits')
      .select('tier, max_call_minutes')
      .in('tier', [targetTier, 'prime']);

    if (!error && Array.isArray(data)) {
      const rows = data as { tier?: string; max_call_minutes?: unknown }[];
      const exactRow = rows.find((r) => r.tier === targetTier);
      const primeRow = rows.find((r) => r.tier === 'prime');
      const rawVal = exactRow?.max_call_minutes ?? primeRow?.max_call_minutes;
      if (rawVal !== undefined && rawVal !== null && !Number.isNaN(Number(rawVal))) {
        return Number(rawVal);
      }
    }
  } catch {
    // Fall back to Prime default if plan_limits or host profile lookup is restricted by RLS.
  }
  return 60;
}

export function isGroupMeetingLive(meeting: { status: string; ended_at?: string | null }): boolean {
  const s = (meeting.status || '').trim().toLowerCase();
  return !meeting.ended_at && (s === 'live' || s === 'active');
}

export function canUserAccessMeeting(
  meeting: GroupMeetingRow,
  userId: string,
  isGroupOwner: boolean
): boolean {
  if (isGroupOwner || meeting.host_id === userId || meeting.started_by === userId) {
    return true;
  }
  if (meeting.invited_user_ids === null || meeting.invited_user_ids === undefined) {
    return true;
  }
  return meeting.invited_user_ids.includes(userId);
}

export async function fetchGroupMeetingById(meetingId: string): Promise<GroupMeetingRow | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('group_meetings')
    .select('*')
    .eq('id', meetingId)
    .maybeSingle<Record<string, unknown>>();

  if (error) {
    throw new Error(formatCloudError(error, 'group'));
  }

  return data ? normalizeGroupMeetingRow(data) : null;
}

export async function fetchActiveGroupMeetings(groupId: string): Promise<GroupMeetingRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('group_meetings')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatCloudError(error, 'group'));
  }

  return ((data ?? []) as Record<string, unknown>[])
    .map(normalizeGroupMeetingRow)
    .filter((m) => isGroupMeetingLive(m) && Boolean(m.room_slug));
}

export async function createGroupMeeting(
  groupId: string,
  hostId: string,
  mode: GroupMeetingMode,
  title?: string,
  invitedUserIds?: string[] | null
): Promise<GroupMeetingRow> {
  const supabase = requireSupabase();
  const roomSlug = `myyear-${groupId.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}`;
  const cleanTitle = title?.trim() || (mode === 'voice' ? 'Group Voice Call' : 'Group Video Meeting');
  const cleanInvited =
    Array.isArray(invitedUserIds) && invitedUserIds.length > 0
      ? Array.from(new Set(invitedUserIds))
      : null;

  // Mark any stale active/live meetings from this host in the same group as ended so banners don't pile up.
  const endedAt = new Date().toISOString();
  const cleanupRes = await supabase
    .from('group_meetings')
    .update({ status: 'ended', ended_at: endedAt })
    .eq('group_id', groupId)
    .eq('host_id', hostId)
    .in('status', ['active', 'live']);
  if (cleanupRes.error && isMissingColumnError(cleanupRes.error)) {
    try {
      await supabase
        .from('group_meetings')
        .update({ status: 'ended' })
        .eq('group_id', groupId)
        .in('status', ['active', 'live']);
    } catch {
      // Ignore cleanup fallback errors.
    }
  }

  const startedAtIso = new Date().toISOString();
  const candidates: Record<string, unknown>[] = [
    {
      group_id: groupId,
      host_id: hostId,
      started_by: hostId,
      invited_user_ids: cleanInvited,
      mode,
      room_slug: roomSlug,
      title: cleanTitle,
      status: 'live',
      started_at: startedAtIso,
    },
    {
      group_id: groupId,
      host_id: hostId,
      started_by: hostId,
      invited_user_ids: cleanInvited,
      mode,
      room_slug: roomSlug,
      title: cleanTitle,
      status: 'live',
    },
    {
      group_id: groupId,
      host_id: hostId,
      invited_user_ids: cleanInvited,
      mode,
      room_slug: roomSlug,
      title: cleanTitle,
      status: 'live',
    },
    {
      group_id: groupId,
      host_id: hostId,
      started_by: hostId,
      invited_user_ids: cleanInvited,
      mode,
      room_slug: roomSlug,
      title: cleanTitle,
      status: 'active',
    },
    {
      group_id: groupId,
      host_id: hostId,
      invited_user_ids: cleanInvited,
      mode,
      room_slug: roomSlug,
      title: cleanTitle,
      status: 'active',
    },
    { group_id: groupId, host_id: hostId, mode, room_slug: roomSlug, title: cleanTitle, status: 'active' },
    { group_id: groupId, host_id: hostId, mode, room_slug: roomSlug, status: 'active' },
    { group_id: groupId, created_by: hostId, mode, room_slug: roomSlug, status: 'active' },
    { group_id: groupId, mode, room_slug: roomSlug },
  ];

  let lastErr: unknown = null;
  for (const payload of candidates) {
    const res = await supabase
      .from('group_meetings')
      .insert(payload)
      .select('*')
      .single<Record<string, unknown>>();
    if (!res.error && res.data) {
      return normalizeGroupMeetingRow(res.data);
    }
    lastErr = res.error;
    if (!isMissingColumnError(res.error)) {
      const msg = String((res.error as { message?: unknown }).message ?? '').toLowerCase();
      // If a DB check constraint rejects status='live', continue trying 'active' candidates.
      if (msg.includes('check') && payload.status === 'live') {
        continue;
      }
      throw new Error(formatCloudError(res.error, 'group'));
    }
  }

  throw new Error(formatCloudError(lastErr, 'group'));
}

export async function endGroupMeeting(meetingId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('group_meetings')
    .update({ status: 'ended', ended_at: new Date().toISOString() })
    .eq('id', meetingId);

  if (error && isMissingColumnError(error)) {
    const fallback = await supabase
      .from('group_meetings')
      .update({ status: 'ended' })
      .eq('id', meetingId);
    if (fallback.error) throw new Error(formatCloudError(fallback.error, 'group'));
    return;
  }

  if (error) throw new Error(formatCloudError(error, 'group'));
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message ?? '') : '';
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    message.toLowerCase().includes('schema cache') ||
    message.toLowerCase().includes('does not exist')
  );
}

export function normalizeGroupMomentRow(raw: Record<string, unknown>): GroupMomentRow {
  return {
    id: String(raw.id ?? ''),
    group_id: String(raw.group_id ?? ''),
    author_id: String(raw.author_id ?? raw.created_by ?? raw.owner_id ?? raw.user_id ?? ''),
    title: String(raw.title ?? 'Untitled moment'),
    story: typeof raw.story === 'string' ? raw.story : '',
    category: normalizeEventCategory(typeof raw.category === 'string' ? raw.category : 'personal'),
    location_name: typeof raw.location_name === 'string' ? raw.location_name : null,
    happened_on: typeof raw.happened_on === 'string' ? raw.happened_on : null,
    text_style: normalizeMomentTextStyle(raw.text_style),
    created_at: String(raw.created_at ?? ''),
  };
}

export function normalizeGroupMomentPhotoRow(raw: Record<string, unknown>): GroupMomentPhotoRow {
  return {
    id: String(raw.id ?? ''),
    moment_id: String(raw.moment_id ?? raw.group_moment_id ?? ''),
    storage_path: String(raw.storage_path ?? ''),
    mime_type: String(raw.mime_type ?? 'image/jpeg'),
    size_bytes: Number(raw.size_bytes ?? 0),
    caption: typeof raw.caption === 'string' ? raw.caption : null,
    sort_order: Number(raw.sort_order ?? 0),
    created_at: String(raw.created_at ?? ''),
  };
}

export function normalizeGroupMomentReplyRow(raw: Record<string, unknown>): GroupMomentReplyRow {
  return {
    id: String(raw.id ?? ''),
    moment_id: String(raw.moment_id ?? raw.group_moment_id ?? ''),
    author_id: String(raw.author_id ?? raw.user_id ?? raw.created_by ?? ''),
    body: String(raw.body ?? raw.content ?? raw.reply ?? raw.text ?? ''),
    text_style: normalizeMomentTextStyle(raw.text_style),
    created_at: String(raw.created_at ?? ''),
  };
}

export async function fetchGroupDetails(groupId: string): Promise<{
  moments: GroupMomentWithPhotos[];
  invites: GroupInviteRow[];
  signedUrls: Record<string, string>;
}> {
  const supabase = requireSupabase();

  const { data: momentRowsData, error: mErr } = await supabase
    .from('group_moments')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (mErr) throw new Error(formatCloudError(mErr, 'group'));
  const rawMoments = (momentRowsData ?? []) as Record<string, unknown>[];
  const groupMoments = rawMoments.map(normalizeGroupMomentRow);

  let photos: GroupMomentPhotoRow[] = [];
  let replies: GroupMomentReplyRow[] = [];
  let signedUrls: Record<string, string> = {};

  if (groupMoments.length > 0) {
    const momentIds = groupMoments.map((m) => m.id);
    const { data: phData, error: phErr } = await supabase
      .from('group_moment_photos')
      .select('*')
      .in('moment_id', momentIds)
      .order('sort_order', { ascending: true });

    if (phErr && isMissingColumnError(phErr)) {
      const retry = await supabase
        .from('group_moment_photos')
        .select('*')
        .in('group_moment_id', momentIds)
        .order('sort_order', { ascending: true });
      if (retry.error) throw new Error(formatCloudError(retry.error, 'group'));
      photos = ((retry.data ?? []) as Record<string, unknown>[]).map(normalizeGroupMomentPhotoRow);
    } else if (phErr) {
      throw new Error(formatCloudError(phErr, 'group'));
    } else {
      photos = ((phData ?? []) as Record<string, unknown>[]).map(normalizeGroupMomentPhotoRow);
    }

    const { data: repData, error: repErr } = await supabase
      .from('group_moment_replies')
      .select('*')
      .in('moment_id', momentIds)
      .order('created_at', { ascending: true });

    if (repErr && isMissingColumnError(repErr)) {
      const retryRep = await supabase
        .from('group_moment_replies')
        .select('*')
        .in('group_moment_id', momentIds)
        .order('created_at', { ascending: true });
      if (!retryRep.error) {
        replies = ((retryRep.data ?? []) as Record<string, unknown>[]).map(normalizeGroupMomentReplyRow);
      }
    } else if (!repErr) {
      replies = ((repData ?? []) as Record<string, unknown>[]).map(normalizeGroupMomentReplyRow);
    }

    signedUrls = await signStoragePaths(photos.map((p) => p.storage_path));
  }

  const moments: GroupMomentWithPhotos[] = groupMoments.map((moment) => ({
    moment,
    photos: photos
      .filter((p) => p.moment_id === moment.id)
      .sort((a, b) => a.sort_order - b.sort_order),
    replies: replies.filter((r) => r.moment_id === moment.id),
  }));

  const { data: invData, error: invErr } = await supabase
    .from('group_invites')
    .select('id, group_id, invited_by, invited_email, invite_token, status, expires_at, created_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (invErr) throw new Error(formatCloudError(invErr));

  return { moments, invites: (invData ?? []) as GroupInviteRow[], signedUrls };
}

export async function fetchGroupMembers(groupId: string): Promise<{
  members: GroupMemberProfile[];
  avatarUrls: Record<string, string>;
}> {
  const supabase = requireSupabase();
  try {
    const { data, error } = await supabase.rpc('list_group_members', { p_group_id: groupId });
    if (error) throw new Error(formatCloudError(error, 'group'));

    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    const members: GroupMemberProfile[] = rows
      .map((raw) => {
        const rawRole = String(raw.role ?? 'member').toLowerCase();
        const role: GroupRole =
          rawRole === 'owner' ? 'owner' : rawRole === 'admin' ? 'admin' : 'member';
        return {
          user_id: String(raw.user_id ?? raw.id ?? raw.member_id ?? ''),
          role,
          display_name: typeof raw.display_name === 'string' ? raw.display_name : null,
          email: typeof raw.email === 'string' ? raw.email : null,
          avatar_url: typeof raw.avatar_url === 'string' ? raw.avatar_url : null,
          joined_at: typeof raw.joined_at === 'string' ? raw.joined_at : undefined,
        };
      })
      .filter((m) => Boolean(m.user_id));

    const avatarPaths = members
      .map((m) => m.avatar_url ?? '')
      .filter((path) => Boolean(path) && !path.startsWith('http://') && !path.startsWith('https://'));

    const signed = await signStoragePaths(avatarPaths).catch(() => ({} as Record<string, string>));
    const avatarUrls: Record<string, string> = {};
    for (const m of members) {
      if (!m.avatar_url) continue;
      if (m.avatar_url.startsWith('http://') || m.avatar_url.startsWith('https://')) {
        avatarUrls[m.avatar_url] = m.avatar_url;
      } else if (signed[m.avatar_url]) {
        avatarUrls[m.avatar_url] = signed[m.avatar_url];
      }
    }

    return { members, avatarUrls };
  } catch (err) {
    throw new Error(formatCloudError(err, 'group'));
  }
}

async function uploadGroupMomentAttachments(
  userId: string,
  groupId: string,
  momentId: string,
  files: File[],
  startSortOrder = 0
): Promise<GroupMomentPhotoRow[]> {
  const supabase = requireSupabase();
  const photos: GroupMomentPhotoRow[] = [];
  const uploadedPaths: string[] = [];
  const insertedPhotoIds: string[] = [];

  try {
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      const safeBase =
        file.name
          .replace(/[^a-zA-Z0-9._-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 64) || 'attachment';
      const uploaded = await uploadStorageObject({
        file,
        originalName: file.name,
        legacyStoragePath: `groups/${groupId}/moments/${momentId}/${crypto.randomUUID().slice(0, 8)}-${safeBase}`,
        ikFolder: `/moments365days/groups/${groupId}/moments/${momentId}`,
        maxDimension: 1600,
      });
      const sortOrder = startSortOrder + idx;
      uploadedPaths.push(uploaded.storagePath);

      const photoPayloads: Record<string, unknown>[] = [
        {
          moment_id: momentId,
          group_id: groupId,
          owner_id: userId,
          storage_path: uploaded.storagePath,
          mime_type: uploaded.mimeType,
          size_bytes: uploaded.sizeBytes,
          caption: file.name || null,
          sort_order: sortOrder,
        },
        {
          moment_id: momentId,
          owner_id: userId,
          storage_path: uploaded.storagePath,
          mime_type: uploaded.mimeType,
          size_bytes: uploaded.sizeBytes,
          caption: file.name || null,
          sort_order: sortOrder,
        },
        {
          moment_id: momentId,
          uploaded_by: userId,
          storage_path: uploaded.storagePath,
          mime_type: uploaded.mimeType,
          size_bytes: uploaded.sizeBytes,
          caption: file.name || null,
          sort_order: sortOrder,
        },
        {
          moment_id: momentId,
          storage_path: uploaded.storagePath,
          mime_type: uploaded.mimeType,
          size_bytes: uploaded.sizeBytes,
          sort_order: sortOrder,
        },
      ];

      let createdPhotoRaw: Record<string, unknown> | null = null;
      let lastPhotoErr: unknown = null;

      for (const payload of photoPayloads) {
        const res = await supabase
          .from('group_moment_photos')
          .insert(payload)
          .select('*')
          .single<Record<string, unknown>>();
        if (!res.error && res.data) {
          createdPhotoRaw = res.data;
          break;
        }
        lastPhotoErr = res.error;
        if (!isMissingColumnError(res.error)) {
          break;
        }
      }

      if (!createdPhotoRaw) {
        throw new Error(formatCloudError(lastPhotoErr, 'upload'));
      }

      const photoRow = normalizeGroupMomentPhotoRow(createdPhotoRaw);
      insertedPhotoIds.push(photoRow.id);
      photos.push(photoRow);
    }

    return photos;
  } catch (err) {
    if (insertedPhotoIds.length > 0) {
      await supabase.from('group_moment_photos').delete().in('id', insertedPhotoIds);
    }
    if (uploadedPaths.length > 0) {
      await deleteStorageObjectPaths(uploadedPaths).catch(() => {});
    }
    throw err;
  }
}

export async function addGroupMomentAttachments(
  userId: string,
  groupId: string,
  momentId: string,
  files: File[],
  startSortOrder = 0
): Promise<GroupMomentPhotoRow[]> {
  for (const f of files) {
    if (f.size > MAX_GROUP_ATTACHMENT_BYTES) {
      throw new Error(`"${f.name}" exceeds the 50 MB per-file limit (${formatBytes(f.size)}).`);
    }
  }
  if (files.length === 0) return [];
  return uploadGroupMomentAttachments(userId, groupId, momentId, files, startSortOrder);
}

export async function deleteGroupMomentAttachment(photo: GroupMomentPhotoRow): Promise<void> {
  const supabase = requireSupabase();
  const { error: phErr } = await supabase.from('group_moment_photos').delete().eq('id', photo.id);
  if (phErr) throw new Error(formatCloudError(phErr, 'group'));

  const { data: remaining } = await supabase
    .from('group_moment_photos')
    .select('id')
    .eq('storage_path', photo.storage_path)
    .limit(1);
  if (!remaining || remaining.length === 0) {
    await deleteStorageObjectPaths([photo.storage_path]).catch(() => {});
  }
}

export async function createGroupMoment(
  userId: string,
  groupId: string,
  params: {
    title: string;
    story: string;
    category: EventCategory;
    locationName: string;
    happenedOn: string;
    textStyle?: MomentTextStyle | null;
  },
  files: File[] = []
): Promise<GroupMomentWithPhotos> {
  for (const f of files) {
    if (f.size > MAX_GROUP_ATTACHMENT_BYTES) {
      throw new Error(`"${f.name}" exceeds the 50 MB per-file limit (${formatBytes(f.size)}).`);
    }
  }

  const supabase = requireSupabase();
  const basePayload = {
    group_id: groupId,
    title: params.title.trim() || 'New moment',
    story: params.story.trim(),
    category: params.category,
    location_name: params.locationName.trim() || null,
    happened_on: params.happenedOn.trim() || null,
  };
  const resolvedStyle = normalizeMomentTextStyle(params.textStyle) ?? DEFAULT_MOMENT_TEXT_STYLE;
  const styledBasePayload = { ...basePayload, text_style: resolvedStyle };

  const authorCandidates: Record<string, unknown>[] = [
    { ...styledBasePayload, author_id: userId },
    { ...styledBasePayload, created_by: userId },
    { ...styledBasePayload, owner_id: userId },
    { ...styledBasePayload, user_id: userId },
    styledBasePayload,
    { ...basePayload, author_id: userId },
    { ...basePayload, created_by: userId },
    { ...basePayload, owner_id: userId },
    { ...basePayload, user_id: userId },
    basePayload,
  ];

  let createdMomentRaw: Record<string, unknown> | null = null;
  let lastInsertErr: unknown = null;

  for (const payload of authorCandidates) {
    const res = await supabase
      .from('group_moments')
      .insert(payload)
      .select('*')
      .single<Record<string, unknown>>();
    if (!res.error && res.data) {
      createdMomentRaw = res.data;
      break;
    }
    lastInsertErr = res.error;
    if (!isMissingColumnError(res.error)) {
      throw new Error(formatCloudError(res.error, 'group'));
    }
  }

  if (!createdMomentRaw) {
    throw new Error(formatCloudError(lastInsertErr, 'group'));
  }

  const moment = normalizeGroupMomentRow(createdMomentRaw);

  try {
    const photos = await uploadGroupMomentAttachments(userId, groupId, moment.id, files, 0);
    return { moment, photos, replies: [] };
  } catch (err) {
    await supabase.from('group_moments').delete().eq('id', moment.id);
    throw err;
  }
}

export async function uploadCallSharedFile(
  groupId: string,
  meetingId: string,
  file: File
): Promise<{
  storagePath: string;
  signedUrl: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}> {
  if (file.size > MAX_GROUP_ATTACHMENT_BYTES) {
    throw new Error(`"${file.name}" exceeds the 50 MB per-file limit (${formatBytes(file.size)}).`);
  }

  const safeBase =
    file.name
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'attachment';
  const uploaded = await uploadStorageObject({
    file,
    originalName: file.name,
    legacyStoragePath: `groups/${groupId}/calls/${meetingId}/${crypto.randomUUID().slice(0, 8)}-${safeBase}`,
    ikFolder: `/moments365days/groups/${groupId}/calls/${meetingId}`,
    maxDimension: 1600,
  });

  const signed = await signStoragePaths([uploaded.storagePath]);
  return {
    storagePath: uploaded.storagePath,
    signedUrl: signed[uploaded.storagePath] ?? '',
    mimeType: uploaded.mimeType,
    sizeBytes: uploaded.sizeBytes,
    fileName: file.name || safeBase,
  };
}

export async function updateGroupMoment(
  momentId: string,
  params: {
    title: string;
    story: string;
    category: EventCategory;
    locationName: string;
    happenedOn: string;
    textStyle?: MomentTextStyle | null;
  }
): Promise<GroupMomentRow> {
  const supabase = requireSupabase();
  const baseUpdate = {
    title: params.title.trim() || 'New moment',
    story: params.story.trim(),
    category: params.category,
    location_name: params.locationName.trim() || null,
    happened_on: params.happenedOn.trim() || null,
  };
  const styledUpdate = params.textStyle
    ? { ...baseUpdate, text_style: normalizeMomentTextStyle(params.textStyle) ?? DEFAULT_MOMENT_TEXT_STYLE }
    : baseUpdate;

  let { data, error } = await supabase
    .from('group_moments')
    .update(styledUpdate)
    .eq('id', momentId)
    .select('*')
    .single<Record<string, unknown>>();

  if (error && isMissingColumnError(error) && params.textStyle) {
    const retry = await supabase
      .from('group_moments')
      .update(baseUpdate)
      .eq('id', momentId)
      .select('*')
      .single<Record<string, unknown>>();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) throw new Error(formatCloudError(error, 'group'));
  return normalizeGroupMomentRow(data);
}

export async function repostGroupMoment(
  userId: string,
  groupId: string,
  sourceMoment: GroupMomentRow,
  sourcePhotos: GroupMomentPhotoRow[],
  overrides?: {
    title?: string;
    story?: string;
    category?: EventCategory;
    locationName?: string;
    happenedOn?: string;
    textStyle?: MomentTextStyle | null;
  }
): Promise<{ mode: 'bumped' | 'reposted'; moment: GroupMomentRow }> {
  const supabase = requireSupabase();
  const nextTitle = (overrides?.title ?? sourceMoment.title).trim() || 'New moment';
  const nextStory = (overrides?.story ?? sourceMoment.story).trim();
  const nextCategory = overrides?.category ?? sourceMoment.category;
  const nextLocation = (overrides?.locationName ?? sourceMoment.location_name ?? '').trim() || null;
  const nextHappenedOn = (overrides?.happenedOn ?? sourceMoment.happened_on ?? '').trim() || null;
  const nextStyle =
    normalizeMomentTextStyle(overrides?.textStyle ?? sourceMoment.text_style) ?? DEFAULT_MOMENT_TEXT_STYLE;
  const nowIso = new Date().toISOString();

  // First attempt to bump the existing moment to the top (updating created_at alongside edits).
  let bumpRes = await supabase
    .from('group_moments')
    .update({
      title: nextTitle,
      story: nextStory,
      category: nextCategory,
      location_name: nextLocation,
      happened_on: nextHappenedOn,
      text_style: nextStyle,
      created_at: nowIso,
    })
    .eq('id', sourceMoment.id)
    .select('*')
    .single<Record<string, unknown>>();

  if (bumpRes.error && isMissingColumnError(bumpRes.error)) {
    bumpRes = await supabase
      .from('group_moments')
      .update({
        title: nextTitle,
        story: nextStory,
        category: nextCategory,
        location_name: nextLocation,
        happened_on: nextHappenedOn,
        created_at: nowIso,
      })
      .eq('id', sourceMoment.id)
      .select('*')
      .single<Record<string, unknown>>();
  }

  if (!bumpRes.error && bumpRes.data) {
    const bumped = normalizeGroupMomentRow(bumpRes.data);
    const prevTime = new Date(sourceMoment.created_at).getTime();
    const nextTime = new Date(bumped.created_at).getTime();
    if (!Number.isNaN(nextTime) && (Number.isNaN(prevTime) || nextTime > prevTime)) {
      return { mode: 'bumped', moment: bumped };
    }
  }

  // Fallback if created_at cannot be bumped in place: insert a fresh repost referencing existing attachments.
  const basePayload = {
    group_id: groupId,
    title: nextTitle,
    story: nextStory,
    category: nextCategory,
    location_name: nextLocation,
    happened_on: nextHappenedOn,
  };
  const styledBasePayload = { ...basePayload, text_style: nextStyle };
  const authorCandidates: Record<string, unknown>[] = [
    { ...styledBasePayload, author_id: userId },
    { ...styledBasePayload, created_by: userId },
    { ...styledBasePayload, owner_id: userId },
    { ...styledBasePayload, user_id: userId },
    styledBasePayload,
    { ...basePayload, author_id: userId },
    { ...basePayload, created_by: userId },
    { ...basePayload, owner_id: userId },
    { ...basePayload, user_id: userId },
    basePayload,
  ];

  let createdRaw: Record<string, unknown> | null = null;
  let lastErr: unknown = null;
  for (const payload of authorCandidates) {
    const res = await supabase
      .from('group_moments')
      .insert(payload)
      .select('*')
      .single<Record<string, unknown>>();
    if (!res.error && res.data) {
      createdRaw = res.data;
      break;
    }
    lastErr = res.error;
    if (!isMissingColumnError(res.error)) {
      throw new Error(formatCloudError(res.error, 'group'));
    }
  }

  if (!createdRaw) {
    throw new Error(formatCloudError(lastErr, 'group'));
  }

  const createdMoment = normalizeGroupMomentRow(createdRaw);
  for (let idx = 0; idx < sourcePhotos.length; idx++) {
    const ph = sourcePhotos[idx];
    const photoPayloads: Record<string, unknown>[] = [
      {
        moment_id: createdMoment.id,
        group_id: groupId,
        owner_id: userId,
        storage_path: ph.storage_path,
        mime_type: ph.mime_type,
        size_bytes: ph.size_bytes,
        caption: ph.caption,
        sort_order: idx,
      },
      {
        moment_id: createdMoment.id,
        owner_id: userId,
        storage_path: ph.storage_path,
        mime_type: ph.mime_type,
        size_bytes: ph.size_bytes,
        caption: ph.caption,
        sort_order: idx,
      },
      {
        moment_id: createdMoment.id,
        storage_path: ph.storage_path,
        mime_type: ph.mime_type,
        size_bytes: ph.size_bytes,
        sort_order: idx,
      },
    ];
    for (const payload of photoPayloads) {
      const pRes = await supabase.from('group_moment_photos').insert(payload);
      if (!pRes.error) break;
      if (!isMissingColumnError(pRes.error)) break;
    }
  }

  return { mode: 'reposted', moment: createdMoment };
}

export async function deleteGroupMoment(momentId: string, photos: GroupMomentPhotoRow[]): Promise<void> {
  const supabase = requireSupabase();
  await supabase.from('group_moment_replies').delete().eq('moment_id', momentId);
  for (const photo of photos) {
    const { error: phErr } = await supabase.from('group_moment_photos').delete().eq('id', photo.id);
    if (phErr) throw new Error(formatCloudError(phErr, 'group'));
    // Only delete the Storage object if no other group_moment_photos row (e.g. a repost) still references it.
    const { data: remaining } = await supabase
      .from('group_moment_photos')
      .select('id')
      .eq('storage_path', photo.storage_path)
      .limit(1);
    if (!remaining || remaining.length === 0) {
      await deleteStorageObjectPaths([photo.storage_path]).catch(() => {});
    }
  }

  const { error } = await supabase.from('group_moments').delete().eq('id', momentId);
  if (error) throw new Error(formatCloudError(error, 'group'));
}

export async function createGroupMomentReply(
  userId: string,
  momentId: string,
  body: string,
  textStyle?: MomentTextStyle | null
): Promise<GroupMomentReplyRow> {
  const trimmed = body.trim();
  if (!trimmed) {
    throw new Error('Write a reply before sending.');
  }
  const supabase = requireSupabase();
  const resolvedStyle = normalizeMomentTextStyle(textStyle) ?? DEFAULT_MOMENT_TEXT_STYLE;
  const candidates: Record<string, unknown>[] = [
    { moment_id: momentId, author_id: userId, body: trimmed, text_style: resolvedStyle },
    { moment_id: momentId, user_id: userId, body: trimmed, text_style: resolvedStyle },
    { moment_id: momentId, author_id: userId, content: trimmed, text_style: resolvedStyle },
    { moment_id: momentId, body: trimmed, text_style: resolvedStyle },
    { moment_id: momentId, author_id: userId, body: trimmed },
    { moment_id: momentId, user_id: userId, body: trimmed },
    { moment_id: momentId, author_id: userId, content: trimmed },
    { moment_id: momentId, body: trimmed },
  ];

  let lastErr: unknown = null;
  for (const payload of candidates) {
    const res = await supabase
      .from('group_moment_replies')
      .insert(payload)
      .select('*')
      .single<Record<string, unknown>>();
    if (!res.error && res.data) {
      return normalizeGroupMomentReplyRow(res.data);
    }
    lastErr = res.error;
    if (!isMissingColumnError(res.error)) {
      throw new Error(formatCloudError(res.error, 'group'));
    }
  }

  throw new Error(formatCloudError(lastErr, 'group'));
}

export async function deleteGroupMomentReply(replyId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase.from('group_moment_replies').delete().eq('id', replyId);
  if (error) throw new Error(formatCloudError(error, 'group'));
}

export async function blockGroupMember(groupId: string, targetUserId: string): Promise<void> {
  const supabase = requireSupabase();
  try {
    const { error } = await supabase.rpc('block_group_member', {
      p_group_id: groupId,
      p_target_user_id: targetUserId,
    });
    if (error) throw new Error(formatCloudError(error, 'group'));
  } catch (err) {
    throw new Error(formatCloudError(err, 'group'));
  }
}

export async function fetchBlockedGroupUsers(groupId: string): Promise<GroupBlockedUserRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('group_blocked_users')
    .select('*')
    .eq('group_id', groupId);
  if (error) throw new Error(formatCloudError(error, 'group'));
  return ((data ?? []) as Record<string, unknown>[]).map((raw) => ({
    id: typeof raw.id === 'string' ? raw.id : undefined,
    group_id: String(raw.group_id ?? groupId),
    user_id: String(raw.user_id ?? ''),
    blocked_by: typeof raw.blocked_by === 'string' ? raw.blocked_by : undefined,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
  }));
}

export async function unblockGroupUser(groupId: string, targetUserId: string): Promise<void> {
  const supabase = requireSupabase();
  try {
    const { error } = await supabase.rpc('unblock_group_member', {
      p_group_id: groupId,
      p_target_user_id: targetUserId,
    });
    if (error) throw new Error(formatCloudError(error, 'group'));
  } catch (err) {
    throw new Error(formatCloudError(err, 'group'));
  }
}

export async function createGroupInvite(
  groupId: string,
  userId: string,
  invitedEmail: string
): Promise<GroupInviteRow> {
  const supabase = requireSupabase();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('group_invites')
    .insert({
      group_id: groupId,
      invited_by: userId,
      invited_email: invitedEmail.trim().toLowerCase(),
      invite_token: crypto.randomUUID(),
      status: 'pending',
      expires_at: expiresAt,
    })
    .select('id, group_id, invited_by, invited_email, invite_token, status, expires_at, created_at')
    .single<GroupInviteRow>();

  if (error || !data) throw new Error(formatCloudError(error, 'group'));
  return data;
}

export function extractInviteToken(input: string): string {
  let token = input.trim();
  const marker = '/invite/';
  const idx = token.indexOf(marker);
  if (idx !== -1) {
    token = token.slice(idx + marker.length);
  }
  token = token.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
  return token;
}

export async function acceptGroupInvite(input: string): Promise<string | null> {
  const cleanToken = extractInviteToken(input);
  if (!cleanToken) {
    throw new Error('Please enter a valid group invite link or token.');
  }
  const supabase = requireSupabase();
  try {
    const { data, error } = await supabase.rpc('accept_group_invite', { p_token: cleanToken });
    if (error) throw new Error(formatCloudError(error, 'group'));
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object' && 'group_id' in data) {
      const gid = (data as { group_id?: unknown }).group_id;
      return typeof gid === 'string' ? gid : null;
    }
    return null;
  } catch (err) {
    throw new Error(formatCloudError(err, 'group'));
  }
}

export type PublicShareResult =
  | { kind: 'yearbook'; story: Story; signedUrls: Record<string, string> }
  | { kind: 'chapter'; chapter: ChapterRow; photos: MomentPhotoRow[]; signedUrls: Record<string, string> };

export async function fetchPublicShareBySlug(slug: string): Promise<PublicShareResult | null> {
  const supabase = requireSupabase();

  const { data: yb, error: ybErr } = await supabase
    .from('yearbooks')
    .select(
      'id, owner_id, title, subtitle, year, scope, cover_photo_path, stat_1_value, stat_1_label, stat_2_value, stat_2_label, stat_3_value, stat_3_label, stat_4_value, stat_4_label, is_public, share_slug, created_at, updated_at'
    )
    .eq('share_slug', slug)
    .eq('is_public', true)
    .maybeSingle<YearbookRow>();

  if (ybErr) throw new Error(formatCloudError(ybErr));

  if (yb) {
    const { data: chData, error: chErr } = await supabase
      .from('chapters')
      .select(
        'id, yearbook_id, owner_id, chapter_number, title, story, category, scope, location_name, happened_on, is_public, share_slug, created_at, updated_at'
      )
      .eq('yearbook_id', yb.id)
      .order('chapter_number', { ascending: true });
    if (chErr) throw new Error(formatCloudError(chErr));
    const chapters = (chData ?? []) as ChapterRow[];
    const chapterIds = chapters.map((c) => c.id);

    let photos: MomentPhotoRow[] = [];
    if (chapterIds.length > 0) {
      const { data: phData, error: phErr } = await supabase
        .from('moment_photos')
        .select('id, chapter_id, owner_id, storage_path, mime_type, size_bytes, caption, sort_order, created_at')
        .in('chapter_id', chapterIds)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (phErr) {
        console.warn('Could not load shared chapter photos:', phErr.message);
      }
      photos = (phData ?? []) as MomentPhotoRow[];
    }

    const signedUrls = await signStoragePaths([
      yb.cover_photo_path ?? '',
      ...photos.map((p) => p.storage_path),
    ]);

    return {
      kind: 'yearbook',
      story: bundleToStory({ yearbook: yb, chapters, photos }),
      signedUrls,
    };
  }

  const { data: ch, error: chErr } = await supabase
    .from('chapters')
    .select(
      'id, yearbook_id, owner_id, chapter_number, title, story, category, scope, location_name, happened_on, is_public, share_slug, created_at, updated_at'
    )
    .eq('share_slug', slug)
    .eq('is_public', true)
    .maybeSingle<ChapterRow>();

  if (chErr) throw new Error(formatCloudError(chErr));
  if (!ch) return null;

  const { data: phData, error: phErr } = await supabase
    .from('moment_photos')
    .select('id, chapter_id, owner_id, storage_path, mime_type, size_bytes, caption, sort_order, created_at')
    .eq('chapter_id', ch.id)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (phErr) {
    console.warn('Could not load shared chapter photos:', phErr.message);
  }
  const photos = (phData ?? []) as MomentPhotoRow[];
  const signedUrls = await signStoragePaths(photos.map((p) => p.storage_path));

  return { kind: 'chapter', chapter: ch, photos, signedUrls };
}

export function describePlanSummary(profile: ProfileRow, limits: Record<PlanTier, PlanLimitRow>): string {
  const limit = limits[profile.plan];
  return `${profile.plan.toUpperCase()} · ${formatBytes(profile.storage_used_bytes)} / ${formatBytes(
    limit.storage_limit_bytes
  )}`;
}

function normalizeGroupContentReportRow(row: Record<string, unknown>): GroupContentReportRow {
  const reporterRaw = row.reporter_id ?? row.reported_by ?? row.user_id ?? null;
  return {
    id: String(row.id),
    group_id: String(row.group_id),
    moment_id: row.moment_id ? String(row.moment_id) : null,
    reply_id: row.reply_id ? String(row.reply_id) : null,
    reporter_id: reporterRaw ? String(reporterRaw) : null,
    reason: String(row.reason ?? ''),
    status: String(row.status ?? 'open'),
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

export async function reportGroupContent(input: {
  groupId: string;
  userId: string;
  momentId?: string | null;
  replyId?: string | null;
  reason: string;
}): Promise<GroupContentReportRow> {
  const supabase = requireSupabase();
  const reason = input.reason.trim() || 'Other';
  const baseTarget: Record<string, unknown> = {
    group_id: input.groupId,
    reason,
    ...(input.momentId ? { moment_id: input.momentId } : {}),
    ...(input.replyId ? { reply_id: input.replyId } : {}),
  };

  const candidates: Record<string, unknown>[] = [
    { ...baseTarget, reporter_id: input.userId },
    { ...baseTarget, reported_by: input.userId },
    { ...baseTarget, user_id: input.userId },
    baseTarget,
  ];

  let lastErr: unknown = null;
  for (const payload of candidates) {
    const res = await supabase
      .from('group_content_reports')
      .insert(payload)
      .select('*')
      .single<Record<string, unknown>>();
    if (!res.error && res.data) {
      return normalizeGroupContentReportRow(res.data);
    }
    lastErr = res.error;
    if (!isMissingColumnError(res.error)) {
      throw new Error(formatCloudError(res.error, 'group'));
    }
  }

  throw new Error(formatCloudError(lastErr, 'group'));
}

export async function fetchGroupContentReports(groupId: string): Promise<GroupContentReportRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('group_content_reports')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatCloudError(error, 'group'));
  }

  return ((data ?? []) as Record<string, unknown>[])
    .map(normalizeGroupContentReportRow)
    .filter((r) => !r.status || r.status.toLowerCase() === 'open');
}

export async function updateGroupReportStatus(
  reportId: string,
  status: 'removed' | 'dismissed'
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('group_content_reports')
    .update({ status })
    .eq('id', reportId);

  if (error) {
    throw new Error(formatCloudError(error, 'group'));
  }
}

export function getLocalTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeOccasionType(value: unknown): OccasionType {
  if (value === 'birthday' || value === 'marriage_anniversary' || value === 'other') {
    return value;
  }
  return 'other';
}

export async function fetchGroupOccasionsToday(groupId?: string): Promise<GroupOccasionToday[]> {
  const supabase = requireSupabase();
  const today = getLocalTodayIsoDate();
  const { data, error } = await supabase.rpc('list_group_occasions_today', {
    p_group_id: groupId ?? null,
    p_today: today,
  });

  if (error) {
    throw new Error(formatCloudError(error, 'group'));
  }

  return ((data ?? []) as Record<string, unknown>[])
    .map((row): GroupOccasionToday => {
      const occasionType = normalizeOccasionType(row.occasion_type);
      const fallbackLabel =
        occasionType === 'birthday'
          ? 'Birthday'
          : occasionType === 'marriage_anniversary'
            ? 'Marriage Anniversary'
            : 'Special Occasion';
      return {
        group_id: String(row.group_id ?? ''),
        group_name: String(row.group_name ?? ''),
        user_id: String(row.user_id ?? ''),
        display_name: String(row.display_name ?? row.email ?? 'A group member'),
        occasion_type: occasionType,
        occasion_label: String(row.occasion_label ?? '').trim() || fallbackLabel,
        event_date: String(row.event_date ?? today),
      };
    })
    .filter((occ) => Boolean(occ.group_id && occ.user_id));
}

function normalizePayoutRequestRow(raw: Record<string, unknown>): AffiliatePayoutRequestRow {
  const statusRaw = String(raw.status ?? 'pending').trim().toLowerCase();
  const status: PayoutStatus =
    statusRaw === 'approved' || statusRaw === 'paid' || statusRaw === 'rejected'
      ? statusRaw
      : 'pending';
  const methodRaw = String(raw.payout_method ?? (raw.upi_id ? 'upi' : 'bank')).trim().toLowerCase();
  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? ''),
    amount_inr: Number(raw.amount_inr ?? 0),
    payout_method: methodRaw === 'bank' ? 'bank' : 'upi',
    upi_id: typeof raw.upi_id === 'string' ? raw.upi_id : null,
    bank_account_number: typeof raw.bank_account_number === 'string' ? raw.bank_account_number : null,
    bank_ifsc: typeof raw.bank_ifsc === 'string' ? raw.bank_ifsc : null,
    account_holder_name:
      typeof raw.account_holder_name === 'string' ? raw.account_holder_name : null,
    status,
    created_at: String(raw.created_at ?? ''),
    processed_at: typeof raw.processed_at === 'string' ? raw.processed_at : null,
  };
}

export async function fetchAffiliatePayoutRequests(
  userId: string
): Promise<AffiliatePayoutRequestRow[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('affiliate_payout_requests')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    if (
      isMissingColumnError(error) ||
      String(error.message ?? '').toLowerCase().includes('affiliate_payout_requests')
    ) {
      return [];
    }
    throw new Error(formatCloudError(error));
  }

  return ((data ?? []) as Record<string, unknown>[]).map(normalizePayoutRequestRow);
}

export async function createAffiliatePayoutRequest(
  userId: string,
  params: {
    amountInr: number;
    method: 'upi' | 'bank';
    upiId?: string;
    bankAccountNumber?: string;
    bankIfsc?: string;
    accountHolderName?: string;
    availableBalanceInr: number;
  }
): Promise<AffiliatePayoutRequestRow> {
  const amount = Math.round(Number(params.amountInr) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 100) {
    throw new Error('Minimum payout request amount is ₹100.');
  }
  if (amount > params.availableBalanceInr + 0.001) {
    throw new Error(
      `Requested amount exceeds your available balance of ₹${params.availableBalanceInr.toFixed(2)}.`
    );
  }

  const upi = (params.upiId ?? '').trim();
  const bankAcc = (params.bankAccountNumber ?? '').replace(/\s+/g, '').trim();
  const ifsc = (params.bankIfsc ?? '').trim().toUpperCase();
  const holder = (params.accountHolderName ?? '').trim();

  if (params.method === 'upi') {
    if (!/^[^@\s]+@[^@\s]+$/.test(upi)) {
      throw new Error('Enter a valid UPI ID (for example, name@upi).');
    }
  } else {
    if (bankAcc.length < 6) {
      throw new Error('Enter a valid bank account number.');
    }
    if (ifsc.length < 4) {
      throw new Error('Enter a valid IFSC code.');
    }
  }

  const supabase = requireSupabase();
  const payload: Record<string, unknown> = {
    user_id: userId,
    amount_inr: amount,
    payout_method: params.method,
    upi_id: params.method === 'upi' ? upi : null,
    bank_account_number: params.method === 'bank' ? bankAcc : null,
    bank_ifsc: params.method === 'bank' ? ifsc : null,
    account_holder_name: holder || null,
    status: 'pending',
  };

  let res = await supabase
    .from('affiliate_payout_requests')
    .insert(payload)
    .select('*')
    .single<Record<string, unknown>>();

  if (res.error && isMissingColumnError(res.error)) {
    const minimalPayload = {
      user_id: userId,
      amount_inr: amount,
      payout_method: params.method,
      upi_id: params.method === 'upi' ? upi : null,
      bank_account_number: params.method === 'bank' ? bankAcc : null,
      bank_ifsc: params.method === 'bank' ? ifsc : null,
      status: 'pending',
    };
    res = await supabase
      .from('affiliate_payout_requests')
      .insert(minimalPayload)
      .select('*')
      .single<Record<string, unknown>>();
  }

  if (res.error || !res.data) {
    throw new Error(formatCloudError(res.error));
  }
  return normalizePayoutRequestRow(res.data);
}

function normalizeBusinessProductRow(raw: Record<string, unknown>): GroupBusinessProductRow {
  const modeRaw = String(raw.contact_mode ?? 'external').trim().toLowerCase();
  const contact_mode: ProductContactMode =
    modeRaw === 'whatsapp' || modeRaw === 'contact' ? modeRaw : 'external';
  return {
    id: String(raw.id ?? ''),
    group_id: String(raw.group_id ?? ''),
    owner_id: String(raw.owner_id ?? ''),
    title: String(raw.title ?? ''),
    price_inr: Number(raw.price_inr ?? 0),
    description: typeof raw.description === 'string' ? raw.description : '',
    photo_path: typeof raw.photo_path === 'string' ? raw.photo_path : null,
    external_buy_url: typeof raw.external_buy_url === 'string' ? raw.external_buy_url : '',
    contact_mode,
    seller_contact: typeof raw.seller_contact === 'string' ? raw.seller_contact : '',
    sort_order: Number(raw.sort_order ?? 0),
    created_at: String(raw.created_at ?? ''),
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export async function fetchGroupBusinessProducts(groupId: string): Promise<{
  products: GroupBusinessProductRow[];
  signedUrls: Record<string, string>;
}> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('group_business_products')
    .select('*')
    .eq('group_id', groupId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    if (
      isMissingColumnError(error) ||
      String(error.message ?? '').toLowerCase().includes('group_business_products')
    ) {
      return { products: [], signedUrls: {} };
    }
    throw new Error(formatCloudError(error, 'group'));
  }

  const products = ((data ?? []) as Record<string, unknown>[]).map(normalizeBusinessProductRow);
  const paths = products.map((p) => p.photo_path ?? '').filter(Boolean);
  const signedUrls = await signStoragePaths(paths).catch(() => ({}));
  return { products, signedUrls };
}

export type BusinessProductInput = {
  id?: string;
  groupId: string;
  ownerId: string;
  title: string;
  priceInr: number;
  description: string;
  contactMode?: ProductContactMode;
  sellerContact?: string;
  externalBuyUrl?: string;
  photoFile?: File | null;
  existingPhotoPath?: string | null;
  sortOrder: number;
};

async function persistGroupBusinessProduct(
  params: BusinessProductInput
): Promise<GroupBusinessProductRow> {
  const cleanTitle = params.title.trim();
  if (!cleanTitle) {
    throw new Error('Enter a product title.');
  }
  const cleanPrice = Math.round(Number(params.priceInr) * 100) / 100;
  if (!Number.isFinite(cleanPrice) || cleanPrice < 0) {
    throw new Error('Enter a valid price in ₹ (0 or more).');
  }

  const contactMode: ProductContactMode =
    params.contactMode === 'whatsapp' || params.contactMode === 'contact'
      ? params.contactMode
      : 'external';
  const rawUrl = (params.externalBuyUrl ?? '').trim();
  const rawContact = (params.sellerContact ?? '').trim();

  if (contactMode === 'external') {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error('Enter a valid External Website / Affiliate Buy URL starting with https://');
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('External Buy URL must start with https:// or http://');
    }
  } else if (contactMode === 'whatsapp') {
    const digits = rawContact.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      throw new Error('Enter a valid WhatsApp mobile number with country code.');
    }
  } else {
    if (!rawContact) {
      throw new Error('Enter a seller phone number or email address for inquiries.');
    }
    if (rawContact.includes('@')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawContact)) {
        throw new Error('Enter a valid seller email address.');
      }
    } else if (rawContact.replace(/\D/g, '').length < 6) {
      throw new Error('Enter a valid seller phone number (or email address).');
    }
  }

  const supabase = requireSupabase();

  if (!params.id) {
    const { count } = await supabase
      .from('group_business_products')
      .select('id', { count: 'exact', head: true })
      .eq('group_id', params.groupId);
    if (typeof count === 'number' && count >= MAX_BUSINESS_GROUP_PRODUCTS) {
      throw new Error(`Maximum ${MAX_BUSINESS_GROUP_PRODUCTS} products allowed per business group.`);
    }
  }

  let nextPhotoPath = params.existingPhotoPath ?? null;
  if (params.photoFile) {
    const safeBase =
      params.photoFile.name
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'product';
    const uploaded = await uploadStorageObject({
      file: params.photoFile,
      originalName: params.photoFile.name,
      legacyStoragePath: `groups/${params.groupId}/products/${crypto.randomUUID().slice(0, 8)}-${safeBase}`,
      ikFolder: `/moments365days/groups/${params.groupId}/products`,
      maxDimension: 1200,
    });
    nextPhotoPath = uploaded.storagePath;
    if (params.existingPhotoPath && params.existingPhotoPath !== nextPhotoPath) {
      await deleteStorageObjectPaths([params.existingPhotoPath]).catch(() => {});
    }
  }

  const fields = {
    title: cleanTitle,
    price_inr: cleanPrice,
    description: params.description.trim(),
    photo_path: nextPhotoPath,
    external_buy_url: contactMode === 'external' ? rawUrl : '',
    contact_mode: contactMode,
    seller_contact: contactMode === 'external' ? '' : rawContact,
    sort_order: params.sortOrder,
  };

  if (params.id) {
    const { data, error } = await supabase
      .from('group_business_products')
      .update(fields)
      .eq('id', params.id)
      .eq('group_id', params.groupId)
      .select('*')
      .single<Record<string, unknown>>();
    if (error || !data) throw new Error(formatCloudError(error, 'group'));
    return normalizeBusinessProductRow(data);
  }

  const { data, error } = await supabase
    .from('group_business_products')
    .insert({
      group_id: params.groupId,
      owner_id: params.ownerId,
      ...fields,
    })
    .select('*')
    .single<Record<string, unknown>>();

  if (error || !data) throw new Error(formatCloudError(error, 'group'));
  return normalizeBusinessProductRow(data);
}

export async function createGroupBusinessProduct(
  params: Omit<BusinessProductInput, 'id'>
): Promise<GroupBusinessProductRow> {
  return persistGroupBusinessProduct(params);
}

export async function updateGroupBusinessProduct(
  params: BusinessProductInput & { id: string }
): Promise<GroupBusinessProductRow> {
  return persistGroupBusinessProduct(params);
}

export async function saveGroupBusinessProduct(
  params: BusinessProductInput
): Promise<GroupBusinessProductRow> {
  return persistGroupBusinessProduct(params);
}

export async function reorderGroupBusinessProducts(
  groupId: string,
  orderedIds: string[]
): Promise<void> {
  const supabase = requireSupabase();
  for (let idx = 0; idx < orderedIds.length; idx++) {
    const { error } = await supabase
      .from('group_business_products')
      .update({ sort_order: idx })
      .eq('id', orderedIds[idx])
      .eq('group_id', groupId);
    if (error) throw new Error(formatCloudError(error, 'group'));
  }
}

export async function deleteGroupBusinessProduct(
  product: GroupBusinessProductRow
): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('group_business_products')
    .delete()
    .eq('id', product.id)
    .eq('group_id', product.group_id);
  if (error) throw new Error(formatCloudError(error, 'group'));
  if (product.photo_path) {
    await deleteStorageObjectPaths([product.photo_path]).catch(() => {});
  }
}
