-- Migration: create_business_tables
-- Description: 创建 6 张业务表 + 索引 + RLS 策略
-- Date: 2026-02-25

-- 1. assets: 参考图资产
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_bucket text not null default 'assets',
  storage_path text not null,
  mime text not null,
  size_bytes bigint not null default 0,
  width int,
  height int,
  sha256 text,
  created_at timestamptz not null default now()
);

-- 2. conversations: 会话
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'text2img',
  title text not null default '',
  status text not null default 'running' check (status in ('running','finished','failed')),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

-- 3. messages: 消息
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content_text text not null default '',
  content_json jsonb,
  usage_json jsonb,
  created_at timestamptz not null default now()
);

-- 4. favorites: 收藏
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, message_id)
);

-- 5. presets: 预设
create table public.presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '',
  mode text not null default 'text2img',
  controls_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 6. usage_events: 用量审计（预留）
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  event_type text not null check (event_type in ('generation','chat')),
  cost_json jsonb,
  created_at timestamptz not null default now()
);

-- 索引
create index idx_conversations_user_last on public.conversations(user_id, last_message_at desc);
create index idx_messages_conv_created on public.messages(conversation_id, created_at);
create index idx_favorites_user_created on public.favorites(user_id, created_at desc);
create index idx_assets_user_created on public.assets(user_id, created_at desc);

-- RLS
alter table public.assets enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.favorites enable row level security;
alter table public.presets enable row level security;
alter table public.usage_events enable row level security;

-- assets RLS
create policy "users can select own assets"
  on public.assets for select using (user_id = auth.uid());
create policy "users can insert own assets"
  on public.assets for insert with check (user_id = auth.uid());
create policy "users can delete own assets"
  on public.assets for delete using (user_id = auth.uid());

-- conversations RLS
create policy "users can select own conversations"
  on public.conversations for select using (user_id = auth.uid());
create policy "users can insert own conversations"
  on public.conversations for insert with check (user_id = auth.uid());
create policy "users can update own conversations"
  on public.conversations for update using (user_id = auth.uid());
create policy "users can delete own conversations"
  on public.conversations for delete using (user_id = auth.uid());

-- messages RLS
create policy "users can select own messages"
  on public.messages for select using (user_id = auth.uid());
create policy "users can insert own messages"
  on public.messages for insert with check (user_id = auth.uid());
create policy "users can update own messages"
  on public.messages for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- favorites RLS
create policy "users can select own favorites"
  on public.favorites for select using (user_id = auth.uid());
create policy "users can insert own favorites"
  on public.favorites for insert with check (user_id = auth.uid());
create policy "users can delete own favorites"
  on public.favorites for delete using (user_id = auth.uid());

-- presets RLS
create policy "users can select own presets"
  on public.presets for select using (user_id = auth.uid());
create policy "users can insert own presets"
  on public.presets for insert with check (user_id = auth.uid());
create policy "users can update own presets"
  on public.presets for update using (user_id = auth.uid());
create policy "users can delete own presets"
  on public.presets for delete using (user_id = auth.uid());

-- usage_events RLS
create policy "users can select own usage_events"
  on public.usage_events for select using (user_id = auth.uid());
