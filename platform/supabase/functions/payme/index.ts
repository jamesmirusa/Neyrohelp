// Payme Merchant API (JSON-RPC). Счёт = строка payment, поле account.order_id = payment.id.
// Секреты: PAYME_KEY (ключ кассы), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Документация: https://developer.help.paycom.uz/metody-merchant-api/
import { createClient } from 'npm:@supabase/supabase-js@2';

const KEY = Deno.env.get('PAYME_KEY') ?? '';
const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } });
const TIMEOUT = 43_200_000; // 12 часов на проведение
const msg = (ru: string, uz: string, en: string) => ({ ru, uz, en });
class RpcError { constructor(public code: number, public message: object, public data?: string) {} }
const E = {
  auth: new RpcError(-32504, msg('Недостаточно привилегий', 'Ruxsat yo‘q', 'Insufficient privileges')),
  method: new RpcError(-32601, msg('Метод не найден', 'Metod topilmadi', 'Method not found')),
  amount: new RpcError(-31001, msg('Неверная сумма', 'Noto‘g‘ri summa', 'Incorrect amount')),
  notFound: new RpcError(-31003, msg('Транзакция не найдена', 'Tranzaksiya topilmadi', 'Transaction not found')),
  cannot: new RpcError(-31008, msg('Невозможно выполнить операцию', 'Amalni bajarib bo‘lmaydi', 'Unable to perform operation')),
  order: new RpcError(-31050, msg('Счёт не найден', 'Hisob topilmadi', 'Order not found'), 'order_id'),
  busy: new RpcError(-31051, msg('Счёт уже оплачивается или оплачен', 'Hisob band', 'Order is busy or paid'), 'order_id'),
};

async function payment(account: { order_id?: string }, amount: number) {
  const { data: p } = await db.from('payment').select('*').eq('id', account?.order_id ?? '').maybeSingle();
  if (!p) throw E.order;
  if (p.status !== 'pending') throw E.busy;
  if (p.amount_uzs * 100 !== amount) throw E.amount;
  return p;
}
const view = (t: any) => ({ create_time: t.create_time, perform_time: t.perform_time, cancel_time: t.cancel_time, transaction: t.payme_id, state: t.state, reason: t.reason ?? null });
async function txn(id: string) { const { data } = await db.from('payme_transaction').select('*').eq('payme_id', id).maybeSingle(); if (!data) throw E.notFound; return data; }
async function cancelTimedOut(t: any) {
  await db.from('payme_transaction').update({ state: -1, reason: 4, cancel_time: Date.now() }).eq('payme_id', t.payme_id);
  await db.from('payment').update({ status: 'cancelled' }).eq('id', t.payment_id);
  throw E.cannot;
}

const methods: Record<string, (p: any) => Promise<object>> = {
  async CheckPerformTransaction(p) { await payment(p.account, p.amount); return { allow: true }; },
  async CreateTransaction(p) {
    const { data: t } = await db.from('payme_transaction').select('*').eq('payme_id', p.id).maybeSingle();
    if (t) {
      if (t.state !== 1) throw E.cannot;
      if (Date.now() - t.create_time > TIMEOUT) await cancelTimedOut(t);
      return { create_time: t.create_time, transaction: t.payme_id, state: 1 };
    }
    const pay = await payment(p.account, p.amount);
    const { data: active } = await db.from('payme_transaction').select('payme_id').eq('payment_id', pay.id).eq('state', 1).limit(1);
    if (active?.length) throw E.busy;
    const now = Date.now();
    await db.from('payme_transaction').insert({ payme_id: p.id, payment_id: pay.id, amount_tiyin: p.amount, state: 1, create_time: now });
    return { create_time: now, transaction: p.id, state: 1 };
  },
  async PerformTransaction(p) {
    const t = await txn(p.id);
    if (t.state === 2) return { transaction: t.payme_id, perform_time: t.perform_time, state: 2 };
    if (t.state !== 1) throw E.cannot;
    if (Date.now() - t.create_time > TIMEOUT) await cancelTimedOut(t);
    const now = Date.now();
    await db.from('payme_transaction').update({ state: 2, perform_time: now }).eq('payme_id', t.payme_id);
    await db.from('payment').update({ status: 'paid', paid_at: new Date(now).toISOString(), method: 'payme', provider_txn_id: t.payme_id }).eq('id', t.payment_id);
    return { transaction: t.payme_id, perform_time: now, state: 2 };
  },
  async CancelTransaction(p) {
    const t = await txn(p.id);
    if (t.state < 0) return { transaction: t.payme_id, cancel_time: t.cancel_time, state: t.state };
    const now = Date.now(), state = t.state === 1 ? -1 : -2;
    await db.from('payme_transaction').update({ state, cancel_time: now, reason: p.reason }).eq('payme_id', t.payme_id);
    await db.from('payment').update({ status: state === -1 ? 'cancelled' : 'refunded' }).eq('id', t.payment_id);
    return { transaction: t.payme_id, cancel_time: now, state };
  },
  async CheckTransaction(p) { return view(await txn(p.id)); },
  async GetStatement(p) {
    const { data } = await db.from('payme_transaction').select('*').gte('create_time', p.from).lte('create_time', p.to).order('create_time');
    return { transactions: (data ?? []).map(t => ({ id: t.payme_id, time: t.create_time, amount: t.amount_tiyin, account: { order_id: t.payment_id }, ...view(t) })) };
  },
};

Deno.serve(async req => {
  let id: unknown = null;
  try {
    const body = await req.json(); id = body.id;
    if (!KEY || req.headers.get('authorization') !== 'Basic ' + btoa('Paycom:' + KEY)) throw E.auth;
    const fn = methods[body.method]; if (!fn) throw E.method;
    return Response.json({ id, result: await fn(body.params ?? {}) });
  } catch (e) {
    const err = e instanceof RpcError ? e : new RpcError(-32400, msg('Системная ошибка', 'Tizim xatosi', 'System error'));
    return Response.json({ id, error: { code: err.code, message: err.message, data: err.data } });
  }
});
