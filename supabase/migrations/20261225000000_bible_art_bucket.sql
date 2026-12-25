insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bible-art', 'bible-art', true, 2097152, array['image/webp', 'application/json'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Bible art is publicly readable" on storage.objects;
create policy "Bible art is publicly readable"
  on storage.objects for select
  using (bucket_id = 'bible-art');
