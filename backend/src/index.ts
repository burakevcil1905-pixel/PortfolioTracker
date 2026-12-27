import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { config } from './config.js';
import { initDatabase } from './db/database.js';
import { priceEngine } from './services/priceEngine.js';
import {
  createRateLimiter,
  safeErrorHandler,
  sanitizeBodyGuard,
  securityHeaders,
} from './security/middleware.js';
import { authRouter } from './routes/auth.js';
import { assetsRouter } from './routes/assets.js';
import { pricesRouter } from './routes/prices.js';
import { newsRouter } from './routes/news.js';
import { analyticsRouter } from './routes/analytics.js';
import { toolsRouter } from './routes/tools.js';
import { watchlistRouter } from './routes/watchlist.js';

const app = express();

// 1. Hide server fingerprint & trust reverse proxy (Render/Railway/Cloudflare)
app.disable('x-powered-by');
app.set('trust proxy', 1);

// 2. Security headers (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy)
app.use(securityHeaders);

// 3. Hardened CORS allowlist (allows native mobile apps without Origin, localhost dev, own host, & ALLOWED_ORIGINS)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // Native iOS/Android apps & same-origin
      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+)(:\d+)?$/.test(origin);
      const isRender = /^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin);
      const isOAuthProvider = origin === 'https://appleid.apple.com' || origin === 'https://accounts.google.com';
      const isAllowed = config.allowedOrigins.includes(origin) || origin === config.publicBaseUrl;
      if (isLocal || isRender || isOAuthProvider || isAllowed) {
        return callback(null, true);
      }
      return callback(new Error('CORS blocked'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

app.use(compression());
// Strict JSON & form_post (Apple Sign-In callback) payload limits + Prototype pollution guard
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.use(sanitizeBodyGuard);

// Global API rate limit: 150 req / min per IP
const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 150,
  keyPrefix: 'api',
  message: 'Çok fazla istek gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.',
});
app.use('/api', apiRateLimiter);

// Minimal health check (no internal version/stack leakage)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

// Auth routes (public login/register/refresh/OAuth + protected /me, /change-password, /logout-all)
app.use('/api/auth', authRouter);

// Protected multi-tenant API routes (every route enforces requireAuth & user_id isolation)
app.use('/api/assets', assetsRouter);
app.use('/api/prices', pricesRouter);
app.use('/api/news', newsRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/tools', toolsRouter);
app.use('/api/watchlist', watchlistRouter);

// Serve PWA icon & manifest + compiled Expo Web/PWA bundle
const webDistDir = path.resolve(process.cwd(), '..', 'mobile', 'dist-web');
const mobileAssetsDir = path.resolve(process.cwd(), '..', 'mobile', 'assets');
const mobilePublicDir = path.resolve(process.cwd(), '..', 'mobile', 'public');

app.get('/app-icon.png', (_req, res) => {
  const iconPath = path.join(mobileAssetsDir, 'icon.png');
  if (fs.existsSync(iconPath)) {
    res.sendFile(iconPath);
  } else {
    res.status(404).end();
  }
});

app.get('/manifest.json', (_req, res) => {
  const manifestPath = path.join(mobilePublicDir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    res.type('application/manifest+json').sendFile(manifestPath);
  } else {
    res.status(404).end();
  }
});

if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir, { index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    const indexPath = path.join(webDistDir, 'index.html');
    if (!fs.existsSync(indexPath)) return next();
    const rawHtml = fs.readFileSync(indexPath, 'utf-8');
    const strictViewport =
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />';
    const withViewport = rawHtml.replace(/<meta\s+name="viewport"[^>]*>/i, strictViewport);
    const pwaHead = `
    <link rel="manifest" href="/manifest.json" />
    <link rel="apple-touch-icon" href="/app-icon.png" />
    <meta name="theme-color" content="#0A0D14" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="VarlıkPulse" />
    <meta name="mobile-web-app-capable" content="yes" />
    <style>
      *, *::before, *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
      html, body {
        background-color: #0A0D14;
        margin: 0;
        padding: 0;
        width: 100%;
        max-width: 100vw;
        height: 100%;
        height: 100dvh;
        overflow: hidden;
        overscroll-behavior: none;
        touch-action: manipulation;
        -webkit-text-size-adjust: 100%;
      }
      #root {
        display: flex;
        flex: 1;
        width: 100%;
        max-width: 100vw;
        height: 100%;
        height: 100dvh;
        overflow: hidden;
        background-color: #0A0D14;
        padding-top: env(safe-area-inset-top, 0px);
        padding-bottom: env(safe-area-inset-bottom, 0px);
        padding-left: env(safe-area-inset-left, 0px);
        padding-right: env(safe-area-inset-right, 0px);
      }
      @media (max-width: 768px) {
        input, textarea, select { font-size: 16px !important; }
      }
    </style>
    <script>
      document.addEventListener('gesturestart', function(e) { e.preventDefault(); }, { passive: false });
      document.addEventListener('gesturechange', function(e) { e.preventDefault(); }, { passive: false });
      document.addEventListener('gestureend', function(e) { e.preventDefault(); }, { passive: false });
    </script>
    </head>`;
    res.type('html').send(withViewport.replace('</head>', pwaHead));
  });
}

// Sanitized global error handler (never leaks stack traces or DB internals)
app.use(safeErrorHandler);

initDatabase();

const server = http.createServer(app);
priceEngine.attach(server);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`\n🚀 VarlıkPulse Hardened Multi-Tenant Backend running on http://localhost:${config.port}`);
  console.log(`🔒 Authenticated WebSocket Delta Stream ready at ws://localhost:${config.port}/ws/prices`);
});
