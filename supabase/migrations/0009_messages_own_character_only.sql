-- Prevent players from impersonating another player's character when inserting messages.

drop policy if exists "messages_insert_player_only" on public.messages;
create policy "messages_insert_player_only"
  on public.messages for insert to authenticated
  with check (
    public.is_campaign_member(campaign_id)
    and sender_id = auth.uid()
    and role = 'player'
    and (
      character_id is null
      or exists (
        select 1
        from public.characters c
        where c.id = messages.character_id
          and c.owner_id = auth.uid()
      )
    )
  );
