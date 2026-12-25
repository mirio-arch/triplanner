-- Kişinin kendi klasörü. Anahtar tablosu kullanıcılara kapalı olduğu için kurallar tabloya doğrudan bakamaz;
-- bakarsa bütün fotoğraf yüklemeleri de "permission denied" ile durur.
create or replace function public.widget_my_folder() returns text
language sql stable security definer set search_path = public as $$
  select public.widget_folder(token) from public.widget_tokens where user_id = auth.uid() order by created_at desc limit 1;
$$;
revoke execute on function public.widget_my_folder() from anon, public;
grant execute on function public.widget_my_folder() to authenticated;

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

select 'fotoğraf düzeltildi' as durum;
