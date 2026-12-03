// Click Shop API: два запроса — Prepare (action=0) и Complete (action=1).
// merchant_trans_id = payment.id. Секреты: CLICK_SECRET_KEY, CLICK_SERVICE_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Документация: https://docs.click.uz/click-api-request/
import { createClient } from 'npm:@supabase/supabase-js@2';
import { crypto as std } from 'jsr:@std/crypto@1';

const SECRET = Deno.env.get('CLICK_SECRET_KEY') ?? '';
const SERVICE = Deno.env.get('CLICK_SERVICE_ID') ?? '';
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });

async function md5(s: string) {
  const d = await std.subtle.digest('MD5', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async req => {
  const f = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  const action = Number(f.action);
  const base = { click_trans_id: f.click_trans_id, merchant_trans_id: f.merchant_trans_id };
  const reply = (error: number, error_note: string, extra: object = {}) => Response.json({ ...base, ...extra, error, error_note });

  const signSrc = f.click_trans_id + f.service_id + SECRET + f.merchant_trans_id + (action === 1 ? f.merchant_prepare_id : '') + f.amount + f.action + f.sign_time;
  if (!SECRET || f.service_id !== SERVICE || (await md5(signSrc)) !== f.sign_string) return reply(-1, 'SIGN CHECK FAILED!');
  if (action !== 0 && action !== 1) return reply(-3, 'Action not found');

  const { data: pay } = await db.from('payment').select('*').eq('id', f.merchant_trans_id).maybeSingle();
  if (!pay) return reply(-5, 'User does not exist');
  if (Math.abs(parseFloat(f.amount) - pay.amount_uzs) > 0.01) return reply(-2, 'Incorrect parameter amount');
  if (pay.status === 'paid') return reply(-4, 'Already paid');
  if (pay.status === 'cancelled') return reply(-9, 'Transaction cancelled');

  if (action === 0) {
    const { data: t, error } = await db.from('click_transaction')
      .upsert({ click_trans_id: Number(f.click_trans_id), payment_id: pay.id, amount_uzs: pay.amount_uzs }, { onConflict: 'click_trans_id' })
      .select('id').single();
    if (error) return reply(-8, 'Error in request from click');
    return reply(0, 'Success', { merchant_prepare_id: t.id });
  }

  const { data: t } = await db.from('click_transaction').select('*').eq('id', Number(f.merchant_prepare_id)).eq('click_trans_id', Number(f.click_trans_id)).maybeSingle();
  if (!t) return reply(-6, 'Transaction does not exist');
  if (Number(f.error) < 0) {                         // Click сообщает об отмене со своей стороны
    await db.from('click_transaction').update({ state: 'cancelled' }).eq('id', t.id);
    await db.from('payment').update({ status: 'cancelled' }).eq('id', pay.id);
    return reply(-9, 'Transaction cancelled');
  }
  await db.from('click_transaction').update({ state: 'completed', completed_at: new Date().toISOString() }).eq('id', t.id);
  await db.from('payment').update({ status: 'paid', method: 'click', paid_at: new Date().toISOString(), provider_txn_id: f.click_trans_id }).eq('id', pay.id);
  return reply(0, 'Success', { merchant_confirm_id: t.id });
});
