insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('mp-catalogue','mp-catalogue',false,2097152,array['image/jpeg']);
create policy mp_catalogue_photo_lecture on storage.objects for select to authenticated
using (bucket_id='mp-catalogue' and (public.mp_est_admin_igc() or exists(
 select 1 from public.mp_catalogue_produits p where p.statut='publie'
 and p.photo_url='https://gtiupaovsgspnjbsqear.supabase.co/storage/v1/object/authenticated/mp-catalogue/'||storage.objects.name)));
create policy mp_catalogue_photo_ajout on storage.objects for insert to authenticated
with check (bucket_id='mp-catalogue' and public.mp_est_admin_igc() and name ~ '^[a-f0-9-]{36}[.]jpg$');
create policy mp_catalogue_photo_nettoyage on storage.objects for delete to authenticated
using (bucket_id='mp-catalogue' and public.mp_est_admin_igc() and not exists(
 select 1 from public.mp_catalogue_produits p where p.photo_url='https://gtiupaovsgspnjbsqear.supabase.co/storage/v1/object/authenticated/mp-catalogue/'||storage.objects.name));
