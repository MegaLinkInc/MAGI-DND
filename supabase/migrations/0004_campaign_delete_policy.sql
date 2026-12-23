-- Allow campaign owners to delete their own campaigns (cascades to members, messages, events, characters).

grant delete on public.campaigns to authenticated;

drop policy if exists "campaigns_delete_owner" on public.campaigns;
create policy "campaigns_delete_owner"
  on public.campaigns for delete to authenticated
  using (public.is_campaign_owner(id));
