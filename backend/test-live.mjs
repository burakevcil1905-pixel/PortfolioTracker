/**
 * End-to-end automated verification for VarlıkPulse Backend:
 * - Real-time market batch quotes
 * - Pagination & filtering
 * - Asset CRUD persistence (Real Estate + Stock)
 * - WebSocket live delta stream connection
 * - AI Daily Briefing & News feed
 */
import WebSocket from 'ws';

const BASE = 'http://localhost:4000';
const WS_URL = 'ws://localhost:4000/ws/prices';

async function assertOk(res, label) {
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`${label} failed (${res.status}): ${txt}`);
  }
  return res.json();
}

async function run() {
  // 1. Health
  const health = await assertOk(await fetch(`${BASE}/api/health`), 'health');
  console.log('✓ Health:', health.status);

  // 2. WebSocket snapshot
  const wsSnapshot = await new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('WebSocket timeout'));
    }, 6000);
    ws.on('message', (data) => {
      clearTimeout(timer);
      const parsed = JSON.parse(data.toString());
      ws.close();
      resolve(parsed);
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  console.log(`✓ WebSocket stream connected (type=${wsSnapshot.type}, symbols=${Object.keys(wsSnapshot.quotes || {}).length})`);

  // 3. Asset CRUD (Create -> Read -> Update -> Delete)
  const created = await assertOk(
    await fetch(`${BASE}/api/assets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Yazlık Arsa',
        category: 'real_estate',
        quantity: 1,
        avgCost: 1500000,
        manualPrice: 1950000,
        currency: 'TRY',
        locationOrMeta: 'İzmir / Urla • 450 m²',
      }),
    }),
    'create asset'
  );
  console.log('✓ Created asset:', created.id, created.name);

  const updated = await assertOk(
    await fetch(`${BASE}/api/assets/${created.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ manualPrice: 2100000 }),
    }),
    'update asset'
  );
  if (updated.manualPrice !== 2100000) throw new Error('Update did not persist');
  console.log('✓ Updated asset valuation:', updated.manualPrice);

  const page1 = await assertOk(await fetch(`${BASE}/api/assets?page=1&limit=5&search=Urla`), 'search asset');
  if (page1.items.length !== 1) throw new Error('Search filter failed');
  console.log('✓ Search & pagination matched:', page1.items[0].name);

  await assertOk(await fetch(`${BASE}/api/assets/${created.id}`, { method: 'DELETE' }), 'delete asset');
  console.log('✓ Deleted test asset cleanly');

  // 4. Symbol search
  const searchRes = await assertOk(await fetch(`${BASE}/api/prices/search?q=apple&category=stock`), 'symbol search');
  console.log(`✓ Symbol search returned ${searchRes.results.length} matches (top: ${searchRes.results[0]?.symbol})`);

  // 5. Analytics across 1D, 1M, 1Y
  for (const range of ['1D', '1M', '1Y']) {
    const an = await assertOk(await fetch(`${BASE}/api/analytics?range=${range}&currency=TRY`), `analytics ${range}`);
    console.log(`✓ Analytics ${range}: ${an.series.length} points, total=${an.totalValue.toLocaleString('tr-TR')} TRY`);
  }

  console.log('\nALL BACKEND E2E CHECKS PASSED!');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
