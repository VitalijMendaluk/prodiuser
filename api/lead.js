// Vercel Serverless Function: приймає заявку з квізу і надсилає в Telegram.
// Цей файл виконується на сервері Vercel — у браузері його не видно.
// Краще задати TG_BOT_TOKEN і TG_CHAT_ID у Vercel → Settings → Environment Variables;
// якщо їх немає, використовуються значення нижче.
// ВАЖЛИВО: репозиторій на GitHub має бути ПРИВАТНИМ, інакше токен побачать усі.
const DEFAULT_TOKEN = '8090010233:AAGucMxosOir1f7ttPIUODULMbO2DYoqTHU'; // той самий бот, що в попередніх квізах (змінна TG_BOT_TOKEN у Vercel має пріоритет). Репозиторій — тільки ПРИВАТНИЙ
const DEFAULT_CHAT_ID = '-4934715371';
const TOKEN = process.env.TG_BOT_TOKEN || DEFAULT_TOKEN;
const CHAT_ID = process.env.TG_CHAT_ID || DEFAULT_CHAT_ID;

// Conversions API (серверні події Meta). Токен: Events Manager → піксель → Налаштування →
// Conversions API → «Згенерувати маркер доступу». Краще задати в Vercel як META_CAPI_TOKEN.
const PIXEL_ID = process.env.META_PIXEL_ID || ''; // ID нового пікселя — змінна META_PIXEL_ID у Vercel
const DEFAULT_CAPI_TOKEN = '';                       // ← або встав маркер сюди
const CAPI_TOKEN = process.env.META_CAPI_TOKEN || DEFAULT_CAPI_TOKEN;
const CAPI_TEST_CODE = process.env.META_TEST_CODE || ''; // напр. TEST12345 — тільки для перевірки

const crypto = require('crypto');
const sha = (v) => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');

async function sendCapi(b, req, phone) {
  // тільки за згодою людини на відстеження і з коректним eventId (потрібен для дедуплікації з браузером)
  if (!CAPI_TOKEN || !PIXEL_ID) return;
  if (b.consent !== true) return;
  if (!/^q[a-z0-9]{6,40}$/.test(String(b.eventId || ''))) return;
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || undefined;
  const user = {
    ph: phone ? [sha(phone.replace(/\D/g, ''))] : undefined,
    fn: b.name ? [sha(String(b.name).split(' ')[0])] : undefined,
    client_ip_address: ip,
    client_user_agent: req.headers['user-agent'],
    fbp: b.fbp || undefined,
    fbc: b.fbc || undefined
  };
  const now = Math.floor(Date.now() / 1000);
  const base = { event_time: now, action_source: 'website', event_source_url: b.page, user_data: user };
  const custom = { content_name: 'kurs_pid_kliuch', niche: b.niche, stage: b.stage, pay: b.pay };
  const body = { data: b.type === 'click'
    ? [ { ...base, event_name: 'Contact', event_id: `${b.eventId}_Contact`, custom_data: { ...custom, method: b.messenger } } ]
    : [
    { ...base, event_name: 'Lead', event_id: `${b.eventId}_Lead`, custom_data: custom },
    { ...base, event_name: 'Contact', event_id: `${b.eventId}_Contact`, custom_data: { ...custom, method: 'form' } }
  ] };
  if (CAPI_TEST_CODE) body.test_event_code = CAPI_TEST_CODE;
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 4000);
  const r = await fetch(`https://graph.facebook.com/v21.0/${PIXEL_ID}/events?access_token=${CAPI_TOKEN}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal
  }).finally(() => clearTimeout(tm));
  if (!r.ok) console.error('CAPI error', await r.text());
}

const NICHE = { expert: 'Психолог / коуч / консультант', health: 'Нутриціолог / фітнес / здоров\'я', beauty: 'Б\'юті-майстер / стиліст', teach: 'Викладач / мови / репетитор', esoteric: 'Таро / астрологія / езотерика', business: 'Бізнес / маркетинг / фінанси', craft: 'Творчість / рукоділля / кулінарія', unsure: 'Інша експертиза' };
const STAGE = { start: '🤔 Не знає, з чого почати', subs: '👥 Немає підписників', sell: '💬 Боїться продавати', tech: '🎬 Немає часу на техніку', doubt: '🤷 Сумнів, що курс куплять' };
const PAY   = { mentor: '🚀 Під ключ', parts: '💳 Під ключ, частинами' };

const esc = (v) => String(v ?? '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])).slice(0, 300);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  // Клік по кнопці месенджера: сповіщення в групу + подія Contact
  if (b.type === 'click') {
    if (!['WhatsApp', 'Telegram', 'Viber'].includes(b.messenger)) return res.status(400).json({ ok: false });
    const u0 = b.utm || {};
    const t0 = [
      `👆 <b>Натиснули «${esc(b.messenger)}»</b> — чекай повідомлення`,
      `💼 Ніша: ${esc(NICHE[b.niche] || b.niche)}`,
      `🧱 Заважає: ${esc(STAGE[b.stage] || b.stage)}`,
      `💰 ${esc(PAY[b.pay] || b.pay)}`,
      `🌍 Пояс: ${esc(b.userTZ)}`,
      `🏷 ${esc([u0.utm_campaign, u0.utm_content].filter(Boolean).join(' / ') || 'без UTM')}`
    ].join('\n');
    const capi0 = sendCapi(b, req, '').catch((e) => console.error('CAPI error', e));
    try {
      await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT_ID, text: t0, parse_mode: 'HTML', disable_web_page_preview: true })
      });
    } catch (e) { console.error('TG error', e); }
    await capi0;
    return res.status(200).json({ ok: true });
  }

  const phone = String(b.phone || '').replace(/[^\d+]/g, '');
  if (!b.name || phone.length < 7 || !PAY[b.pay]) return res.status(400).json({ ok: false });

  const digits = phone.replace(/\D/g, '');
  const links = {
    Telegram: `https://t.me/+${digits}`,
    WhatsApp: `https://wa.me/${digits}`,
    Viber: `viber://chat?number=%2B${digits}`,
    'Дзвінок': `https://wa.me/${digits}`
  };
  const u = b.utm || {};

  const text = [
    `🎓 <b>ПРОДЮСУВАННЯ — нова заявка (курс під ключ)</b>`,
    ``,
    `👤 <b>${esc(b.name)}</b>`,
    `📞 ${esc(phone)} · ${esc(b.messenger)}`,
    (b.messenger === 'Дзвінок' ? `☎️ <b>Просить зателефонувати</b> · <a href="${links.WhatsApp}">WhatsApp</a> · <a href="${links.Telegram}">Telegram</a>` : `👉 <a href="${links[b.messenger] || links.Telegram}">Написати в ${esc(b.messenger)}</a>`),
    ``,
    (b.day ? `📅 <b>${esc(b.day)}${b.time ? ' о ' + esc(b.time) : ', час будь-який'}</b> (Варшава)` : `📅 <b>Час не обрано — домовитись у месенджері</b>`),
    `🌍 Пояс клієнта: ${esc(b.userTZ)}`,
    ``,
    `💼 Ніша: ${esc(NICHE[b.niche] || b.niche)}`,
    `🧱 Заважає: ${esc(STAGE[b.stage] || b.stage)}`,
    `💰 ${esc(PAY[b.pay])}`,
    ``,
    `🏷 ${esc([u.utm_campaign, u.utm_content].filter(Boolean).join(' / ') || 'без UTM')}`
  ].join('\n');

  // серверний Lead відправляємо тільки ПІСЛЯ того, як заявка дійшла в Telegram

  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok !== true) throw new Error('TG not saved: ' + JSON.stringify(j).slice(0, 200));
    // заявка підтверджено збережена → тільки тепер серверний Lead
    await sendCapi(b, req, phone).catch((e) => console.error('CAPI error', e));
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('TG error', e);
    return res.status(500).json({ ok: false });
  }
};
