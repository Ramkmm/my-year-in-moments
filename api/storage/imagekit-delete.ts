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
    const userId = authData.user.id;

    const body = parseJsonBody<{ paths?: unknown }>(req);
    const rawPaths = Array.isArray(body.paths)
      ? body.paths.filter((p): p is string => typeof p === 'string' && p.startsWith('ik:'))
      : typeof body.paths === 'string' && body.paths.startsWith('ik:')
        ? [body.paths]
        : [];

    const uniquePaths = Array.from(new Set(rawPaths));
    if (uniquePaths.length === 0) {
      sendJson(res, 200, { deleted: [] });
      return;
    }

    const basicAuth = Buffer.from(`${ik.privateKey}:`).toString('base64');
    const deleted: string[] = [];

    for (const raw of uniquePaths) {
      const { fileId, normalizedPath } = parseIkStoragePath(raw);
      if (!fileId) continue;

      let authorized = normalizedPath.startsWith(`/moments365days/${userId}/`);
      if (!authorized) {
        const groupMatch = /^\/moments365days\/groups\/([^/]+)\//.exec(normalizedPath);
        if (groupMatch) {
          const groupId = groupMatch[1];
          const membership = await isGroupMemberOrOwner(supabase, groupId, userId);
          if (membership.isOwnerOrAdmin) {
            authorized = true;
          } else if (membership.isMember) {
            const momentMatch = /^\/moments365days\/groups\/[^/]+\/moments\/([^/]+)\//.exec(
              normalizedPath
            );
            if (momentMatch) {
              const { data: mom } = await supabase
                .from('group_moments')
                .select('author_id')
                .eq('id', momentMatch[1])
                .maybeSingle<{ author_id?: string | null }>();
              if (mom?.author_id === userId) {
                authorized = true;
              }
            }
          }
        }
      }

      if (!authorized) {
        sendJson(res, 403, { error: 'You do not have permission to delete this media file.' });
        return;
      }

      const delRes = await fetch(`https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${basicAuth}` },
      });

      if (!delRes.ok && delRes.status !== 404) {
        const detail = await delRes.text().catch(() => '');
        sendJson(res, 502, {
          error: `ImageKit delete failed (${delRes.status})${detail ? `: ${detail}` : ''}`,
        });
        return;
      }

      deleted.push(raw);
    }

    sendJson(res, 200, { deleted });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected media deletion error.';
    sendJson(res, 500, { error: message });
  }
}
