import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';

import {
  createSompdfVisitUnlockService,
  resolveTrustedKycOrigins,
  resolveTrustedSompdfOrigins,
  SOMPDF_DESTINATION_URL,
  SOMPDF_REQUIRED_VISIT_SECONDS,
  type SompdfVisitUnlockServiceDeps,
} from './sompdfVisitUnlock.js';
import { KycAdminService } from './adminService.js';
import { KycCustomerService } from './customerService.js';

if (!process.env.VERCEL) {
  dotenv.config();
}

export interface ApiAppDeps extends SompdfVisitUnlockServiceDeps {
  adminPersistencePath?: string;
  customerPersistencePath?: string;
}

export function createApiApp(deps: ApiAppDeps = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.set('etag', false);

  const kycCustomerService = new KycCustomerService(deps.customerPersistencePath, deps.now);
  const sompdfVisitService = createSompdfVisitUnlockService({
    ...deps,
    resolveAuthenticatedCustomer: (req) => kycCustomerService.resolveAuthenticatedCustomer(req),
    evaluateCustomerPaidAccess: (req) => kycCustomerService.evaluateCustomerPaidAccess(req),
  });
  const kycAdminService = new KycAdminService(
    sompdfVisitService,
    deps.adminPersistencePath,
    kycCustomerService
  );
  app.locals.sompdfVisitService = sompdfVisitService;
  app.locals.kycAdminService = kycAdminService;
  app.locals.kycCustomerService = kycCustomerService;

  // Normalize URL prefix when Vercel rewrites /api/(.*) to /api/index.ts
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (
      !req.url.startsWith('/api/') &&
      req.url !== '/api' &&
      (req.url.startsWith('/health') ||
        req.url.startsWith('/catalog') ||
        req.url.startsWith('/preview-protection') ||
        req.url.startsWith('/admin') ||
        req.url.startsWith('/customer') ||
        req.url.startsWith('/visit-unlock'))
    ) {
      req.url = `/api${req.url}`;
    }
    next();
  });

  // CORS and OPTIONS preflight handling scoped to allowlisted KYC and SomPDF origins
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const isSompdfWidgetEndpoint =
      req.url.startsWith('/api/visit-unlock/sompdf-arrive') ||
      req.url.startsWith('/api/visit-unlock/sompdf-finish') ||
      req.url.startsWith('/visit-unlock/sompdf-arrive') ||
      req.url.startsWith('/visit-unlock/sompdf-finish');

    if (origin) {
      let normalizedOrigin = '';
      try {
        normalizedOrigin = new URL(origin).origin.toLowerCase();
      } catch {
        normalizedOrigin = '';
      }
      if (isSompdfWidgetEndpoint) {
        if (normalizedOrigin && resolveTrustedSompdfOrigins(req).has(normalizedOrigin)) {
          res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
          res.setHeader('Vary', 'Origin');
          res.setHeader('Access-Control-Allow-Credentials', 'false');
        }
      } else if (normalizedOrigin && resolveTrustedKycOrigins(req).has(normalizedOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      }
    }
    res.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS'
    );
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Accept, Authorization, Cache-Control, Pragma, X-Kyc-Customer-Request, X-Kyc-Customer-Token, X-Kyc-Customer-Vault, X-Kyc-Plan-Intent, X-Kyc-Admin-Request, X-Kyc-Session-Id, X-Kyc-Visit-Request, X-Kyc-Visit-Unlock-Token, X-Kyc-Sompdf-Widget'
    );

    if (req.method === 'OPTIONS' && !isSompdfWidgetEndpoint) {
      return res.status(204).end();
    }
    next();
  });

  // Normalize pre-parsed req.body on Vercel serverless functions before body-parser runs
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const anyReq = req as Request & {
      rawBody?: Buffer;
      _body?: boolean;
      body?: unknown;
    };
    if (anyReq.body !== undefined && anyReq.body !== null) {
      if (Buffer.isBuffer(anyReq.body)) {
        anyReq.rawBody = anyReq.body;
        const rawStr = anyReq.body.toString('utf8');
        try {
          anyReq.body = rawStr ? JSON.parse(rawStr) : {};
        } catch {
          anyReq.body = {};
        }
        anyReq._body = true;
      } else if (typeof anyReq.body === 'string') {
        anyReq.rawBody = Buffer.from(anyReq.body, 'utf8');
        try {
          anyReq.body = anyReq.body ? JSON.parse(anyReq.body) : {};
        } catch {
          anyReq.body = {};
        }
        anyReq._body = true;
      } else if (typeof anyReq.body === 'object') {
        if (!anyReq.rawBody) {
          try {
            anyReq.rawBody = Buffer.from(JSON.stringify(anyReq.body), 'utf8');
          } catch {
            // ignore serialization errors
          }
        }
        anyReq._body = true;
      }
    }
    next();
  });

  const captureRawBody = (req: Request, _res: Response, buf: Buffer) => {
    (req as Request & { rawBody?: Buffer }).rawBody = buf;
  };

  app.use(express.json({ limit: '15mb', verify: captureRawBody }));
  app.use(express.urlencoded({ extended: true, limit: '15mb', verify: captureRawBody }));

  // Prevent browser or CDN edge caching of dynamic unlock/health status
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    return res.status(200).json({
      ok: true,
      status: 'healthy',
      configured: true,
      unlockSystem: {
        mode: 'sompdf_visit_to_unlock',
        destinationUrl: SOMPDF_DESTINATION_URL,
        requiredSeconds: SOMPDF_REQUIRED_VISIT_SECONDS,
      },
      service: 'kycapproved-api',
      timestamp: new Date().toISOString(),
      endpoints: {
        health: '/api/health',
        catalog: '/api/catalog',
        visitUnlockStatus: '/api/visit-unlock/status',
        visitUnlockStart: '/api/visit-unlock/start',
        visitUnlockSompdfArrive: '/api/visit-unlock/sompdf-arrive',
        visitUnlockSompdfFinish: '/api/visit-unlock/sompdf-finish',
        visitUnlockRedeemReturn: '/api/visit-unlock/redeem-return',
        visitUnlockComplete: '/api/visit-unlock/complete',
        previewProtectionConfig: '/api/preview-protection/config',
        previewProtectionVerify: '/api/preview-protection/verify-access',
        adminAuthStatus: '/api/admin/auth/status',
        customerAuthStatus: '/api/customer/auth/status',
      },
    });
  });

  app.use('/api/visit-unlock', sompdfVisitService.createRouter());
  app.use('/api/catalog', kycAdminService.createPublicCatalogRouter());
  app.use('/api/preview-protection', kycAdminService.createPreviewProtectionRouter());
  app.use('/api/admin', kycAdminService.createAdminRouter());
  app.use('/api/customer', kycCustomerService.createCustomerRouter());

  return app;
}

