-- Tenant-scoped product image storage bucket and RLS policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  2097152,
  array['image/webp', 'image/png', 'image/jpeg', 'image/avif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gs_product_images_public_read on storage.objects;
create policy gs_product_images_public_read
on storage.objects for select
to public
using (bucket_id = 'product-images');

drop policy if exists gs_product_images_tenant_insert on storage.objects;
create policy gs_product_images_tenant_insert
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.global_stock_can_write(((storage.foldername(name))[1])::uuid, 'inventory')
);

drop policy if exists gs_product_images_tenant_update on storage.objects;
create policy gs_product_images_tenant_update
on storage.objects for update
to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.global_stock_can_write(((storage.foldername(name))[1])::uuid, 'inventory')
);

drop policy if exists gs_product_images_tenant_delete on storage.objects;
create policy gs_product_images_tenant_delete
on storage.objects for delete
to authenticated
using (
  bucket_id = 'product-images'
  and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and public.global_stock_can_write(((storage.foldername(name))[1])::uuid, 'inventory')
);
