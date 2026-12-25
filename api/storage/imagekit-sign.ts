import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  extractBearerToken,
  getImageKitConfig,
  getSupabaseAdmin,
  handleCors,
  isGroupMemberOrOwner,
  parseIkStoragePath,
  parseJsonBody,
  sendJson,
  type VercelReq,
  type VercelRes,
} from './_shared.js';

const IMAGE_TRANSFORM_RE = /\.(jpe?g|png|webp|avif|bmp|heic|heif)$/i;

function signImageKitPath(
  urlEndpoint: string,
  privateKey: string,
  normalizedFilePath: string,
  expiresAtSec: number
): string {
  const endpointWithSlash = `${urlEndpoint.replace(/\/+$/, '')}/`;
  const relativePath = normalizedFilePath.replace(/^\/+/, '');
  const isTransformableImage = IMAGE_TRANSFORM_RE.test(relativePath);
  const unsignedUrl = isTransformableImage
    ? `${endpointWithSlash}${relativePath}?tr=q-82,f-auto`
    : `${endpointWithSlash}${relativePath}`;

  const strToSign = `${unsignedUrl.replace(endpointWithSlash, '')}${expiresAtSec}`;
  const sig = crypto.createHmac('sha1', privateKey).update(strToSign).digest('hex');
  const sep = unsignedUrl.includes('?') ? '&' : '?';
  return `${unsignedUrl}${sep}ik-t=${expiresAtSec}&ik-s=${sig}`;
}

async function getPublicStoragePaths(
  supabase: SupabaseClient,
  candidatePaths: string[]
): Promise<Set<string>> {
  const publicSet = new Set<string>();
  if (candidatePaths.length === 0) return publicSet;

  const { data: ybCovers } = await supabase
    .from('yearbooks')
    .select('cover_photo_path')
    .in('cover_photo_path', candidatePaths)
    .eq('is_public', true);

  for (const row of (ybCovers ?? []) as { cover_photo_path?: string | null }[]) {
    if (row.cover_photo_path) publicSet.add(row.cover_photo_path);
  }

  const { data: phRows } = await supabase
    .from('moment_photos')
    .select('storage_path, chapter_id')
    .in('storage_path', candidatePaths);

  const photos = (phRows ?? []) as { storage_path: string; chapter_id: string }[];
  const chapterIds = Array.from(new Set(photos.map((p) => p.chapter_id).filter(Boolean)));
  if (chapterIds.length === 0) return publicSet;

  const { data: chRows } = await supabase
    .from('chapters')
    .select('id, yearbook_id, is_public')
    .in('id', chapterIds);

  const chapters = (chRows ?? []) as { id: string; yearbook_id: string; is_public: boolean }[];
  const publicChapterIds = new Set(chapters.filter((c) => c.is_public).map((c) => c.id));

  const ybIdsToCheck = Array.from(
    new Set(chapters.filter((c) => !c.is_public && c.yearbook_id).map((c) => c.yearbook_id))
  );
  if (ybIdsToCheck.length > 0) {
    const { data: pubYbs } = await supabase
      .from('yearbooks')
      .select('id')
      .in('id', ybIdsToCheck)
      .eq('is_public', true);
    const pubYbSet = new Set(((pubYbs ?? []) as { id: string }[]).map((y) => y.id));
    for (const c of chapters) {
      if (pubYbSet.has(c.yearbook_id)) {
        publicChapterIds.add(c.id);
      }
    }
  }

  for (const ph of photos) {
    if (publicChapterIds.has(ph.chapter_id)) {
      publicSet.add(ph.storage_path);
    }
  }

  return publicSet;
}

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

    const body = parseJsonBody<{ paths?: unknown }>(req);
    const rawPaths = Array.isArray(body.paths)
      ? body.paths.filter((p): p is string => typeof p === 'string' && p.startsWith('ik:'))
      : typeof body.paths === 'string' && body.paths.startsWith('ik:')
        ? [body.paths]
        : [];

    const uniquePaths = Array.from(new Set(rawPaths));
    if (uniquePaths.length === 0) {
      sendJson(res, 200, { signedUrls: {} });
      return;
    }

    let userId = '';
    const token = extractBearerToken(req);
    if (token) {
      const { data: authData } = await supabase.auth.getUser(token);
      userId = authData?.user?.id ?? '';
    }

    const groupAuthCache = new Map<string, boolean>();
    const needsPublicCheck: string[] = [];
    const allowedBySession = new Set<string>();

    if (userId) {
      const personalPrefix = `/moments365days/${userId}/`;
      for (const raw of uniquePaths) {
        const { normalizedPath } = parseIkStoragePath(raw);
        if (normalizedPath.startsWith(personalPrefix)) {
          allowedBySession.add(raw);
          continue;
        }
        const groupMatch = /^\/moments365days\/groups\/([^/]+)\//.exec(normalizedPath);
        if (groupMatch) {
          const gid = groupMatch[1];
          let allowed = groupAuthCache.get(gid);
          if (allowed === undefined) {
            const membership = await isGroupMemberOrOwner(supabase, gid, userId);
            allowed = membership.isMember;
            groupAuthCache.set(gid, allowed);
          }
          if (allowed) {
            allowedBySession.add(raw);
            continue;
          }
        }
        needsPublicCheck.push(raw);
      }
    } else {
      needsPublicCheck.push(...uniquePaths);
    }

    const publicPaths = await getPublicStoragePaths(supabase, needsPublicCheck);
    const expiresAtSec = Math.floor(Date.now() / 1000) + 3600;
    const signedUrls: Record<string, string> = {};

    for (const raw of uniquePaths) {
      if (!allowedBySession.has(raw) && !publicPaths.has(raw)) continue;
      const { normalizedPath } = parseIkStoragePath(raw);
      signedUrls[raw] = signImageKitPath(ik.urlEndpoint, ik.privateKey, normalizedPath, expiresAtSec);
    }

    sendJson(res, 200, { signedUrls });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected URL signing error.';
    sendJson(res, 500, { error: message });
  }
}
