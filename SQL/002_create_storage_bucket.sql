-- Migration: create_storage_bucket
-- Description: 创建 assets 存储桶 + Storage RLS 策略
-- Date: 2026-02-25

-- 创建 assets bucket（私有，需鉴权访问）
insert into storage.buckets (id, name, public)
values ('assets', 'assets', false)
on conflict (id) do nothing;

-- Storage RLS: 用户只能操作自己路径下的对象
-- 路径格式: user/<uid>/yyyy/mm/<asset_id>.<ext>

create policy "users can upload own assets"
  on storage.objects for insert
  with check (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = 'user'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "users can read own assets"
  on storage.objects for select
  using (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = 'user'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "users can delete own assets"
  on storage.objects for delete
  using (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = 'user'
    and (storage.foldername(name))[2] = auth.uid()::text
  );
