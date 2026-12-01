// Звіт по аналітиці мініапки з бази Cloudflare D1.
// Запуск: cd worker && npm run stats            (за весь час)
//         cd worker && npm run stats -- 7       (за останні 7 днів)
import { execFileSync } from 'node:child_process';
import { CARD_NAMES } from '../server/events.js';

const days = Number(process.argv[2]) || 0;
const since = days ? Date.now() - days * 86400000 : 0;
const W = `ts >= ${since}`;
const WHO = 'COALESCE(CAST(tg_id AS TEXT), vid)'; // людина: Telegram ID, а якщо його немає, пристрій

function q(sql) {
  const out = execFileSync('npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'prognostika-events', '--remote', '--json', '--command', sql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return JSON.parse(out)[0].results;
}
const PLAN = { monthly: 'Помісячний', annual: 'Річний', full: 'Повний', vip: 'VIP', demo: 'Демо' };
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const STEPS = [
  ['app_open', 'Відкрив застосунок'], ['birth_entered', 'Ввів дату'], ['home_view', 'Головний екран'],
  ['year_open', 'Відкрив рік'], ['card_open', 'Відкрив сферу року'], ['months_open', 'Відкрив місяці'],
  ['month_open', 'Відкрив місяць'], ['upsell_preview', 'Переглянув, що докупити'], ['upsell_click', 'Натиснув «Написати Аліні»'],
  ['disclaimer_open', 'Відкрив пояснення (*)'], ['error_shown', 'Побачив помилку'],
];
const t = (ms) => new Date(ms).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv', dateStyle: 'short', timeStyle: 'short' });

const [tot] = q(`SELECT COUNT(*) AS events, COUNT(DISTINCT ${WHO}) AS people, COUNT(DISTINCT sid) AS visits,
  COUNT(DISTINCT tg_id) AS tg FROM events WHERE ${W}`);
console.log(`\nАНАЛІТИКА МІНІАПКИ ${days ? `за ${days} дн.` : 'за весь час'}`);
console.log(`Людей: ${tot.people} (з Telegram ID: ${tot.tg}), заходів: ${tot.visits}, подій: ${tot.events}`);

console.log('\nЗа тарифами (піддомен):');
for (const r of q(`SELECT plan, COUNT(DISTINCT ${WHO}) AS people, COUNT(DISTINCT sid) AS visits FROM events WHERE ${W} GROUP BY plan ORDER BY people DESC`)) {
  console.log(`  ${(PLAN[r.plan] || r.plan).padEnd(11)} людей ${r.people}, заходів ${r.visits}`);
}

console.log('\nВоронка (скільки людей дійшли):');
const funnel = Object.fromEntries(q(`SELECT name, COUNT(DISTINCT ${WHO}) AS people, COUNT(*) AS n FROM events WHERE ${W} GROUP BY name`).map((r) => [r.name, r]));
for (const [k, label] of STEPS) {
  const r = funnel[k];
  if (r) console.log(`  ${label.padEnd(28)} людей ${String(r.people).padStart(4)}, разів ${r.n}`);
}

const months = q(`SELECT json_extract(props,'$.month') AS m, COUNT(*) AS n, COUNT(DISTINCT ${WHO}) AS people FROM events WHERE ${W} AND name='month_open' GROUP BY m ORDER BY m`);
if (months.length) {
  console.log('\nМісяці (відкриття / людей):');
  console.log('  ' + months.map((r) => `${MONTHS[r.m - 1] || r.m} ${r.n}/${r.people}`).join(', '));
}
const cards = q(`SELECT json_extract(props,'$.card') AS c, COUNT(*) AS n FROM events WHERE ${W} AND name='card_open' GROUP BY c ORDER BY n DESC`);
if (cards.length) console.log('\nСфери року: ' + cards.map((r) => `${CARD_NAMES[r.c] || r.c} ${r.n}`).join(', '));

const [dur] = q(`SELECT ROUND(AVG(json_extract(props,'$.duration_s'))) AS avg_s FROM events WHERE ${W} AND name='session_end'`);
if (dur?.avg_s != null) console.log(`\nСередній час у застосунку за один захід: ${Math.round(dur.avg_s / 60 * 10) / 10} хв`);

console.log('\nЛюди (останні 30):');
for (const r of q(`SELECT ${WHO} AS who, MAX(tg_id) AS tg, GROUP_CONCAT(DISTINCT plan) AS plans, COUNT(DISTINCT sid) AS visits,
    SUM(name='month_open') AS months, SUM(name='card_open') AS cards, SUM(name='upsell_click') AS ups, MIN(ts) AS first, MAX(ts) AS last
    FROM events WHERE ${W} GROUP BY who ORDER BY last DESC LIMIT 30`)) {
  const id = r.tg ? `tg ${r.tg}` : `пристрій ${String(r.who).slice(0, 6)}`;
  const plans = String(r.plans || '').split(',').map((p) => PLAN[p] || p).join('+');
  console.log(`  ${id.padEnd(16)} ${plans.padEnd(12)} заходів ${r.visits}, місяців ${r.months}, сфер ${r.cards}, «докупити» ${r.ups}, ${t(r.first)} → ${t(r.last)}`);
}
console.log('');
