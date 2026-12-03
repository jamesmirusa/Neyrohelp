# Платформа Neyrohelp

Кабинеты пациента, профессора и администратора, запись с подтверждением, дневник «Путь восстановления», медкарта, оплата.

## Что где лежит

| Папка | Что внутри |
|---|---|
| `app/` | Кабинет: веб-приложение, которое ставится на телефон одним касанием и открывается внутри Telegram |
| `platform/supabase/migrations/` | База данных: таблицы в формате FHIR, правила доступа (RLS), функции записи |
| `platform/supabase/functions/` | Серверные функции: вход через Telegram, SMS через Eskiz, оплата Payme и Click, ключ для голосового помощника Gemini Live |
| `platform/supabase/tests/` | Проверка правил доступа на локальном PostgreSQL |

Пока в `app/config.js` не указан адрес базы, кабинет работает в демо-режиме: данные хранятся только на устройстве, заявки в клинику не уходят.

## Что нужно от клиники для запуска

1. **База — Supabase Cloud, регион Frankfurt (eu-central-1), тариф Pro ($25/мес).** С 27 марта 2026 года (закон ЗРУ-1125) хранить в Узбекистане обязательно только биометрические и генетические данные и данные абонентов связи. Остальные данные можно хранить в странах из списка Кабмина (постановление № 415, в нём страны ЕС). Поэтому в базе нет биометрии и результатов генетических анализов. Отдельная организация Supabase для клиники: ежедневные копии 7 дней, проект не засыпает.
2. **Eskiz.uz** — аккаунт и одобренный шаблон: «Код для входа в Neyrohelp: {код}. Никому его не сообщайте.»
3. **Telegram-бот** — создать через @BotFather, указать адрес кабинета как Mini App.
4. **Google** — OAuth-клиент в Google Cloud, если нужен вход через Google.
5. **Payme и Click** — договоры и кассы; адреса уведомлений: `/functions/v1/payme` и `/functions/v1/click`.
7. **Голосовой помощник на Gemini Live** — ключ Google AI Studio с включённой оплатой (около 2 центов за минуту разговора; на бесплатном уровне Google использует разговоры для обучения, для пациентов это не подходит). Ключ — секрет `GEMINI_API_KEY`, затем в `app/config.js` поставить `voice: 'gemini'`.
6. **Сотрудники** — почта администратора и профессора: им выдаются роли `admin` и `practitioner`.

## Запуск

```bash
supabase link --project-ref <проект>
supabase db push                       # миграции 0001–0003
supabase functions deploy telegram-auth sms-eskiz payme click gemini-live-token --no-verify-jwt
supabase secrets set TELEGRAM_BOT_TOKEN=… ESKIZ_EMAIL=… ESKIZ_PASSWORD=… SEND_SMS_HOOK_SECRET=… PAYME_KEY=… CLICK_SECRET_KEY=… CLICK_SERVICE_ID=… GEMINI_API_KEY=…
```

Затем: Auth → Hooks → Send SMS → функция `sms-eskiz`; включить вход по телефону; заполнить `app/config.js`.

Роли сотрудников (SQL Editor):

```sql
insert into user_role values ('<id администратора>', 'admin');
insert into user_role values ('<id профессора>', 'practitioner');
update practitioner set user_id = '<id профессора>' where full_name like 'Эльбек%';
```

## Проверка правил доступа

```bash
psql -f platform/supabase/tests/supabase_stub.sql -f platform/supabase/migrations/0001_init.sql \
     -f platform/supabase/migrations/0002_seed.sql -f platform/supabase/migrations/0003_click.sql \
     -f platform/supabase/tests/rls_test.sql
```

Тест проверяет: гость видит только свободное время и не видит чужих записей; одно время нельзя занять дважды; пациент видит только свою карту и пишет только в свой дневник; подтверждать может только администратор или врач; подписанный осмотр не меняется; все изменения попадают в журнал.

Серверные функции и режим подключения к базе в кабинете написаны по документации Supabase, Telegram, Eskiz, Payme и Click. Их нужно проверить на тестовом проекте с ключами клиники.
