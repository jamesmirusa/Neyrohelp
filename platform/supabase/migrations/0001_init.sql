-- Neyrohelp: медицинская платформа клиники.
-- Имена таблиц повторяют ресурсы FHIR R4: Patient, Practitioner, Location, HealthcareService,
-- Slot, Appointment, Encounter, Observation, CarePlan, MedicationRequest, Consent, AuditEvent.
-- Все таблицы закрыты RLS; запись к врачу идёт только через функции ниже.

create extension if not exists pgcrypto;

-- ── Справочники ──────────────────────────────────────────────────────────────
create table public.location (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                 -- babura22 | talib20a
  name text not null,
  address text not null,
  kind text not null check (kind in ('outpatient','inpatient'))
);

create table public.practitioner (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  title text,                                -- «Профессор», «д. м. н.»
  specialty text not null,
  location_id uuid references public.location(id),
  adults_only boolean not null default false,
  active boolean not null default true
);

create table public.healthcare_service (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  category text not null check (category in ('consultation','diagnostic','therapy','inpatient')),
  location_id uuid references public.location(id),
  price_uzs integer check (price_uzs >= 0),  -- null = цену называет администратор
  price_is_from boolean not null default true,
  duration_min integer,
  active boolean not null default true
);

-- ── Люди и роли ─────────────────────────────────────────────────────────────
create table public.user_role (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','practitioner')),
  primary key (user_id, role)
);

create table public.patient (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  phone text unique check (phone ~ '^\+998[0-9]{9}$'),
  telegram_id bigint unique,
  birth_date date,
  sex text check (sex in ('male','female')),
  created_at timestamptz not null default now()
);

create table public.consent (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patient(id) on delete cascade,
  kind text not null check (kind in ('privacy','data_processing','telemedicine')),
  version text not null,
  accepted_at timestamptz not null default now()
);

-- ── Расписание и записи ────────────────────────────────────────────────────
create table public.slot (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.practitioner(id) on delete cascade,
  location_id uuid not null references public.location(id),
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'free' check (status in ('free','busy','busy-unavailable')),
  unique (practitioner_id, start_at),
  check (end_at > start_at)
);
create index slot_free_idx on public.slot (practitioner_id, start_at) where status = 'free';

create table public.appointment (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid references public.slot(id) on delete set null,
  patient_id uuid not null references public.patient(id) on delete cascade,
  practitioner_id uuid not null references public.practitioner(id),
  service_id uuid references public.healthcare_service(id),
  -- pending: ждёт звонка администратора; booked: подтверждена
  status text not null default 'pending'
    check (status in ('pending','booked','arrived','fulfilled','cancelled','noshow')),
  source text not null default 'site' check (source in ('site','app','telegram','phone','admin','voice')),
  start_at timestamptz not null,
  note text check (char_length(note) <= 500),
  confirmed_by uuid references auth.users(id),
  confirmed_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now()
);
create unique index appointment_one_per_slot on public.appointment (slot_id) where status not in ('cancelled','noshow');
create index appointment_patient_idx on public.appointment (patient_id, start_at desc);
create index appointment_status_idx on public.appointment (status, start_at);

-- ── Медицинская карта ──────────────────────────────────────────────────────
create table public.encounter (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references public.appointment(id) on delete set null,
  patient_id uuid not null references public.patient(id) on delete cascade,
  practitioner_id uuid not null references public.practitioner(id),
  location_id uuid references public.location(id),
  class text not null default 'AMB' check (class in ('AMB','IMP')),   -- амбулаторно | стационар
  status text not null default 'in-progress' check (status in ('planned','in-progress','finished','cancelled')),
  period_start timestamptz not null default now(),
  period_end timestamptz,
  complaint text,
  anamnesis text,
  examination text,
  diagnosis text,
  icd10 text check (icd10 ~ '^[A-Z][0-9]{2}(\.[0-9]{1,2})?$'),
  plan text,
  ward text,                                  -- палата при стационаре
  signed_at timestamptz
);
create index encounter_patient_idx on public.encounter (patient_id, period_start desc);

create table public.observation (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patient(id) on delete cascade,
  encounter_id uuid references public.encounter(id) on delete set null,
  code text not null check (code in ('pain','walk_minutes','mood','sleep_hours','bp_sys','bp_dia','pulse','exercises_done','note')),
  value_num numeric,
  value_text text check (char_length(value_text) <= 1000),
  effective_at timestamptz not null default now(),
  source text not null default 'patient' check (source in ('patient','staff','device')),
  author uuid references auth.users(id) default auth.uid(),
  check (value_num is not null or value_text is not null)
);
create index observation_patient_idx on public.observation (patient_id, code, effective_at desc);

create table public.care_plan (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patient(id) on delete cascade,
  practitioner_id uuid not null references public.practitioner(id),
  title text not null,
  status text not null default 'active' check (status in ('draft','active','completed','revoked')),
  period_start date not null default current_date,
  period_end date,
  activities jsonb not null default '[]'::jsonb,   -- [{title, per_day, minutes}]
  goals jsonb not null default '[]'::jsonb         -- [{code, target, label}]
);

create table public.medication_request (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patient(id) on delete cascade,
  encounter_id uuid references public.encounter(id) on delete set null,
  practitioner_id uuid not null references public.practitioner(id),
  medication text not null,
  dosage text not null,
  status text not null default 'active' check (status in ('active','completed','stopped')),
  authored_at timestamptz not null default now()
);

-- ── Оплата ─────────────────────────────────────────────────────────────────
create table public.payment (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references public.appointment(id) on delete set null,
  patient_id uuid not null references public.patient(id),
  amount_uzs integer not null check (amount_uzs > 0),
  method text not null check (method in ('cash','card','payme','click')),
  status text not null default 'pending' check (status in ('pending','paid','cancelled','refunded')),
  provider_txn_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  unique (method, provider_txn_id)
);

-- Состояния транзакций Payme (протокол Merchant API)
create table public.payme_transaction (
  payme_id text primary key,
  payment_id uuid not null references public.payment(id),
  amount_tiyin bigint not null,
  state smallint not null default 1,         -- 1 создана, 2 проведена, -1/-2 отменена
  create_time bigint not null,
  perform_time bigint not null default 0,
  cancel_time bigint not null default 0,
  reason smallint
);

-- ── Журнал доступа ─────────────────────────────────────────────────────────
create table public.audit_event (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  action text not null,                      -- C | U | D
  entity text not null,
  entity_id uuid,
  detail jsonb
);

-- ── Помощники для правил доступа ──────────────────────────────────────────
create function public.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_role where user_id = auth.uid() and role = r)
$$;
create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_role where user_id = auth.uid())
$$;
create function public.my_patient_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.patient where user_id = auth.uid()
$$;
create function public.my_practitioner_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.practitioner where user_id = auth.uid()
$$;

-- ── RLS ────────────────────────────────────────────────────────────────────
alter table public.location enable row level security;
alter table public.practitioner enable row level security;
alter table public.healthcare_service enable row level security;
alter table public.user_role enable row level security;
alter table public.patient enable row level security;
alter table public.consent enable row level security;
alter table public.slot enable row level security;
alter table public.appointment enable row level security;
alter table public.encounter enable row level security;
alter table public.observation enable row level security;
alter table public.care_plan enable row level security;
alter table public.medication_request enable row level security;
alter table public.payment enable row level security;
alter table public.payme_transaction enable row level security;
alter table public.audit_event enable row level security;

-- открытые справочники
create policy "read locations" on public.location for select using (true);
create policy "read practitioners" on public.practitioner for select using (active or public.is_staff());
create policy "read services" on public.healthcare_service for select using (active or public.is_staff());
create policy "admin services" on public.healthcare_service for all using (public.has_role('admin')) with check (public.has_role('admin'));
create policy "admin practitioners" on public.practitioner for all using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "own roles" on public.user_role for select using (user_id = auth.uid() or public.has_role('admin'));
create policy "admin roles" on public.user_role for all using (public.has_role('admin')) with check (public.has_role('admin'));

-- пациент видит только себя; персонал видит всех
create policy "patient self read" on public.patient for select using (user_id = auth.uid() or public.is_staff());
create policy "patient self update" on public.patient for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "staff patients" on public.patient for all using (public.is_staff()) with check (public.is_staff());

create policy "consent read" on public.consent for select using (patient_id = public.my_patient_id() or public.is_staff());
create policy "consent give" on public.consent for insert with check (patient_id = public.my_patient_id());

-- свободные слоты видны всем, чтобы выбрать время; врач управляет своими
create policy "free slots" on public.slot for select using (status = 'free' and start_at > now() or public.is_staff());
create policy "own slots" on public.slot for all
  using (practitioner_id = public.my_practitioner_id() or public.has_role('admin'))
  with check (practitioner_id = public.my_practitioner_id() or public.has_role('admin'));

create policy "appointments read" on public.appointment for select using (
  patient_id = public.my_patient_id() or practitioner_id = public.my_practitioner_id() or public.has_role('admin'));
create policy "appointments staff" on public.appointment for update using (
  practitioner_id = public.my_practitioner_id() or public.has_role('admin'));

create policy "encounter read" on public.encounter for select using (patient_id = public.my_patient_id() or public.is_staff());
create policy "encounter write" on public.encounter for all using (public.is_staff()) with check (public.is_staff());
-- подписанный осмотр больше не меняется
create policy "encounter unsigned only" on public.encounter as restrictive for update using (signed_at is null);

create policy "obs read" on public.observation for select using (patient_id = public.my_patient_id() or public.is_staff());
create policy "obs patient diary" on public.observation for insert with check (
  (patient_id = public.my_patient_id() and source = 'patient') or public.is_staff());
create policy "obs staff" on public.observation for update using (public.is_staff());

create policy "careplan read" on public.care_plan for select using (patient_id = public.my_patient_id() or public.is_staff());
create policy "careplan write" on public.care_plan for all using (public.is_staff()) with check (public.is_staff());
create policy "medreq read" on public.medication_request for select using (patient_id = public.my_patient_id() or public.is_staff());
create policy "medreq write" on public.medication_request for all using (public.is_staff()) with check (public.is_staff());

create policy "payment read" on public.payment for select using (patient_id = public.my_patient_id() or public.has_role('admin'));
create policy "payment admin" on public.payment for all using (public.has_role('admin')) with check (public.has_role('admin'));
-- payme_transaction: только сервер (service role), правил для клиентов нет

create policy "audit admin" on public.audit_event for select using (public.has_role('admin'));

-- ── Журнал изменений медкарты и записей ────────────────────────────────────
create function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_event(action, entity, entity_id, detail)
  values (left(tg_op, 1), tg_table_name,
          coalesce((case when tg_op = 'DELETE' then old.id else new.id end), null),
          case when tg_op = 'UPDATE' then jsonb_build_object('status_from', to_jsonb(old)->>'status', 'status_to', to_jsonb(new)->>'status') end);
  return coalesce(new, old);
end $$;
create trigger audit_patient after insert or update or delete on public.patient for each row execute function public.audit();
create trigger audit_appointment after insert or update or delete on public.appointment for each row execute function public.audit();
create trigger audit_encounter after insert or update or delete on public.encounter for each row execute function public.audit();
create trigger audit_medreq after insert or update or delete on public.medication_request for each row execute function public.audit();
create trigger audit_payment after insert or update or delete on public.payment for each row execute function public.audit();

-- ── Функции записи ─────────────────────────────────────────────────────────
-- Заявка на приём: доступна без входа (сайт, голосовой помощник) и из кабинета.
create function public.request_appointment(p_slot uuid, p_name text, p_phone text, p_note text default null, p_source text default 'site')
returns uuid
language plpgsql security definer set search_path = public as $$
declare s public.slot; pid uuid; aid uuid; ph text;
begin
  ph := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if ph !~ '^\+998[0-9]{9}$' then raise exception 'phone_invalid' using errcode = '22023'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'name_required' using errcode = '22023'; end if;
  if p_source not in ('site','app','telegram','voice') then raise exception 'source_invalid' using errcode = '22023'; end if;

  select * into s from public.slot where id = p_slot for update;
  if not found or s.status <> 'free' or s.start_at <= now() then raise exception 'slot_taken' using errcode = 'P0001'; end if;

  -- пациент из кабинета или по номеру телефона
  pid := public.my_patient_id();
  if pid is null then
    select id into pid from public.patient where phone = ph;
    if pid is null then
      insert into public.patient(full_name, phone) values (trim(p_name), ph) returning id into pid;
    end if;
  end if;
  if (select count(*) from public.appointment where patient_id = pid and status = 'pending') >= 3 then
    raise exception 'too_many_pending' using errcode = 'P0001';
  end if;

  update public.slot set status = 'busy' where id = s.id;
  insert into public.appointment(slot_id, patient_id, practitioner_id, status, source, start_at, note)
  values (s.id, pid, s.practitioner_id, 'pending', p_source, s.start_at, nullif(trim(p_note), ''))
  returning id into aid;
  return aid;
end $$;

-- Подтверждение после звонка администратора
create function public.confirm_appointment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.has_role('admin') or exists (select 1 from public.appointment where id = p_id and practitioner_id = public.my_practitioner_id())) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.appointment set status = 'booked', confirmed_by = auth.uid(), confirmed_at = now()
  where id = p_id and status = 'pending';
  if not found then raise exception 'not_pending' using errcode = 'P0001'; end if;
end $$;

-- Отмена: пациентом не позже чем за 2 часа, персоналом в любое время. Слот снова свободен.
create function public.cancel_appointment(p_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a public.appointment;
begin
  select * into a from public.appointment where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if public.has_role('admin') or a.practitioner_id = public.my_practitioner_id() then null;
  elsif a.patient_id = public.my_patient_id() then
    if a.start_at - now() < interval '2 hours' then raise exception 'too_late' using errcode = 'P0001'; end if;
  else raise exception 'forbidden' using errcode = '42501';
  end if;
  if a.status not in ('pending','booked') then raise exception 'not_active' using errcode = 'P0001'; end if;
  update public.appointment set status = 'cancelled', cancel_reason = p_reason where id = p_id;
  update public.slot set status = 'free' where id = a.slot_id and start_at > now();
end $$;

-- Профессор открывает время пакетом: даты × времена
create function public.open_slots(p_dates date[], p_times time[], p_minutes integer default 30, p_location text default 'babura22')
returns integer
language plpgsql security definer set search_path = public as $$
declare pr uuid := public.my_practitioner_id(); loc uuid; n integer := 0; d date; t time;
begin
  if pr is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into loc from public.location where code = p_location;
  foreach d in array p_dates loop
    foreach t in array p_times loop
      insert into public.slot(practitioner_id, location_id, start_at, end_at)
      values (pr, loc, (d + t) at time zone 'Asia/Tashkent', (d + t + make_interval(mins => p_minutes)) at time zone 'Asia/Tashkent')
      on conflict (practitioner_id, start_at) do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end $$;

-- После входа по SMS: связать карту, заведённую по номеру телефона, с аккаунтом
create function public.claim_patient(p_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare ph text := '+' || ltrim(coalesce(auth.jwt()->>'phone', ''), '+'); pid uuid;
begin
  if auth.uid() is null then raise exception 'auth_required' using errcode = '42501'; end if;
  pid := public.my_patient_id();
  if pid is not null then return pid; end if;
  if ph ~ '^\+998[0-9]{9}$' then
    update public.patient set user_id = auth.uid() where phone = ph and user_id is null returning id into pid;
  end if;
  if pid is null then
    insert into public.patient(user_id, full_name, phone)
    values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Пациент'), case when ph ~ '^\+998[0-9]{9}$' then ph end)
    returning id into pid;
  end if;
  return pid;
end $$;

-- ── Права на вызов ─────────────────────────────────────────────────────────
revoke all on function public.request_appointment(uuid, text, text, text, text) from public;
grant execute on function public.request_appointment(uuid, text, text, text, text) to anon, authenticated;
revoke all on function public.confirm_appointment(uuid) from public;
grant execute on function public.confirm_appointment(uuid) to authenticated;
revoke all on function public.cancel_appointment(uuid, text) from public;
grant execute on function public.cancel_appointment(uuid, text) to authenticated;
revoke all on function public.open_slots(date[], time[], integer, text) from public;
grant execute on function public.open_slots(date[], time[], integer, text) to authenticated;
revoke all on function public.claim_patient(text) from public;
grant execute on function public.claim_patient(text) to authenticated;
