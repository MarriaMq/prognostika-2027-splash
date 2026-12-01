import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { createApp, planForHost, verifyInitData } from '../src/app.js';

const content = JSON.parse(readFileSync(new URL('../../private/content.json', import.meta.url), 'utf8'));
const app = createApp(content);
const ctx = { waitUntil() {} };
const env = { ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) } };
const post = (host, path, body, e = env) => app.fetch(new Request(`https://${host}${path}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}), e, ctx);
const birth = { d: 15, m: 6, y: 1995 };

test('тариф за піддоменом', () => {
  assert.equal(planForHost('misiats.alinagricaenko.com.ua'), 'monthly');
  assert.equal(planForHost('rik.alinagricaenko.com.ua'), 'annual');
  assert.equal(planForHost('povnyi.alinagricaenko.com.ua'), 'full');
  assert.equal(planForHost('VIP.alinagricaenko.com.ua'), 'vip');
  assert.equal(planForHost('vip.alinagricaenko.com.ua.evil.com'), 'demo');
  assert.equal(planForHost('alinagricaenko.com.ua'), 'demo');
  assert.equal(planForHost('x.workers.dev'), 'demo');
});

for (const [host, plan, annual, monthly, call] of [
  ['misiats', 'monthly', false, true, false],
  ['rik', 'annual', true, false, false],
  ['povnyi', 'full', true, true, false],
  ['vip', 'vip', true, true, true],
]) {
  test(`${host}: відкрито лише своє`, async () => {
    const r = await post(`${host}.alinagricaenko.com.ua`, '/api/forecast', { birth, year: 2027 });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.plan, plan);
    assert.equal(d.annual.cards.every((c) => !c.locked), annual);
    assert.equal(d.monthly.months.every((m) => !m.locked), monthly);
    assert.equal(!!d.call, call);
  });
}

test('?plan= у адресі не відкриває тексти', async () => {
  const r = await post('misiats.alinagricaenko.com.ua', '/api/forecast?plan=vip', { birth });
  assert.equal((await r.json()).plan, 'monthly');
});

test('погана дата — 422', async () => {
  const r = await post('rik.alinagricaenko.com.ua', '/api/forecast', { birth: { d: 31, m: 2, y: 1990 } });
  assert.equal(r.status, 422);
});

function signed(token, fields) {
  const p = new URLSearchParams(fields);
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  p.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return p.toString();
}

test('з BOT_TOKEN: без підпису Telegram — 403, з підписом — 200', async () => {
  const e = { ...env, BOT_TOKEN: '123:test' };
  assert.equal((await post('vip.alinagricaenko.com.ua', '/api/forecast', { birth }, e)).status, 403);
  const initData = signed('123:test', { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 42 }) });
  assert.equal((await post('vip.alinagricaenko.com.ua', '/api/forecast', { birth, initData }, e)).status, 200);
  assert.equal(await verifyInitData(initData.replace(/hash=./, 'hash=0'), '123:test'), null);
});

test('сторінка віддається з заголовками безпеки', async () => {
  const r = await app.fetch(new Request('https://rik.alinagricaenko.com.ua/'), env, ctx);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors/);
});

test('події йдуть у таблицю з тарифом піддомену', async () => {
  let sent = null;
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response('{"ok":true}'); };
  const waits = [];
  try {
    const e = { ...env, SHEETS_URL: 'https://script.example/x', SHEETS_SECRET: 's' };
    const r = await app.fetch(new Request('https://rik.alinagricaenko.com.ua/api/event', {
      method: 'POST', body: JSON.stringify({ vid: 'abc', events: [{ n: 'home_view', t: Date.now() }, { n: 'payment_success', p: {} }] }),
    }), e, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    assert.equal((await r.json()).accepted, 1);
    assert.equal(sent.events.rows.length, 1);
    assert.equal(sent.events.rows[0][8], 'Річний');
  } finally { globalThis.fetch = real; }
});

test('події зберігаються в базу D1 з тарифом, пристроєм і Telegram ID', async () => {
  const saved = [];
  const DB = {
    prepare: (sql) => ({ bind: (...a) => ({ sql, a }) }),
    batch: async (list) => { saved.push(...list); return []; },
  };
  const waits = [];
  const user = encodeURIComponent(JSON.stringify({ id: 4242, first_name: 'Тест' }));
  const r = await app.fetch(new Request('https://misiats.alinagricaenko.com.ua/api/event', {
    method: 'POST',
    body: JSON.stringify({ vid: 'dev1', sid: 'ses1', initData: `user=${user}&auth_date=1&hash=x`,
      events: [{ n: 'month_open', p: { month: 3, year: 2027, locked: false, via: 'grid' }, t: Date.now() }, { n: 'payment_success', p: {} }] }),
  }), { ...env, DB }, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.equal((await r.json()).accepted, 1);
  assert.equal(saved.length, 1);
  const [, , name, plan, tgId, verified, vid, sid, props] = saved[0].a;
  assert.deepEqual([name, plan, tgId, verified, vid, sid], ['month_open', 'monthly', 4242, 0, 'dev1', 'ses1']);
  assert.equal(JSON.parse(props).month, 3);
});

test('з BOT_TOKEN непідписаний Telegram ID не записується', async () => {
  const saved = [];
  const DB = { prepare: () => ({ bind: (...a) => ({ a }) }), batch: async (l) => { saved.push(...l); } };
  const waits = [];
  const user = encodeURIComponent(JSON.stringify({ id: 4242 }));
  await app.fetch(new Request('https://vip.alinagricaenko.com.ua/api/event', {
    method: 'POST', body: JSON.stringify({ vid: 'dev1', initData: `user=${user}&auth_date=1&hash=x`, events: [{ n: 'home_view' }] }),
  }), { ...env, DB, BOT_TOKEN: '123:abc' }, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.equal(saved[0].a[4], null);
});
