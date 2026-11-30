-- Private dashboard assets. The application checks the active membership
-- before it reads or writes these objects through the service role.
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('dashboard-media', 'dashboard-media', false, 4194304, array['image/webp'])
  on conflict (id) do nothing;

  if not exists (
    select 1 from storage.buckets
    where id = 'dashboard-media' and name = 'dashboard-media'
      and public is false and file_size_limit = 4194304
      and allowed_mime_types = array['image/webp']
  ) then
    raise exception 'dashboard-media: unexpected bucket configuration';
  end if;
end;
$$;

-- Keep future permissive Storage policies from exposing these objects. The
-- server-only service role bypasses RLS after the route authorises the caller.
create policy "dashboard media via server only" on storage.objects
as restrictive for all to anon, authenticated
using (bucket_id <> 'dashboard-media')
with check (bucket_id <> 'dashboard-media');
