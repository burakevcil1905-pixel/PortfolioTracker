import crypto from 'crypto';
import { Router } from 'express';
import { config } from '../config.js';
import { dbRepo, UserRecord } from '../db/database.js';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  maskIp,
  runDummyPasswordWork,
  signAccessToken,
  verifyOidcIdToken,
  verifyPassword,
} from '../security/crypto.js';
import {
  createRateLimiter,
  getClientIp,
  isValidEmail,
  requireAuth,
  sanitizeText,
  validatePasswordStrength,
} from '../security/middleware.js';
import { UserPublic } from '../types/index.js';

export const authRouter = Router();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'auth',
  message: 'Çok fazla deneme yapıldı. Lütfen 15 dakika sonra tekrar deneyin.',
});

const oauthStateStore = new Map<string, { createdAt: number; returnTo: string }>();

function toPublicUser(u: UserRecord): UserPublic {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    authProvider: u.authProvider,
    createdAt: u.createdAt,
  };
}

function issueSession(user: UserRecord, ip: string, userAgent: string, existingFamilyId?: string) {
  const accessToken = signAccessToken({ id: user.id, email: user.email, name: user.name }, 900);
  const { raw: refreshToken, hash } = generateOpaqueToken();
  const familyId = existingFamilyId || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  dbRepo.storeRefreshToken({
    userId: user.id,
    tokenHash: hash,
    familyId,
    expiresAt,
    ipMasked: maskIp(ip),
    userAgent: userAgent.slice(0, 120),
  });

  return {
    accessToken,
    refreshToken,
    expiresIn: 900,
    user: toPublicUser(user),
  };
}

/**
 * GET /api/auth/providers
 * Public metadata indicating whether Google / Apple OAuth credentials are configured on server
 */
authRouter.get('/providers', (_req, res) => {
  res.json({
    google: Boolean(config.googleClientId),
    googleWebFlow: Boolean(config.googleClientId && config.googleClientSecret),
    apple: Boolean(config.appleClientId),
    appleWebFlow: Boolean(config.appleClientId),
  });
});

/**
 * POST /api/auth/register
 */
authRouter.post('/register', authRateLimit, async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = sanitizeText(req.body?.name, 80);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const seedDemoPortfolio = Boolean(req.body?.seedDemoPortfolio);

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Lütfen geçerli bir ad soyad girin (en az 2 karakter).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Lütfen geçerli bir e-posta adresi girin.' });
      return;
    }
    const pwdError = validatePasswordStrength(password);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }

    const existing = dbRepo.findUserByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'Bu e-posta adresiyle kayıtlı bir hesap zaten mevcut.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const user = dbRepo.createUser({
      email,
      name,
      passwordHash,
      authProvider: 'local',
      seedDemoPortfolio,
    });

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'HESAP_OLUSTURULDU', maskIp(ip), ua);

    const session = issueSession(user, ip, ua);
    res.status(201).json(session);
  } catch (err) {
    console.error('[POST /api/auth/register]', err);
    res.status(500).json({ error: 'Hesap oluşturulurken bir hata oluştu.' });
  }
});

/**
 * POST /api/auth/login
 */
authRouter.post('/login', authRateLimit, async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'E-posta ve şifre zorunludur.' });
      return;
    }

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    const user = dbRepo.findUserByEmail(email);

    // Timing-safe anti-enumeration guard
    if (!user || !user.passwordHash) {
      await runDummyPasswordWork();
      res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
      return;
    }

    // Account lockout check
    if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
      const minsLeft = Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60_000);
      res.status(429).json({
        error: `Çok fazla hatalı giriş denemesi. Hesap güvenlik amacıyla ${minsLeft} dakika kilitlendi.`,
      });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      const { locked } = dbRepo.recordFailedLogin(user.id, 5, 15);
      dbRepo.addAuditLog(user.id, locked ? 'HESAP_KILITLENDI' : 'HATALI_GIRIS', maskIp(ip), ua);
      res.status(401).json({ error: 'E-posta veya şifre hatalı.' });
      return;
    }

    dbRepo.resetFailedLogins(user.id);
    dbRepo.addAuditLog(user.id, 'GIRIS_BASARILI', maskIp(ip), ua);

    const session = issueSession(user, ip, ua);
    res.json(session);
  } catch (err) {
    console.error('[POST /api/auth/login]', err);
    res.status(500).json({ error: 'Giriş yapılamadı.' });
  }
});

/**
 * POST /api/auth/refresh
 * Rotating refresh token with reuse-detection family revocation
 */
authRouter.post('/refresh', async (req, res) => {
  try {
    const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (!raw || raw.length < 20) {
      res.status(401).json({ error: 'Geçersiz yenileme anahtarı.' });
      return;
    }

    const tokenHash = hashToken(raw);
    const record = dbRepo.findRefreshToken(tokenHash);
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');

    if (!record) {
      res.status(401).json({ error: 'Oturum geçersiz. Lütfen yeniden giriş yapın.' });
      return;
    }

    // Reuse detection: if an already-revoked token is replayed, revoke entire session family!
    if (record.revoked) {
      dbRepo.revokeTokenFamily(record.familyId);
      dbRepo.addAuditLog(record.userId, 'TOKEN_TEKRAR_KULLANIM_ENGEL', maskIp(ip), ua);
      res.status(401).json({ error: 'Güvenlik uyarısı: Oturum sonlandırıldı. Yeniden giriş yapın.' });
      return;
    }

    if (Date.parse(record.expiresAt) <= Date.now()) {
      dbRepo.revokeRefreshToken(tokenHash);
      res.status(401).json({ error: 'Oturum süresi doldu. Lütfen yeniden giriş yapın.' });
      return;
    }

    const user = dbRepo.findUserById(record.userId);
    if (!user) {
      res.status(401).json({ error: 'Hesap bulunamadı.' });
      return;
    }

    // Rotate: revoke old refresh token & issue new pair in the same family
    dbRepo.revokeRefreshToken(tokenHash);
    const session = issueSession(user, ip, ua, record.familyId);
    res.json(session);
  } catch (err) {
    console.error('[POST /api/auth/refresh]', err);
    res.status(500).json({ error: 'Oturum yenilenemedi.' });
  }
});

/**
 * POST /api/auth/logout
 */
authRouter.post('/logout', (req, res) => {
  const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
  if (raw) {
    dbRepo.revokeRefreshToken(hashToken(raw));
  }
  res.json({ ok: true });
});

/**
 * POST /api/auth/logout-all (Authenticated)
 */
authRouter.post('/logout-all', requireAuth, (req, res) => {
  const userId = req.user!.id;
  dbRepo.revokeAllUserRefreshTokens(userId);
  dbRepo.addAuditLog(
    userId,
    'TUM_CIHAZLARDAN_CIKIS',
    maskIp(getClientIp(req)),
    String(req.headers['user-agent'] || 'Bilinmiyor')
  );
  res.json({ ok: true });
});

function parseDeviceLabel(ua: string): string {
  const lower = ua.toLowerCase();
  let os = 'Bilinmeyen Cihaz';
  if (lower.includes('iphone')) os = 'iPhone';
  else if (lower.includes('ipad')) os = 'iPad';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('macintosh') || lower.includes('mac os')) os = 'macOS';
  else if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('linux')) os = 'Linux';

  let browser = '';
  if (lower.includes('expo')) browser = 'Expo App';
  else if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('chrome') && !lower.includes('edg')) browser = 'Chrome';
  else if (lower.includes('safari') && !lower.includes('chrome')) browser = 'Safari';
  else if (lower.includes('firefox')) browser = 'Firefox';

  return browser ? `${os} • ${browser}` : os;
}

/**
 * POST /api/auth/sessions (Authenticated)
 * Lists all active devices for this user; tags the current device cleanly
 */
authRouter.post('/sessions', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const currentRaw = typeof req.body?.currentRefreshToken === 'string' ? req.body.currentRefreshToken.trim() : '';
  const currentHash = currentRaw ? hashToken(currentRaw) : '';

  const sessions = dbRepo.getActiveSessions(userId).map((s) => ({
    id: s.id,
    device: parseDeviceLabel(s.userAgent),
    ipMasked: s.ipMasked,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
    isCurrent: Boolean(currentHash && s.tokenHash === currentHash),
  }));

  res.json({ items: sessions });
});

/**
 * DELETE /api/auth/sessions/:id (Authenticated)
 * Revokes a single device session without logging out current device
 */
authRouter.delete('/sessions/:id', requireAuth, (req, res) => {
  const ok = dbRepo.revokeSessionById(req.user!.id, String(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Oturum bulunamadı.' });
    return;
  }
  dbRepo.addAuditLog(
    req.user!.id,
    'CIHAZ_OTURUMU_SONLANDIRILDI',
    maskIp(getClientIp(req)),
    String(req.headers['user-agent'] || 'Bilinmiyor')
  );
  res.json({ ok: true });
});

/**
 * POST /api/auth/logout-others (Authenticated)
 * Revokes ALL OTHER devices while keeping THIS device safely signed in
 */
authRouter.post('/logout-others', requireAuth, (req, res) => {
  const userId = req.user!.id;
  const currentRaw = typeof req.body?.currentRefreshToken === 'string' ? req.body.currentRefreshToken.trim() : '';
  if (!currentRaw) {
    res.status(400).json({ error: 'Mevcut oturum belirteci eksik.' });
    return;
  }
  const revokedCount = dbRepo.revokeOtherSessions(userId, hashToken(currentRaw));
  dbRepo.addAuditLog(
    userId,
    'DIGER_CIHAZLARDAN_CIKIS',
    maskIp(getClientIp(req)),
    String(req.headers['user-agent'] || 'Bilinmiyor')
  );
  res.json({ ok: true, revokedCount });
});

/**
 * GET /api/auth/me (Authenticated)
 */
authRouter.get('/me', requireAuth, (req, res) => {
  const user = dbRepo.findUserById(req.user!.id);
  if (!user) {
    res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    return;
  }
  const auditLogs = dbRepo.getAuditLogs(user.id, 10);
  res.json({
    user: toPublicUser(user),
    auditLogs,
  });
});

/**
 * POST /api/auth/change-password (Authenticated)
 */
authRouter.post('/change-password', requireAuth, authRateLimit, async (req, res) => {
  try {
    const user = dbRepo.findUserById(req.user!.id);
    if (!user || !user.passwordHash) {
      res.status(400).json({ error: 'Sosyal giriş hesapları şifre değiştirme desteklemez.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Mevcut şifre hatalı.' });
      return;
    }

    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      res.status(400).json({ error: strengthErr });
      return;
    }

    const newHash = await hashPassword(newPassword);
    dbRepo.updateUserPassword(user.id, newHash);
    dbRepo.revokeAllUserRefreshTokens(user.id);

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'SIFRE_DEGISTIRILDI', maskIp(ip), ua);

    const session = issueSession(user, ip, ua);
    res.json(session);
  } catch (err) {
    console.error('[POST /api/auth/change-password]', err);
    res.status(500).json({ error: 'Şifre güncellenemedi.' });
  }
});

// =========================================================================
// GOOGLE & APPLE OIDC CRYPTOGRAPHIC SIGN-IN
// =========================================================================

function findOrCreateOAuthUser(
  provider: 'google' | 'apple',
  profile: { sub: string; email: string; name?: string }
): UserRecord {
  const byProvider = dbRepo.findUserByProvider(provider, profile.sub);
  if (byProvider) return byProvider;

  const byEmail = dbRepo.findUserByEmail(profile.email);
  if (byEmail) return byEmail;

  const fallbackName = profile.name?.trim() || profile.email.split('@')[0] || 'VarlıkPulse Kullanıcısı';
  return dbRepo.createUser({
    email: profile.email,
    name: sanitizeText(fallbackName, 80),
    authProvider: provider,
    providerSub: profile.sub,
    seedDemoPortfolio: false,
  });
}

/**
 * POST /api/auth/oauth/google
 * Verifies Google OIDC ID Token RS256 signature against Google's official JWKS
 */
authRouter.post('/oauth/google', authRateLimit, async (req, res) => {
  try {
    if (!config.googleClientId) {
      res.status(503).json({
        code: 'OAUTH_NOT_CONFIGURED',
        error: 'Google ile giriş sunucuda henüz yapılandırılmamış (GOOGLE_CLIENT_ID gerekli).',
      });
      return;
    }

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google kimlik belirteci eksik.' });
      return;
    }

    const verified = await verifyOidcIdToken(idToken, {
      jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
      validIssuers: ['https://accounts.google.com', 'accounts.google.com'],
      expectedAudience: config.googleClientId,
    });

    if (!verified) {
      res.status(401).json({ error: 'Google kimlik doğrulaması başarısız oldu.' });
      return;
    }

    const user = findOrCreateOAuthUser('google', verified);
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'GOOGLE_GIRIS', maskIp(ip), ua);

    res.json(issueSession(user, ip, ua));
  } catch (err) {
    console.error('[POST /api/auth/oauth/google]', err);
    res.status(500).json({ error: 'Google girişi tamamlanamadı.' });
  }
});

/**
 * GET /api/auth/google/start -> Full OAuth2 Authorization Code redirect flow with CSRF state
 */
authRouter.get('/google/start', (req, res) => {
  if (!config.googleClientId || !config.googleClientSecret) {
    res.status(503).json({
      code: 'OAUTH_NOT_CONFIGURED',
      error: 'Google Web OAuth için sunucuda GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET tanımlanmalıdır.',
    });
    return;
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const baseUrl = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
  oauthStateStore.set(state, { createdAt: Date.now(), returnTo: baseUrl });

  // Evict expired states (>5 min)
  for (const [k, v] of oauthStateStore.entries()) {
    if (Date.now() - v.createdAt > 5 * 60_000) oauthStateStore.delete(k);
  }

  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', config.googleClientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  res.redirect(authUrl.toString());
});

authRouter.get('/google/callback', async (req, res) => {
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    const stored = oauthStateStore.get(state);
    oauthStateStore.delete(state);
    if (!stored || Date.now() - stored.createdAt > 5 * 60_000 || !code) {
      res.status(400).send('OAuth güvenlik doğrulaması (state) geçersiz veya süresi doldu.');
      return;
    }

    const baseUrl = stored.returnTo;
    const redirectUri = `${baseUrl}/api/auth/google/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      res.status(401).send('Google token değişimi başarısız oldu.');
      return;
    }
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokens.id_token) {
      res.status(401).send('Google ID token alınamadı.');
      return;
    }

    const verified = await verifyOidcIdToken(tokens.id_token, {
      jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
      validIssuers: ['https://accounts.google.com', 'accounts.google.com'],
      expectedAudience: config.googleClientId,
    });
    if (!verified) {
      res.status(401).send('Google kimlik doğrulaması başarısız.');
      return;
    }

    const user = findOrCreateOAuthUser('google', verified);
    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'GOOGLE_GIRIS', maskIp(ip), ua);

    const session = issueSession(user, ip, ua);
    // Deliver tokens via URL fragment (#) so they are NEVER logged in server/proxy query logs
    const hashParams = new URLSearchParams({
      oauth_access: session.accessToken,
      oauth_refresh: session.refreshToken,
    });
    res.redirect(`${baseUrl}/#${hashParams.toString()}`);
  } catch (err) {
    console.error('[GET /api/auth/google/callback]', err);
    res.status(500).send('Google girişi sırasında hata oluştu.');
  }
});

/**
 * POST /api/auth/oauth/apple
 * Verifies Apple Sign-In Identity Token JWT cryptographically against Apple's official JWKS
 */
authRouter.post('/oauth/apple', authRateLimit, async (req, res) => {
  try {
    if (!config.appleClientId) {
      res.status(503).json({
        code: 'OAUTH_NOT_CONFIGURED',
        error: 'Apple ile giriş sunucuda henüz yapılandırılmamış (APPLE_CLIENT_ID gerekli).',
      });
      return;
    }

    const identityToken = typeof req.body?.identityToken === 'string' ? req.body.identityToken.trim() : '';
    const fullName = sanitizeText(req.body?.fullName, 80);
    if (!identityToken) {
      res.status(400).json({ error: 'Apple kimlik belirteci eksik.' });
      return;
    }

    const verified = await verifyOidcIdToken(identityToken, {
      jwksUrl: 'https://appleid.apple.com/auth/keys',
      validIssuers: ['https://appleid.apple.com'],
      expectedAudience: config.appleClientId,
    });

    if (!verified) {
      res.status(401).json({ error: 'Apple kimlik doğrulaması başarısız oldu.' });
      return;
    }

    const user = findOrCreateOAuthUser('apple', {
      sub: verified.sub,
      email: verified.email,
      name: fullName || verified.name,
    });

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'APPLE_GIRIS', maskIp(ip), ua);

    res.json(issueSession(user, ip, ua));
  } catch (err) {
    console.error('[POST /api/auth/oauth/apple]', err);
    res.status(500).json({ error: 'Apple girişi tamamlanamadı.' });
  }
});

/**
 * GET /api/auth/apple/start -> Apple Sign-In Web OAuth2 (OIDC response_type=code id_token, form_post)
 */
authRouter.get('/apple/start', (req, res) => {
  if (!config.appleClientId) {
    res.status(503).json({
      code: 'OAUTH_NOT_CONFIGURED',
      error: 'Apple Web girişi için sunucuda APPLE_CLIENT_ID (Services ID) tanımlanmalıdır.',
    });
    return;
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(16).toString('base64url');
  const baseUrl = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
  oauthStateStore.set(state, { createdAt: Date.now(), returnTo: baseUrl });

  for (const [k, v] of oauthStateStore.entries()) {
    if (Date.now() - v.createdAt > 5 * 60_000) oauthStateStore.delete(k);
  }

  const redirectUri = `${baseUrl}/api/auth/apple/callback`;
  const authUrl = new URL('https://appleid.apple.com/auth/authorize');
  authUrl.searchParams.set('client_id', config.appleClientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code id_token');
  authUrl.searchParams.set('response_mode', 'form_post');
  authUrl.searchParams.set('scope', 'name email');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', nonce);

  res.redirect(authUrl.toString());
});

/**
 * POST /api/auth/apple/callback -> Receives Apple's form_post callback, verifies state & RS256 JWKS signature
 */
authRouter.post('/apple/callback', async (req, res) => {
  try {
    const idToken = typeof req.body?.id_token === 'string' ? req.body.id_token : '';
    const state = typeof req.body?.state === 'string' ? req.body.state : '';

    const stored = oauthStateStore.get(state);
    oauthStateStore.delete(state);
    if (!stored || Date.now() - stored.createdAt > 5 * 60_000 || !idToken) {
      res.status(400).send('Apple OAuth güvenlik doğrulaması (state) geçersiz veya süresi doldu.');
      return;
    }

    const verified = await verifyOidcIdToken(idToken, {
      jwksUrl: 'https://appleid.apple.com/auth/keys',
      validIssuers: ['https://appleid.apple.com'],
      expectedAudience: config.appleClientId,
    });
    if (!verified) {
      res.status(401).send('Apple kimlik imzası doğrulanamadı.');
      return;
    }

    // Apple sends name JSON only on the user's very first sign-in
    let appleFullName = '';
    if (typeof req.body?.user === 'string') {
      try {
        const parsed = JSON.parse(req.body.user) as { name?: { firstName?: string; lastName?: string } };
        appleFullName = [parsed.name?.firstName, parsed.name?.lastName].filter(Boolean).join(' ').trim();
      } catch {
        // ignore malformed user JSON
      }
    }

    const user = findOrCreateOAuthUser('apple', {
      sub: verified.sub,
      email: verified.email,
      name: appleFullName || verified.name,
    });

    const ip = getClientIp(req);
    const ua = String(req.headers['user-agent'] || 'Bilinmiyor');
    dbRepo.addAuditLog(user.id, 'APPLE_GIRIS', maskIp(ip), ua);

    const session = issueSession(user, ip, ua);
    const hashParams = new URLSearchParams({
      oauth_access: session.accessToken,
      oauth_refresh: session.refreshToken,
    });
    res.redirect(`${stored.returnTo}/#${hashParams.toString()}`);
  } catch (err) {
    console.error('[POST /api/auth/apple/callback]', err);
    res.status(500).send('Apple girişi sırasında hata oluştu.');
  }
});
