import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

export const SOMPDF_DESTINATION_URL = 'https://sompdf.com/';
export const SOMPDF_REQUIRED_VISIT_SECONDS = 10;
export const SOMPDF_REQUIRED_VISIT_MS = SOMPDF_REQUIRED_VISIT_SECONDS * 1000;
export const VISIT_UNLOCK_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const PENDING_VISIT_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const RETURN_PROOF_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const VISIT_UNLOCK_COOKIE_NAME = 'kyc_sompdf_visit_unlock';
export const VISIT_SESSION_COOKIE_NAME = 'kyc_sompdf_session';

export type UnlockProductKey =
  | 'passport'
  | 'nationalIdentity'
  | 'driverLicense'
  | 'proofOfAddress'
  | 'proofOfAccount'
  | 'somaliCertificate'
  | 'niraCertificate'
  | 'certificateCard'
  | 'oneTimeAccess'
  | 'monthlyAccess';

export interface ProductAccessSpec {
  productKey: UnlockProductKey;
  label: string;
  amountCents: number;
  amountUsdString: string;
  formattedPrice: string;
  currency: 'USD';
  accessRuleNote: string;
}

export const AUTHORITATIVE_PRODUCT_PRICING: Record<UnlockProductKey, ProductAccessSpec> = {
  passport: {
    productKey: 'passport',
    label: 'Passport',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF.',
  },
  nationalIdentity: {
    productKey: 'nationalIdentity',
    label: 'National Identity Card',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF (Back side is FREE).',
  },
  driverLicense: {
    productKey: 'driverLicense',
    label: 'Driver License',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF (Back side is FREE).',
  },
  proofOfAddress: {
    productKey: 'proofOfAddress',
    label: 'Proof of Address',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF.',
  },
  proofOfAccount: {
    productKey: 'proofOfAccount',
    label: 'Proof of Account',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF.',
  },
  somaliCertificate: {
    productKey: 'somaliCertificate',
    label: 'Certificate (Front Side)',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Front side unlocked after a 10-second verified SomPDF visit; Back side is FREE.',
  },
  niraCertificate: {
    productKey: 'niraCertificate',
    label: 'NIRA Certificate',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Unlocked after completing a 10-second verified visit to SomPDF.',
  },
  certificateCard: {
    productKey: 'certificateCard',
    label: 'Certificate (Front Side)',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Front side unlocked after a 10-second verified SomPDF visit; Back side is FREE.',
  },
  oneTimeAccess: {
    productKey: 'oneTimeAccess',
    label: 'Full Session Access',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Free document downloads enabled via verified 10-second SomPDF visit.',
  },
  monthlyAccess: {
    productKey: 'monthlyAccess',
    label: 'Extended Session Access',
    amountCents: 0,
    amountUsdString: '0.00',
    formattedPrice: 'SomPDF Visit (10s)',
    currency: 'USD',
    accessRuleNote: 'Free document downloads enabled via verified 10-second SomPDF visit.',
  },
};

export const CONSOLIDATED_CERTIFICATE_PRODUCT_KEYS: readonly UnlockProductKey[] = [
  'somaliCertificate',
  'certificateCard',
];

export function areEquivalentUnlockProducts(
  sourceProductKey: UnlockProductKey,
  requestedProductKey: UnlockProductKey
): boolean {
  if (sourceProductKey === requestedProductKey) return true;
  return (
    CONSOLIDATED_CERTIFICATE_PRODUCT_KEYS.includes(sourceProductKey) &&
    CONSOLIDATED_CERTIFICATE_PRODUCT_KEYS.includes(requestedProductKey)
  );
}

export function normalizeDocTypeToProductKey(rawDocType: unknown): UnlockProductKey | null {
  if (typeof rawDocType !== 'string') return null;
  const normalized = rawDocType.trim().toLowerCase().replace(/[\s_-]+/g, '');
  switch (normalized) {
    case 'passport':
      return 'passport';
    case 'idcard':
    case 'nationalid':
    case 'nationalidentity':
    case 'nationalidentitycard':
      return 'nationalIdentity';
    case 'driverlicense':
    case 'driverslicense':
      return 'driverLicense';
    case 'refugeecard':
    case 'proofofaddress':
      return 'proofOfAddress';
    case 'proofofaccount':
    case 'account':
    case 'bankdocument':
      return 'proofOfAccount';
    case 'somalicertificate':
    case 'somaliacertificate':
    case 'pefacertificate':
      return 'somaliCertificate';
    case 'niracertificate':
    case 'niracert':
    case 'somalianiracertificate':
      return 'niraCertificate';
    case 'certificatecard':
    case 'certificate':
      return 'certificateCard';
    case 'onetimeaccess':
    case 'onetime':
    case 'onetimeplan':
      return 'oneTimeAccess';
    case 'monthlyaccess':
    case 'monthly':
    case 'monthlyplan':
      return 'monthlyAccess';
    default:
      return null;
  }
}

export function resolveAuthoritativeDisplayLabel(
  productKey: UnlockProductKey,
  countryKey?: unknown,
  rawDocType?: unknown
): string {
  const baseSpec = AUTHORITATIVE_PRODUCT_PRICING[productKey];
  const baseLabel = baseSpec ? baseSpec.label : '';
  const cKey = typeof countryKey === 'string' ? countryKey.trim().toLowerCase() : '';
  const rDoc =
    typeof rawDocType === 'string'
      ? rawDocType.trim().toLowerCase().replace(/[\s_-]+/g, '')
      : '';
  if (productKey === 'nationalIdentity') {
    if (cKey === 'kenya' && rDoc === 'idcard') {
      return 'Kenya Refugee ID Card';
    }
    if (cKey === 'kenya' && rDoc === 'nationalid') {
      return 'Kenya National Identity Card';
    }
    if (cKey === 'ghana' && rDoc === 'idcard') {
      return 'Ghana Voter Card';
    }
  }
  return baseLabel;
}

export type VisitLifecycleStatus = 'CREATED' | 'VISIT_STARTED' | 'UNLOCKED' | 'EXPIRED';

export interface PendingSompdfVisitRecord {
  visitId: string;
  sessionId: string;
  customerId: string | null;
  startedAtMs: number;
  expiresAtMs: number;
  returnUrl: string | null;
  sompdfArrivedAtMs: number | null;
  finishedAtMs: number | null;
  redeemedAtMs: number | null;
  proofId: string | null;
  countryKey: string | null;
  docType: string | null;
  productKey: UnlockProductKey | null;
  status: VisitLifecycleStatus;
  completedAtMs: number | null;
}

export interface SessionVisitUnlockRecord {
  unlockId: string;
  visitId: string;
  sessionId: string;
  customerId: string | null;
  startedAtMs: number;
  completedAtMs: number;
  expiresAtMs: number;
  destinationUrl: string;
}

interface SignedPendingVisitTokenPayload {
  v: 1;
  kind: 'visit';
  vid: string;
  sid: string;
  cid?: string | null;
  iat: number;
  exp: number;
  ret?: string | null;
  ctry?: string | null;
  doc?: string | null;
  pk?: UnlockProductKey | null;
}

interface SignedSompdfArrivalTokenPayload {
  v: 1;
  kind: 'arrive';
  vid: string;
  sid: string;
  arr: number;
  exp: number;
}

interface SignedReturnProofTokenPayload {
  v: 1;
  kind: 'return_proof';
  rid: string;
  vid: string;
  sid: string;
  cid?: string | null;
  iat: number;
  exp: number;
  ret: string;
  ctry?: string | null;
  doc?: string | null;
  pk?: UnlockProductKey | null;
}

interface SignedVisitUnlockTokenPayload {
  v: 1;
  kind: 'unlock';
  uid: string;
  vid: string;
  sid: string;
  cid?: string | null;
  iat: number;
  exp: number;
}

export interface SompdfVisitUnlockServiceDeps {
  now?: () => number;
  visitPersistencePath?: string;
  resolveAuthenticatedCustomer?: (req: Request) => {
    authenticated: boolean;
    customer: { customerId: string; email: string } | null;
  };
  evaluateCustomerPaidAccess?: (req: Request) => {
    authorized: boolean;
    expiresAtMs: number;
  };
}

interface PersistedVisitUnlockState {
  pendingVisits: PendingSompdfVisitRecord[];
  unlockedSessions: SessionVisitUnlockRecord[];
  redeemedVisitIds?: string[];
}

const EPHEMERAL_VISIT_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getVisitSigningSecret(): Buffer {
  const seed = (process.env.KYC_CUSTOMER_SECRET || EPHEMERAL_VISIT_SIGNING_SECRET).trim();
  return crypto.createHash('sha256').update(`kycapproved:sompdf-visit:${seed}`).digest();
}

function signVisitPayload<T>(payloadObj: T): string {
  const json = JSON.stringify(payloadObj);
  const b64 = Buffer.from(json, 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getVisitSigningSecret())
    .update(b64, 'utf8')
    .digest('base64url');
  return `${b64}.${sig}`;
}

function verifyVisitPayload<T>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const b64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!b64 || !providedSig) return null;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getVisitSigningSecret())
      .update(b64, 'utf8')
      .digest('base64url');
    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;
    const rawJson = Buffer.from(b64, 'base64url').toString('utf8');
    return JSON.parse(rawJson) as T;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sanitizeSlug(raw: unknown, maxLen = 64): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
}

function isSecureRequest(req?: Request): boolean {
  if (!req) return true;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https');
}

function buildCookieFlags(req: Request | undefined, maxAgeSec: number): string {
  if (isSecureRequest(req)) {
    return `Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`;
}

const SAFE_HOST_REGEX = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

function tryNormalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^[a-zA-Z]+:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocalHostname(u.hostname))) {
      return null;
    }
    if (u.username || u.password) return null;
    return u.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function resolveTrustedKycOrigins(req?: Request): Set<string> {
  const origins = new Set<string>();
  const envRaw = [
    process.env.KYC_ALLOWED_RETURN_ORIGINS || '',
    process.env.APP_BASE_URL || '',
    process.env.APP_URL || '',
    process.env.VERCEL_URL || '',
  ];
  for (const raw of envRaw) {
    for (const entry of raw.split(',')) {
      const normalized = tryNormalizeOrigin(entry);
      if (normalized) origins.add(normalized);
    }
  }
  if (req) {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    if (rawHost && SAFE_HOST_REGEX.test(rawHost)) {
      const proto = isSecureRequest(req) ? 'https' : 'http';
      const normalized = tryNormalizeOrigin(`${proto}://${rawHost}`);
      if (normalized) origins.add(normalized);
      const hostnameOnly = rawHost.split(':')[0];
      if (!isLocalHostname(hostnameOnly)) {
        const httpsNorm = tryNormalizeOrigin(`https://${rawHost}`);
        if (httpsNorm) origins.add(httpsNorm);
      }
    }
  }
  return origins;
}

export function resolveTrustedSompdfOrigins(req?: Request): Set<string> {
  const origins = new Set<string>(['https://sompdf.com', 'https://www.sompdf.com']);
  const envRaw = process.env.SOMPDF_ALLOWED_ORIGINS || '';
  for (const entry of envRaw.split(',')) {
    const normalized = tryNormalizeOrigin(entry);
    if (normalized) origins.add(normalized);
  }
  for (const kycOrigin of resolveTrustedKycOrigins(req)) {
    origins.add(kycOrigin);
  }
  return origins;
}

function getRequestOwnOrigin(req: Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (rawHost && SAFE_HOST_REGEX.test(rawHost)) {
    const proto = isSecureRequest(req) ? 'https' : 'http';
    const norm = tryNormalizeOrigin(`${proto}://${rawHost}`);
    if (norm) return norm;
  }
  const envCandidates = [
    process.env.APP_BASE_URL || '',
    process.env.APP_URL || '',
    process.env.VERCEL_URL || '',
  ];
  for (const c of envCandidates) {
    const norm = tryNormalizeOrigin(c);
    if (norm) return norm;
  }
  return 'http://localhost:3000';
}

export function validateKycReturnUrl(
  rawReturnUrl: unknown,
  req: Request
): { ok: true; returnUrl: string } | { ok: false; error: string } {
  const trustedOrigins = resolveTrustedKycOrigins(req);
  const fallbackOrigin = getRequestOwnOrigin(req);

  if (rawReturnUrl === undefined || rawReturnUrl === null || String(rawReturnUrl).trim() === '') {
    return { ok: true, returnUrl: `${fallbackOrigin}/` };
  }
  if (typeof rawReturnUrl !== 'string') {
    return { ok: false, error: 'Invalid return URL format.' };
  }
  const trimmed = rawReturnUrl.trim();
  if (
    trimmed.length > 1024 ||
    trimmed.startsWith('//') ||
    /[\r\n\0\\]/.test(trimmed)
  ) {
    return { ok: false, error: 'Rejected unsafe return destination.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Malformed return destination URL.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Return URL must not include embedded credentials.' };
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalHttp = parsed.protocol === 'http:' && isLocalHostname(parsed.hostname);
  if (!isHttps && !isLocalHttp) {
    return { ok: false, error: 'Return URL must use HTTPS.' };
  }

  const normalizedOrigin = parsed.origin.toLowerCase();
  if (!trustedOrigins.has(normalizedOrigin)) {
    return {
      ok: false,
      error: 'Untrusted return destination domain. Only verified KYC Verification domains are permitted.',
    };
  }

  const safePath = parsed.pathname && parsed.pathname.startsWith('/') ? parsed.pathname : '/';
  return {
    ok: true,
    returnUrl: `${normalizedOrigin}${safePath}`,
  };
}

function isUntrustedCrossOriginMutation(req: Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return false;
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return false;
  try {
    const normalizedOrigin = new URL(origin).origin.toLowerCase();
    return !resolveTrustedKycOrigins(req).has(normalizedOrigin);
  } catch {
    return true;
  }
}

function isAllowedSompdfWidgetOrigin(req: Request): { allowed: boolean; allowOrigin: string | null } {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) {
    return { allowed: true, allowOrigin: null };
  }
  try {
    const normalized = new URL(origin).origin.toLowerCase();
    if (resolveTrustedSompdfOrigins(req).has(normalized)) {
      return { allowed: true, allowOrigin: normalized };
    }
    return { allowed: false, allowOrigin: null };
  } catch {
    return { allowed: false, allowOrigin: null };
  }
}

function resolveDefaultPersistencePath(): string {
  const localDataDir = path.resolve(process.cwd(), '.data');
  try {
    if (!fs.existsSync(localDataDir)) {
      fs.mkdirSync(localDataDir, { recursive: true });
    }
    fs.accessSync(localDataDir, fs.constants.W_OK);
    return path.join(localDataDir, 'sompdf-visit-unlock.json');
  } catch {
    return path.join(os.tmpdir(), 'sompdf-visit-unlock.json');
  }
}

export function createSompdfVisitUnlockService(deps: SompdfVisitUnlockServiceDeps = {}) {
  const now = deps.now ?? (() => Date.now());
  const persistencePath = deps.visitPersistencePath || resolveDefaultPersistencePath();

  const pendingVisits = new Map<string, PendingSompdfVisitRecord>();
  const unlockedSessions = new Map<string, SessionVisitUnlockRecord>();
  const unlockedByCustomerId = new Map<string, SessionVisitUnlockRecord>();
  const redeemedVisitIds = new Set<string>();

  const loadFromDisk = () => {
    try {
      if (!fs.existsSync(persistencePath)) return;
      const raw = fs.readFileSync(persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedVisitUnlockState>;
      const nowMs = now();
      if (Array.isArray(parsed.redeemedVisitIds)) {
        for (const vid of parsed.redeemedVisitIds) {
          if (typeof vid === 'string' && vid.trim()) {
            redeemedVisitIds.add(vid.trim());
          }
        }
      }
      if (Array.isArray(parsed.pendingVisits)) {
        for (const rec of parsed.pendingVisits) {
          if (
            rec &&
            typeof rec.visitId === 'string' &&
            typeof rec.sessionId === 'string' &&
            typeof rec.expiresAtMs === 'number' &&
            rec.expiresAtMs > nowMs
          ) {
            pendingVisits.set(rec.visitId, {
              ...rec,
              customerId: rec.customerId ?? null,
              returnUrl: rec.returnUrl ?? null,
              sompdfArrivedAtMs: rec.sompdfArrivedAtMs ?? null,
              finishedAtMs: rec.finishedAtMs ?? null,
              redeemedAtMs: rec.redeemedAtMs ?? null,
              proofId: rec.proofId ?? null,
            });
          }
        }
      }
      if (Array.isArray(parsed.unlockedSessions)) {
        for (const rec of parsed.unlockedSessions) {
          if (
            rec &&
            typeof rec.sessionId === 'string' &&
            typeof rec.expiresAtMs === 'number' &&
            rec.expiresAtMs > nowMs
          ) {
            const normRec: SessionVisitUnlockRecord = {
              ...rec,
              customerId: rec.customerId ?? null,
            };
            unlockedSessions.set(rec.sessionId, normRec);
            if (normRec.customerId) {
              unlockedByCustomerId.set(normRec.customerId, normRec);
            }
          }
        }
      }
    } catch {
      // Ignore transient disk read errors; HMAC tokens remain self-verifying
    }
  };

  const saveToDisk = () => {
    try {
      const dir = path.dirname(persistencePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload: PersistedVisitUnlockState = {
        pendingVisits: Array.from(pendingVisits.values()).slice(-200),
        unlockedSessions: Array.from(unlockedSessions.values()).slice(-200),
        redeemedVisitIds: Array.from(redeemedVisitIds).slice(-500),
      };
      fs.writeFileSync(persistencePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only or serverless environments
    }
  };

  loadFromDisk();

  const cleanupExpired = () => {
    const nowMs = now();
    let changed = false;
    for (const [vid, rec] of pendingVisits.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        if (rec.status !== 'UNLOCKED') {
          rec.status = 'EXPIRED';
        }
        if (nowMs - rec.expiresAtMs > 60 * 60 * 1000) {
          pendingVisits.delete(vid);
          changed = true;
        }
      }
    }
    for (const [sid, rec] of unlockedSessions.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        unlockedSessions.delete(sid);
        changed = true;
      }
    }
    for (const [cid, rec] of unlockedByCustomerId.entries()) {
      if (rec.expiresAtMs <= nowMs) {
        unlockedByCustomerId.delete(cid);
        changed = true;
      }
    }
    if (changed) {
      saveToDisk();
    }
  };

  const extractSessionId = (req: Request, body?: Record<string, unknown>): string => {
    const bodySess = body ? sanitizeSlug(body.sessionId, 80) : '';
    if (bodySess) return bodySess;
    const headerSess = sanitizeSlug(req.headers['x-kyc-session-id'], 80);
    if (headerSess) return headerSess;
    const querySess = sanitizeSlug(req.query?.sessionId, 80);
    if (querySess) return querySess;
    const cookies = parseCookies(req.headers.cookie);
    const cookieSess = sanitizeSlug(cookies[VISIT_SESSION_COOKIE_NAME], 80);
    if (cookieSess) return cookieSess;
    return '';
  };

  const ensureSessionId = (req: Request, res: Response, body?: Record<string, unknown>): string => {
    const existing = extractSessionId(req, body);
    if (existing) {
      return existing;
    }
    const generated = `VSESS-${crypto.randomUUID()}`;
    const maxAgeSec = Math.floor(VISIT_UNLOCK_SESSION_TTL_MS / 1000);
    res.append(
      'Set-Cookie',
      `${VISIT_SESSION_COOKIE_NAME}=${encodeURIComponent(generated)}; ${buildCookieFlags(req, maxAgeSec)}`
    );
    return generated;
  };

  const extractUnlockTokenFromRequest = (req: Request, explicitToken?: string): string => {
    if (explicitToken && typeof explicitToken === 'string' && explicitToken.startsWith('sompdf_u_')) {
      return explicitToken.trim();
    }
    const headerToken = String(req.headers['x-kyc-visit-unlock-token'] || '').trim();
    if (headerToken.startsWith('sompdf_u_')) {
      return headerToken;
    }
    const queryToken = typeof req.query?.unlockToken === 'string' ? req.query.unlockToken.trim() : '';
    if (queryToken.startsWith('sompdf_u_')) {
      return queryToken;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = (cookies[VISIT_UNLOCK_COOKIE_NAME] || '').trim();
    if (cookieToken.startsWith('sompdf_u_')) {
      return cookieToken;
    }
    return '';
  };

  const signUnlockToken = (record: SessionVisitUnlockRecord): string => {
    const payload: SignedVisitUnlockTokenPayload = {
      v: 1,
      kind: 'unlock',
      uid: record.unlockId,
      vid: record.visitId,
      sid: record.sessionId,
      cid: record.customerId,
      iat: record.completedAtMs,
      exp: record.expiresAtMs,
    };
    return `sompdf_u_${signVisitPayload(payload)}`;
  };

  const verifyUnlockTokenString = (token: string): SignedVisitUnlockTokenPayload | null => {
    if (!token || !token.startsWith('sompdf_u_')) return null;
    const rawSigned = token.slice('sompdf_u_'.length);
    const decoded = verifyVisitPayload<SignedVisitUnlockTokenPayload>(rawSigned);
    if (!decoded || decoded.v !== 1 || decoded.kind !== 'unlock') return null;
    if (!decoded.uid || !decoded.sid || !decoded.exp || decoded.exp <= now()) {
      return null;
    }
    return decoded;
  };

  const signPendingVisitToken = (record: PendingSompdfVisitRecord): string => {
    const payload: SignedPendingVisitTokenPayload = {
      v: 1,
      kind: 'visit',
      vid: record.visitId,
      sid: record.sessionId,
      cid: record.customerId,
      iat: record.startedAtMs,
      exp: record.expiresAtMs,
      ret: record.returnUrl,
      ctry: record.countryKey,
      doc: record.docType,
      pk: record.productKey,
    };
    return `sompdf_v_${signVisitPayload(payload)}`;
  };

  const verifyPendingVisitToken = (token: string): SignedPendingVisitTokenPayload | null => {
    if (!token || !token.startsWith('sompdf_v_')) return null;
    const rawSigned = token.slice('sompdf_v_'.length);
    const decoded = verifyVisitPayload<SignedPendingVisitTokenPayload>(rawSigned);
    if (!decoded || decoded.v !== 1 || decoded.kind !== 'visit') return null;
    if (!decoded.vid || !decoded.sid || !decoded.iat || !decoded.exp) {
      return null;
    }
    return decoded;
  };

  const signArrivalToken = (visitId: string, sessionId: string, arrivedAtMs: number, expMs: number): string => {
    const payload: SignedSompdfArrivalTokenPayload = {
      v: 1,
      kind: 'arrive',
      vid: visitId,
      sid: sessionId,
      arr: arrivedAtMs,
      exp: expMs,
    };
    return `sompdf_a_${signVisitPayload(payload)}`;
  };

  const verifyArrivalToken = (token: unknown): SignedSompdfArrivalTokenPayload | null => {
    if (!token || typeof token !== 'string' || !token.startsWith('sompdf_a_')) return null;
    const rawSigned = token.slice('sompdf_a_'.length);
    const decoded = verifyVisitPayload<SignedSompdfArrivalTokenPayload>(rawSigned);
    if (!decoded || decoded.v !== 1 || decoded.kind !== 'arrive') return null;
    if (!decoded.vid || !decoded.sid || !decoded.arr || !decoded.exp) return null;
    return decoded;
  };

  const signReturnProofToken = (payload: Omit<SignedReturnProofTokenPayload, 'v' | 'kind'>): string => {
    return `sompdf_r_${signVisitPayload<SignedReturnProofTokenPayload>({
      v: 1,
      kind: 'return_proof',
      ...payload,
    })}`;
  };

  const verifyReturnProofToken = (token: unknown): SignedReturnProofTokenPayload | null => {
    if (!token || typeof token !== 'string' || !token.startsWith('sompdf_r_')) return null;
    const rawSigned = token.slice('sompdf_r_'.length);
    const decoded = verifyVisitPayload<SignedReturnProofTokenPayload>(rawSigned);
    if (!decoded || decoded.v !== 1 || decoded.kind !== 'return_proof') return null;
    if (!decoded.rid || !decoded.vid || !decoded.sid || !decoded.ret || !decoded.exp) {
      return null;
    }
    return decoded;
  };

  const setUnlockCookie = (res: Response, unlockToken: string, sessionId: string, req?: Request) => {
    const maxAgeSec = Math.floor(VISIT_UNLOCK_SESSION_TTL_MS / 1000);
    res.append(
      'Set-Cookie',
      `${VISIT_UNLOCK_COOKIE_NAME}=${encodeURIComponent(unlockToken)}; ${buildCookieFlags(req, maxAgeSec)}`
    );
    res.append(
      'Set-Cookie',
      `${VISIT_SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${buildCookieFlags(req, maxAgeSec)}`
    );
  };

  const verifyVisitUnlockFromRequest = (
    req: Request,
    explicitUnlockToken?: string
  ): {
    unlocked: boolean;
    unlockId: string | null;
    visitId: string | null;
    sessionId: string | null;
    customerId: string | null;
    unlockToken: string | null;
    expiresAtMs: number;
    completedAtMs: number | null;
  } => {
    cleanupExpired();
    const nowMs = now();
    const reqSessionId = extractSessionId(req);
    const rawToken = extractUnlockTokenFromRequest(req, explicitUnlockToken);
    const resolvedCustomer = deps.resolveAuthenticatedCustomer?.(req);
    const reqCustomerId =
      resolvedCustomer?.authenticated && resolvedCustomer.customer
        ? resolvedCustomer.customer.customerId
        : null;

    if (deps.resolveAuthenticatedCustomer && !reqCustomerId) {
      return {
        unlocked: false,
        unlockId: null,
        visitId: null,
        sessionId: reqSessionId || null,
        customerId: null,
        unlockToken: null,
        expiresAtMs: 0,
        completedAtMs: null,
      };
    }

    if (rawToken) {
      const verified = verifyUnlockTokenString(rawToken);
      if (verified && verified.exp > nowMs) {
        const customerMatches =
          !deps.resolveAuthenticatedCustomer ||
          !verified.cid ||
          verified.cid === reqCustomerId;
        if (customerMatches && (!reqSessionId || verified.sid === reqSessionId || (reqCustomerId && verified.cid === reqCustomerId))) {
          if (!unlockedSessions.has(verified.sid)) {
            const hydrated: SessionVisitUnlockRecord = {
              unlockId: verified.uid,
              visitId: verified.vid,
              sessionId: verified.sid,
              customerId: verified.cid || reqCustomerId || null,
              startedAtMs: verified.iat - SOMPDF_REQUIRED_VISIT_MS,
              completedAtMs: verified.iat,
              expiresAtMs: verified.exp,
              destinationUrl: SOMPDF_DESTINATION_URL,
            };
            unlockedSessions.set(verified.sid, hydrated);
            if (hydrated.customerId) {
              unlockedByCustomerId.set(hydrated.customerId, hydrated);
            }
          }
          return {
            unlocked: true,
            unlockId: verified.uid,
            visitId: verified.vid,
            sessionId: verified.sid,
            customerId: verified.cid || reqCustomerId || null,
            unlockToken: rawToken,
            expiresAtMs: verified.exp,
            completedAtMs: verified.iat,
          };
        }
      }
    }

    if (reqCustomerId) {
      const custRecord = unlockedByCustomerId.get(reqCustomerId);
      if (custRecord && custRecord.expiresAtMs > nowMs) {
        return {
          unlocked: true,
          unlockId: custRecord.unlockId,
          visitId: custRecord.visitId,
          sessionId: custRecord.sessionId,
          customerId: custRecord.customerId,
          unlockToken: signUnlockToken(custRecord),
          expiresAtMs: custRecord.expiresAtMs,
          completedAtMs: custRecord.completedAtMs,
        };
      }
    }

    if (reqSessionId) {
      const sessRecord = unlockedSessions.get(reqSessionId);
      const customerMatches =
        !deps.resolveAuthenticatedCustomer ||
        !sessRecord?.customerId ||
        sessRecord.customerId === reqCustomerId;
      if (sessRecord && sessRecord.expiresAtMs > nowMs && customerMatches) {
        return {
          unlocked: true,
          unlockId: sessRecord.unlockId,
          visitId: sessRecord.visitId,
          sessionId: sessRecord.sessionId,
          customerId: sessRecord.customerId || reqCustomerId || null,
          unlockToken: signUnlockToken(sessRecord),
          expiresAtMs: sessRecord.expiresAtMs,
          completedAtMs: sessRecord.completedAtMs,
        };
      }
    }

    return {
      unlocked: false,
      unlockId: null,
      visitId: null,
      sessionId: reqSessionId || null,
      customerId: reqCustomerId,
      unlockToken: null,
      expiresAtMs: 0,
      completedAtMs: null,
    };
  };

  const getUnlockAuditSummary = () => {
    cleanupExpired();
    const countsByStatus: Record<VisitLifecycleStatus, number> = {
      CREATED: 0,
      VISIT_STARTED: 0,
      UNLOCKED: 0,
      EXPIRED: 0,
    };
    for (const visit of pendingVisits.values()) {
      countsByStatus[visit.status] = (countsByStatus[visit.status] || 0) + 1;
    }
    return {
      totalTrackedAuthorizations: pendingVisits.size + unlockedSessions.size,
      activeUnlockedSessions: unlockedSessions.size,
      countsByStatus,
    };
  };

  const createRouter = (): express.Router => {
    const router = express.Router();

    router.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      next();
    });

    router.get('/status', (req: Request, res: Response) => {
      const explicitToken =
        typeof req.query?.unlockToken === 'string' ? req.query.unlockToken : undefined;
      const visitCheck = verifyVisitUnlockFromRequest(req, explicitToken);

      if (visitCheck.unlocked) {
        return res.status(200).json({
          ok: true,
          unlocked: true,
          source: 'sompdf_verified_visit',
          requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
          destinationUrl: SOMPDF_DESTINATION_URL,
          sessionId: visitCheck.sessionId,
          unlockId: visitCheck.unlockId,
          visitId: visitCheck.visitId,
          unlockToken: visitCheck.unlockToken,
          completedAt: visitCheck.completedAtMs
            ? new Date(visitCheck.completedAtMs).toISOString()
            : null,
          expiresAt: new Date(visitCheck.expiresAtMs).toISOString(),
          expiresAtMs: visitCheck.expiresAtMs,
        });
      }

      const custAccess = deps.evaluateCustomerPaidAccess?.(req);
      if (custAccess?.authorized) {
        return res.status(200).json({
          ok: true,
          unlocked: true,
          source: 'customer_account',
          requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
          destinationUrl: SOMPDF_DESTINATION_URL,
          sessionId: visitCheck.sessionId,
          unlockId: null,
          visitId: null,
          unlockToken: null,
          completedAt: null,
          expiresAt: new Date(custAccess.expiresAtMs).toISOString(),
          expiresAtMs: custAccess.expiresAtMs,
        });
      }

      return res.status(200).json({
        ok: true,
        unlocked: false,
        source: 'none',
        requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
        destinationUrl: SOMPDF_DESTINATION_URL,
        sessionId: visitCheck.sessionId,
        unlockId: null,
        visitId: null,
        unlockToken: null,
        completedAt: null,
        expiresAt: null,
        expiresAtMs: 0,
      });
    });

    router.post('/start', (req: Request, res: Response) => {
      if (isUntrustedCrossOriginMutation(req)) {
        return res.status(403).json({
          ok: false,
          error: 'Cross-origin visit unlock start request rejected.',
        });
      }
      cleanupExpired();

      const authCustomer = deps.resolveAuthenticatedCustomer?.(req);
      if (deps.resolveAuthenticatedCustomer && (!authCustomer?.authenticated || !authCustomer.customer)) {
        return res.status(401).json({
          ok: false,
          authRequired: true,
          unlocked: false,
          error: 'Please log in or create an account before starting a SomPDF visit.',
        });
      }
      const customerId = authCustomer?.customer?.customerId || null;

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const returnValidation = validateKycReturnUrl(body.returnUrl, req);
      if (!returnValidation.ok) {
        return res.status(400).json({
          ok: false,
          error: returnValidation.error,
        });
      }
      const validatedReturnUrl = returnValidation.returnUrl;
      const kycApiOrigin = new URL(validatedReturnUrl).origin;

      const sessionId = ensureSessionId(req, res, body);
      const existingUnlock = verifyVisitUnlockFromRequest(req);
      if (existingUnlock.unlocked) {
        return res.status(200).json({
          ok: true,
          alreadyUnlocked: true,
          unlocked: true,
          requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
          destinationUrl: SOMPDF_DESTINATION_URL,
          validatedReturnUrl,
          sessionId: existingUnlock.sessionId || sessionId,
          customerId,
          unlockToken: existingUnlock.unlockToken,
          expiresAtMs: existingUnlock.expiresAtMs,
        });
      }

      const nowMs = now();
      const visitId = `VISIT-${crypto.randomUUID()}`;
      const countryKey = sanitizeSlug(body.countryKey, 48) || null;
      const docType = sanitizeSlug(body.docType, 48) || null;
      const productKey =
        normalizeDocTypeToProductKey(body.productKey || docType) || null;

      const record: PendingSompdfVisitRecord = {
        visitId,
        sessionId,
        customerId,
        startedAtMs: nowMs,
        expiresAtMs: nowMs + PENDING_VISIT_TTL_MS,
        returnUrl: validatedReturnUrl,
        sompdfArrivedAtMs: null,
        finishedAtMs: null,
        redeemedAtMs: null,
        proofId: null,
        countryKey,
        docType,
        productKey,
        status: 'VISIT_STARTED',
        completedAtMs: null,
      };
      pendingVisits.set(visitId, record);
      saveToDisk();

      const visitToken = signPendingVisitToken(record);
      const dest = new URL(SOMPDF_DESTINATION_URL);
      dest.searchParams.set('kyc_session', sessionId);
      dest.searchParams.set('kyc_visit', visitToken);
      dest.searchParams.set('return_url', validatedReturnUrl);
      dest.searchParams.set('kyc_api', kycApiOrigin);
      dest.searchParams.set('kyc_required', String(SOMPDF_REQUIRED_VISIT_SECONDS));

      return res.status(200).json({
        ok: true,
        alreadyUnlocked: false,
        unlocked: false,
        visitId,
        visitToken,
        sessionId,
        customerId,
        requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
        requiredMs: SOMPDF_REQUIRED_VISIT_MS,
        destinationUrl: SOMPDF_DESTINATION_URL,
        redirectUrl: dest.toString(),
        validatedReturnUrl,
        kycApiOrigin,
        startedAtMs: nowMs,
        expiresAtMs: record.expiresAtMs,
      });
    });

    const applySompdfWidgetCors = (req: Request, res: Response): boolean => {
      const check = isAllowedSompdfWidgetOrigin(req);
      if (!check.allowed) {
        return false;
      }
      if (check.allowOrigin) {
        res.setHeader('Access-Control-Allow-Origin', check.allowOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'false');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Accept, Cache-Control, Pragma, X-Kyc-Sompdf-Widget, X-Kyc-Session-Id'
        );
      }
      return true;
    };

    router.options('/sompdf-arrive', (req: Request, res: Response) => {
      if (!applySompdfWidgetCors(req, res)) {
        return res.status(403).end();
      }
      return res.status(204).end();
    });

    router.post('/sompdf-arrive', (req: Request, res: Response) => {
      if (!applySompdfWidgetCors(req, res)) {
        return res.status(403).json({
          ok: false,
          valid: false,
          error: 'Origin not permitted for SomPDF visit verification.',
        });
      }
      cleanupExpired();

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawVisitToken = typeof body.visitToken === 'string' ? body.visitToken.trim() : '';
      const verifiedVisit = verifyPendingVisitToken(rawVisitToken);
      if (!verifiedVisit) {
        return res.status(400).json({
          ok: false,
          valid: false,
          error: 'Invalid KYC return session token.',
        });
      }

      const nowMs = now();
      if (verifiedVisit.exp <= nowMs) {
        return res.status(400).json({
          ok: false,
          valid: false,
          expired: true,
          error: 'This KYC verification visit session has expired. Please return and start a fresh verification.',
        });
      }

      if (redeemedVisitIds.has(verifiedVisit.vid)) {
        return res.status(400).json({
          ok: false,
          valid: false,
          reused: true,
          error: 'This KYC verification session has already been completed and redeemed.',
        });
      }

      const reqSessionId = sanitizeSlug(body.sessionId, 80);
      if (reqSessionId && reqSessionId !== verifiedVisit.sid) {
        return res.status(403).json({
          ok: false,
          valid: false,
          error: 'Session identifier mismatch.',
        });
      }

      const returnValidation = validateKycReturnUrl(verifiedVisit.ret || body.returnUrl, req);
      if (!returnValidation.ok) {
        return res.status(400).json({
          ok: false,
          valid: false,
          error: returnValidation.error,
        });
      }

      let stored = pendingVisits.get(verifiedVisit.vid);
      if (stored && (stored.redeemedAtMs !== null || stored.status === 'EXPIRED')) {
        return res.status(400).json({
          ok: false,
          valid: false,
          reused: stored.redeemedAtMs !== null,
          expired: stored.status === 'EXPIRED',
          error:
            stored.redeemedAtMs !== null
              ? 'This KYC verification session has already been used.'
              : 'This KYC verification session has expired.',
        });
      }

      const verifiedArrival = verifyArrivalToken(body.arrivalToken);
      const validSignedArrivalMs =
        verifiedArrival &&
        verifiedArrival.vid === verifiedVisit.vid &&
        verifiedArrival.sid === verifiedVisit.sid &&
        verifiedArrival.arr >= verifiedVisit.iat - 1000 &&
        verifiedArrival.arr <= nowMs
          ? verifiedArrival.arr
          : null;

      if (!stored) {
        stored = {
          visitId: verifiedVisit.vid,
          sessionId: verifiedVisit.sid,
          customerId: verifiedVisit.cid || null,
          startedAtMs: verifiedVisit.iat,
          expiresAtMs: verifiedVisit.exp,
          returnUrl: returnValidation.returnUrl,
          sompdfArrivedAtMs: validSignedArrivalMs ?? nowMs,
          finishedAtMs: null,
          redeemedAtMs: null,
          proofId: null,
          countryKey: verifiedVisit.ctry || null,
          docType: verifiedVisit.doc || null,
          productKey: verifiedVisit.pk || null,
          status: 'VISIT_STARTED',
          completedAtMs: null,
        };
        pendingVisits.set(verifiedVisit.vid, stored);
      } else if (stored.sompdfArrivedAtMs === null) {
        stored.sompdfArrivedAtMs = validSignedArrivalMs ?? nowMs;
      }
      saveToDisk();

      const arrivedAtMs = stored.sompdfArrivedAtMs ?? nowMs;
      const elapsedMs = Math.max(0, nowMs - arrivedAtMs);
      const remainingMs = Math.max(0, SOMPDF_REQUIRED_VISIT_MS - elapsedMs);
      const arrivalToken = signArrivalToken(
        verifiedVisit.vid,
        verifiedVisit.sid,
        arrivedAtMs,
        verifiedVisit.exp
      );

      return res.status(200).json({
        ok: true,
        valid: true,
        visitId: verifiedVisit.vid,
        sessionId: verifiedVisit.sid,
        requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
        requiredMs: SOMPDF_REQUIRED_VISIT_MS,
        arrivedAtMs,
        elapsedMs,
        remainingMs,
        remainingSeconds: Math.ceil(remainingMs / 1000),
        readyToComplete: remainingMs === 0,
        arrivalToken,
        validatedReturnUrl: stored.returnUrl || returnValidation.returnUrl,
      });
    });

    router.options('/sompdf-finish', (req: Request, res: Response) => {
      if (!applySompdfWidgetCors(req, res)) {
        return res.status(403).end();
      }
      return res.status(204).end();
    });

    router.post('/sompdf-finish', (req: Request, res: Response) => {
      if (!applySompdfWidgetCors(req, res)) {
        return res.status(403).json({
          ok: false,
          completed: false,
          error: 'Origin not permitted for SomPDF visit completion.',
        });
      }
      cleanupExpired();

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawVisitToken = typeof body.visitToken === 'string' ? body.visitToken.trim() : '';
      const verifiedVisit = verifyPendingVisitToken(rawVisitToken);
      if (!verifiedVisit) {
        return res.status(400).json({
          ok: false,
          completed: false,
          error: 'Invalid or missing SomPDF visit session token.',
        });
      }

      const nowMs = now();
      if (verifiedVisit.exp <= nowMs) {
        return res.status(400).json({
          ok: false,
          completed: false,
          expired: true,
          error: 'This SomPDF visit session expired. Please return to KYC Verification to start again.',
        });
      }

      if (redeemedVisitIds.has(verifiedVisit.vid)) {
        return res.status(400).json({
          ok: false,
          completed: false,
          reused: true,
          error: 'This visit session has already been redeemed.',
        });
      }

      const reqSessionId = sanitizeSlug(body.sessionId, 80);
      if (reqSessionId && reqSessionId !== verifiedVisit.sid) {
        return res.status(403).json({
          ok: false,
          completed: false,
          error: 'Session identifier mismatch.',
        });
      }

      const returnValidation = validateKycReturnUrl(verifiedVisit.ret || body.returnUrl, req);
      if (!returnValidation.ok) {
        return res.status(400).json({
          ok: false,
          completed: false,
          error: returnValidation.error,
        });
      }

      const stored = pendingVisits.get(verifiedVisit.vid);
      if (stored && (stored.redeemedAtMs !== null || stored.status === 'EXPIRED')) {
        return res.status(400).json({
          ok: false,
          completed: false,
          reused: stored.redeemedAtMs !== null,
          expired: stored.status === 'EXPIRED',
          error:
            stored.redeemedAtMs !== null
              ? 'This visit session has already been redeemed.'
              : 'This visit session has expired.',
        });
      }

      const verifiedArrival = verifyArrivalToken(body.arrivalToken);
      const signedArrivedAtMs =
        verifiedArrival &&
        verifiedArrival.vid === verifiedVisit.vid &&
        verifiedArrival.sid === verifiedVisit.sid &&
        verifiedArrival.arr >= verifiedVisit.iat - 1000 &&
        verifiedArrival.arr <= nowMs
          ? verifiedArrival.arr
          : null;

      const arrivedAtMs =
        (stored && stored.sompdfArrivedAtMs !== null ? stored.sompdfArrivedAtMs : null) ??
        signedArrivedAtMs;

      if (arrivedAtMs === null) {
        return res.status(400).json({
          ok: false,
          completed: false,
          remainingMs: SOMPDF_REQUIRED_VISIT_MS,
          remainingSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
          error: 'SomPDF page arrival was not recorded yet. Please keep the page open for 10 seconds.',
        });
      }

      const activeVisibleMs = Number(body.activeVisibleMs ?? SOMPDF_REQUIRED_VISIT_MS);
      if (!Number.isFinite(activeVisibleMs) || activeVisibleMs < SOMPDF_REQUIRED_VISIT_MS) {
        const remainingMs = Math.max(
          0,
          SOMPDF_REQUIRED_VISIT_MS - (Number.isFinite(activeVisibleMs) ? activeVisibleMs : 0)
        );
        return res.status(400).json({
          ok: false,
          completed: false,
          remainingMs,
          remainingSeconds: Math.ceil(remainingMs / 1000),
          error: `Please wait the full ${SOMPDF_REQUIRED_VISIT_SECONDS} seconds on SomPDF (${Math.ceil(remainingMs / 1000)}s remaining).`,
        });
      }

      const elapsedSinceArrival = nowMs - arrivedAtMs;
      const elapsedSinceStart = nowMs - (stored ? stored.startedAtMs : verifiedVisit.iat);
      const effectiveElapsed = Math.min(elapsedSinceArrival, elapsedSinceStart);
      if (effectiveElapsed < SOMPDF_REQUIRED_VISIT_MS) {
        const remainingMs = SOMPDF_REQUIRED_VISIT_MS - effectiveElapsed;
        return res.status(400).json({
          ok: false,
          completed: false,
          remainingMs,
          remainingSeconds: Math.ceil(remainingMs / 1000),
          error: `Minimum ${SOMPDF_REQUIRED_VISIT_SECONDS}-second SomPDF visit has not completed yet (${Math.ceil(remainingMs / 1000)}s remaining).`,
        });
      }

      const validatedReturnUrl = (stored && stored.returnUrl) || returnValidation.returnUrl;
      const proofId = (stored && stored.proofId) || `PROOF-${crypto.randomUUID()}`;
      if (stored) {
        stored.proofId = proofId;
        stored.finishedAtMs = stored.finishedAtMs || nowMs;
      } else {
        pendingVisits.set(verifiedVisit.vid, {
          visitId: verifiedVisit.vid,
          sessionId: verifiedVisit.sid,
          customerId: verifiedVisit.cid || null,
          startedAtMs: verifiedVisit.iat,
          expiresAtMs: verifiedVisit.exp,
          returnUrl: validatedReturnUrl,
          sompdfArrivedAtMs: arrivedAtMs,
          finishedAtMs: nowMs,
          redeemedAtMs: null,
          proofId,
          countryKey: verifiedVisit.ctry || null,
          docType: verifiedVisit.doc || null,
          productKey: verifiedVisit.pk || null,
          status: 'VISIT_STARTED',
          completedAtMs: null,
        });
      }
      saveToDisk();

      const returnProofToken = signReturnProofToken({
        rid: proofId,
        vid: verifiedVisit.vid,
        sid: verifiedVisit.sid,
        cid: (stored && stored.customerId) || verifiedVisit.cid || null,
        iat: nowMs,
        exp: nowMs + RETURN_PROOF_TTL_MS,
        ret: validatedReturnUrl,
        ctry: verifiedVisit.ctry || null,
        doc: verifiedVisit.doc || null,
        pk: verifiedVisit.pk || null,
      });

      const returnTarget = new URL(validatedReturnUrl);
      returnTarget.searchParams.set('kyc_return_session', verifiedVisit.sid);
      returnTarget.searchParams.set('kyc_proof', returnProofToken);

      return res.status(200).json({
        ok: true,
        completed: true,
        visitId: verifiedVisit.vid,
        sessionId: verifiedVisit.sid,
        returnProofToken,
        validatedReturnUrl,
        returnRedirectUrl: returnTarget.toString(),
        message: 'Countdown complete! Click Return to KYC Verification to unlock your download.',
      });
    });

    router.post('/redeem-return', (req: Request, res: Response) => {
      if (isUntrustedCrossOriginMutation(req)) {
        return res.status(403).json({
          ok: false,
          unlocked: false,
          error: 'Cross-origin return redemption rejected.',
        });
      }
      cleanupExpired();

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const verifiedProof = verifyReturnProofToken(body.returnProofToken);
      if (!verifiedProof) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Invalid or missing SomPDF return verification token.',
        });
      }

      const nowMs = now();
      if (verifiedProof.exp <= nowMs) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          expired: true,
          error: 'Your SomPDF return verification link expired. Please start a fresh 10-second SomPDF visit.',
        });
      }

      const reqSessionId = extractSessionId(req, body);
      if (reqSessionId && reqSessionId !== verifiedProof.sid) {
        return res.status(403).json({
          ok: false,
          unlocked: false,
          error: 'Return session identifier does not match your active browser session.',
        });
      }

      const authCustomer = deps.resolveAuthenticatedCustomer?.(req);
      const proofCustomerId = verifiedProof.cid || null;
      if (deps.resolveAuthenticatedCustomer && proofCustomerId) {
        if (!authCustomer?.authenticated || !authCustomer.customer) {
          return res.status(401).json({
            ok: false,
            authRequired: true,
            unlocked: false,
            error: 'Please log in to complete your SomPDF return verification.',
          });
        }
        if (authCustomer.customer.customerId !== proofCustomerId) {
          return res.status(403).json({
            ok: false,
            unlocked: false,
            error: 'This SomPDF return token belongs to a different user account.',
          });
        }
      }
      const customerId = (authCustomer?.customer?.customerId || proofCustomerId || null);

      if (redeemedVisitIds.has(verifiedProof.vid)) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          reused: true,
          error: 'This SomPDF return session was already used and cannot be reused.',
        });
      }

      const stored = pendingVisits.get(verifiedProof.vid);
      if (stored) {
        if (stored.redeemedAtMs !== null) {
          return res.status(400).json({
            ok: false,
            unlocked: false,
            reused: true,
            error: 'This SomPDF return session was already redeemed.',
          });
        }
        if (stored.status === 'EXPIRED') {
          return res.status(400).json({
            ok: false,
            unlocked: false,
            expired: true,
            error: 'This SomPDF return session expired.',
          });
        }
      }

      const unlockId = `UNLOCK-${crypto.randomUUID()}`;
      const unlockRecord: SessionVisitUnlockRecord = {
        unlockId,
        visitId: verifiedProof.vid,
        sessionId: verifiedProof.sid,
        customerId,
        startedAtMs: stored ? stored.startedAtMs : verifiedProof.iat - SOMPDF_REQUIRED_VISIT_MS,
        completedAtMs: nowMs,
        expiresAtMs: nowMs + VISIT_UNLOCK_SESSION_TTL_MS,
        destinationUrl: SOMPDF_DESTINATION_URL,
      };

      redeemedVisitIds.add(verifiedProof.vid);
      unlockedSessions.set(verifiedProof.sid, unlockRecord);
      if (customerId) {
        unlockedByCustomerId.set(customerId, unlockRecord);
      }
      if (stored) {
        stored.status = 'UNLOCKED';
        stored.completedAtMs = nowMs;
        stored.redeemedAtMs = nowMs;
      } else {
        pendingVisits.set(verifiedProof.vid, {
          visitId: verifiedProof.vid,
          sessionId: verifiedProof.sid,
          customerId,
          startedAtMs: unlockRecord.startedAtMs,
          expiresAtMs: verifiedProof.exp,
          returnUrl: verifiedProof.ret,
          sompdfArrivedAtMs: unlockRecord.startedAtMs,
          finishedAtMs: verifiedProof.iat,
          redeemedAtMs: nowMs,
          proofId: verifiedProof.rid,
          countryKey: verifiedProof.ctry || null,
          docType: verifiedProof.doc || null,
          productKey: verifiedProof.pk || null,
          status: 'UNLOCKED',
          completedAtMs: nowMs,
        });
      }
      saveToDisk();

      const unlockToken = signUnlockToken(unlockRecord);
      setUnlockCookie(res, unlockToken, verifiedProof.sid, req);

      return res.status(200).json({
        ok: true,
        unlocked: true,
        message: 'Visit requirement completed! Your download is now unlocked.',
        unlockId,
        visitId: verifiedProof.vid,
        sessionId: verifiedProof.sid,
        customerId,
        unlockToken,
        countryKey: (stored && stored.countryKey) || verifiedProof.ctry || null,
        docType: (stored && stored.docType) || verifiedProof.doc || null,
        productKey: (stored && stored.productKey) || verifiedProof.pk || null,
        destinationUrl: SOMPDF_DESTINATION_URL,
        completedAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(unlockRecord.expiresAtMs).toISOString(),
        expiresAtMs: unlockRecord.expiresAtMs,
      });
    });

    router.post('/complete', (req: Request, res: Response) => {
      if (isUntrustedCrossOriginMutation(req)) {
        return res.status(403).json({
          ok: false,
          unlocked: false,
          error: 'Cross-origin visit verification request rejected.',
        });
      }
      cleanupExpired();

      const authCustomerCompletePre = deps.resolveAuthenticatedCustomer?.(req);
      if (deps.resolveAuthenticatedCustomer && (!authCustomerCompletePre?.authenticated || !authCustomerCompletePre.customer)) {
        return res.status(401).json({
          ok: false,
          authRequired: true,
          unlocked: false,
          error: 'Please log in or create an account before verifying a SomPDF visit.',
        });
      }

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawVisitToken = typeof body.visitToken === 'string' ? body.visitToken.trim() : '';
      const verifiedVisit = verifyPendingVisitToken(rawVisitToken);

      if (!verifiedVisit) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Invalid or missing SomPDF visit verification token. Please click Continue to SomPDF first.',
        });
      }

      const nowMs = now();
      if (verifiedVisit.exp <= nowMs) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'This SomPDF visit session expired. Please click Continue to SomPDF to start a new 10-second visit.',
        });
      }

      const reqSessionId = extractSessionId(req, body);
      if (reqSessionId && reqSessionId !== verifiedVisit.sid) {
        return res.status(403).json({
          ok: false,
          unlocked: false,
          error: 'SomPDF visit session mismatch.',
        });
      }

      if (redeemedVisitIds.has(verifiedVisit.vid)) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'This SomPDF visit session has already been redeemed.',
        });
      }

      const storedPending = pendingVisits.get(verifiedVisit.vid);
      if (storedPending && (storedPending.status === 'EXPIRED' || storedPending.redeemedAtMs !== null)) {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error:
            storedPending.redeemedAtMs !== null
              ? 'This SomPDF visit session has already been used.'
              : 'This SomPDF visit session expired.',
        });
      }

      const activeVisibleMsRaw = Number(body.activeVisibleMs ?? SOMPDF_REQUIRED_VISIT_MS);
      if (!Number.isFinite(activeVisibleMsRaw) || activeVisibleMsRaw < SOMPDF_REQUIRED_VISIT_MS) {
        const remainingClientMs = Math.max(0, SOMPDF_REQUIRED_VISIT_MS - (Number.isFinite(activeVisibleMsRaw) ? activeVisibleMsRaw : 0));
        return res.status(400).json({
          ok: false,
          unlocked: false,
          remainingMs: remainingClientMs,
          remainingSeconds: Math.ceil(remainingClientMs / 1000),
          error: `Please keep the visit active for the full ${SOMPDF_REQUIRED_VISIT_SECONDS} seconds (${Math.ceil(remainingClientMs / 1000)}s remaining).`,
        });
      }

      const startedAtMs = storedPending ? storedPending.startedAtMs : verifiedVisit.iat;
      const elapsedServerMs = nowMs - startedAtMs;
      if (elapsedServerMs < SOMPDF_REQUIRED_VISIT_MS) {
        const remainingMs = SOMPDF_REQUIRED_VISIT_MS - elapsedServerMs;
        return res.status(400).json({
          ok: false,
          unlocked: false,
          remainingMs,
          remainingSeconds: Math.ceil(remainingMs / 1000),
          error: `Minimum ${SOMPDF_REQUIRED_VISIT_SECONDS}-second SomPDF visit has not completed yet (${Math.ceil(remainingMs / 1000)}s remaining).`,
        });
      }

      const unlockId = `UNLOCK-${crypto.randomUUID()}`;
      const authCustomerComplete = deps.resolveAuthenticatedCustomer?.(req);
      const completeCustomerId = authCustomerComplete?.customer?.customerId || verifiedVisit.cid || null;
      const unlockRecord: SessionVisitUnlockRecord = {
        unlockId,
        visitId: verifiedVisit.vid,
        sessionId: verifiedVisit.sid,
        customerId: completeCustomerId,
        startedAtMs,
        completedAtMs: nowMs,
        expiresAtMs: nowMs + VISIT_UNLOCK_SESSION_TTL_MS,
        destinationUrl: SOMPDF_DESTINATION_URL,
      };

      redeemedVisitIds.add(verifiedVisit.vid);
      unlockedSessions.set(verifiedVisit.sid, unlockRecord);
      if (completeCustomerId) {
        unlockedByCustomerId.set(completeCustomerId, unlockRecord);
      }
      if (storedPending) {
        storedPending.status = 'UNLOCKED';
        storedPending.completedAtMs = nowMs;
        storedPending.redeemedAtMs = nowMs;
      } else {
        pendingVisits.set(verifiedVisit.vid, {
          visitId: verifiedVisit.vid,
          sessionId: verifiedVisit.sid,
          customerId: completeCustomerId,
          startedAtMs,
          expiresAtMs: verifiedVisit.exp,
          returnUrl: verifiedVisit.ret || null,
          sompdfArrivedAtMs: startedAtMs,
          finishedAtMs: nowMs,
          redeemedAtMs: nowMs,
          proofId: null,
          countryKey: verifiedVisit.ctry || null,
          docType: verifiedVisit.doc || null,
          productKey: verifiedVisit.pk || null,
          status: 'UNLOCKED',
          completedAtMs: nowMs,
        });
      }
      saveToDisk();

      const unlockToken = signUnlockToken(unlockRecord);
      setUnlockCookie(res, unlockToken, verifiedVisit.sid, req);

      return res.status(200).json({
        ok: true,
        unlocked: true,
        message: 'Visit requirement completed! Your download is now unlocked.',
        unlockId,
        visitId: verifiedVisit.vid,
        sessionId: verifiedVisit.sid,
        unlockToken,
        destinationUrl: SOMPDF_DESTINATION_URL,
        completedAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(unlockRecord.expiresAtMs).toISOString(),
        expiresAtMs: unlockRecord.expiresAtMs,
      });
    });

    return router;
  };

  return {
    createRouter,
    verifyVisitUnlockFromRequest,
    verifyUnlockTokenString,
    getUnlockAuditSummary,
    _internal: {
      pendingVisits,
      unlockedSessions,
    },
  };
}

export type SompdfVisitUnlockService = ReturnType<typeof createSompdfVisitUnlockService>;
