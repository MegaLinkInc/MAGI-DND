-- Enforce DM-only (service_role) writes on character_inventory.
-- Players can view inventory items in their campaign, never edit them directly.

drop policy if exists "character_inventory_insert_owner" on public.character_inventory;
drop policy if exists "character_inventory_update_owner" on public.character_inventory;
drop policy if exists "character_inventory_delete_owner" on public.character_inventory;

revoke insert, update, delete on public.character_inventory from anon, authenticated;
grant select on public.character_inventory to authenticated;
grant all privileges on public.character_inventory to service_role;
