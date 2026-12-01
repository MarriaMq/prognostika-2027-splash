-- Події мініапки (база Cloudflare D1 «prognostika-events»).
-- Застосувати: npx --yes wrangler@4 d1 execute prognostika-events --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,          -- час події, мс від 1970
  name TEXT NOT NULL,           -- код події (server/events.js)
  plan TEXT,                    -- тариф за піддоменом: monthly / annual / full / vip / demo
  tg_id INTEGER,                -- Telegram ID, якщо мініапку відкрито з бота
  tg_verified INTEGER NOT NULL DEFAULT 0, -- 1 = підпис Telegram перевірено (заданий BOT_TOKEN)
  vid TEXT,                     -- випадковий ID пристрою (localStorage)
  sid TEXT,                     -- ID одного заходу в застосунок
  props TEXT                    -- подробиці події, JSON
);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS events_name ON events(name);
CREATE INDEX IF NOT EXISTS events_tg ON events(tg_id);
CREATE INDEX IF NOT EXISTS events_vid ON events(vid);
