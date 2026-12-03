import { store, TZ, normalizePhone } from './store.js';

const C = window.NH_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (d, o) => new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, ...o }).format(new Date(d));
const time = d => fmt(d, { hour: '2-digit', minute: '2-digit' });
const dayLbl = d => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
const dayLong = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
const dkey = d => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date(d));
const tNow = () => new Date(Date.now() + 5 * 36e5);
const dayStart = off => { const n = tNow(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + off) - 5 * 36e5); };
const at = (off, hm) => { const [h, m] = hm.split(':').map(Number); return new Date(dayStart(off).getTime() + (h * 60 + m) * 6e4).toISOString(); };
const sum = n => n == null ? 'цену назовёт администратор' : new Intl.NumberFormat('ru-RU').format(n) + ' сум';
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const age = b => b ? Math.floor((Date.now() - new Date(b)) / 31557600000) : null;
const CLINIC_PHONE = '+998954755959';
const STATUS = { pending: 'Ждёт звонка администратора', booked: 'Подтверждена', arrived: 'Пациент в клинике', fulfilled: 'Приём состоялся', cancelled: 'Отменена', noshow: 'Не пришёл' };
const SOURCE = { site: 'сайт', app: 'кабинет', telegram: 'Telegram', phone: 'звонок', admin: 'администратор', voice: 'голосовой помощник' };
const ERR = {
  phone_invalid: 'Проверьте номер: нужен формат +998 XX XXX XX XX.', slot_taken: 'Это время только что заняли. Выберите другое.',
  too_many_pending: 'Три заявки уже ждут подтверждения. Дождитесь звонка администратора.', too_late: 'Отменить можно не позже чем за 2 часа. Позвоните в клинику.',
  code_invalid: 'Неверный код. Проверьте SMS и введите ещё раз.', name_required: 'Укажите имя и фамилию.', signed: 'Подписанный осмотр изменить нельзя.',
  slot_has_appointment: 'На это время уже записан пациент.', not_pending: 'Заявку уже обработали.', forbidden: 'Нет доступа к этому действию.'
};
const errText = e => ERR[e?.code || e?.message] || 'Не получилось. Проверьте интернет и попробуйте ещё раз.';
const MOOD = ['Плохо', 'Так себе', 'Нормально', 'Хорошо', 'Отлично'];

function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = 'toast', 3600);
}
async function act(btn, fn, ok) {
  if (btn) btn.disabled = true;
  try { await fn(); if (ok) toast(ok); await render(); } catch (e) { toast(errText(e), true); if (btn) btn.disabled = false; }
}
const pill = s => `<span class="pill s-${s}">${STATUS[s] || s}</span>`;

// ── Установка на телефон ───────────────────────────────────────────────────
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; document.body.classList.add('can-install'); });
addEventListener('appinstalled', () => { installEvt = null; document.body.classList.remove('can-install'); toast('Приложение установлено на экран телефона'); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone();
function installBlock() {
  if (standalone() || TG) return '';
  if (isIOS()) return `<div class="card install"><b>Кабинет на экране iPhone</b><p>Нажмите «Поделиться» внизу Safari и выберите «На экран Домой». Кабинет откроется одним касанием, как обычное приложение.</p></div>`;
  return `<div class="card install only-install"><b>Кабинет на экране телефона</b><p>Записи, дневник и медкарта открываются одним касанием.</p><button class="btn p" data-a="install">Установить</button></div>`;
}

// ── Telegram ───────────────────────────────────────────────────────────────
const TG = window.Telegram?.WebApp?.initData ? window.Telegram.WebApp : null;
if (TG) { TG.ready(); TG.expand(); document.body.classList.add('in-tg'); }

// ── Графики ────────────────────────────────────────────────────────────────
// «Путь восстановления»: минуты ходьбы — линия, которая растёт; боль — точки, которые опускаются.
function pathChart(obs, days = 14, tall = false) {
  const W = Math.round(Math.max(300, Math.min(740, innerWidth - 68))), H = tall ? 230 : 160, P = { l: 30, r: 30, t: 16, b: 26 };
  const keys = Array.from({ length: days }, (_, i) => dkey(dayStart(i - days + 1)));
  const by = c => Object.fromEntries(obs.filter(o => o.code === c).map(o => [dkey(o.effective_at), +o.value_num]));
  const walk = by('walk_minutes'), pain = by('pain');
  const maxW = Math.max(30, ...Object.values(walk));
  const x = i => P.l + (W - P.l - P.r) * (days === 1 ? .5 : i / (days - 1));
  const yW = v => H - P.b - (H - P.t - P.b) * v / maxW, yP = v => H - P.b - (H - P.t - P.b) * v / 10;
  const pts = keys.map((k, i) => walk[k] != null ? [x(i), yW(walk[k])] : null).filter(Boolean);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
  const area = pts.length > 1 ? `${line}L${pts.at(-1)[0]} ${H - P.b}L${pts[0][0]} ${H - P.b}Z` : '';
  const dots = keys.map((k, i) => pain[k] != null ? `<circle cx="${x(i)}" cy="${yP(pain[k])}" r="5" class="pd"><title>Боль ${pain[k]} из 10</title></circle>` : '').join('');
  const lbl = keys.map((k, i) => (i % Math.ceil(days / 7) === 0 || i === days - 1) ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${+k.slice(8)}</text>` : '').join('');
  if (!pts.length && !dots) return `<p class="empty">Здесь появится ваш путь восстановления, когда вы заполните дневник.</p>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ходьба и боль за ${days} дней">
    <line x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}" class="ax"/>
    <text x="4" y="${P.t + 4}" class="yl">${maxW} мин</text><text x="${W - 4}" y="${P.t + 4}" class="yl" text-anchor="end">боль 10</text>
    <path d="${area}" class="wa"/><path d="${line}" class="wl"/>${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3" class="wd"/>`).join('')}${dots}${lbl}</svg>
    <p class="key"><span class="kw">ходьба, минут</span><span class="kp">боль, из 10</span></p>`;
}

// ── Каркас ─────────────────────────────────────────────────────────────────
const NAV = {
  patient: [['home', 'Главная'], ['book', 'Запись'], ['diary', 'Дневник'], ['record', 'Медкарта'], ['profile', 'Профиль']],
  practitioner: [['today', 'Приёмы'], ['schedule', 'Расписание'], ['patients', 'Пациенты']],
  admin: [['requests', 'Заявки'], ['all', 'Все записи'], ['payments', 'Оплаты'], ['patients', 'Пациенты'], ['journal', 'Журнал']]
};
const app = $('#app');
let pendingCount = 0;

function shell(content, route) {
  const s = store.session();
  const nav = NAV[s.role].map(([r, l]) => `<a href="#/${r}" class="${route === r ? 'on' : ''}" ${route === r ? 'aria-current="page"' : ''}>${l}${r === 'requests' && pendingCount ? `<i>${pendingCount}</i>` : ''}</a>`).join('');
  return `<header class="top"><a class="brand" href="../"><img src="../logo.png" alt=""><span>Neyrohelp</span></a>
    <span class="who">${esc(s.name || '')}<small>${{ patient: 'кабинет пациента', practitioner: 'кабинет врача', admin: 'администратор' }[s.role]}</small></span>
    <button class="out" data-a="logout">Выйти</button></header>
    ${store.mode === 'demo' ? `<p class="demo">Демо-режим: данные хранятся только на этом устройстве.</p>` : ''}
    <nav class="tabs" aria-label="Разделы">${nav}</nav><main id="main">${content}</main>`;
}

// ── Вход ───────────────────────────────────────────────────────────────────
let loginPhone = '', codeSent = false, codeHint = '';
function vLogin() {
  return `<main class="login"><a class="brand big" href="../"><img src="../logo.png" alt=""><span>Neyrohelp</span></a>
    <h1>Вход в кабинет</h1><p class="lead">Записи к профессору, дневник восстановления и медкарта в одном месте.</p>
    <form class="card" id="lf">
      ${!codeSent ? `<label>Номер телефона<input id="lp" type="tel" inputmode="tel" autocomplete="tel" value="${esc(loginPhone || '+998 ')}" required></label>
        <button class="btn p">Получить код по SMS</button>`
      : `<p>Код отправлен на ${esc(loginPhone)}. ${esc(codeHint)}</p><label>Код из SMS<input id="lc" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
        <button class="btn p">Войти</button><button type="button" class="btn g" data-a="rephone">Изменить номер</button>`}
    </form>
    ${store.googleUrl && C.google ? `<a class="btn g wide" href="${store.googleUrl()}">Войти через Google</a>` : ''}
    ${C.telegramBot ? `<a class="btn g wide" href="https://t.me/${esc(C.telegramBot)}">Открыть кабинет в Telegram</a>` : ''}
    ${store.mode === 'demo' ? `<div class="card demo-in"><b>Посмотреть демо</b><p>Войдите в нужный кабинет без SMS:</p>
      <div class="row3"><button class="btn g" data-demo="patient">Пациент</button><button class="btn g" data-demo="practitioner">Профессор</button><button class="btn g" data-demo="admin">Администратор</button></div></div>` : ''}
    <p class="fine">Входя, вы соглашаетесь на обработку медицинских данных клиникой Neyrohelp для лечения и записи.</p></main>`;
}

// ── Пациент ────────────────────────────────────────────────────────────────
async function vHome() {
  const s = store.session(), [ap, obs, cp] = await Promise.all([store.myAppointments(), store.observations(s.patient_id, 14), store.carePlan(s.patient_id)]);
  const next = ap.filter(a => ['pending', 'booked'].includes(a.status) && new Date(a.start_at) > new Date()).sort((a, b) => a.start_at.localeCompare(b.start_at))[0];
  const filled = obs.some(o => dkey(o.effective_at) === dkey(new Date()));
  return `<h1>Здравствуйте, ${esc((s.name || '').split(' ')[0])}</h1>
    ${next ? `<section class="card next"><p class="lbl">Ближайший приём</p><p class="when">${cap(dayLong(next.start_at))}, ${time(next.start_at)}</p>
      <p>Профессор Э. М. Мирджураев · ул. Бобура, 22</p>${pill(next.status)}
      <div class="acts"><a class="btn g" href="https://yandex.uz/maps/?text=${encodeURIComponent('Ташкент, улица Бобура, 22')}" target="_blank" rel="noopener">Как добраться</a>
      <button class="btn g" data-a="cancel" data-id="${next.id}">Отменить запись</button></div></section>`
    : `<section class="card next"><p class="lbl">Приёмов пока нет</p><p>Выберите время, администратор перезвонит и подтвердит запись.</p><a class="btn p" href="#/book">Записаться к профессору</a></section>`}
    <section class="card"><div class="hd"><h2>Путь восстановления</h2><a href="#/diary">Подробнее</a></div>${pathChart(obs, 14)}
      ${filled ? `<p class="ok">Дневник за сегодня заполнен. Спасибо!</p>` : `<a class="btn p" href="#/diary">Заполнить дневник за сегодня</a>`}</section>
    ${cp ? `<section class="card"><h2>План на сегодня</h2><ul class="plan">${cp.activities.map(a => `<li><b>${esc(a.title)}</b><span>${a.minutes ? a.minutes + ' мин' : ''}</span></li>`).join('')}</ul><p class="fine">План составил профессор: ${esc(cp.title)}.</p></section>` : ''}
    ${installBlock()}`;
}

let bookDay = null, bookSlot = null;
async function vBook() {
  const pr = (await store.practitioners()).find(p => p.title?.startsWith('Профессор')) || (await store.practitioners())[0];
  const slots = await store.freeSlots(pr.id, dayStart(0).toISOString(), dayStart(15).toISOString());
  const days = [...new Set(slots.map(s => dkey(s.start_at)))];
  if (!days.includes(bookDay)) { bookDay = days[0] || null; bookSlot = null; }
  const daySlots = slots.filter(s => dkey(s.start_at) === bookDay);
  return `<h1>Запись к профессору</h1><p class="lead">Профессор Эльбек Мирджураев принимает взрослых на ул. Бобура, 22. После заявки администратор позвонит и подтвердит время.</p>
    ${store.mode === 'demo' ? `<p class="fine">Демо-режим: заявка не уходит в клинику. Записаться сейчас: <a href="tel:${CLINIC_PHONE}">+998 95 475 59 59</a>.</p>` : ''}
    <section class="card">${days.length ? `<p class="lbl">День</p><div class="chips" role="group" aria-label="День">${days.map(d => { const s = slots.find(x => dkey(x.start_at) === d); return `<button data-day="${d}" aria-pressed="${d === bookDay}">${dayLbl(s.start_at)}</button>`; }).join('')}</div>
      <p class="lbl">Время</p><div class="times" role="group" aria-label="Время">${daySlots.map(s => `<button data-slot="${s.id}" aria-pressed="${s.id === bookSlot}">${time(s.start_at)}</button>`).join('')}</div>
      <label>Что беспокоит <span class="opt">необязательно</span><textarea id="bn" rows="2" maxlength="500" placeholder="Например: головные боли по утрам"></textarea></label>
      <button class="btn p" data-a="book" ${bookSlot ? '' : 'disabled'}>Отправить заявку</button>`
    : `<p>Свободного времени на ближайшие две недели нет. Профессор открывает новые часы каждую неделю. Позвоните, и администратор поставит вас в лист ожидания.</p><a class="btn p" href="tel:${CLINIC_PHONE}">Позвонить в клинику</a>`}</section>
    <p class="fine">К другим врачам клиники на ул. М. Талибджанова, 20А запишет администратор: <a href="tel:${CLINIC_PHONE}">+998 95 475 59 59</a>.</p>`;
}

async function vDiary() {
  const s = store.session(), [obs, cp] = await Promise.all([store.observations(s.patient_id, 30), store.carePlan(s.patient_id)]);
  const today = Object.fromEntries(obs.filter(o => dkey(o.effective_at) === dkey(new Date())).map(o => [o.code, o.value_num ?? o.value_text]));
  const daysFilled = [...new Set(obs.map(o => dkey(o.effective_at)))];
  let streak = 0; for (let i = daysFilled.includes(dkey(new Date())) ? 0 : 1; daysFilled.includes(dkey(dayStart(-i))); i++) streak++;
  const last7 = obs.filter(o => o.code === 'walk_minutes' && new Date(o.effective_at) > dayStart(-6));
  const avgWalk = last7.length ? Math.round(last7.reduce((a, o) => a + +o.value_num, 0) / last7.length) : 0;
  const acts = cp?.activities || [];
  return `<h1>Путь восстановления</h1><p class="lead">Минута в день: отметьте самочувствие, а профессор увидит динамику перед приёмом.</p>
    <section class="card">${pathChart(obs, 30, true)}<div class="stats"><div><b>${streak}</b><span>${streak === 1 ? 'день' : streak > 1 && streak < 5 ? 'дня' : 'дней'} подряд</span></div>
      <div><b>${avgWalk}</b><span>минут ходьбы в среднем за неделю</span></div>${(cp?.goals || []).filter(g => g.code === 'walk_minutes').map(g => `<div><b>${Math.min(100, Math.round(avgWalk / g.target * 100))}%</b><span>от цели: ${esc(g.label.toLowerCase())}</span></div>`).join('')}</div></section>
    <form class="card" id="df"><h2>Как вы сегодня</h2>
      <label><span>Боль <output id="pv">${today.pain ?? 3}</output> из 10</span><input type="range" id="dp" min="0" max="10" value="${today.pain ?? 3}"></label>
      <label>Сколько минут ходили<input type="number" id="dw" inputmode="numeric" min="0" max="600" value="${today.walk_minutes ?? ''}" placeholder="Например, 25"></label>
      <fieldset><legend>Настроение</legend><div class="chips">${MOOD.map((m, i) => `<button type="button" data-mood="${i + 1}" aria-pressed="${+today.mood === i + 1}">${m}</button>`).join('')}</div></fieldset>
      ${acts.length ? `<fieldset><legend>Что сделали из плана</legend>${acts.map((a, i) => `<label class="chk"><input type="checkbox" data-ex="${i}" ${i < (+today.exercises_done || 0) ? 'checked' : ''}> ${esc(a.title)}${a.minutes ? `, ${a.minutes} мин` : ''}</label>`).join('')}</fieldset>` : ''}
      <label>Сон, часов<input type="number" id="ds" inputmode="decimal" min="0" max="24" step="0.5" value="${today.sleep_hours ?? ''}"></label>
      <label>Заметка для профессора <span class="opt">необязательно</span><textarea id="dn" rows="2" maxlength="1000">${esc(today.note ?? '')}</textarea></label>
      <button class="btn p">Сохранить дневник</button></form>`;
}

async function vRecord() {
  const s = store.session(), [enc, meds, pays, ap] = await Promise.all([store.encounters(s.patient_id), store.meds(s.patient_id), store.payments(s.patient_id), store.myAppointments()]);
  const payBtns = p => {
    const out = [];
    if (C.paymeMerchantId) out.push(`<a class="btn p" href="https://checkout.paycom.uz/${btoa(`m=${C.paymeMerchantId};ac.order_id=${p.id};a=${p.amount_uzs * 100};c=${location.href}`)}">Оплатить в Payme</a>`);
    if (C.clickServiceId) out.push(`<a class="btn p" href="https://my.click.uz/services/pay?service_id=${C.clickServiceId}&merchant_id=${C.clickMerchantId}&amount=${p.amount_uzs}&transaction_param=${p.id}&return_url=${encodeURIComponent(location.href)}">Оплатить в Click</a>`);
    return out.length ? `<div class="acts">${out.join('')}</div><p class="fine">Или оплатите на месте наличными либо картой.</p>` : `<p class="fine">Оплата на месте наличными или картой. Онлайн-оплата через Payme и Click появится после подключения кассы клиники.</p>`;
  };
  return `<h1>Медкарта</h1>
    <section class="card"><h2>Осмотры</h2>${enc.length ? enc.map(e => `<details class="enc"><summary><b>${fmt(e.period_start, { day: 'numeric', month: 'long', year: 'numeric' })}</b><span>${esc(e.diagnosis || 'Осмотр')}${e.icd10 ? ` · ${esc(e.icd10)}` : ''}</span></summary>
      ${e.complaint ? `<p><i>Жалобы.</i> ${esc(e.complaint)}</p>` : ''}${e.examination ? `<p><i>Осмотр.</i> ${esc(e.examination)}</p>` : ''}${e.plan ? `<p><i>Рекомендации.</i> ${esc(e.plan)}</p>` : ''}${e.signed_at ? '<p class="fine">Подписано врачом</p>' : ''}</details>`).join('') : '<p class="empty">Записи о приёмах появятся после первого визита.</p>'}</section>
    <section class="card"><h2>Назначения</h2>${meds.filter(m => m.status === 'active').map(m => `<div class="li"><b>${esc(m.medication)}</b><span>${esc(m.dosage)}</span></div>`).join('') || '<p class="empty">Активных назначений нет.</p>'}</section>
    <section class="card"><h2>Оплаты</h2>${pays.map(p => `<div class="li"><b>${sum(p.amount_uzs)}</b><span>${p.status === 'paid' ? `Оплачено ${fmt(p.paid_at || p.created_at, { day: 'numeric', month: 'short' })}` : 'Ожидает оплаты'}</span>${p.status === 'pending' ? payBtns(p) : ''}</div>`).join('') || '<p class="empty">Счетов нет.</p>'}</section>
    <section class="card"><h2>Все записи</h2>${ap.map(a => `<div class="li"><b>${dayLbl(a.start_at)}, ${time(a.start_at)}</b>${pill(a.status)}</div>`).join('') || '<p class="empty">Записей нет.</p>'}</section>`;
}

async function vProfile() {
  const s = store.session(), p = await store.patient(s.patient_id);
  return `<h1>Профиль</h1><form class="card" id="pf"><label>Имя и фамилия<input id="pn" value="${esc(p.full_name)}" autocomplete="name" required></label>
    <label>Дата рождения<input id="pb" type="date" value="${esc(p.birth_date || '')}"></label><p>Телефон: ${esc(p.phone || 'не указан')}</p><button class="btn p">Сохранить</button></form>
    ${installBlock()}${store.mode === 'demo' ? `<button class="btn g wide" data-a="reset">Сбросить демо-данные</button>` : ''}`;
}

// ── Врач ───────────────────────────────────────────────────────────────────
let docDay = 0;
async function vToday() {
  const s = store.session(), list = await store.appointments({ status: ['pending', 'booked', 'arrived', 'fulfilled'], from: dayStart(docDay).toISOString(), to: dayStart(docDay + 1).toISOString(), practitioner_id: s.practitioner_id });
  return `<h1>Приёмы</h1><div class="chips">${[0, 1, 2].map(d => `<button data-dday="${d}" aria-pressed="${d === docDay}">${d === 0 ? 'Сегодня' : d === 1 ? 'Завтра' : dayLbl(dayStart(2))}</button>`).join('')}</div>
    ${list.length ? list.map(a => `<article class="card appt"><p class="t">${time(a.start_at)}</p><div><b>${esc(a.patient?.full_name)}</b>${age(a.patient?.birth_date) ? `<span>${age(a.patient.birth_date)} лет</span>` : ''}
      ${a.note ? `<p>${esc(a.note)}</p>` : ''}${pill(a.status)}<div class="acts"><a class="btn g" href="#/patient/${a.patient_id}">Открыть карту</a>
      ${a.status === 'booked' ? `<button class="btn g" data-st="arrived" data-id="${a.id}">Пациент пришёл</button>` : ''}${['booked', 'arrived'].includes(a.status) ? `<button class="btn g" data-st="fulfilled" data-id="${a.id}">Приём завершён</button>` : ''}</div></div></article>`).join('')
    : `<p class="empty card">На этот день записей нет.</p>`}`;
}

let schedDay = 1;
const GRID = Array.from({ length: 17 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
async function vSchedule() {
  const s = store.session(), from = dayStart(schedDay).toISOString(), to = dayStart(schedDay + 1).toISOString();
  const [slots, appts] = await Promise.all([store.allSlots(s.practitioner_id, from, to), store.appointments({ status: ['pending', 'booked', 'arrived'], from, to, practitioner_id: s.practitioner_id })]);
  const byStart = Object.fromEntries(slots.map(x => [time(x.start_at), x]));
  return `<h1>Расписание</h1><p class="lead">Нажмите на время, чтобы открыть его для записи, и ещё раз, чтобы закрыть. Пациенты видят только открытое время.</p>
    <div class="chips scroll">${Array.from({ length: 14 }, (_, i) => i).map(d => `<button data-sday="${d}" aria-pressed="${d === schedDay}">${d === 0 ? 'Сегодня' : dayLbl(dayStart(d))}</button>`).join('')}</div>
    <section class="card"><div class="grid">${GRID.map(t => { const sl = byStart[t], ap = sl && appts.find(a => a.slot_id === sl.id);
      return `<button class="gc ${sl ? sl.status : 'none'}" data-t="${t}" ${sl ? `data-slot="${sl.id}"` : ''} ${ap ? 'aria-disabled="true"' : ''}><b>${t}</b><span>${ap ? esc(ap.patient?.full_name?.split(' ')[0]) : sl ? (sl.status === 'free' ? 'открыто' : 'занято') : 'закрыто'}</span></button>`; }).join('')}</div>
      <div class="acts"><button class="btn g" data-a="openMorning">Открыть 10:00–13:00 на этот день</button><button class="btn g" data-a="openWeek">То же на 6 дней вперёд</button></div></section>`;
}

let q = '';
async function vPatients() {
  const list = await store.patients(q);
  return `<h1>Пациенты</h1><input class="search" id="ps" type="search" placeholder="Имя или телефон" value="${esc(q)}" aria-label="Поиск пациента">
    <section class="card">${list.map(p => `<a class="li link" href="#/patient/${p.id}"><b>${esc(p.full_name)}</b><span>${esc(p.phone || '')}${age(p.birth_date) ? ` · ${age(p.birth_date)} лет` : ''}</span></a>`).join('') || '<p class="empty">Никого не нашли.</p>'}</section>`;
}

let encDraft = null;
async function vPatient(id) {
  const s = store.session(), staffDoc = s.role === 'practitioner';
  const [p, obs, enc, meds, cp] = await Promise.all([store.patient(id), store.observations(id, 30), store.encounters(id), store.meds(id), store.carePlan(id)]);
  if (!p) return '<p class="empty card">Пациент не найден.</p>';
  const notes = obs.filter(o => o.code === 'note' && o.value_text).slice(-3).reverse();
  const open = enc.find(e => !e.signed_at);
  const d = encDraft?.patient_id === id ? encDraft : open || null;
  const fld = (k, l, rows = 2) => `<label>${l}<textarea data-e="${k}" rows="${rows}">${esc(d?.[k] || '')}</textarea></label>`;
  return `<a class="back" href="#/${s.role === 'admin' ? 'patients' : 'today'}">Назад</a><h1>${esc(p.full_name)}</h1>
    <p class="lead">${age(p.birth_date) ? age(p.birth_date) + ' лет · ' : ''}<a href="tel:${esc(p.phone)}">${esc(p.phone || '')}</a></p>
    <section class="card"><h2>Путь восстановления, 30 дней</h2>${pathChart(obs, 30, true)}${notes.map(n => `<blockquote>«${esc(n.value_text)}»<cite>${fmt(n.effective_at, { day: 'numeric', month: 'short' })}</cite></blockquote>`).join('')}</section>
    ${staffDoc ? `<form class="card" id="ef"><h2>${d?.id ? 'Осмотр (черновик)' : 'Новый осмотр'}</h2>${fld('complaint', 'Жалобы')}${fld('anamnesis', 'Анамнез')}${fld('examination', 'Неврологический статус', 3)}
      <div class="two"><label>Диагноз<input data-e="diagnosis" value="${esc(d?.diagnosis || '')}"></label><label>Код МКБ-10<input data-e="icd10" value="${esc(d?.icd10 || '')}" placeholder="I69.3" pattern="[A-Z][0-9]{2}(\\.[0-9]{1,2})?"></label></div>
      ${fld('plan', 'Рекомендации для пациента', 3)}<div class="acts"><button class="btn g" data-a="saveEnc">Сохранить черновик</button><button class="btn p" data-a="signEnc">Подписать осмотр</button></div>
      <p class="fine">После подписи осмотр нельзя изменить. Пациент увидит его в своей медкарте.</p></form>` : ''}
    <section class="card"><h2>История осмотров</h2>${enc.filter(e => e.signed_at).map(e => `<details class="enc"><summary><b>${fmt(e.period_start, { day: 'numeric', month: 'short', year: 'numeric' })}</b><span>${esc(e.diagnosis || '')} ${esc(e.icd10 || '')}</span></summary>${['complaint', 'anamnesis', 'examination', 'plan'].filter(k => e[k]).map(k => `<p>${esc(e[k])}</p>`).join('')}</details>`).join('') || '<p class="empty">Подписанных осмотров нет.</p>'}</section>
    <section class="card"><h2>Назначения</h2>${meds.map(m => `<div class="li"><b>${esc(m.medication)}</b><span>${esc(m.dosage)}${m.status !== 'active' ? ' · отменено' : ''}</span>${staffDoc && m.status === 'active' ? `<button class="btn g sm" data-a="stopMed" data-id="${m.id}">Отменить</button>` : ''}</div>`).join('') || '<p class="empty">Назначений нет.</p>'}
      ${staffDoc ? `<form id="mf" class="two"><input id="mm" placeholder="Препарат или процедура" required><input id="md" placeholder="Как принимать" required><button class="btn g">Добавить назначение</button></form>` : ''}</section>
    ${staffDoc ? `<form class="card" id="cf"><h2>План восстановления</h2><p class="fine">Пациент видит план на главной и отмечает выполнение в дневнике.</p>
      <div id="acts">${(cp?.activities || [{ title: '', minutes: '' }]).map(a => `<div class="two act"><input data-at value="${esc(a.title)}" placeholder="Упражнение"><input data-am type="number" min="0" value="${esc(a.minutes ?? '')}" placeholder="Минут"></div>`).join('')}</div>
      <button type="button" class="btn g sm" data-a="addAct">Добавить упражнение</button>
      <label>Цель по ходьбе, минут в день<input id="cg" type="number" min="0" value="${esc((cp?.goals || []).find(g => g.code === 'walk_minutes')?.target ?? 30)}"></label>
      <button class="btn p">Сохранить план</button></form>` : ''}`;
}

// ── Администратор ──────────────────────────────────────────────────────────
const cancelArm = new Set();
async function vRequests() {
  const list = await store.appointments({ status: 'pending' });
  pendingCount = list.length;
  return `<h1>Заявки</h1><p class="lead">Позвоните пациенту, уточните жалобы и подтвердите время. Пациент сразу увидит подтверждение в кабинете.</p>
    ${list.map(a => `<article class="card appt"><p class="t">${dayLbl(a.start_at)}<br>${time(a.start_at)}</p><div><b>${esc(a.patient?.full_name)}</b><span class="src">${SOURCE[a.source] || a.source}</span>
      ${a.note ? `<p>${esc(a.note)}</p>` : ''}<div class="acts"><a class="btn g" href="tel:${esc(a.patient?.phone)}">Позвонить ${esc(a.patient?.phone)}</a>
      <button class="btn p" data-a="confirm" data-id="${a.id}">Подтвердить</button><button class="btn g" data-a="cancel" data-id="${a.id}">${cancelArm.has(a.id) ? 'Точно отклонить?' : 'Отклонить'}</button></div></div></article>`).join('')
    || `<p class="empty card">Новых заявок нет. Как только пациент выберет время на сайте, в кабинете или в Telegram, заявка появится здесь.</p>`}`;
}

async function vAll() {
  const [list, svcs] = await Promise.all([store.appointments({ status: ['pending', 'booked', 'arrived', 'fulfilled'], from: dayStart(-1).toISOString(), to: dayStart(8).toISOString() }), store.services()]);
  const cons = svcs.find(s => s.code === 'consult-prof');
  const groups = {}; list.forEach(a => (groups[dkey(a.start_at)] ||= []).push(a));
  return `<h1>Все записи</h1>${Object.entries(groups).map(([, arr]) => `<section class="card"><h2>${cap(dayLong(arr[0].start_at))}</h2>${arr.map(a => `<div class="li"><b>${time(a.start_at)} · ${esc(a.patient?.full_name)}</b>${pill(a.status)}
      ${['booked', 'arrived', 'fulfilled'].includes(a.status) ? `<form class="pay" data-appt="${a.id}"><input type="number" min="1000" step="1000" placeholder="${cons?.price_uzs ? 'Сумма' : 'Сумма, сум'}" value="${cons?.price_uzs ?? ''}" aria-label="Сумма счёта"><button class="btn g sm">Выставить счёт</button></form>` : ''}</div>`).join('')}</section>`).join('') || '<p class="empty card">На ближайшую неделю записей нет.</p>'}`;
}

async function vPayments() {
  const list = await store.payments();
  return `<h1>Оплаты</h1><section class="card">${list.map(p => `<div class="li"><b>${esc(p.patient?.full_name)} · ${sum(p.amount_uzs)}</b><span>${p.status === 'paid' ? `оплачено, ${{ cash: 'наличные', card: 'карта', payme: 'Payme', click: 'Click' }[p.method]}` : p.status === 'pending' ? 'ждёт оплаты' : p.status}</span>
    ${p.status === 'pending' ? `<div class="acts"><button class="btn g sm" data-paid="cash" data-id="${p.id}">Оплачено наличными</button><button class="btn g sm" data-paid="card" data-id="${p.id}">Оплачено картой</button></div>` : ''}</div>`).join('') || '<p class="empty">Счетов пока нет.</p>'}</section>`;
}

async function vJournal() {
  const list = await store.audit();
  const A = { C: 'создано', U: 'изменено', D: 'удалено' }, T = { appointment: 'запись', encounter: 'осмотр', payment: 'оплата', patient: 'карта пациента', medication_request: 'назначение' };
  return `<h1>Журнал</h1><p class="lead">Кто и когда менял записи, осмотры и оплаты. Журнал нельзя редактировать.</p><section class="card">${list.map(e => `<div class="li"><b>${T[e.entity] || e.entity}: ${A[e.action] || e.action}${e.detail?.status_to ? ` → ${STATUS[e.detail.status_to] || e.detail.status_to}` : ''}</b><span>${fmt(e.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>`).join('') || '<p class="empty">Пока пусто.</p>'}</section>`;
}

// ── Маршруты ───────────────────────────────────────────────────────────────
const VIEWS = { home: vHome, book: vBook, diary: vDiary, record: vRecord, profile: vProfile, today: vToday, schedule: vSchedule, patients: vPatients, requests: vRequests, all: vAll, payments: vPayments, journal: vJournal };
const ALLOW = { patient: ['home', 'book', 'diary', 'record', 'profile'], practitioner: ['today', 'schedule', 'patients', 'patient'], admin: ['requests', 'all', 'payments', 'patients', 'patient', 'journal'] };

async function render() {
  const s = store.session();
  if (!s) { app.innerHTML = vLogin(); return; }
  if (s.role === 'admin') pendingCount = (await store.appointments({ status: 'pending' }).catch(() => [])).length;
  let [route, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (!ALLOW[s.role].includes(route)) { route = ALLOW[s.role][0]; history.replaceState(null, '', '#/' + route); }
  try {
    const html = route === 'patient' ? await vPatient(arg) : await VIEWS[route]();
    const y = scrollY; app.innerHTML = shell(html, route === 'patient' ? 'patients' : route);
    if (render.same === location.hash) scrollTo(0, y); render.same = location.hash;
  } catch (e) { app.innerHTML = shell(`<p class="empty card">${esc(errText(e))}</p>`, route); }
}

// ── События ────────────────────────────────────────────────────────────────
app.addEventListener('click', async e => {
  const t = e.target.closest('button, [data-a]'); if (!t) return;
  const d = t.dataset, s = store.session();
  if (d.demo) return act(t, () => store.demoLogin(d.demo).then(() => { location.hash = '#/'; }));
  if (d.day) { bookDay = d.day; bookSlot = null; return render(); }
  if (d.slot && t.closest('.times')) { bookSlot = d.slot; return render(); }
  if (d.dday) { docDay = +d.dday; return render(); }
  if (d.sday) { schedDay = +d.sday; return render(); }
  if (d.mood) { t.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === t)); return; }
  if (d.st) return act(t, () => store.setStatus(d.id, d.st), d.st === 'arrived' ? 'Отмечено: пациент в клинике' : 'Приём завершён');
  if (d.paid) return act(t, () => store.markPaid(d.id, d.paid), 'Оплата принята');
  if (t.classList.contains('gc')) {
    if (t.getAttribute('aria-disabled') === 'true') return toast('На это время записан пациент. Отменить запись можно в разделе «Приёмы».', true);
    if (d.slot) return act(t, () => store.deleteSlot(d.slot), `${d.t} закрыто`);
    return act(t, () => store.openSlots([at(schedDay, d.t)]), `${d.t} открыто для записи`);
  }
  switch (d.a) {
    case 'logout': await store.logout(); location.hash = ''; return render();
    case 'rephone': codeSent = false; return render();
    case 'install': if (installEvt) { installEvt.prompt(); installEvt = null; } return;
    case 'reset': return act(t, () => store.resetDemo(), 'Демо-данные восстановлены');
    case 'book': {
      const p = await store.patient(s.patient_id);
      return act(t, async () => { await store.requestAppointment(bookSlot, p.full_name, p.phone, $('#bn').value, TG ? 'telegram' : 'app'); bookSlot = null; location.hash = '#/home'; }, 'Заявка отправлена. Администратор позвонит и подтвердит время.');
    }
    case 'cancel':
      if (s.role === 'admin' && !cancelArm.has(d.id)) { cancelArm.add(d.id); return render(); }
      if (s.role === 'patient' && t.textContent !== 'Точно отменить?') { t.textContent = 'Точно отменить?'; return; }
      return act(t, () => store.cancel(d.id, s.role === 'admin' ? 'Отклонено администратором' : 'Отменено пациентом'), 'Запись отменена, время снова свободно');
    case 'confirm': return act(t, () => store.confirm(d.id), 'Запись подтверждена');
    case 'openMorning': case 'openWeek': {
      const days = d.a === 'openWeek' ? Array.from({ length: 6 }, (_, i) => schedDay + i) : [schedDay];
      const starts = days.flatMap(dd => ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30'].map(hm => at(dd, hm))).filter(x => new Date(x) > new Date());
      return act(t, async () => toast(`Открыто окон: ${await store.openSlots(starts)}`));
    }
    case 'saveEnc': case 'signEnc': {
      e.preventDefault(); const f = $('#ef'), id = location.hash.split('/')[2];
      const vals = Object.fromEntries([...f.querySelectorAll('[data-e]')].map(i => [i.dataset.e, i.value.trim() || null]));
      if (vals.icd10 && !/^[A-Z][0-9]{2}(\.[0-9]{1,2})?$/.test(vals.icd10)) return toast('Код МКБ-10 выглядит как I69.3', true);
      const open = (await store.encounters(id)).find(x => !x.signed_at);
      return act(t, async () => { const saved = await store.saveEncounter({ ...(open ? { id: open.id } : {}), patient_id: id, ...vals }); encDraft = null; if (d.a === 'signEnc') await store.signEncounter(saved.id || open.id); }, d.a === 'signEnc' ? 'Осмотр подписан и виден пациенту' : 'Черновик сохранён');
    }
    case 'stopMed': return act(t, () => store.stopMed(d.id), 'Назначение отменено');
    case 'addAct': $('#acts').insertAdjacentHTML('beforeend', '<div class="two act"><input data-at placeholder="Упражнение"><input data-am type="number" min="0" placeholder="Минут"></div>'); return;
  }
});

app.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, s = store.session(), btn = f.querySelector('button:not([type=button])');
  if (f.id === 'lf') {
    if (!codeSent) {
      loginPhone = $('#lp').value; if (!normalizePhone(loginPhone)) return toast(ERR.phone_invalid, true);
      return act(btn, async () => { const r = await store.sendCode(loginPhone); codeHint = r?.hint || ''; codeSent = true; });
    }
    return act(btn, async () => { await store.verifyCode(loginPhone, $('#lc').value.trim()); codeSent = false; location.hash = '#/'; });
  }
  if (f.id === 'df') {
    const list = [{ code: 'pain', value_num: +$('#dp').value }];
    const w = $('#dw').value, sl = $('#ds').value, n = $('#dn').value.trim(), mood = f.querySelector('[data-mood][aria-pressed=true]');
    if (w !== '') list.push({ code: 'walk_minutes', value_num: +w });
    if (sl !== '') list.push({ code: 'sleep_hours', value_num: +sl });
    if (mood) list.push({ code: 'mood', value_num: +mood.dataset.mood });
    const ex = f.querySelectorAll('[data-ex]'); if (ex.length) list.push({ code: 'exercises_done', value_num: f.querySelectorAll('[data-ex]:checked').length });
    if (n) list.push({ code: 'note', value_text: n });
    return act(btn, () => store.addObservations(s.patient_id, list), 'Записано. Профессор увидит это перед приёмом.');
  }
  if (f.id === 'pf') return act(btn, () => store.updatePatient(s.patient_id, { full_name: $('#pn').value.trim(), birth_date: $('#pb').value || null }), 'Сохранено');
  if (f.id === 'mf') return act(btn, () => store.addMed({ patient_id: location.hash.split('/')[2], medication: $('#mm').value.trim(), dosage: $('#md').value.trim() }), 'Назначение добавлено');
  if (f.id === 'cf') {
    const pid = location.hash.split('/')[2], cp = await store.carePlan(pid);
    const activities = [...f.querySelectorAll('.act')].map(r => ({ title: r.querySelector('[data-at]').value.trim(), minutes: +r.querySelector('[data-am]').value || null })).filter(a => a.title);
    const g = +$('#cg').value;
    return act(btn, () => store.saveCarePlan({ ...(cp ? { id: cp.id } : { patient_id: pid, title: 'План восстановления' }), activities, goals: g ? [{ code: 'walk_minutes', target: g, label: `Ходьба ${g} минут в день` }] : [] }), 'План сохранён, пациент его видит');
  }
  if (f.classList.contains('pay')) {
    const amount = +f.querySelector('input').value; if (!amount) return toast('Укажите сумму', true);
    return act(btn, () => store.issuePayment(f.dataset.appt, amount), 'Счёт выставлен, пациент видит его в кабинете');
  }
});

app.addEventListener('input', e => {
  if (e.target.id === 'dp') $('#pv').textContent = e.target.value;
  if (e.target.id === 'ps') { q = e.target.value; clearTimeout(app.qt); app.qt = setTimeout(async () => { await render(); const i = $('#ps'); i.focus(); i.setSelectionRange(q.length, q.length); }, 250); }
  if (e.target.closest('#ef')) encDraft = { patient_id: location.hash.split('/')[2], ...Object.fromEntries([...$('#ef').querySelectorAll('[data-e]')].map(i => [i.dataset.e, i.value])) };
});

addEventListener('hashchange', render);

// ── Старт ──────────────────────────────────────────────────────────────────
(async () => {
  if (store.fromRedirect && location.hash.includes('access_token')) await store.fromRedirect(location.hash).catch(() => toast('Вход через Google не удался', true));
  if (TG && !store.session()) await store.telegramLogin(TG.initData).catch(() => toast('Вход через Telegram не удался', true));
  if (location.hash.includes('tgWebApp')) history.replaceState(null, '', location.pathname);
  await render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
