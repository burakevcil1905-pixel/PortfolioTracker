import http from 'http';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { config } from './config.js';
import { initDatabase } from './db/database.js';
import { priceEngine } from './services/priceEngine.js';
import { assetsRouter } from './routes/assets.js';
import { pricesRouter } from './routes/prices.js';
import { newsRouter } from './routes/news.js';
import { analyticsRouter } from './routes/analytics.js';
import { toolsRouter } from './routes/tools.js';
import { watchlistRouter } from './routes/watchlist.js';

const app = express();

app.use(cors());
app.use(compression());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'VarlıkPulse Portfolio Backend',
    timestamp: new Date().toISOString(),
  });
});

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
    const pwaHead = `
    <link rel="manifest" href="/manifest.json" />
    <link rel="apple-touch-icon" href="/app-icon.png" />
    <meta name="theme-color" content="#0A0D14" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="VarlıkPulse" />
    <meta name="mobile-web-app-capable" content="yes" />
    <style>html,body,#root{background-color:#0A0D14;margin:0;padding:0;}</style>
    </head>`;
    res.type('html').send(rawHtml.replace('</head>', pwaHead));
  });
}

// Initialize SQLite database
initDatabase();

// Create HTTP server & attach real-time WebSocket delta price broadcaster
const server = http.createServer(app);
priceEngine.attach(server);

server.listen(config.port, '0.0.0.0', () => {
  console.log(`\n🚀 VarlıkPulse Real-Time Backend running on http://localhost:${config.port}`);
  console.log(`📡 Live WebSocket Delta Stream ready at ws://localhost:${config.port}/ws/prices`);
});
