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

// Optional instant web preview if mobile/dist-web has been exported
const webDistDir = path.resolve(process.cwd(), '..', 'mobile', 'dist-web');
if (fs.existsSync(webDistDir)) {
  app.use(express.static(webDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
    res.sendFile(path.join(webDistDir, 'index.html'));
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
