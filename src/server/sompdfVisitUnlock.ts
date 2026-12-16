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
  startedAtMs: number;
  expiresAtMs: number;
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
  iat: number;
  exp: number;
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
  iat: number;
  exp: number;
}

export interface SompdfVisitUnlockServiceDeps {
  now?: () => number;
  visitPersistencePath?: string;
  evaluateCustomerPaidAccess?: (req: Request) => {
    authorized: boolean;
    expiresAtMs: number;
  };
}

interface PersistedVisitUnlockState {
  pendingVisits: PendingSompdfVisitRecord[];
  unlockedSessions: SessionVisitUnlockRecord[];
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

function isUntrustedCrossOriginMutation(req: Request): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return false;
  }
  const hasExplicitHeader = Boolean(
    req.headers['x-kyc-visit-request'] || req.headers['x-kyc-session-id']
  );
  if (hasExplicitHeader) {
    // Even with a custom header, reject explicit third-party origins if mismatched
  }
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const directHost = String(req.headers.host || '').trim().toLowerCase();
    if (forwardedHost && originHost === forwardedHost) return false;
    if (directHost && originHost === directHost) return false;
    return !hasExplicitHeader;
  } catch {
    return true;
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

  const loadFromDisk = () => {
    try {
      if (!fs.existsSync(persistencePath)) return;
      const raw = fs.readFileSync(persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedVisitUnlockState>;
      const nowMs = now();
      if (Array.isArray(parsed.pendingVisits)) {
        for (const rec of parsed.pendingVisits) {
          if (
            rec &&
            typeof rec.visitId === 'string' &&
            typeof rec.sessionId === 'string' &&
            typeof rec.expiresAtMs === 'number' &&
            rec.expiresAtMs > nowMs
          ) {
            pendingVisits.set(rec.visitId, rec);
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
            unlockedSessions.set(rec.sessionId, rec);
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
      iat: record.startedAtMs,
      exp: record.expiresAtMs,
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
    unlockToken: string | null;
    expiresAtMs: number;
    completedAtMs: number | null;
  } => {
    cleanupExpired();
    const nowMs = now();
    const reqSessionId = extractSessionId(req);
    const rawToken = extractUnlockTokenFromRequest(req, explicitUnlockToken);

    if (rawToken) {
      const verified = verifyUnlockTokenString(rawToken);
      if (verified && verified.exp > nowMs) {
        if (!reqSessionId || verified.sid === reqSessionId) {
          if (!unlockedSessions.has(verified.sid)) {
            unlockedSessions.set(verified.sid, {
              unlockId: verified.uid,
              visitId: verified.vid,
              sessionId: verified.sid,
              startedAtMs: verified.iat - SOMPDF_REQUIRED_VISIT_MS,
              completedAtMs: verified.iat,
              expiresAtMs: verified.exp,
              destinationUrl: SOMPDF_DESTINATION_URL,
            });
          }
          return {
            unlocked: true,
            unlockId: verified.uid,
            visitId: verified.vid,
            sessionId: verified.sid,
            unlockToken: rawToken,
            expiresAtMs: verified.exp,
            completedAtMs: verified.iat,
          };
        }
      }
    }

    if (reqSessionId) {
      const sessRecord = unlockedSessions.get(reqSessionId);
      if (sessRecord && sessRecord.expiresAtMs > nowMs) {
        return {
          unlocked: true,
          unlockId: sessRecord.unlockId,
          visitId: sessRecord.visitId,
          sessionId: sessRecord.sessionId,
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

      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const sessionId = ensureSessionId(req, res, body);
      const existingUnlock = verifyVisitUnlockFromRequest(req);
      if (existingUnlock.unlocked) {
        return res.status(200).json({
          ok: true,
          alreadyUnlocked: true,
          unlocked: true,
          requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
          destinationUrl: SOMPDF_DESTINATION_URL,
          sessionId: existingUnlock.sessionId || sessionId,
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
        startedAtMs: nowMs,
        expiresAtMs: nowMs + PENDING_VISIT_TTL_MS,
        countryKey,
        docType,
        productKey,
        status: 'VISIT_STARTED',
        completedAtMs: null,
      };
      pendingVisits.set(visitId, record);
      saveToDisk();

      const visitToken = signPendingVisitToken(record);
      return res.status(200).json({
        ok: true,
        alreadyUnlocked: false,
        unlocked: false,
        visitId,
        visitToken,
        sessionId,
        requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
        requiredMs: SOMPDF_REQUIRED_VISIT_MS,
        destinationUrl: SOMPDF_DESTINATION_URL,
        startedAtMs: nowMs,
        expiresAtMs: record.expiresAtMs,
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

      const storedPending = pendingVisits.get(verifiedVisit.vid);
      if (storedPending && storedPending.status === 'EXPIRED') {
        return res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'This SomPDF visit session expired.',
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
      const unlockRecord: SessionVisitUnlockRecord = {
        unlockId,
        visitId: verifiedVisit.vid,
        sessionId: verifiedVisit.sid,
        startedAtMs,
        completedAtMs: nowMs,
        expiresAtMs: nowMs + VISIT_UNLOCK_SESSION_TTL_MS,
        destinationUrl: SOMPDF_DESTINATION_URL,
      };

      unlockedSessions.set(verifiedVisit.sid, unlockRecord);
      if (storedPending) {
        storedPending.status = 'UNLOCKED';
        storedPending.completedAtMs = nowMs;
      } else {
        pendingVisits.set(verifiedVisit.vid, {
          visitId: verifiedVisit.vid,
          sessionId: verifiedVisit.sid,
          startedAtMs,
          expiresAtMs: verifiedVisit.exp,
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
