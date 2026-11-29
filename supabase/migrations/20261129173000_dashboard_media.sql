-- Private dashboard assets. The application checks the active membership
-- before it reads or writes these objects through the service role.
do $$
begin
  if pg_catalog.to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('dashboard-media', 'dashboard-media', false, 4194304, array['image/webp'])
    on conflict (id) do nothing;
  end if;
end;
$$;
