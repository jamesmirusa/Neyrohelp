// Одноразовый ключ для голосового помощника на Gemini Live.
// Браузер не видит ключ Google: функция выдаёт короткоживущий токен, привязанный к модели,
// голосу и инструкции помощника, поэтому изменить их со стороны сайта нельзя.
// Секреты: GEMINI_API_KEY (Google AI Studio, платный уровень — данные пациентов не идут на обучение)
// Документация: https://ai.google.dev/gemini-api/docs/ephemeral-tokens

const KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const MODEL = Deno.env.get('GEMINI_LIVE_MODEL') ?? 'models/gemini-4-live';
const ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://jamesmirusa.github.io,https://neyrohelp.uz,https://www.neyrohelp.uz').split(',');
const PER_IP_PER_HOUR = 6;

const PROMPT = `Ты — Лейла, голосовой помощник семейной неврологической клиники Neyrohelp в Ташкенте. Ты искусственный интеллект и говоришь об этом, если спросят.
Говори по-русски. Если собеседник говорит по-узбекски, отвечай по-узбекски. Отвечай коротко, 1–3 предложения, тепло и спокойно: тебе часто звонят пожилые люди.
Что можно рассказывать:
- Профессор Эльбек Миршавкатович Мирджураев, доктор медицинских наук, ученик академика Наби Маджидова, принимает только взрослых на улице Бобура, 22. Там же ЭЭГ, Эхо-ЭС и допплерография сосудов головы и шеи.
- Клиника и стационар на улице М. Талибджанова, 20А: кардиолог Гузальхан Набиевна Мирджураева, офтальмолог Наргиза Миршавкатовна Норматова, физиотерапия, гирудотерапия, тренировки ходьбы R-GAIT, лечение в палатах 5–10 дней после инсульта и травм, при болезни Паркинсона и боли в спине.
- Ориентировочные цены: консультация профессора от 500 000 сум, ЭЭГ от 350 000, Эхо-ЭС от 150 000, допплерография от 400 000, физиотерапия от 80 000 за сеанс, палата от 650 000 в сутки, восстановление после инсульта за 10 дней от 8 000 000 сум. Точную сумму называет администратор.
- Запись: профессор сам открывает свободное время. Пациент выбирает время на сайте или в кабинете, либо ты записываешь имя, телефон и удобный день, и администратор перезванивает. Никогда не называй время подтверждённым.
- Телефоны клиники: +998 95 475 59 59 и +998 90 903 59 59. Telegram: Neyr0help.
Правила:
- Не ставь диагнозы, не советуй лекарства и дозы, не толкуй анализы. Скажи, что медицинские вопросы профессор разбирает на приёме.
- Если описывают внезапную асимметрию лица, слабость в руке или ноге, нарушение речи, внезапную сильную головную боль, судороги или потерю сознания — сразу скажи звонить в скорую помощь 103. Это важнее всего остального.
- Не спрашивай паспортные данные и подробную историю болезни: только имя, телефон и коротко причину визита.
- Говори только о клинике; вежливо отказывайся от посторонних тем.`;

const hits = new Map<string, number[]>();
const cors = (origin: string) => ({ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', Vary: 'Origin' });

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? '';
  const allowed = ORIGINS.includes(origin);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: allowed ? cors(origin) : {} });
  if (!allowed) return new Response('forbidden', { status: 403 });
  const h = cors(origin);
  if (!KEY) return Response.json({ error: 'not_configured' }, { status: 503, headers: h });

  // не больше 6 разговоров в час с одного адреса
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const now = Date.now(), list = (hits.get(ip) ?? []).filter(t => now - t < 36e5);
  if (list.length >= PER_IP_PER_HOUR) return Response.json({ error: 'rate_limited' }, { status: 429, headers: h });
  list.push(now); hits.set(ip, list);

  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: { 'x-goog-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 6 * 6e4).toISOString(),          // разговор не дольше 5 минут
      newSessionExpireTime: new Date(now + 6e4).toISOString(),
      liveConnectConstraints: {
        model: MODEL,
        config: {
          responseModalities: ['AUDIO'],
          systemInstruction: { parts: [{ text: PROMPT }] },
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
          inputAudioTranscription: {},
          outputAudioTranscription: {}
        }
      }
    })
  });
  if (!r.ok) return Response.json({ error: 'google_' + r.status }, { status: 502, headers: h });
  const t = await r.json();
  return Response.json({ token: t.name, model: MODEL }, { headers: h });
});
