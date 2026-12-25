import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type VercelReq = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};

export type VercelRes = {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
};

export function sendJson(res: VercelRes, statusCode: number, payload: unknown): void {
  res.setHeader('Cache-Control', 'no-store');
  res.status(statusCode).json(payload);
}

export function handleCors(req: VercelReq, res: VercelRes): boolean {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).json({});
    return true;
  }
  return false;
}

export function parseJsonBody<T extends Record<string, unknown>>(req: VercelReq): T {
  if (!req.body) return {} as T;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }
  if (typeof req.body === 'object') {
    return req.body as T;
  }
  return {} as T;
}

export function extractBearerToken(req: VercelReq): string {
  const auth = req.headers.authorization ?? req.headers.Authorization;
  const header = Array.isArray(auth) ? auth[0] : auth;
  if (!header || typeof header !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : '';
}

export function getImageKitConfig(): {
  urlEndpoint: string;
  publicKey: string;
  privateKey: string;
} | null {
  const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT ?? '').trim().replace(/\/+$/, '');
  const publicKey = (process.env.IMAGEKIT_PUBLIC_KEY ?? '').trim();
  const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY ?? '').trim();
  if (!urlEndpoint || !publicKey || !privateKey) {
    return null;
  }
  return { urlEndpoint, publicKey, privateKey };
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !serviceKey) {
    return null;
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function parseIkStoragePath(raw: string): {
  fileId: string;
  filePath: string;
  normalizedPath: string;
} {
  const body = raw.startsWith('ik:') ? raw.slice(3) : raw;
  const sepIdx = body.indexOf('|');
  const fileId = sepIdx >= 0 ? body.slice(0, sepIdx).trim() : '';
  const rawFilePath = (sepIdx >= 0 ? body.slice(sepIdx + 1) : body).trim();
  const normalizedPath = `/${rawFilePath.replace(/^\/+/, '')}`;
  return { fileId, filePath: rawFilePath, normalizedPath };
}

export async function isGroupMemberOrOwner(
  supabase: SupabaseClient,
  groupId: string,
  userId: string
): Promise<{ isMember: boolean; isOwnerOrAdmin: boolean }> {
  const { data: grp } = await supabase
    .from('private_groups')
    .select('owner_id')
    .eq('id', groupId)
    .maybeSingle<{ owner_id?: string | null }>();

  if (grp?.owner_id === userId) {
    return { isMember: true, isOwnerOrAdmin: true };
  }

  const { data: mem } = await supabase
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', userId)
    .maybeSingle<{ role?: string | null }>();

  if (!mem) {
    return { isMember: false, isOwnerOrAdmin: false };
  }

  const role = String(mem.role ?? '').toLowerCase();
  return {
    isMember: true,
    isOwnerOrAdmin: role === 'owner' || role === 'admin',
  };
}
