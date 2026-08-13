-- 允许用户更新自己的助手消息（用于 PATCH content_json 写入分镜关键帧 URL）
-- 在已有库上执行一次；新建库可合并进 001

create policy "users can update own messages"
  on public.messages for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
