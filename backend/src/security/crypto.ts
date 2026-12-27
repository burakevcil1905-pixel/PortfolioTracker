import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { config } from '../config.js';

/**
 * Cryptographic Security Utilities:
 * - Password hashing with scrypt (per-user 16-byte random salt, constant-time verify)
 * - HS256 JWT Access Tokens (15m TTL) using 256-bit secret
 * - SHA-256 hashed rotating Refresh Tokens (7d TTL)
 * - AES-256-GCM encryption at rest for sensitive user secrets (e.g. per-user Gemini API key)
 * - Apple / Google JWKS RS256 signature verification
 */

let cachedJwtSecret: string | null = null;
let cachedEncKey: Buffer | null = null;

function getMasterSecret(): string {
  if (cachedJwtSecret) return cachedJwtSecret;

  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) {
    cachedJwtSecret = process.env.JWT_SECRET;
    return cachedJwtSecret;
  }

  // Persist a cryptographically strong 256-bit secret alongside DB if env not provided
  const secretFile = path.join(path.dirname(config.dbPath), '.jwt_secret');
  const dir = path.dirname(secretFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(secretFile)) {
    const stored = fs.readFileSync(secretFile, 'utf-8').trim();
    if (stored.length >= 32) {
      cachedJwtSecret = stored;
      return cachedJwtSecret;
    }
  }

  const generated = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  cachedJwtSecret = generated;
  return cachedJwtSecret;
}

function getEncryptionKey(): Buffer {
  if (cachedEncKey) return cachedEncKey;
  const source = process.env.ENCRYPTION_KEY || getMasterSecret();
  cachedEncKey = crypto.createHash('sha256').update(`varlikpulse-enc-v1:${source}`).digest();
  return cachedEncKey;
}

// --- Password Hashing (scrypt + constant-time verify) ---
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, derived) => {
      if (err) return reject(err);
      resolve(`scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, nStr, rStr, pStr, salt, expectedHex] = parts;
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    crypto.scrypt(
      password,
      salt,
      expectedBuf.length,
      { N: Number(nStr), r: Number(rStr), p: Number(pStr) },
      (err, derived) => {
        if (err || derived.length !== expectedBuf.length) {
          resolve(false);
          return;
        }
        resolve(crypto.timingSafeEqual(derived, expectedBuf));
      }
    );
  });
}

// Dummy scrypt computation to prevent timing-based user enumeration on unknown emails
const DUMMY_HASH_SALT = '0123456789abcdef0123456789abcdef';
export function runDummyPasswordWork(): Promise<void> {
  return new Promise((resolve) => {
    crypto.scrypt('dummy-timing-guard', DUMMY_HASH_SALT, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, () =>
      resolve()
    );
  });
}

// --- JWT Access Token (HS256, 15 min TTL) ---
export interface AccessTokenPayload {
  sub: string;     // userId
  email: string;
  name: string;
  iat: number;
  exp: number;
  iss: string;
  jti: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function signAccessToken(user: { id: string; email: string; name: string }, ttlSeconds = 900): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      iat: now,
      exp: now + ttlSeconds,
      iss: 'varlikpulse',
      jti: crypto.randomUUID(),
    } satisfies AccessTokenPayload)
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getMasterSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;

    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as { alg?: string };
    if (header.alg !== 'HS256') return null;

    const expectedSig = crypto
      .createHmac('sha256', getMasterSecret())
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const providedSig = base64UrlDecode(sigB64);

    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as AccessTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.exp || payload.exp <= now || payload.iss !== 'varlikpulse') {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// --- Opaque Refresh Token (hashed with SHA-256 in DB) ---
export function generateOpaqueToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(36).toString('base64url');
  const hash = hashToken(raw);
  return { raw, hash };
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

// --- AES-256-GCM Encryption at Rest for Sensitive Fields ---
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm$${iv.toString('base64url')}$${tag.toString('base64url')}$${encrypted.toString('base64url')}`;
}

export function decryptSecret(ciphertext: string): string {
  if (!ciphertext) return '';
  if (!ciphertext.startsWith('gcm$')) return ciphertext;
  try {
    const [, ivB64, tagB64, dataB64] = ciphertext.split('$');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

// --- Cryptographic OIDC JWT Verification (Apple & Google JWKS RS256) ---
interface JwkKey {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const jwksCache = new Map<string, { keys: JwkKey[]; expiresAt: number }>();

async function fetchJwks(jwksUrl: string): Promise<JwkKey[]> {
  const cached = jwksCache.get(jwksUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.keys;

  const res = await fetch(jwksUrl, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`JWKS fetch failed (${res.status})`);
  const data = (await res.json()) as { keys?: JwkKey[] };
  const keys = data.keys || [];
  jwksCache.set(jwksUrl, { keys, expiresAt: Date.now() + 3600_000 });
  return keys;
}

export async function verifyOidcIdToken(
  idToken: string,
  options: { jwksUrl: string; validIssuers: string[]; expectedAudience: string }
): Promise<{ sub: string; email: string; name?: string; emailVerified: boolean } | null> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;

    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const keys = await fetchJwks(options.jwksUrl);
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;

    const publicKey = crypto.createPublicKey({
      key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
      format: 'jwk',
    });

    const verified = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      publicKey,
      base64UrlDecode(sigB64)
    );
    if (!verified) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf-8')) as {
      sub?: string;
      email?: string;
      name?: string;
      email_verified?: boolean | string;
      iss?: string;
      aud?: string | string[];
      exp?: number;
    };

    const now = Math.floor(Date.now() / 1000);
    if (!payload.sub || !payload.email || !payload.exp || payload.exp <= now) return null;
    if (!payload.iss || !options.validIssuers.includes(payload.iss)) return null;

    const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audList.includes(options.expectedAudience)) return null;

    const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
    if (!emailVerified) return null;

    return {
      sub: payload.sub,
      email: payload.email.toLowerCase().trim(),
      name: payload.name,
      emailVerified,
    };
  } catch {
    return null;
  }
}

export function maskIp(ip: string): string {
  const clean = ip.replace(/^::ffff:/, '');
  const parts = clean.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.*.*`;
  }
  return clean.length > 8 ? `${clean.slice(0, 6)}***` : 'gizli';
}
