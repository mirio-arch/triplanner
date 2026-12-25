-- Triplanner ana ekran widget'ı (iPhone, Scriptable).
-- Supabase panelinde SQL Editor'ü aç, bu dosyanın tamamını yapıştır ve Run'a bas.
-- Tekrar çalıştırmak zararsızdır. push.sql'den sonra çalıştır (ülke saatleri oradaki push_tz tablosundan gelir).
--
-- Widget, uygulamada oluşturulan kişiye özel bir bağlantı anahtarıyla yalnız şunları okur:
-- yaklaşan (ya da sürmekte olan) gezinin adı, tarihleri, gün sayısı ve sıradaki ulaşım.
-- Anahtar kaldırılınca widget hiçbir şey okuyamaz.

create table if not exists public.widget_tokens (
  token      text primary key check (length(token) >= 48),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  email      text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  created_at timestamptz not null default now(),
  used_at    timestamptz
);
alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon, authenticated;

-- Yeni anahtar: kişinin eski anahtarı silinir (eski widget çalışmayı bırakır)
create or replace function public.widget_token_new() returns text
language plpgsql security definer set search_path = public as $$
declare tok text;
begin
  if auth.uid() is null then raise exception 'giriş gerekli'; end if;
  delete from public.widget_tokens where user_id = auth.uid();
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.widget_tokens (token, user_id, email) values (tok, auth.uid(), lower(coalesce(auth.jwt() ->> 'email', '')));
  return tok;
end $$;

create or replace function public.widget_token_revoke() returns void
language sql security definer set search_path = public as $$
  delete from public.widget_tokens where user_id = auth.uid();
$$;

-- Bağlı mı, en son ne zaman okundu
create or replace function public.widget_token_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when count(*) = 0 then null else jsonb_build_object('created_at', max(created_at), 'used_at', max(used_at)) end
  from public.widget_tokens where user_id = auth.uid();
$$;

-- Kapak görselleri: uygulama gezinin çizimini (ya da kapak fotoğrafını) çizip buraya koyar, widget arka plan yapar.
-- Klasör adı kişinin anahtarından türetilir (anahtarın kendisi adreste görünmez); yalnız sahibi yazabilir.
create or replace function public.widget_folder(tok text) returns text
language sql immutable as $$ select left(encode(sha256(convert_to(tok, 'UTF8')), 'hex'), 32) $$;

-- Kişinin kendi klasörü. Anahtar tablosu kullanıcılara kapalı olduğu için kurallar tabloya doğrudan bakamaz;
-- bakarsa bütün fotoğraf yüklemeleri de "permission denied" ile durur.
create or replace function public.widget_my_folder() returns text
language sql stable security definer set search_path = public as $$
  select public.widget_folder(token) from public.widget_tokens where user_id = auth.uid() order by created_at desc limit 1;
$$;
revoke execute on function public.widget_my_folder() from anon, public;
grant execute on function public.widget_my_folder() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('widget', 'widget', true, 1048576, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg', 'image/png'];

drop policy if exists "widget kapak oku" on storage.objects;
drop policy if exists "widget kapak ekle" on storage.objects;
drop policy if exists "widget kapak guncelle" on storage.objects;
drop policy if exists "widget kapak sil" on storage.objects;
create policy "widget kapak oku" on storage.objects for select to authenticated
  using (bucket_id = 'widget' and (storage.foldername(name))[1] = public.widget_my_folder());
create policy "widget kapak ekle" on storage.objects for insert to authenticated
  with check (bucket_id = 'widget' and (storage.foldername(name))[1] = public.widget_my_folder());
create policy "widget kapak guncelle" on storage.objects for update to authenticated
  using (bucket_id = 'widget' and (storage.foldername(name))[1] = public.widget_my_folder())
  with check (bucket_id = 'widget' and (storage.foldername(name))[1] = public.widget_my_folder());
create policy "widget kapak sil" on storage.objects for delete to authenticated
  using (bucket_id = 'widget' and (storage.foldername(name))[1] = public.widget_my_folder());

-- Widget'ın okuduğu tek şey
create or replace function public.widget_data(tok text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w record; t record; nxt jsonb; today text := to_char(now() at time zone 'Europe/Istanbul', 'YYYY-MM-DD');
begin
  select * into w from public.widget_tokens where token = tok;
  if not found then return jsonb_build_object('error', 'token'); end if;
  update public.widget_tokens set used_at = now() where token = tok and (used_at is null or used_at < now() - interval '5 minutes');

  -- bitmemiş gezilerden başlangıcı en yakın olan
  select tr.id, tr.data into t
  from public.trips tr
  where (tr.owner = w.user_id or exists (select 1 from public.trip_members m where m.trip_id = tr.id and m.email = w.email))
    and coalesce(tr.data ->> 'end', '') ~ '^\d{4}-\d{2}-\d{2}$' and tr.data ->> 'end' >= today
  order by tr.data ->> 'start' asc nulls last
  limit 1;
  if not found then return jsonb_build_object('trip', null); end if;

  -- sıradaki ulaşım: günlere yerleşmiş yolculuklardan saati geçmemiş ilki
  with d as (
    select day ->> 'date' as dt, iid, t.data -> 'items' -> iid as it, o1, o2
    from jsonb_array_elements(case when jsonb_typeof(t.data -> 'days') = 'array' then t.data -> 'days' else '[]'::jsonb end) with ordinality as x(day, o1)
    cross join lateral jsonb_array_elements_text(case when jsonb_typeof(day -> 'items') = 'array' then day -> 'items' else '[]'::jsonb end) with ordinality as y(iid, o2)
    where coalesce(day ->> 'date', '') ~ '^\d{4}-\d{2}-\d{2}$' and day ->> 'date' >= to_char((now() at time zone 'Europe/Istanbul') - interval '1 day', 'YYYY-MM-DD')
  ), p as (
    select d.*, regexp_match(coalesce(it ->> 'time', ''), '(\d{1,2})[:.](\d{2})') as hm,
      (regexp_match(coalesce(it ->> 'time', ''), '(?:^|[^A-Za-z])(KKTC|[A-Z]{2})\s*$'))[1] as zc,
      coalesce(nullif(it ->> 'mode', ''),
        case when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(uçuş|uçak|flight|stanbul →|→ .?stanbul)' then 'plane'
             when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'sınır' then 'border'
             when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(bolt|taksi)' then 'taxi'
             when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* '(otobüs|city bus|marshrutka|minibüs)' then 'bus'
             when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'tren' then 'train'
             when (coalesce(it ->> 'title', '') || ' ' || coalesce(it ->> 'note', '')) ~* 'yürü' then 'walk'
             else 'car' end) as m
    from d where it is not null and it ->> 'cat' = 'ulasim'
  ), q as (
    select p.*, case when p.hm is not null and p.hm[1]::int < 24 and p.hm[2]::int < 60
      then ((p.dt || ' ' || lpad(p.hm[1], 2, '0') || ':' || p.hm[2])::timestamp at time zone coalesce(z.tz, 'Europe/Istanbul')) end as at
    from p left join public.push_tz z on z.code = p.zc
  )
  select jsonb_build_object(
      'title', coalesce(nullif(q.it ->> 'title', ''), 'Yolculuk'), 'mode', q.m,
      'from', nullif(q.it ->> 'origin', ''), 'to', nullif(q.it ->> 'dest', ''),
      'fromCode', nullif(q.it ->> 'fromCode', ''), 'toCode', nullif(q.it ->> 'toCode', ''),
      'date', q.dt, 'time', case when q.hm is not null then lpad(q.hm[1], 2, '0') || ':' || q.hm[2] end, 'zone', q.zc,
      'at', q.at, 'carrier', nullif(q.it ->> 'carrier', ''), 'code', nullif(q.it ->> 'code', ''))
    into nxt
  from q
  where (q.at is not null and q.at > now()) or (q.at is null and q.dt >= today)
  order by q.dt, q.at nulls last, q.o1, q.o2
  limit 1;

  return jsonb_build_object('trip', jsonb_build_object(
      'id', t.id, 'name', coalesce(nullif(t.data ->> 'name', ''), 'Gezi'),
      'cover', public.widget_folder(tok) || '/' || t.id,
      'start', t.data ->> 'start', 'end', t.data ->> 'end',
      'days', case when jsonb_typeof(t.data -> 'days') = 'array' then jsonb_array_length(t.data -> 'days') else 0 end),
    'next', nxt, 'today', today);
end $$;

revoke execute on function public.widget_token_new() from anon, public;
revoke execute on function public.widget_token_revoke() from anon, public;
revoke execute on function public.widget_token_info() from anon, public;
grant execute on function public.widget_token_new() to authenticated;
grant execute on function public.widget_token_revoke() to authenticated;
grant execute on function public.widget_token_info() to authenticated;
grant execute on function public.widget_data(text) to anon, authenticated;

select 'widget hazır' as durum;
