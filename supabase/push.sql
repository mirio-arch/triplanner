-- Triplanner: telefona bildirim
-- Supabase panelinde SQL Editor'ü aç, bu dosyanın tamamını yapıştır ve Run'a bas.
-- Tekrar çalıştırmak zararsızdır (güncellemeden sonra yeniden çalıştırman yeterli). Sıra fark etmez.
-- Bildirim biçimi: başlıkta kimin ve hangi geziden, altında mesajın kendisi. iPhone araya kendi "from Triplanner" satırını ekler.
--
-- Ne zaman bildirim gider:
--   1) sohbete yeni mesaj gelince (yazan hariç herkese)
--   2) biri harcama, plan ya da yolculuk ekleyince (ekleyen hariç)
--   3) uçuştan 3 saat, diğer yolculuklardan (saati esnek olanlar hariç) ve "1 saat önce hatırlat" işaretli planlardan 1 saat önce

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- 1) Bildirim alan cihazlar -------------------------------------------------
create table if not exists public.push_subs (
  endpoint   text primary key check (endpoint ~ '^https://' and char_length(endpoint) < 1000),
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null check (char_length(p256dh) between 40 and 200),
  auth       text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;

-- Cihaz kaydı yalnızca bu iki fonksiyonla: herkes sadece kendi adına kaydeder ve siler.
create or replace function public.save_push_sub(ep text, key text, sec text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'giriş gerekli'; end if;
  delete from public.push_subs where endpoint = ep;
  insert into public.push_subs (endpoint, user_id, p256dh, auth) values (ep, auth.uid(), key, sec);
end $$;
create or replace function public.remove_push_sub(ep text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = ep and user_id = auth.uid()
$$;
revoke execute on function public.save_push_sub(text, text, text), public.remove_push_sub(text) from anon, public;
grant execute on function public.save_push_sub(text, text, text), public.remove_push_sub(text) to authenticated;

-- 2) Gönderilecek bildirimler ---------------------------------------------
create table if not exists public.push_queue (
  id         bigserial primary key,
  trip_id    text,
  actor      uuid,
  title      text not null,
  body       text not null,
  url        text not null default '',
  tag        text not null default '',
  dedup      text unique,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);
create index if not exists push_queue_waiting on public.push_queue (id) where sent_at is null;
alter table public.push_queue enable row level security;
revoke all on public.push_queue from anon, authenticated;

-- Ülkelerin saat dilimi (hatırlatma saatini doğru hesaplamak için)
create table if not exists public.push_tz (code text primary key, tz text not null);
alter table public.push_tz enable row level security;
revoke all on public.push_tz from anon, authenticated;
insert into public.push_tz (code, tz) values
('TR','Europe/Istanbul'),
('KKTC','Asia/Famagusta'),
('GE','Asia/Tbilisi'),
('AZ','Asia/Baku'),
('AM','Asia/Yerevan'),
('GR','Europe/Athens'),
('BG','Europe/Sofia'),
('RO','Europe/Bucharest'),
('RS','Europe/Belgrade'),
('BA','Europe/Sarajevo'),
('ME','Europe/Podgorica'),
('MK','Europe/Skopje'),
('AL','Europe/Tirane'),
('XK','Europe/Belgrade'),
('HR','Europe/Zagreb'),
('SI','Europe/Ljubljana'),
('HU','Europe/Budapest'),
('AT','Europe/Vienna'),
('CZ','Europe/Prague'),
('SK','Europe/Bratislava'),
('PL','Europe/Warsaw'),
('DE','Europe/Berlin'),
('NL','Europe/Amsterdam'),
('BE','Europe/Brussels'),
('FR','Europe/Paris'),
('ES','Europe/Madrid'),
('PT','Europe/Lisbon'),
('IT','Europe/Rome'),
('CH','Europe/Zurich'),
('GB','Europe/London'),
('IE','Europe/Dublin'),
('DK','Europe/Copenhagen'),
('SE','Europe/Stockholm'),
('NO','Europe/Oslo'),
('FI','Europe/Helsinki'),
('IS','Atlantic/Reykjavik'),
('EE','Europe/Tallinn'),
('LV','Europe/Riga'),
('LT','Europe/Vilnius'),
('MT','Europe/Malta'),
('CY','Asia/Nicosia'),
('RU','Europe/Moscow'),
('UA','Europe/Kyiv'),
('AE','Asia/Dubai'),
('QA','Asia/Qatar'),
('SA','Asia/Riyadh'),
('OM','Asia/Muscat'),
('JO','Asia/Amman'),
('LB','Asia/Beirut'),
('EG','Africa/Cairo'),
('IR','Asia/Tehran'),
('MA','Africa/Casablanca'),
('TN','Africa/Tunis'),
('TZ','Africa/Dar_es_Salaam'),
('KE','Africa/Nairobi'),
('ZA','Africa/Johannesburg'),
('UZ','Asia/Tashkent'),
('KZ','Asia/Almaty'),
('KG','Asia/Bishkek'),
('IN','Asia/Kolkata'),
('LK','Asia/Colombo'),
('MV','Indian/Maldives'),
('NP','Asia/Kathmandu'),
('TH','Asia/Bangkok'),
('VN','Asia/Ho_Chi_Minh'),
('ID','Asia/Makassar'),
('MY','Asia/Kuala_Lumpur'),
('SG','Asia/Singapore'),
('PH','Asia/Manila'),
('CN','Asia/Shanghai'),
('HK','Asia/Hong_Kong'),
('JP','Asia/Tokyo'),
('KR','Asia/Seoul'),
('US','America/New_York'),
('CA','America/Toronto'),
('MX','America/Mexico_City'),
('CU','America/Havana'),
('BR','America/Sao_Paulo'),
('AR','America/Argentina/Buenos_Aires'),
('PE','America/Lima'),
('CO','America/Bogota'),
('AU','Australia/Sydney'),
('NZ','Pacific/Auckland')
on conflict (code) do update set tz = excluded.tz;

-- 3) Gönderici fonksiyonu dürt ---------------------------------------------
create or replace function public.push_kick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(url := 'https://yadgnuhsqchrdqwiptix.supabase.co/functions/v1/push', body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 10000);
exception when others then null;
end $$;

-- Gönderici bunları kullanır (yalnızca veritabanının kendisi çağırabilir)
create or replace function public.push_take(lim int default 40) returns setof public.push_queue
language sql security definer set search_path = public as $$
  update public.push_queue set sent_at = now()
  where id in (select id from public.push_queue where sent_at is null and created_at > now() - interval '1 day' order by id limit lim for update skip locked)
  returning *
$$;
create or replace function public.push_targets(tid text, act uuid) returns table (endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth from public.push_subs s join auth.users u on u.id = s.user_id
  where (act is null or s.user_id <> act)
    and (exists (select 1 from public.trips t where t.id = tid and t.owner = s.user_id)
      or exists (select 1 from public.trip_members m where m.trip_id = tid and m.email = lower(u.email)))
$$;
create or replace function public.push_drop(ep text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = ep
$$;
revoke execute on function public.push_kick(), public.push_take(int), public.push_targets(text, uuid), public.push_drop(text) from anon, authenticated, public;

-- 4) Sohbete mesaj gelince ---------------------------------------------------
create or replace function public.push_on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare tname text;
begin
  select coalesce(nullif(data ->> 'name', ''), 'Gezi') into tname from public.trips where id = new.trip_id;
  insert into public.push_queue (trip_id, actor, title, body, url, tag)
  values (new.trip_id, new.author, left(coalesce(nullif(new.author_name, ''), 'Biri') || ', ' || coalesce(tname, 'Gezi'), 80),
    left(case when new.body <> '' then new.body else 'Bir şey paylaştı' end, 180),
    '#sohbet-' || new.trip_id, 'sohbet-' || new.trip_id);
  perform public.push_kick();
  return new;
exception when others then return new;
end $$;
drop trigger if exists push_message on public.trip_messages;
create trigger push_message after insert on public.trip_messages for each row execute function public.push_on_message();

-- 5) Harcama, plan ya da yolculuk eklenince -----------------------------------
-- Uygulama her eklemeyi gezinin "activity" listesine yazar; yeni kayıtlar bildirime dönüşür.
create or replace function public.push_on_trip() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb; n int := 0; olds text[]; tname text := coalesce(nullif(new.data ->> 'name', ''), 'Gezi');
begin
  if jsonb_typeof(new.data -> 'activity') is distinct from 'array' then return new; end if;
  select coalesce(array_agg(x ->> 'id'), '{}') into olds
    from jsonb_array_elements(case when jsonb_typeof(old.data -> 'activity') = 'array' then old.data -> 'activity' else '[]'::jsonb end) x;
  for a in select x from jsonb_array_elements(new.data -> 'activity') x limit 20 loop
    exit when n >= 5;
    if (a ->> 'kind') in ('expense', 'plan', 'transit') and not ((a ->> 'id') = any (olds))
       and coalesce(a ->> 'at', '') ~ '^\d{4}-\d{2}-\d{2}T' and (a ->> 'at')::timestamptz > now() - interval '1 hour' then
      insert into public.push_queue (trip_id, actor, title, body, url, dedup)
      values (new.id,
        case when coalesce(a ->> 'by', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (a ->> 'by')::uuid end,
        left(coalesce(nullif(a ->> 'byName', ''), 'Biri') || ', ' || tname, 80),
        left(upper(left(coalesce(a ->> 'text', ''), 1)) || substr(coalesce(a ->> 'text', ''), 2), 180),
        '#' || new.id || '-' || case a ->> 'kind' when 'expense' then 'harcamalar' when 'transit' then 'ulasim' else 'tarihler' end,
        'akis:' || new.id || ':' || (a ->> 'id'))
      on conflict (dedup) do nothing;
      n := n + 1;
    end if;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return new;
exception when others then return new;
end $$;
drop trigger if exists push_trip on public.trips;
create trigger push_trip after update of data on public.trips for each row execute function public.push_on_trip();

-- 6) Hatırlatmalar (10 dakikada bir bakılır) -----------------------------------
create or replace function public.push_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; c int;
begin
  for r in
    with d as (
      select t.id as trip_id, coalesce(nullif(t.data ->> 'name', ''), 'Gezi') as tname, day ->> 'date' as dt, iid, t.data -> 'items' -> iid as it
      from public.trips t
      cross join lateral jsonb_array_elements(case when jsonb_typeof(t.data -> 'days') = 'array' then t.data -> 'days' else '[]'::jsonb end) day
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(day -> 'items') = 'array' then day -> 'items' else '[]'::jsonb end) iid
      where coalesce(t.data ->> 'end', '') >= to_char(now() - interval '1 day', 'YYYY-MM-DD')
        and coalesce(t.data ->> 'start', '') <= to_char(now() + interval '1 day', 'YYYY-MM-DD')
        and coalesce(day ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$'
        and day ->> 'date' between to_char(now() - interval '1 day', 'YYYY-MM-DD') and to_char(now() + interval '1 day', 'YYYY-MM-DD')
    ), p0 as (
      select d.*, regexp_match(coalesce(it ->> 'time', ''), '(\d{1,2})[:.](\d{2})') as hm,
        (regexp_match(coalesce(it ->> 'time', ''), '(?:^|[^A-Za-z])(KKTC|[A-Z]{2})\s*$'))[1] as zc,
        /* yolculuğun türü: kayıtta yoksa uygulamadaki gibi başlıktan tahmin edilir */
        coalesce(nullif(it ->> 'mode', ''), case when it ->> 'cat' = 'ulasim' then
          case when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(uçuş|uçak|flight|stanbul →|→ .?stanbul)' then 'plane'
               when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'sınır' then 'border'
               when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(bolt|taksi)' then 'taxi'
               when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(otobüs|city bus|marshrutka|minibüs)' then 'bus'
               when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'tren' then 'train'
               when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'yürü' then 'walk'
               else 'car' end end) as m
      from d where it is not null
    ), pl as (
      select p0.*,
        /* saati esnek yolculuğa (yürüyüş, taksi, araç) hatırlatma gitmez; esnek işareti kaldırılırsa 1 saat önce gider */
        case when p0.m in ('taxi', 'walk', 'car', 'border') and coalesce(p0.it ->> 'flex', 'true') = 'true' then null
             when p0.m = 'plane' then interval '3 hours'
             when p0.m is not null then interval '1 hour'
             when coalesce(p0.it ->> 'critical', 'false') = 'true' then interval '1 hour' end as lead
      from p0
    ), q as (
      select p.*, ((p.dt || ' ' || lpad(p.hm[1], 2, '0') || ':' || p.hm[2])::timestamp at time zone coalesce(z.tz, 'Europe/Istanbul')) as at
      from pl p left join public.push_tz z on z.code = p.zc
      where p.lead is not null and p.hm is not null and p.hm[1]::int < 24 and p.hm[2]::int < 60
    )
    select * from q where now() >= q.at - q.lead and now() < q.at - q.lead + interval '30 minutes'
  loop
    insert into public.push_queue (trip_id, actor, title, body, url, tag, dedup)
    values (r.trip_id, null, r.tname,
      case when r.m = 'plane' then 'Uçuşuna 3 saat kaldı: ' else '1 saat sonra: ' end
        || '“' || left(coalesce(nullif(r.it ->> 'title', ''), 'Plan'), 100) || '”, ' || lpad(r.hm[1], 2, '0') || ':' || r.hm[2],
      '#' || r.trip_id || '-' || case when r.m is not null then 'ulasim' else 'tarihler' end,
      'hatirlat-' || r.iid,
      'hatirlat:' || r.trip_id || ':' || r.iid || ':' || r.dt || ':' || coalesce(r.it ->> 'time', ''))
    on conflict (dedup) do nothing;
    get diagnostics c = row_count; n := n + c;
  end loop;
  delete from public.push_queue where created_at < now() - interval '7 days';
  if n > 0 then perform public.push_kick(); end if;
end $$;
revoke execute on function public.push_reminders() from anon, authenticated, public;

select cron.unschedule(jobid) from cron.job where jobname = 'triplanner-hatirlatma';
select cron.schedule('triplanner-hatirlatma', '*/10 * * * *', 'select public.push_reminders()');
