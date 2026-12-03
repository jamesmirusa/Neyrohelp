-- Справочники клиники и предложенные цены (уровень «эксперт», Ташкент, декабрь 2026).
insert into public.location(code, name, address, kind) values
  ('babura22', 'Консультации и обследования', 'Ташкент, ул. Бобура, 22', 'outpatient'),
  ('talib20a', 'Клиника и стационар', 'Ташкент, ул. М. Талибджанова, 20А', 'inpatient');

insert into public.practitioner(full_name, title, specialty, location_id, adults_only)
select v.n, v.t, v.s, l.id, v.a from (values
  ('Эльбек Миршавкатович Мирджураев', 'Профессор, д. м. н.', 'Невролог', 'babura22', true),
  ('Гузальхан Набиевна Мирджураева', 'д. м. н.', 'Кардиолог', 'talib20a', false),
  ('Наргиза Миршавкатовна Норматова', 'д. м. н., доцент', 'Офтальмолог', 'talib20a', false)
) v(n, t, s, loc, a) join public.location l on l.code = v.loc;

insert into public.healthcare_service(code, name, category, location_id, price_uzs, duration_min)
select v.c, v.n, v.k, l.id, v.p, v.d from (values
  ('consult-prof', 'Консультация профессора', 'consultation', 'babura22', null::int, 30),
  ('eeg', 'ЭЭГ', 'diagnostic', 'babura22', 350000, 40),
  ('echo-es', 'Эхо-ЭС', 'diagnostic', 'babura22', 150000, 20),
  ('doppler', 'Допплерография сосудов головы и шеи', 'diagnostic', 'babura22', 400000, 30),
  ('physio', 'Физиотерапия, сеанс', 'therapy', 'talib20a', 80000, 30),
  ('ward-std', 'Палата «Стандарт», сутки', 'inpatient', 'talib20a', 650000, null),
  ('ward-comfort', 'Палата «Комфорт», сутки', 'inpatient', 'talib20a', 900000, null),
  ('ward-lux', 'Палата «Люкс», сутки', 'inpatient', 'talib20a', 1400000, null),
  ('rehab-stroke-10', 'Восстановление после инсульта, 10 дней', 'inpatient', 'talib20a', 8000000, null)
) v(c, n, k, loc, p, d) join public.location l on l.code = v.loc;
