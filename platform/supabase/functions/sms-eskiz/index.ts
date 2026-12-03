// Отправка кодов входа по SMS через Eskiz.uz (Supabase Auth → Hooks → Send SMS).
// Секреты: SEND_SMS_HOOK_SECRET (v1,whsec_…), ESKIZ_EMAIL, ESKIZ_PASSWORD, ESKIZ_FROM (по умолчанию 4546)
// Текст должен совпадать с шаблоном, одобренным в кабинете Eskiz.
import { Webhook } from 'https://esm.sh/standardwebhooks@1.0.0';

const HOOK = (Deno.env.get('SEND_SMS_HOOK_SECRET') ?? '').replace('v1,whsec_', '');
const EMAIL = Deno.env.get('ESKIZ_EMAIL') ?? '';
const PASS = Deno.env.get('ESKIZ_PASSWORD') ?? '';
const FROM = Deno.env.get('ESKIZ_FROM') ?? '4546';
const API = 'https://notify.eskiz.uz/api';
let token = '', tokenAt = 0;

async function eskizToken() {
  if (token && Date.now() - tokenAt < 20 * 24 * 3600e3) return token;   // токен живёт 30 дней
  const f = new FormData(); f.set('email', EMAIL); f.set('password', PASS);
  const r = await fetch(`${API}/auth/login`, { method: 'POST', body: f });
  const j = await r.json(); token = j?.data?.token ?? ''; tokenAt = Date.now();
  if (!token) throw new Error('eskiz_login_failed');
  return token;
}

async function send(phone: string, text: string, retry = true): Promise<void> {
  const f = new FormData(); f.set('mobile_phone', phone); f.set('message', text); f.set('from', FROM);
  const r = await fetch(`${API}/message/sms/send`, { method: 'POST', body: f, headers: { Authorization: `Bearer ${await eskizToken()}` } });
  if (r.status === 401 && retry) { token = ''; return send(phone, text, false); }
  if (!r.ok) throw new Error(`eskiz_${r.status}: ${await r.text()}`);
}

Deno.serve(async req => {
  const body = await req.text();
  try {
    const { user, sms } = new Webhook(HOOK).verify(body, Object.fromEntries(req.headers)) as { user: { phone: string }; sms: { otp: string } };
    const phone = user.phone.replace(/\D/g, '');            // 998XXXXXXXXX
    if (!/^998\d{9}$/.test(phone)) throw new Error('phone_not_uz');
    await send(phone, `Код для входа в Neyrohelp: ${sms.otp}. Никому его не сообщайте.`);
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: { http_code: 500, message: String((e as Error).message) } }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
});
