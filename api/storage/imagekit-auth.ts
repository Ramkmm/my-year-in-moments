import crypto from 'node:crypto';
import {
  extractBearerToken,
  getImageKitConfig,
  getSupabaseAdmin,
  handleCors,
  isGroupMemberOrOwner,
  parseJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_shared.js';

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  if (handleCors(req, res)) return;
  try {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    const ik = getImageKitConfig();
    if (!ik) {
      sendJson(res, 503, { error: 'ImageKit is not configured on this server.' });
      return;
    }

    const supabase = getSupabaseAdmin();
    if (!supabase) {
      sendJson(res, 503, {
        error: 'Supabase service role credentials are not configured on this server.',
      });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      sendJson(res, 401, { error: 'Missing Authorization bearer token.' });
      return;
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !authData?.user) {
      sendJson(res, 401, { error: 'Invalid or expired Supabase session token.' });
      return;
    }

    const user = authData.user;
    const body = parseJsonBody<{
      mimeType?: unknown;
      sizeBytes?: unknown;
      folder?: unknown;
    }>(req);

    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const sizeBytes = Number(body.sizeBytes ?? 0);
    const rawFolder = typeof body.folder === 'string' ? body.folder.trim() : '';

    if (!Number.isFinite(sizeBytes) || sizeBytes < 0) {
      sendJson(res, 400, { error: 'Invalid file sizeBytes.' });
      return;
    }

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('plan, storage_used_bytes')
      .eq('id', user.id)
      .maybeSingle<{ plan?: string | null; storage_used_bytes?: number | null }>();

    if (profErr || !profile) {
      sendJson(res, 403, { error: 'User profile not found.' });
      return;
    }

    const planTier = String(profile.plan ?? 'free').toLowerCase();
    const storageUsedBytes = Number(profile.storage_used_bytes ?? 0);

    const { data: planLimit, error: limitErr } = await supabase
      .from('plan_limits')
      .select('storage_limit_bytes, can_upload_videos, max_file_size_bytes')
      .eq('tier', planTier)
      .maybeSingle<{
        storage_limit_bytes?: number | null;
        can_upload_videos?: boolean | null;
        max_file_size_bytes?: number | null;
      }>();

    if (limitErr || !planLimit) {
      sendJson(res, 403, { error: 'Could not verify plan storage limits.' });
      return;
    }

    const defaultMaxFile =
      planTier === 'prime' ? 50 * 1024 * 1024 : planTier === 'pro' ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    const maxFileSizeBytes = Number(planLimit.max_file_size_bytes ?? defaultMaxFile);
    const storageLimitBytes = Number(planLimit.storage_limit_bytes ?? 50 * 1024 * 1024);
    const canUploadVideos =
      typeof planLimit.can_upload_videos === 'boolean'
        ? planLimit.can_upload_videos
        : planTier === 'pro' || planTier === 'prime';

    if (mimeType.startsWith('video/') && !canUploadVideos) {
      sendJson(res, 403, { error: 'Video uploads require a Pro or Prime plan.' });
      return;
    }

    if (maxFileSizeBytes > 0 && sizeBytes > maxFileSizeBytes) {
      const mb = (maxFileSizeBytes / (1024 * 1024)).toFixed(0);
      sendJson(res, 403, {
        error: `File exceeds your ${planTier.toUpperCase()} plan limit of ${mb} MB per file.`,
      });
      return;
    }

    if (storageLimitBytes > 0 && storageUsedBytes + sizeBytes > storageLimitBytes) {
      sendJson(res, 403, { error: 'Storage quota exceeded for your current plan.' });
      return;
    }

    const cleanFolder = `/${rawFolder.replace(/^\/+|\/+$/g, '')}/`;
    const personalPrefix = `/moments365days/${user.id}/`;
    const groupMatch = /^\/moments365days\/groups\/([^/]+)\//.exec(cleanFolder);

    if (!cleanFolder.startsWith(personalPrefix)) {
      if (!groupMatch) {
        sendJson(res, 403, { error: 'Invalid upload folder path.' });
        return;
      }
      const groupId = groupMatch[1];
      const membership = await isGroupMemberOrOwner(supabase, groupId, user.id);
      if (!membership.isMember) {
        sendJson(res, 403, { error: 'You are not a member of this private group.' });
        return;
      }
    }

    const ikToken = crypto.randomUUID();
    const expire = Math.floor(Date.now() / 1000) + 900;
    const signature = crypto
      .createHmac('sha1', ik.privateKey)
      .update(ikToken + String(expire))
      .digest('hex');

    sendJson(res, 200, {
      token: ikToken,
      expire,
      signature,
      publicKey: ik.publicKey,
      urlEndpoint: ik.urlEndpoint,
      uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected upload authorization error.';
    sendJson(res, 500, { error: message });
  }
}
