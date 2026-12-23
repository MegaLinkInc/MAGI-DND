-- Allow players to manage inventory items belonging to their own characters.
-- Backend Edge Functions (service_role) keep full access.

grant insert, update, delete on public.character_inventory to authenticated;

drop policy if exists "character_inventory_insert_owner" on public.character_inventory;
create policy "character_inventory_insert_owner"
  on public.character_inventory for insert to authenticated
  with check (
    exists (
      select 1
      from public.characters c
      where c.id = character_inventory.character_id
        and c.owner_id = auth.uid()
    )
  );

drop policy if exists "character_inventory_update_owner" on public.character_inventory;
create policy "character_inventory_update_owner"
  on public.character_inventory for update to authenticated
  using (
    exists (
      select 1
      from public.characters c
      where c.id = character_inventory.character_id
        and c.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.characters c
      where c.id = character_inventory.character_id
        and c.owner_id = auth.uid()
    )
  );

drop policy if exists "character_inventory_delete_owner" on public.character_inventory;
create policy "character_inventory_delete_owner"
  on public.character_inventory for delete to authenticated
  using (
    exists (
      select 1
      from public.characters c
      where c.id = character_inventory.character_id
        and c.owner_id = auth.uid()
    )
  );
