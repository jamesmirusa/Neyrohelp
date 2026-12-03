-- Транзакции Click (Prepare → Complete). Доступ только у сервера.
create table public.click_transaction (
  id bigint generated always as identity primary key,       -- merchant_prepare_id / merchant_confirm_id
  click_trans_id bigint unique not null,
  payment_id uuid not null references public.payment(id),
  amount_uzs integer not null,
  state text not null default 'prepared' check (state in ('prepared','completed','cancelled')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.click_transaction enable row level security;

-- Администратор выставляет счёт на приём; пациент видит его в кабинете и платит онлайн или на месте
create function public.issue_payment(p_appointment uuid, p_amount integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.appointment; pid uuid;
begin
  if not public.has_role('admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into a from public.appointment where id = p_appointment;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.payment(appointment_id, patient_id, amount_uzs, method) values (a.id, a.patient_id, p_amount, 'cash') returning id into pid;
  return pid;
end $$;
revoke all on function public.issue_payment(uuid, integer) from public;
grant execute on function public.issue_payment(uuid, integer) to authenticated;
