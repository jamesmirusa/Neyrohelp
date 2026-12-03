// Данные платформы Neyrohelp. Два режима с одинаковым набором функций:
//  • live — Supabase (REST + Auth), когда в config.js указан адрес проекта;
//  • demo — всё хранится на этом устройстве, чтобы показать работу без сервера.
const C = window.NH_CONFIG || {};
export const TZ = 'Asia/Tashkent';
const LIVE = !!(C.supabaseUrl && C.supabaseAnonKey);
const DAY = 864e5;

// ── Демо-данные ────────────────────────────────────────────────────────────
const KEY = 'nh_demo_v2';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const iso = d => new Date(d).toISOString();
// время в Ташкенте (UTC+5, без перехода на летнее время)
const tash = (dayOffset, hh, mm = 0) => { const n = new Date(Date.now() + 5 * 36e5); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + dayOffset, hh - 5, mm)); };
const tashDow = dayOffset => new Date(tash(dayOffset, 12).getTime() + 5 * 36e5).getUTCDay();

function seed() {
  const L1 = 'loc-babura', L2 = 'loc-talib', PR = 'pr-elbek';
  const s = {
    location: [
      { id: L1, code: 'babura22', name: 'Консультации и обследования', address: 'ул. Бобура, 22', kind: 'outpatient' },
      { id: L2, code: 'talib20a', name: 'Клиника и стационар', address: 'ул. М. Талибджанова, 20А', kind: 'inpatient' }],
    practitioner: [
      { id: PR, full_name: 'Эльбек Миршавкатович Мирджураев', title: 'Профессор', specialty: 'Невролог', location_id: L1, adults_only: true },
      { id: 'pr-guz', full_name: 'Гузальхан Набиевна Мирджураева', title: 'д. м. н.', specialty: 'Кардиолог', location_id: L2 },
      { id: 'pr-nar', full_name: 'Наргиза Миршавкатовна Норматова', title: 'д. м. н., доцент', specialty: 'Офтальмолог', location_id: L2 }],
    healthcare_service: [
      ['consult-prof', 'Консультация профессора', 'consultation', 500000], ['eeg', 'ЭЭГ', 'diagnostic', 350000],
      ['echo-es', 'Эхо-ЭС', 'diagnostic', 150000], ['doppler', 'Допплерография сосудов головы и шеи', 'diagnostic', 400000],
      ['physio', 'Физиотерапия, сеанс', 'therapy', 80000], ['ward-std', 'Палата «Стандарт», сутки', 'inpatient', 650000],
      ['ward-comfort', 'Палата «Комфорт», сутки', 'inpatient', 900000], ['ward-lux', 'Палата «Люкс», сутки', 'inpatient', 1400000],
      ['rehab-stroke-10', 'Восстановление после инсульта, 10 дней', 'inpatient', 8000000]
    ].map(([code, name, category, price_uzs]) => ({ id: 'svc-' + code, code, name, category, price_uzs, price_is_from: true })),
    patient: [
      { id: 'pt-aziz', full_name: 'Азиз Каримов', phone: '+998901234567', birth_date: '1961-04-12', sex: 'male', user: 'demo-patient' },
      { id: 'pt-malika', full_name: 'Малика Юсупова', phone: '+998935550011', birth_date: '1978-09-03', sex: 'female' },
      { id: 'pt-rustam', full_name: 'Рустам Алиев', phone: '+998977001122', birth_date: '1955-01-20', sex: 'male' }],
    slot: [], appointment: [], encounter: [], observation: [], care_plan: [], medication_request: [], payment: [], audit_event: []
  };
  for (let d = -10; d <= 14; d++) {
    if (tashDow(d) === 0) continue;                       // воскресенье — выходной
    for (const [h, m] of [[10, 0], [10, 30], [11, 0], [11, 30], [12, 0], [12, 30]])
      s.slot.push({ id: uid(), practitioner_id: PR, location_id: L1, start_at: iso(tash(d, h, m)), end_at: iso(tash(d, h, m + 30)), status: 'free' });
  }
  const take = (d, h, m) => { const sl = s.slot.find(x => x.start_at === iso(tash(d, h, m))) || s.slot.find(x => new Date(x.start_at) > tash(d, 0)); sl.status = 'busy'; return sl; };
  const appt = (pid, sl, status, source, note) => { const a = { id: uid(), slot_id: sl.id, patient_id: pid, practitioner_id: PR, status, source, start_at: sl.start_at, note, created_at: iso(Date.now() - 2 * DAY) }; s.appointment.push(a); return a; };
  const past = appt('pt-aziz', take(-9, 10, 30), 'fulfilled', 'site', 'После инсульта слабость в правой руке');
  appt('pt-aziz', take(2, 11, 0), 'booked', 'app', 'Повторный осмотр');
  appt('pt-malika', take(1, 10, 0), 'pending', 'site', 'Головные боли по утрам');
  appt('pt-rustam', take(1, 12, 0), 'pending', 'telegram', 'Дрожь в руках');
  appt('pt-malika', take(-4, 11, 30), 'fulfilled', 'phone', '');
  const enc = { id: uid(), appointment_id: past.id, patient_id: 'pt-aziz', practitioner_id: PR, location_id: L1, class: 'AMB', status: 'finished',
    period_start: past.start_at, complaint: 'Слабость и неловкость в правой руке, трудно застёгивать пуговицы.', anamnesis: 'Ишемический инсульт 3 месяца назад, лечился в стационаре.',
    examination: 'Парез правой кисти до 4 баллов, походка устойчивая.', diagnosis: 'Последствия ишемического инсульта, правосторонний парез кисти', icd10: 'I69.3',
    plan: 'Курс нейрореабилитации 10 дней, ежедневная гимнастика для кисти, ходьба 30 минут в день, контроль давления.', signed_at: past.start_at };
  s.encounter.push(enc);
  s.medication_request.push({ id: uid(), patient_id: 'pt-aziz', encounter_id: enc.id, practitioner_id: PR, medication: 'По назначению профессора', dosage: 'Схема выдана на приёме', status: 'active', authored_at: past.start_at });
  s.care_plan.push({ id: uid(), patient_id: 'pt-aziz', practitioner_id: PR, title: 'Восстановление после инсульта', status: 'active', period_start: past.start_at.slice(0, 10),
    activities: [{ title: 'Гимнастика для кисти', minutes: 15 }, { title: 'Ходьба', minutes: 30 }, { title: 'Упражнения на равновесие', minutes: 10 }],
    goals: [{ code: 'walk_minutes', target: 30, label: 'Ходьба 30 минут в день' }, { code: 'pain', target: 2, label: 'Боль не выше 2 из 10' }] });
  for (let d = 9; d >= 1; d--) {
    const at = iso(tash(-d, 20)), k = 9 - d;
    s.observation.push(
      { id: uid(), patient_id: 'pt-aziz', code: 'pain', value_num: Math.max(2, 7 - Math.round(k * .6)), effective_at: at, source: 'patient' },
      { id: uid(), patient_id: 'pt-aziz', code: 'walk_minutes', value_num: 10 + k * 3 + (k % 2) * 2, effective_at: at, source: 'patient' },
      { id: uid(), patient_id: 'pt-aziz', code: 'mood', value_num: Math.min(5, 3 + Math.floor(k / 3)), effective_at: at, source: 'patient' },
      { id: uid(), patient_id: 'pt-aziz', code: 'exercises_done', value_num: Math.min(3, 1 + Math.floor(k / 3)), effective_at: at, source: 'patient' });
  }
  s.payment.push({ id: uid(), appointment_id: past.id, patient_id: 'pt-aziz', amount_uzs: 350000, method: 'cash', status: 'paid', created_at: past.start_at, paid_at: past.start_at });
  return s;
}

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); } };
let S = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* приватный режим: данные живут до перезагрузки */ } };
save();
const audit = (action, entity, entity_id, detail) => S.audit_event.push({ id: S.audit_event.length + 1, at: iso(Date.now()), actor: sess?.role, action, entity, entity_id, detail });
const err = code => { const e = new Error(code); e.code = code; throw e; };
const normPhone = p => { const d = String(p || '').replace(/\D/g, ''); const n = d.length === 9 ? '998' + d : d; return /^998\d{9}$/.test(n) ? '+' + n : null; };

let sess = null;
try { sess = JSON.parse(sessionStorage.getItem('nh_sess') || localStorage.getItem('nh_sess') || 'null'); } catch { sess = null; }
const keep = s => { sess = s; try { s ? localStorage.setItem('nh_sess', JSON.stringify(s)) : localStorage.removeItem('nh_sess'); } catch { } };

const demo = {
  mode: 'demo',
  session: () => sess,
  async sendCode(phone) { if (!normPhone(phone)) err('phone_invalid'); return { hint: 'В демо-режиме код: 1234' }; },
  async verifyCode(phone, code) {
    const ph = normPhone(phone); if (!ph) err('phone_invalid'); if (code !== '1234') err('code_invalid');
    let p = S.patient.find(x => x.phone === ph);
    if (!p) { p = { id: uid(), full_name: 'Пациент', phone: ph }; S.patient.push(p); save(); }
    keep({ role: 'patient', patient_id: p.id, name: p.full_name }); return sess;
  },
  async demoLogin(role) {
    if (role === 'patient') keep({ role, patient_id: 'pt-aziz', name: 'Азиз Каримов' });
    else if (role === 'practitioner') keep({ role, practitioner_id: 'pr-elbek', name: 'Профессор Мирджураев' });
    else keep({ role: 'admin', name: 'Администратор' });
    return sess;
  },
  async telegramLogin() { return demo.demoLogin('patient'); },
  async logout() { keep(null); },
  async resetDemo() { S = seed(); save(); },

  async locations() { return S.location; },
  async practitioners() { return S.practitioner; },
  async services() { return S.healthcare_service; },
  async freeSlots(prId, from, to) { return S.slot.filter(s => s.practitioner_id === prId && s.status === 'free' && s.start_at >= from && s.start_at < to && new Date(s.start_at) > new Date()).sort((a, b) => a.start_at.localeCompare(b.start_at)); },
  async allSlots(prId, from, to) { return S.slot.filter(s => s.practitioner_id === prId && s.start_at >= from && s.start_at < to).sort((a, b) => a.start_at.localeCompare(b.start_at)); },
  async openSlots(starts) {
    let n = 0; const pr = sess?.practitioner_id || 'pr-elbek';
    for (const st of starts) if (!S.slot.some(s => s.practitioner_id === pr && s.start_at === st)) { S.slot.push({ id: uid(), practitioner_id: pr, location_id: 'loc-babura', start_at: st, end_at: iso(new Date(st).getTime() + 30 * 6e4), status: 'free' }); n++; }
    save(); return n;
  },
  async setSlotStatus(id, status) { const s = S.slot.find(x => x.id === id); if (!s) err('not_found'); if (s.status === 'busy') err('slot_has_appointment'); s.status = status; save(); },
  async deleteSlot(id) { const s = S.slot.find(x => x.id === id); if (s?.status === 'busy') err('slot_has_appointment'); S.slot = S.slot.filter(x => x.id !== id); save(); },

  async requestAppointment(slotId, name, phone, note, source = 'site') {
    const ph = normPhone(phone); if (!ph) err('phone_invalid');
    if (String(name || '').trim().length < 2 && !sess?.patient_id) err('name_required');
    const s = S.slot.find(x => x.id === slotId);
    if (!s || s.status !== 'free' || new Date(s.start_at) <= new Date()) err('slot_taken');
    let p = sess?.patient_id ? S.patient.find(x => x.id === sess.patient_id) : S.patient.find(x => x.phone === ph);
    if (!p) { p = { id: uid(), full_name: name.trim(), phone: ph }; S.patient.push(p); }
    if (S.appointment.filter(a => a.patient_id === p.id && a.status === 'pending').length >= 3) err('too_many_pending');
    s.status = 'busy';
    const a = { id: uid(), slot_id: s.id, patient_id: p.id, practitioner_id: s.practitioner_id, status: 'pending', source, start_at: s.start_at, note: (note || '').trim(), created_at: iso(Date.now()) };
    S.appointment.push(a); audit('C', 'appointment', a.id); save(); return a.id;
  },
  async myAppointments() { return S.appointment.filter(a => a.patient_id === sess?.patient_id).sort((a, b) => b.start_at.localeCompare(a.start_at)); },
  async appointments({ status, from, to, practitioner_id } = {}) {
    return S.appointment.filter(a => (!status || [].concat(status).includes(a.status)) && (!from || a.start_at >= from) && (!to || a.start_at < to) && (!practitioner_id || a.practitioner_id === practitioner_id))
      .sort((a, b) => a.start_at.localeCompare(b.start_at)).map(a => ({ ...a, patient: S.patient.find(p => p.id === a.patient_id) }));
  },
  async confirm(id) { const a = S.appointment.find(x => x.id === id); if (!a || a.status !== 'pending') err('not_pending'); a.status = 'booked'; a.confirmed_at = iso(Date.now()); audit('U', 'appointment', id, { status_to: 'booked' }); save(); },
  async cancel(id, reason) {
    const a = S.appointment.find(x => x.id === id); if (!a) err('not_found');
    if (sess?.role === 'patient' && new Date(a.start_at) - Date.now() < 2 * 36e5) err('too_late');
    if (!['pending', 'booked'].includes(a.status)) err('not_active');
    a.status = 'cancelled'; a.cancel_reason = reason || null;
    const s = S.slot.find(x => x.id === a.slot_id); if (s && new Date(s.start_at) > new Date()) s.status = 'free';
    audit('U', 'appointment', id, { status_to: 'cancelled' }); save();
  },
  async setStatus(id, status) { const a = S.appointment.find(x => x.id === id); a.status = status; audit('U', 'appointment', id, { status_to: status }); save(); },

  async patient(id) { return S.patient.find(p => p.id === (id || sess?.patient_id)); },
  async patients(q = '') { q = q.toLowerCase(); return S.patient.filter(p => !q || p.full_name.toLowerCase().includes(q) || (p.phone || '').includes(q)); },
  async updatePatient(id, patch) { Object.assign(S.patient.find(p => p.id === id), patch); if (sess?.patient_id === id && patch.full_name) keep({ ...sess, name: patch.full_name }); save(); },
  async encounters(pid) { return S.encounter.filter(e => e.patient_id === pid).sort((a, b) => b.period_start.localeCompare(a.period_start)); },
  async saveEncounter(e) {
    if (e.id) { const o = S.encounter.find(x => x.id === e.id); if (o.signed_at) err('signed'); Object.assign(o, e); audit('U', 'encounter', e.id); }
    else { e = { id: uid(), class: 'AMB', status: 'in-progress', period_start: iso(Date.now()), practitioner_id: sess?.practitioner_id || 'pr-elbek', ...e }; S.encounter.push(e); audit('C', 'encounter', e.id); }
    save(); return e;
  },
  async signEncounter(id) { const e = S.encounter.find(x => x.id === id); if (e.signed_at) err('signed'); e.signed_at = iso(Date.now()); e.status = 'finished'; audit('U', 'encounter', id, { signed: true }); save(); },
  async observations(pid, days = 30) { const since = iso(Date.now() - days * DAY); return S.observation.filter(o => o.patient_id === pid && o.effective_at >= since).sort((a, b) => a.effective_at.localeCompare(b.effective_at)); },
  async addObservations(pid, list) {
    if (sess?.role === 'patient' && pid !== sess.patient_id) err('forbidden');
    const at = iso(Date.now()), today = at.slice(0, 10);
    S.observation = S.observation.filter(o => !(o.patient_id === pid && o.effective_at.slice(0, 10) === today && list.some(l => l.code === o.code)));
    list.forEach(l => S.observation.push({ id: uid(), patient_id: pid, effective_at: at, source: sess?.role === 'patient' ? 'patient' : 'staff', ...l }));
    save();
  },
  async carePlan(pid) { return S.care_plan.find(c => c.patient_id === pid && c.status === 'active') || null; },
  async saveCarePlan(cp) { const o = cp.id && S.care_plan.find(c => c.id === cp.id); if (o) Object.assign(o, cp); else S.care_plan.push({ id: uid(), status: 'active', practitioner_id: 'pr-elbek', period_start: iso(Date.now()).slice(0, 10), goals: [], ...cp }); save(); },
  async meds(pid) { return S.medication_request.filter(m => m.patient_id === pid).sort((a, b) => b.authored_at.localeCompare(a.authored_at)); },
  async addMed(m) { S.medication_request.push({ id: uid(), status: 'active', authored_at: iso(Date.now()), practitioner_id: 'pr-elbek', ...m }); audit('C', 'medication_request'); save(); },
  async stopMed(id) { S.medication_request.find(m => m.id === id).status = 'stopped'; save(); },
  async payments(pid) { return S.payment.filter(p => !pid || p.patient_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(p => ({ ...p, patient: S.patient.find(x => x.id === p.patient_id) })); },
  async issuePayment(apptId, amount) { const a = S.appointment.find(x => x.id === apptId); const p = { id: uid(), appointment_id: apptId, patient_id: a.patient_id, amount_uzs: amount, method: 'cash', status: 'pending', created_at: iso(Date.now()) }; S.payment.push(p); audit('C', 'payment', p.id); save(); return p.id; },
  async markPaid(id, method) { const p = S.payment.find(x => x.id === id); p.status = 'paid'; p.method = method; p.paid_at = iso(Date.now()); audit('U', 'payment', id, { status_to: 'paid' }); save(); },
  async audit() { return S.audit_event.slice(-50).reverse(); }
};

// ── Supabase ───────────────────────────────────────────────────────────────
const live = (() => {
  const U = C.supabaseUrl, K = C.supabaseAnonKey;
  const token = () => sess?.access_token || K;
  async function refresh() {
    if (!sess?.refresh_token) return false;
    const r = await fetch(`${U}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: K, 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: sess.refresh_token }) });
    if (!r.ok) { keep(null); return false; }
    const j = await r.json(); keep({ ...sess, access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + j.expires_in * 1e3 }); return true;
  }
  async function req(path, { method = 'GET', body, headers = {} } = {}, retry = true) {
    if (sess?.expires_at && sess.expires_at - Date.now() < 6e4) await refresh();
    const r = await fetch(U + path, { method, headers: { apikey: K, Authorization: `Bearer ${token()}`, 'content-type': 'application/json', Prefer: 'return=representation', ...headers }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && retry && await refresh()) return req(path, { method, body, headers }, false);
    const txt = await r.text(); const j = txt ? JSON.parse(txt) : null;
    if (!r.ok) err(j?.message || j?.error_description || j?.msg || `http_${r.status}`);
    return j;
  }
  const rest = (t, q = '') => req(`/rest/v1/${t}${q ? '?' + q : ''}`);
  const rpc = (f, args) => req(`/rest/v1/rpc/${f}`, { method: 'POST', body: args });
  const ins = (t, row) => req(`/rest/v1/${t}`, { method: 'POST', body: row });
  const upd = (t, id, patch) => req(`/rest/v1/${t}?id=eq.${id}`, { method: 'PATCH', body: patch });
  async function finishLogin(tok) {
    keep({ access_token: tok.access_token, refresh_token: tok.refresh_token, expires_at: Date.now() + (tok.expires_in || 3600) * 1e3 });
    const user = await req('/auth/v1/user');
    const roles = (await rest('user_role', `user_id=eq.${user.id}&select=role`)).map(r => r.role);
    const pr = (await rest('practitioner', `user_id=eq.${user.id}&select=id,full_name`))[0];
    const role = roles.includes('admin') ? 'admin' : pr ? 'practitioner' : 'patient';
    const s = { ...sess, user_id: user.id, role, practitioner_id: pr?.id, name: pr?.full_name || 'Администратор' };
    if (role === 'patient') { s.patient_id = await rpc('claim_patient', {}); const p = (await rest('patient', `id=eq.${s.patient_id}&select=full_name`))[0]; s.name = p?.full_name; }
    keep(s); return s;
  }
  const tq = (from, to) => `start_at=gte.${encodeURIComponent(from)}&start_at=lt.${encodeURIComponent(to)}`;
  return {
    mode: 'live',
    session: () => sess,
    async sendCode(phone) { const ph = normPhone(phone); if (!ph) err('phone_invalid'); await req('/auth/v1/otp', { method: 'POST', body: { phone: ph } }); return {}; },
    async verifyCode(phone, code) { return finishLogin(await req('/auth/v1/verify', { method: 'POST', body: { type: 'sms', phone: normPhone(phone), token: code } })); },
    async telegramLogin(initData) { return finishLogin(await req('/functions/v1/telegram-auth', { method: 'POST', body: { initData } })); },
    googleUrl: () => `${U}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(location.href.split('#')[0])}`,
    async fromRedirect(hash) { const p = new URLSearchParams(hash.replace(/^#/, '')); if (!p.get('access_token')) return null; history.replaceState(null, '', location.pathname); return finishLogin({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') }); },
    async logout() { try { await req('/auth/v1/logout', { method: 'POST' }); } catch { } keep(null); },
    locations: () => rest('location', 'select=*'),
    practitioners: () => rest('practitioner', 'select=*&order=full_name'),
    services: () => rest('healthcare_service', 'select=*&order=category,price_uzs'),
    freeSlots: (pr, from, to) => rest('slot', `practitioner_id=eq.${pr}&status=eq.free&${tq(from, to)}&order=start_at`),
    allSlots: (pr, from, to) => rest('slot', `practitioner_id=eq.${pr}&${tq(from, to)}&order=start_at`),
    async openSlots(starts) {   // группируем по дате и времени Ташкента для open_slots
      const f = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      const parts = starts.map(s => f.format(new Date(s)).split(' '));
      return rpc('open_slots', { p_dates: [...new Set(parts.map(p => p[0]))], p_times: [...new Set(parts.map(p => p[1]))] });
    },
    setSlotStatus: (id, status) => upd('slot', id, { status }),
    deleteSlot: id => req(`/rest/v1/slot?id=eq.${id}`, { method: 'DELETE' }),
    requestAppointment: (slot, name, phone, note, source = 'site') => rpc('request_appointment', { p_slot: slot, p_name: name || sess?.name || 'Пациент', p_phone: normPhone(phone) || phone, p_note: note || null, p_source: source }),
    myAppointments: () => rest('appointment', `patient_id=eq.${sess.patient_id}&select=*&order=start_at.desc`),
    appointments({ status, from, to, practitioner_id } = {}) {
      const q = ['select=*,patient(*)', 'order=start_at'];
      if (status) q.push(`status=in.(${[].concat(status).join(',')})`);
      if (from) q.push(`start_at=gte.${encodeURIComponent(from)}`); if (to) q.push(`start_at=lt.${encodeURIComponent(to)}`);
      if (practitioner_id) q.push(`practitioner_id=eq.${practitioner_id}`);
      return rest('appointment', q.join('&'));
    },
    confirm: id => rpc('confirm_appointment', { p_id: id }),
    cancel: (id, reason) => rpc('cancel_appointment', { p_id: id, p_reason: reason || null }),
    setStatus: (id, status) => upd('appointment', id, { status }),
    patient: async id => (await rest('patient', `id=eq.${id || sess.patient_id}&select=*`))[0],
    patients: q => rest('patient', `select=*&order=full_name&limit=100${q ? `&or=(full_name.ilike.*${encodeURIComponent(q)}*,phone.ilike.*${encodeURIComponent(q)}*)` : ''}`),
    updatePatient: (id, patch) => upd('patient', id, patch),
    encounters: pid => rest('encounter', `patient_id=eq.${pid}&select=*&order=period_start.desc`),
    saveEncounter: async e => e.id ? (await upd('encounter', e.id, e))[0] : (await ins('encounter', { practitioner_id: sess.practitioner_id, ...e }))[0],
    signEncounter: id => upd('encounter', id, { signed_at: new Date().toISOString(), status: 'finished' }),
    observations: (pid, days = 30) => rest('observation', `patient_id=eq.${pid}&effective_at=gte.${encodeURIComponent(iso(Date.now() - days * DAY))}&order=effective_at`),
    addObservations: (pid, list) => ins('observation', list.map(l => ({ patient_id: pid, source: sess.role === 'patient' ? 'patient' : 'staff', ...l }))),
    carePlan: async pid => (await rest('care_plan', `patient_id=eq.${pid}&status=eq.active&select=*&limit=1`))[0] || null,
    saveCarePlan: cp => cp.id ? upd('care_plan', cp.id, cp) : ins('care_plan', { practitioner_id: sess.practitioner_id, ...cp }),
    meds: pid => rest('medication_request', `patient_id=eq.${pid}&select=*&order=authored_at.desc`),
    addMed: m => ins('medication_request', { practitioner_id: sess.practitioner_id, ...m }),
    stopMed: id => upd('medication_request', id, { status: 'stopped' }),
    payments: pid => rest('payment', `select=*,patient(*)&order=created_at.desc${pid ? `&patient_id=eq.${pid}` : ''}`),
    issuePayment: (appt, amount) => rpc('issue_payment', { p_appointment: appt, p_amount: amount }),
    markPaid: (id, method) => upd('payment', id, { status: 'paid', method, paid_at: new Date().toISOString() }),
    audit: () => rest('audit_event', 'select=*&order=id.desc&limit=50')
  };
})();

export const store = LIVE ? live : demo;
export const normalizePhone = normPhone;
