\set ON_ERROR_STOP 1
insert into auth.users(id,email,phone) values
 ('00000000-0000-0000-0000-00000000000a','admin@x',null),
 ('00000000-0000-0000-0000-00000000000b','prof@x',null),
 ('00000000-0000-0000-0000-00000000000c',null,'998901112233'),
 ('00000000-0000-0000-0000-00000000000d',null,'998907778899');
insert into public.user_role values ('00000000-0000-0000-0000-00000000000a','admin'),('00000000-0000-0000-0000-00000000000b','practitioner');
update public.practitioner set user_id='00000000-0000-0000-0000-00000000000b' where specialty='Невролог';

-- профессор открывает время
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select public.open_slots(array[current_date+1, current_date+2], array['10:00'::time,'10:30','11:00']) as opened;
reset role;

select id as s1 from public.slot order by start_at limit 1 \gset
-- гость с сайта видит свободное время и оставляет заявку
set role anon; select set_config('request.jwt.claim.sub','',false);
select count(*) as free_visible_to_guest from public.slot;
select public.request_appointment(:'s1'::uuid, 'Иван Петров', '+998 90 111-22-33', 'болит спина') as appt;
select count(*) as guest_sees_appointments from public.appointment;
select count(*) as guest_sees_patients from public.patient;
\set ON_ERROR_STOP 0
select public.request_appointment(:'s1'::uuid, 'Ольга Ким', '+998901112244') as must_fail_slot_taken;
\set ON_ERROR_STOP 1
do $$ begin perform public.request_appointment((select id from public.slot where status='free' order by start_at limit 1), 'Петя', '12345'); raise exception 'should fail';
exception when others then raise notice 'bad phone blocked: %', sqlerrm; end $$;
reset role;

-- пациент входит по SMS, карта связывается по номеру
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select set_config('request.jwt.claims','{"phone":"998901112233"}',false);
select public.claim_patient() is not null as claimed;
select count(*) as patient_sees_own_appts from public.appointment;
insert into public.observation(patient_id, code, value_num) values (public.my_patient_id(), 'pain', 4);
do $$ begin insert into public.observation(patient_id, code, value_num) values (gen_random_uuid(), 'pain', 1); raise exception 'should fail';
exception when others then raise notice 'foreign diary blocked: %', sqlerrm; end $$;
reset role;

-- чужой пациент ничего не видит
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000d',false);
select set_config('request.jwt.claims','{"phone":"998907778899"}',false);
select count(*) as stranger_sees_appts, (select count(*) from public.observation) as stranger_sees_obs from public.appointment;
do $$ begin perform public.confirm_appointment((select id from public.appointment limit 1)); raise exception 'should fail';
exception when others then raise notice 'stranger confirm blocked: %', sqlerrm; end $$;
reset role;

-- администратор подтверждает
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select set_config('request.jwt.claims','{}',false);
select public.confirm_appointment(id) from public.appointment where status='pending';
select status from public.appointment;
reset role;

-- пациент отменяет, время снова свободно
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select public.cancel_appointment((select id from public.appointment limit 1), 'не смогу');
reset role;
select a.status, s.status as slot_status from public.appointment a join public.slot s on s.id=a.slot_id;

-- подписанный осмотр нельзя менять
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
insert into public.encounter(patient_id, practitioner_id, diagnosis, icd10, signed_at)
  select id, public.my_practitioner_id(), 'Дорсопатия', 'M54.5', now() from public.patient limit 1;
update public.encounter set diagnosis = 'изменено';
select 'signed_stays='||diagnosis from public.encounter;
reset role;
select action, entity, detail from public.audit_event order by id;
