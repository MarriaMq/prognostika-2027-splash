// Логіка воркера без прив'язки до файлу текстів, щоб її можна було перевірити тестами в Node.
import { buildForecast, PRICES } from '../../server/forecast.js';
import { validateInput } from '../../server/engine.js';
import { EVENTS, ID, cleanProps, SHEET_EVENTS, eventRow } from '../../server/events.js';

// Піддомен визначає тариф. Усе інше (зокрема workers.dev чи невідомий хост) — демо.
export const HOST_PLAN = { misiats: 'monthly', rik: 'annual', povnyi: 'full', vip: 'vip' };
const ZONE = 'alinagricaenko.com.ua';
const YEARS = [2027];
const PERIOD_MODE = 'birthday_after_15';

export function planForHost(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  if (!h.endsWith('.' + ZONE)) return 'demo';
  return HOST_PLAN[h.slice(0, -(ZONE.length + 1))] || 'demo';
}

export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'content-security-policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://telegram.org https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    "connect-src 'self' https://cloudflareinsights.com",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org",
  ].join('; '),
};

const json = (code, obj) => new Response(JSON.stringify(obj), {
  status: code,
  headers: { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

/** Перевірка Telegram initData (HMAC-SHA-256) через Web Crypto. Повертає { id, start_param } або null. */
export async function verifyInitData(initData, botToken, now = Date.now()) {
  if (!botToken || typeof initData !== 'string' || !initData || initData.length > 4096) return null;
  let params;
  try { params = new URLSearchParams(initData); } catch { return null; }
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete('hash');
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const enc = new TextEncoder();
  const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC',
    await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data));
  const secret = await hmac(enc.encode('WebAppData'), enc.encode(botToken));
  const calc = await hmac(secret, enc.encode(check));
  const want = Uint8Array.from(hash.match(/../g), (x) => parseInt(x, 16));
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= calc[i] ^ want[i];
  if (diff) return null;
  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || now / 1000 - authDate > 86400) return null;
  let user;
  try { user = JSON.parse(params.get('user') || 'null'); } catch { return null; }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) return null;
  const sp = params.get('start_param');
  return { id: user.id, start_param: sp && ID.test(sp) ? sp : '' };
}

/** Telegram ID з initData без перевірки підпису. Тільки для статистики, коли BOT_TOKEN ще не задано. */
export function unverifiedTgId(initData) {
  if (typeof initData !== 'string' || !initData || initData.length > 4096) return null;
  try {
    const user = JSON.parse(new URLSearchParams(initData).get('user') || 'null');
    return user && Number.isSafeInteger(user.id) && user.id > 0 ? user.id : null;
  } catch { return null; }
}

async function readJson(request, limit) {
  const len = Number(request.headers.get('content-length'));
  if (len > limit) return null;
  const text = await request.text();
  if (text.length > limit) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function createApp(content) {
  async function forecast(request, env, plan) {
    const body = await readJson(request, 8192);
    if (!body || typeof body !== 'object') return json(400, { error: 'Некоректний запит' });
    // Якщо задано BOT_TOKEN, тексти бачать лише ті, хто відкрив мініапку з бота.
    if (env.BOT_TOKEN && !(await verifyInitData(body.initData, env.BOT_TOKEN))) {
      return json(403, { error: 'Відкрийте прогноз через бота в Telegram' });
    }
    const num = (v) => (typeof v === 'number' ? v : NaN);
    const birth = { d: num(body.birth?.d), m: num(body.birth?.m), y: num(body.birth?.y) };
    const year = body.year === undefined ? YEARS[0] : num(body.year);
    if (!YEARS.includes(year)) return json(422, { error: 'Цей рік прогнозу недоступний' });
    const err = validateInput(birth, year);
    if (err) return json(422, { error: err });
    const status = ['single', 'couple', 'unknown'].includes(body.status) ? body.status : 'unknown';
    const hasChildren = body.children === true ? true : body.children === false ? false : null;
    const out = buildForecast(content, { birth, year, plan, status, hasChildren, periodMode: PERIOD_MODE });
    if (out.errors.length) console.error('Помилки комплектності:', out.errors.length);
    return json(200, { ...out, prices: PRICES });
  }

  // Події застосунку записуються в базу D1 (env.DB) і, якщо задані SHEETS_URL і SHEETS_SECRET, в аркуш «Події».
  async function events(request, env, plan, ctx) {
    const body = await readJson(request, 16384);
    if (!body || !Array.isArray(body.events) || body.events.length > 25) return json(400, { error: 'Некоректний запит' });
    const sheets = !!(env.SHEETS_URL && env.SHEETS_SECRET);
    if (!env.DB && !sheets) return json(200, { ok: true, accepted: 0 });
    const tg = body.initData && env.BOT_TOKEN ? await verifyInitData(body.initData, env.BOT_TOKEN) : null;
    // Без BOT_TOKEN Telegram ID беремо з initData без перевірки: лише для статистики, не для доступу.
    const tgId = tg?.id || (env.BOT_TOKEN ? null : unverifiedTgId(body.initData));
    const vid = typeof body.vid === 'string' && ID.test(body.vid) ? body.vid : null;
    const sid = typeof body.sid === 'string' && ID.test(body.sid) ? body.sid : null;
    const now = Date.now();
    const rows = [];
    for (const e of body.events) {
      const spec = e && typeof e.n === 'string' && Object.hasOwn(EVENTS, e.n) ? EVENTS[e.n] : null;
      if (!spec || spec.src !== 'app') continue;
      const props = cleanProps(spec.props, e.p);
      if (e.n === 'app_open' && tg?.start_param) props.start_param = tg.start_param;
      const ts = Number.isFinite(e.t) && Math.abs(e.t - now) < 86400000 ? e.t : now;
      rows.push({ id: crypto.randomUUID(), ts, name: e.n, props });
    }
    if (rows.length && env.DB) {
      const st = env.DB.prepare('INSERT OR IGNORE INTO events (id, ts, name, plan, tg_id, tg_verified, vid, sid, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      ctx.waitUntil(env.DB.batch(rows.map((r) => st.bind(r.id, r.ts, r.name, plan, tgId, tg ? 1 : 0, vid, sid, JSON.stringify(r.props))))
        .catch((err) => console.error('D1:', err?.message || 'error')));
    }
    if (rows.length && sheets) {
      const sheetRows = rows.map((r) => {
        const props = { ...r.props };
        if (!props.plan && plan !== 'demo') props.plan = plan;
        return eventRow({ id: r.id, ts: r.ts, name: r.name, src: 'app', tg_id: tg?.id || null, visitor_id: vid, order_id: null, props: JSON.stringify(props) });
      });
      ctx.waitUntil(fetch(env.SHEETS_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: env.SHEETS_SECRET, events: { ...SHEET_EVENTS, rows: sheetRows } }),
        redirect: 'follow',
      }).catch(() => {}));
    }
    return json(200, { ok: true, accepted: rows.length });
  }

  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const plan = planForHost(url.hostname);
      try {
        if (url.pathname === '/api/forecast') {
          if (request.method !== 'POST') return json(405, { error: 'Метод не підтримується' });
          return await forecast(request, env, plan);
        }
        if (url.pathname === '/api/event') {
          if (request.method !== 'POST') return json(405, { error: 'Метод не підтримується' });
          return await events(request, env, plan, ctx);
        }
        if (url.pathname.startsWith('/api/')) return json(404, { error: 'Не знайдено' });
        if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, { error: 'Метод не підтримується' });
        const res = await env.ASSETS.fetch(request);
        const out = new Response(res.body, res);
        for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
        if ((out.headers.get('content-type') || '').startsWith('text/html')) out.headers.set('cache-control', 'no-cache');
        return out;
      } catch (e) {
        console.error('Помилка запиту:', e?.name || 'unknown');
        return json(500, { error: 'Помилка сервера' });
      }
    },
  };
}
