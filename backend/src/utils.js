/**
 * Utilitas keamanan, CORS, logging, dan respons JSON untuk Cloudflare Workers.
 */

export const APP_CODES = ['PENGELUARAN', 'PENERIMAAN', 'BARJAS', 'SPP'];

export const ASSET_KEYS = [
  'LOGO_PEMKAB',
  'LOGO_PUSKESMAS',
  'CAP_KAPUS',
  'TTD_KAPUS',
  'TTD_BENDAHARA_PENGELUARAN',
  'TTD_BENDAHARA_PENERIMAAN',
  'TTD_PPTK',
  'TTD_PENGURUS_BARANG',
];

const PBKDF2_ITERATIONS = 100000;

export function logEvent(level, message, meta = {}) {
  const payload = JSON.stringify({
    level,
    message,
    ts: new Date().toISOString(),
    ...meta,
  });
  if (level === 'error') {
    console.error(payload);
  } else {
    console.log(payload);
  }
}

export function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const rawAllowed = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let allowOrigin = '';
  if (origin && rawAllowed.includes(origin)) {
    allowOrigin = origin;
  } else if (origin && rawAllowed.includes('*')) {
    allowOrigin = origin;
  } else if (!origin && rawAllowed.length > 0) {
    allowOrigin = rawAllowed[0];
  }

  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };

  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
  }
  return headers;
}

export function jsonResponse(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...getCorsHeaders(request, env),
    },
  });
}

export async function readJsonBody(request, maxBytes = 1024 * 1024) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw new HttpError(413, 'Ukuran data terlalu besar.');
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new HttpError(413, 'Ukuran data terlalu besar.');
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Format JSON tidak valid.');
  }
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const hashBytes = new Uint8Array(bits);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(hashBytes)}`;
}

export async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  const expected = hexToBytes(parts[3]);
  if (!iterations || salt.length === 0 || expected.length === 0) return false;

  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.length * 8
  );
  const actual = new Uint8Array(bits);
  return timingSafeEqualBytes(actual, expected);
}

export function generateSessionToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(value) {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(value)));
  return bytesToHex(new Uint8Array(digest));
}

export async function writeAuditLog(db, { userId = null, username = 'system', appCode = 'PORTAL', action, detail = '' }) {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (user_id, username, app_code, action, detail)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(userId, String(username || 'system'), String(appCode || 'PORTAL'), String(action), String(detail || ''))
      .run();
  } catch (err) {
    logEvent('error', 'audit_log_failed', { error: err?.message || String(err), action });
  }
}

export function parsePositiveInt(raw, fieldName = 'ID') {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `${fieldName} tidak valid.`);
  }
  return num;
}
