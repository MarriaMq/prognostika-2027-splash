// Каталог подій і рядок для аркуша «Події». Без залежностей від Node: використовується і сервером, і Cloudflare Worker.

export const PLAN_IDS = ['annual', 'monthly', 'full', 'vip'];
export const PLAN_NAMES = { annual: 'Річний', monthly: 'Місячний', full: 'Повний', vip: 'VIP', demo: 'Демо' };
export const PLAN_RANK = { monthly: 1, annual: 2, full: 3, vip: 4 };
export const CARD_NAMES = {
  general: 'Що принесе 2027', archetype: 'Як діяти', finance: 'Гроші та робота',
  personal: 'Кохання та стосунки', health: 'Самопочуття', recommendations: 'Рекомендації',
};
export const MONTH_NAMES = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];

const str = (max) => ({ t: 'str', max });
const int = (min, max) => ({ t: 'int', min, max });
const bool = { t: 'bool' };
const oneOf = (...v) => ({ t: 'enum', v });
export const ID = /^[A-Za-z0-9_-]{1,64}$/;

const UTM = {
  utm_source: str(64), utm_medium: str(64), utm_campaign: str(64), utm_content: str(64), utm_term: str(64),
  referrer: str(100), path: str(100),
};
const PAY = { plan: oneOf(...PLAN_IDS), amount: int(0, 1_000_000), currency: str(3), provider: str(20) };

/**
 * Каталог подій. src: landing — браузер лендингу (анонімно), app — міні-застосунок, server — бот і оплати (лише з ключем).
 * Усе, чого немає в каталозі, відкидається; зайві й криві поля теж.
 */
export const EVENTS = {
  // ── Лендинг ──
  landing_view: { src: 'landing', title: 'Відкрив лендинг', props: UTM },
  landing_click: { src: 'landing', title: 'Клік на лендингу', props: { target: str(40) } },
  tariff_click: { src: 'landing', title: 'Обрав тариф', props: { plan: oneOf(...PLAN_IDS) } },
  checkout_start: { src: 'landing', title: 'Натиснув «Оплатити»', props: { plan: oneOf(...PLAN_IDS) } },
  bot_link_click: { src: 'landing', title: 'Перейшов у бота з лендингу', props: { target: str(40) } },

  // ── Оплати (з вебхука платіжної системи на сервері сайту) ──
  payment_created: { src: 'server', title: 'Створено замовлення', props: PAY },
  payment_success: { src: 'server', title: 'Оплата успішна', props: PAY },
  payment_failed: { src: 'server', title: 'Оплата не вдалася', props: { ...PAY, reason: str(80) } },
  payment_refunded: { src: 'server', title: 'Повернення коштів', props: PAY },

  // ── Бот ──
  bot_start: { src: 'server', title: 'Запустив бота', props: { start_param: str(64) } },
  bot_message: { src: 'server', title: 'Написав боту', props: { kind: str(30) } },
  bot_button: { src: 'server', title: 'Натиснув кнопку в боті', props: { button: str(40) } },
  bot_sent: { src: 'server', title: 'Бот надіслав повідомлення', props: { kind: str(40) } },
  bot_blocked: { src: 'server', title: 'Заблокував бота', props: {} },
  bot_unblocked: { src: 'server', title: 'Розблокував бота', props: {} },
  access_granted: { src: 'server', title: 'Відкрито доступ', props: { plan: oneOf(...PLAN_IDS) } },

  // ── Міні-застосунок ──
  app_open: { src: 'app', title: 'Відкрив застосунок', props: { platform: str(20), tg_version: str(10), start_param: str(64), returning: bool } },
  splash_skip: { src: 'app', title: 'Пропустив заставку', props: {} },
  hello_continue: { src: 'app', title: 'Натиснув кнопку на привітанні', props: { has_birth: bool } },
  birth_open: { src: 'app', title: 'Відкрив введення дати', props: {} },
  birth_entered: { src: 'app', title: 'Ввів дату народження', props: { birth_year: int(1900, 2030) } },
  home_view: { src: 'app', title: 'Головний екран', props: {} },
  year_open: { src: 'app', title: 'Відкрив рік', props: { year: int(2020, 2100), locked: bool } },
  card_open: { src: 'app', title: 'Відкрив картку року', props: { card: oneOf(...Object.keys(CARD_NAMES)), year: int(2020, 2100), locked: bool } },
  months_open: { src: 'app', title: 'Відкрив місяці', props: { year: int(2020, 2100), locked: bool } },
  month_open: { src: 'app', title: 'Відкрив місяць', props: { month: int(1, 12), year: int(2020, 2100), locked: bool, via: oneOf('grid', 'next') } },
  prefs_set: { src: 'app', title: 'Вказав статус / дітей', props: { status: oneOf('single', 'couple', 'unknown'), children: oneOf('yes', 'no', 'unknown') } },
  disclaimer_open: { src: 'app', title: 'Відкрив пояснення (*)', props: {} },
  error_shown: { src: 'app', title: 'Побачив помилку', props: { kind: oneOf('network', 'input', 'other') } },
  retry_click: { src: 'app', title: 'Натиснув «Спробувати ще раз»', props: {} },
  upsell_click: { src: 'app', title: 'Натиснув «докупити»', props: { plan: oneOf(...PLAN_IDS, 'demo'), target: oneOf('home', 'lock', 'preview') } },
  upsell_preview: { src: 'app', title: 'Переглянув, що можна докупити', props: { plan: oneOf(...PLAN_IDS, 'demo') } },
  session_end: { src: 'app', title: 'Згорнув / закрив застосунок', props: { duration_s: int(0, 86400), screens: int(0, 10000) } },
};

/** Лишає тільки дозволені поля потрібного типу. Рядки обрізає й чистить від керівних символів. */
export function cleanProps(spec, raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, rule] of Object.entries(spec)) {
    if (!Object.hasOwn(raw, k)) continue;
    const v = raw[k];
    if (rule.t === 'str' && typeof v === 'string') {
      const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, rule.max);
      if (s) out[k] = s;
    } else if (rule.t === 'int' && Number.isInteger(v) && v >= rule.min && v <= rule.max) out[k] = v;
    else if (rule.t === 'bool' && typeof v === 'boolean') out[k] = v;
    else if (rule.t === 'enum' && rule.v.includes(v)) out[k] = v;
  }
  return out;
}

// ── Рядки для Google Таблиці ──
// Дати передаються як мілісекунди; Apps Script перетворює їх на дати в часовому поясі таблиці.
export const planName = (id) => (id ? PLAN_NAMES[id] || id : '');

export const SHEET_EVENTS = {
  name: 'Події',
  header: ['ID події', 'Час', 'Подія', 'Код події', 'Звідки', 'Telegram ID', 'Відвідувач', 'Замовлення', 'Тариф', 'Рік', 'Місяць', 'Картка', 'Закрито', 'Деталі'],
  dateCols: [1],
};
export function eventRow(e) {
  const p = JSON.parse(e.props);
  const { plan: pl, year, month, card, locked, ...rest } = p;
  const SRC = { landing: 'Лендинг', app: 'Застосунок', server: e.name.startsWith('payment') ? 'Оплата' : 'Бот' };
  return [
    e.id, e.ts, EVENTS[e.name]?.title || e.name, e.name, SRC[e.src] || e.src, e.tg_id || '', e.visitor_id || '', e.order_id || '',
    planName(pl), year || '', month ? MONTH_NAMES[month - 1] : '', card ? CARD_NAMES[card] || card : '',
    locked === true ? 'так' : locked === false ? 'ні' : '', Object.keys(rest).length ? JSON.stringify(rest) : '',
  ];
}

