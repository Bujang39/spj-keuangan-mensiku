/**
 * Middleware autentikasi & otorisasi berbasis sesi Cloudflare D1.
 */

import { APP_CODES, HttpError, sha256Hex } from './utils.js';

export function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

export async function getUserAccessList(db, userId, isSuperAdmin) {
  const { results } = await db
    .prepare(
      `SELECT app_code, role, is_enabled
       FROM user_app_access
       WHERE user_id = ?`
    )
    .bind(userId)
    .all();

  const map = new Map();
  for (const row of results || []) {
    map.set(row.app_code, {
      appCode: row.app_code,
      role: row.role,
      isEnabled: Boolean(row.is_enabled),
    });
  }

  return APP_CODES.map((code) => {
    if (isSuperAdmin) {
      return { appCode: code, role: 'ADMIN', isEnabled: true };
    }
    return map.get(code) || { appCode: code, role: 'VIEWER', isEnabled: false };
  });
}

export async function getSessionUser(request, env) {
  const token = extractBearerToken(request);
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await env.DB
    .prepare(
      `SELECT s.token_hash, s.active_app_code, s.expires_at,
              u.id, u.username, u.email, u.full_name, u.is_super_admin, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .bind(tokenHash)
    .first();

  if (!row) return null;

  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);
  if (!row.is_active || row.expires_at <= nowIso) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  const isSuperAdmin = Boolean(row.is_super_admin);
  const access = await getUserAccessList(env.DB, row.id, isSuperAdmin);

  return {
    tokenHash,
    activeAppCode: row.active_app_code || 'PORTAL',
    expiresAt: row.expires_at,
    id: row.id,
    username: row.username,
    email: row.email || '',
    fullName: row.full_name,
    isSuperAdmin,
    isActive: Boolean(row.is_active),
    access,
  };
}

export async function requireAuth(request, env) {
  const session = await getSessionUser(request, env);
  if (!session) {
    throw new HttpError(401, 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.');
  }
  return session;
}

export async function requireSuperAdmin(request, env) {
  const session = await requireAuth(request, env);
  if (!session.isSuperAdmin) {
    throw new HttpError(403, 'Akses khusus Super Admin.');
  }
  return session;
}

export async function requireAppAccess(request, env, appCode, requireAdminRole = false) {
  const session = await requireAuth(request, env);
  if (session.isSuperAdmin) {
    return { session, role: 'ADMIN' };
  }
  const found = session.access.find((a) => a.appCode === appCode && a.isEnabled);
  if (!found) {
    throw new HttpError(403, `Akun Anda tidak memiliki akses ke modul ${appCode}.`);
  }
  if (requireAdminRole && found.role !== 'ADMIN') {
    throw new HttpError(403, `Peran Anda pada modul ${appCode} hanya Lihat Saja (VIEWER).`);
  }
  return { session, role: found.role };
}
