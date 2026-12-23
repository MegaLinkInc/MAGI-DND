-- Message emoji reactions for The Last Tavern multiplayer chat.

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(trim(emoji)) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists idx_message_reactions_campaign_id
  on public.message_reactions (campaign_id);
create index if not exists idx_message_reactions_message_id
  on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

drop policy if exists "message_reactions_select_member" on public.message_reactions;
create policy "message_reactions_select_member"
  on public.message_reactions for select to authenticated
  using (public.is_campaign_member(campaign_id));

drop policy if exists "message_reactions_insert_member" on public.message_reactions;
create policy "message_reactions_insert_member"
  on public.message_reactions for insert to authenticated
  with check (
    public.is_campaign_member(campaign_id)
    and user_id = auth.uid()
  );

drop policy if exists "message_reactions_delete_own" on public.message_reactions;
create policy "message_reactions_delete_own"
  on public.message_reactions for delete to authenticated
  using (
    public.is_campaign_member(campaign_id)
    and user_id = auth.uid()
  );

grant select, insert, delete on public.message_reactions to authenticated;
grant all privileges on public.message_reactions to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
exception
  when duplicate_object then null;
end;
$$;
