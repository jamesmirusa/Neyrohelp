// Вход через Telegram: Mini App присылает initData, функция проверяет подпись бота
// и выдаёт обычную сессию Supabase. Карта пациента связывается по telegram_id.
// Секреты: TELEGRAM_BOT_TOKEN, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOT = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const URL_ = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const enc = new TextEncoder();
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json' } });

async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
async function verify(initData: string) {
  const p = new URLSearchParams(initData);
  const hash = p.get('hash'); if (!hash) return null;
  p.delete('hash');
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(enc.encode('WebAppData'), BOT);
  const calc = hex(await hmac(secret, dcs));
  if (calc.length !== hash.length || calc !== hash) return null;
  if (Date.now() / 1000 - Number(p.get('auth_date') ?? 0) > 86400) return null;   // не старше суток
  return JSON.parse(p.get('user') ?? 'null') as { id: number; first_name?: string; last_name?: string } | null;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!BOT) return json({ error: 'bot_not_configured' }, 500);
  const { initData } = await req.json().catch(() => ({}));
  const tg = typeof initData === 'string' ? await verify(initData) : null;
  if (!tg?.id) return json({ error: 'bad_signature' }, 401);

  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
  const email = `tg${tg.id}@telegram.neyrohelp.uz`;     // служебный адрес, писем не получает
  const name = [tg.first_name, tg.last_name].filter(Boolean).join(' ') || 'Пациент';
  await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { telegram_id: tg.id, name } }); // уже есть — не страшно
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !link?.properties?.hashed_token) return json({ error: 'link_failed' }, 500);

  const pub = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await pub.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: 'magiclink' });
  if (e2 || !s.session) return json({ error: 'session_failed' }, 500);

  const uid = s.session.user.id;
  const { data: p } = await admin.from('patient').select('id,user_id').eq('telegram_id', tg.id).maybeSingle();
  if (!p) await admin.from('patient').insert({ user_id: uid, full_name: name, telegram_id: tg.id });
  else if (!p.user_id) await admin.from('patient').update({ user_id: uid }).eq('id', p.id);

  return json({ access_token: s.session.access_token, refresh_token: s.session.refresh_token, expires_in: s.session.expires_in });
});
