-- Grant explicit table-level privileges matching the RLS policies in 0001_initial_schema.sql.
-- PostgreSQL evaluates table GRANTs before RLS policies.

grant usage on schema public to authenticated, service_role;

-- Authenticated role: minimal privileges enforced further by RLS.
grant select, update on public.profiles to authenticated;
grant select, update on public.campaigns to authenticated;
grant select, update on public.campaign_members to authenticated;
grant select, update on public.campaign_settings to authenticated;
grant select, insert, update on public.campaign_invitations to authenticated;
grant select, insert, update on public.characters to authenticated;
grant select on public.character_inventory to authenticated;
grant select, insert on public.messages to authenticated;

-- Read-only authoritative game tables (written strictly by service_role / RPCs).
grant select on public.campaign_events to authenticated;
grant select on public.campaign_state to authenticated;
grant select on public.campaign_snapshots to authenticated;
grant select on public.dice_rolls to authenticated;
grant select on public.memory_summaries to authenticated;
grant select on public.world_entities to authenticated;
grant select on public.world_relationships to authenticated;
grant select on public.quests to authenticated;

-- campaign_secrets intentionally has NO grants for anon or authenticated.
revoke all on public.campaign_secrets from anon, authenticated;

-- Backend Edge Functions (service_role) need full access.
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
