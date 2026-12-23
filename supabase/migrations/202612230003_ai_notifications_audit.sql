-- BizPilot AI — Stage 1 schema (part 3)
-- Notifications, AI conversation storage, and tenant audit logs.

create type public.ai_message_role as enum ('system', 'user', 'assistant', 'tool');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_type_length check (char_length(btrim(type)) between 1 and 80),
  constraint notifications_title_length check (char_length(btrim(title)) between 1 and 200),
  constraint notifications_body_length check (char_length(btrim(body)) between 1 and 4000)
);

create index notifications_business_user_created_idx
  on public.notifications (business_id, user_id, created_at desc);
create index notifications_business_user_unread_idx
  on public.notifications (business_id, user_id)
  where read_at is null;

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint ai_conversations_title_length check (char_length(btrim(title)) between 1 and 160),
  constraint ai_conversations_business_id_unique unique (business_id, id)
);

create index ai_conversations_business_user_updated_idx
  on public.ai_conversations (business_id, user_id, updated_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid not null,
  role public.ai_message_role not null,
  content text not null,
  token_count integer,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint ai_messages_content_not_empty check (char_length(btrim(content)) > 0),
  constraint ai_messages_token_count_non_negative check (token_count is null or token_count >= 0),
  constraint ai_messages_conversation_same_business_fk
    foreign key (business_id, conversation_id) references public.ai_conversations (business_id, id)
    on delete cascade
);

create index ai_messages_business_conversation_created_idx
  on public.ai_messages (business_id, conversation_id, created_at);
create index ai_messages_conversation_id_idx on public.ai_messages (conversation_id);

-- Tenant-scoped audit trail. Append-only: no UPDATE/DELETE privileges or policies.
-- Account-level events that happen before a business exists are written to server logs.
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  actor_user_id uuid references public.users (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now(),
  constraint audit_logs_action_length check (char_length(btrim(action)) between 1 and 120)
);

create index audit_logs_business_created_idx on public.audit_logs (business_id, created_at desc);
create index audit_logs_business_entity_idx on public.audit_logs (business_id, entity_type, entity_id);
create index audit_logs_business_actor_idx on public.audit_logs (business_id, actor_user_id);
