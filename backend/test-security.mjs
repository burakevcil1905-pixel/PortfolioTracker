/**
 * Automated Cyber-Security & Multi-Tenant Penetration Test Suite for VarlıkPulse
 * Tests:
 * 1. Security Headers & Server Fingerprint Removal
 * 2. Unauthenticated Access Blocking (REST 401 + WebSocket 4401)
 * 3. Input Validation & Prototype Pollution Rejection
 * 4. Multi-Tenant Isolation & IDOR Attack Prevention (User A vs User B)
 * 5. Refresh Token Rotation + Replay/Reuse Attack Family Revocation
 * 6. Brute-Force Account Lockout (429 after 5 failed attempts)
 * 7. Authenticated WebSocket Live Stream
 */
import WebSocket from 'ws';

const BASE = 'http://localhost:4000';
const WS_URL = 'ws://localhost:4000/ws/prices';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function run() {
  // 1. Security Headers
  const healthRes = await fetch(`${BASE}/api/health`);
  assert(healthRes.status === 200, 'Health 200');
  assert(!healthRes.headers.get('x-powered-by'), 'X-Powered-By must be stripped');
  assert(healthRes.headers.get('x-content-type-options') === 'nosniff', 'nosniff header');
  assert(healthRes.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options DENY');
  assert(Boolean(healthRes.headers.get('content-security-policy')), 'CSP header present');
  assert(Boolean(healthRes.headers.get('strict-transport-security')), 'HSTS header present');
  console.log('✓ 1. Security headers & anti-fingerprinting verified');

  // 2. Unauthenticated REST endpoints MUST return 401
  for (const ep of ['/api/assets', '/api/watchlist', '/api/analytics', '/api/news/briefing', '/api/tools/alerts', '/api/prices/telemetry']) {
    const r = await fetch(`${BASE}${ep}`);
    assert(r.status === 401, `Expected 401 on ${ep}, got ${r.status}`);
  }
  // Unauthenticated WebSocket MUST close with 4401
  const wsUnauthCode = await new Promise((resolve) => {
    const ws = new WebSocket(WS_URL);
    ws.on('close', (code) => resolve(code));
    ws.on('error', () => {});
  });
  assert(wsUnauthCode === 4401, `Expected WS 4401 unauthenticated, got ${wsUnauthCode}`);
  console.log('✓ 2. Unauthenticated REST (401) & WebSocket (4401) blocked');

  // 3. Prototype Pollution & Weak Password Blocked
  const protoRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email":"a@b.com","password":"x","__proto__":{"isAdmin":true}}',
  });
  assert(protoRes.status === 400, `Expected 400 on prototype pollution, got ${protoRes.status}`);

  const weakRes = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Weak User', email: 'weak@test.com', password: '123' }),
  });
  assert(weakRes.status === 400, `Expected 400 on weak password, got ${weakRes.status}`);
  console.log('✓ 3. Prototype pollution & weak passwords blocked');

  // 4. Multi-Tenant Isolation & IDOR Attack Test
  const ts = Date.now();
  const aliceReg = await (await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alice Secure', email: `alice.${ts}@example.com`, password: 'StrongPass123!', seedDemoPortfolio: false }),
  })).json();
  assert(Boolean(aliceReg.accessToken), 'Alice registered');

  const bobReg = await (await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Bob Attacker', email: `bob.${ts}@example.com`, password: 'StrongPass123!', seedDemoPortfolio: false }),
  })).json();
  assert(Boolean(bobReg.accessToken), 'Bob registered');

  // Alice creates a private asset
  const aliceAsset = await (await fetch(`${BASE}/api/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceReg.accessToken}` },
    body: JSON.stringify({
      name: 'Alice Gizli Villa',
      category: 'real_estate',
      quantity: 1,
      avgCost: 10000000,
      manualPrice: 15000000,
      currency: 'TRY',
    }),
  })).json();
  assert(Boolean(aliceAsset.id), 'Alice created private asset');

  // Bob queries assets -> MUST NOT see Alice's asset
  const bobAssets = await (await fetch(`${BASE}/api/assets`, {
    headers: { Authorization: `Bearer ${bobReg.accessToken}` },
  })).json();
  assert(bobAssets.items.length === 0, 'Bob must see 0 assets (strict tenant isolation)');

  // Bob attempts IDOR PUT and DELETE against Alice's asset ID -> MUST get 404
  const idorPut = await fetch(`${BASE}/api/assets/${aliceAsset.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobReg.accessToken}` },
    body: JSON.stringify({ manualPrice: 1 }),
  });
  assert(idorPut.status === 404, `IDOR PUT must return 404, got ${idorPut.status}`);

  const idorDel = await fetch(`${BASE}/api/assets/${aliceAsset.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${bobReg.accessToken}` },
  });
  assert(idorDel.status === 404, `IDOR DELETE must return 404, got ${idorDel.status}`);

  // Confirm Alice's asset is intact
  const aliceAssets = await (await fetch(`${BASE}/api/assets`, {
    headers: { Authorization: `Bearer ${aliceReg.accessToken}` },
  })).json();
  assert(aliceAssets.items.length === 1 && aliceAssets.items[0].manualPrice === 15000000, 'Alice asset intact');
  console.log('✓ 4. Multi-tenant isolation & IDOR protection verified');

  // 5. Refresh Token Rotation + Reuse Attack Family Revocation
  const refresh1 = await (await fetch(`${BASE}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: aliceReg.refreshToken }),
  })).json();
  assert(Boolean(refresh1.refreshToken && refresh1.refreshToken !== aliceReg.refreshToken), 'Refresh token rotated');

  // Replay old stolen refreshToken -> MUST trigger family revocation!
  const replayRes = await fetch(`${BASE}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: aliceReg.refreshToken }),
  });
  assert(replayRes.status === 401, 'Replayed token rejected');

  // Even the newly rotated token in the same compromised family MUST now be revoked!
  const familyCheck = await fetch(`${BASE}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: refresh1.refreshToken }),
  });
  assert(familyCheck.status === 401, 'Entire compromised token family revoked');
  console.log('✓ 5. Refresh token rotation & replay-attack family revocation verified');

  // 6. Brute-Force Account Lockout
  for (let i = 0; i < 5; i++) {
    const fail = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `bob.${ts}@example.com`, password: 'WrongPassword99!' }),
    });
    assert(fail.status === 401, `Attempt ${i + 1} should return generic 401`);
  }
  const lockedRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `bob.${ts}@example.com`, password: 'StrongPass123!' }),
  });
  assert(lockedRes.status === 429, `Account must be locked (429) after 5 fails, got ${lockedRes.status}`);
  console.log('✓ 6. Brute-force account lockout (429) verified');

  // 7. Authenticated WebSocket connection succeeds
  const wsSnapshot = await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(aliceReg.accessToken)}`);
    const t = setTimeout(() => reject(new Error('WS timeout')), 6000);
    ws.on('message', (d) => {
      clearTimeout(t);
      ws.close();
      resolve(JSON.parse(d.toString()));
    });
    ws.on('error', reject);
  });
  assert(wsSnapshot.type === 'snapshot', 'Authenticated WS snapshot received');
  console.log(`✓ 7. Authenticated WebSocket stream verified (${Object.keys(wsSnapshot.quotes || {}).length} symbols)`);

  console.log('\n🛡️  ALL CYBER-SECURITY & MULTI-TENANT TESTS PASSED!');
}

run().catch((err) => {
  console.error('SECURITY TEST FAILED:', err);
  process.exit(1);
});
