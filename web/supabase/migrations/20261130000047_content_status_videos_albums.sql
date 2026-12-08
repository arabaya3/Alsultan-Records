-- One content state for videos and albums, like packages: draft | published | hidden (admin redesign).
--
-- is_published stays the source every existing rule reads (RLS, public queries, published_at, Facebook): this
-- migration adds `status` next to it and keeps the two in step with a BEFORE trigger. Nothing about who may read or
-- write a row changes.
--   * status set/changed  -> is_published := (status = 'published')
--   * only is_published changed -> status follows (published, or hidden when it was published)
--   * insert without status -> published when is_published, otherwise draft
-- Existing unpublished rows become 'hidden' (they were taken off the site, not drafts).
-- The trigger name sorts before photo_albums_published_at / *_stamp, so those see the final is_published.

alter table public.showcase_videos add column status text;
alter table public.photo_albums add column status text;

update public.showcase_videos set status = case when is_published then 'published' else 'hidden' end;
update public.photo_albums set status = case when is_published then 'published' else 'hidden' end;

alter table public.showcase_videos
  alter column status set not null,
  add constraint showcase_videos_status_check check (status in ('draft', 'published', 'hidden'));
alter table public.photo_albums
  alter column status set not null,
  add constraint photo_albums_status_check check (status in ('draft', 'published', 'hidden'));

create or replace function app.content_status_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status is null then
      new.status := case when new.is_published then 'published' else 'draft' end;
    end if;
    new.is_published := new.status = 'published';
  elsif new.status is distinct from old.status then
    new.is_published := new.status = 'published';
  elsif new.is_published is distinct from old.is_published then
    new.status := case when new.is_published then 'published'
                       when old.status = 'published' then 'hidden'
                       else old.status end;
  end if;
  return new;
end;
$$;

create trigger content_status_sync before insert or update on public.showcase_videos
  for each row execute function app.content_status_sync();
create trigger content_status_sync before insert or update on public.photo_albums
  for each row execute function app.content_status_sync();

create index showcase_videos_status_idx on public.showcase_videos (status);
create index photo_albums_status_idx on public.photo_albums (status);

-- Column grants mirror is_published (0013 / 0015): authenticated only (anon has no is_published either, so no new
-- anonymous surface); writes are still limited to admins by the RLS policies that guard is_published.
grant select (status) on public.showcase_videos to authenticated;
grant insert (status), update (status) on public.showcase_videos to authenticated;
grant select (status) on public.photo_albums to authenticated;
grant insert (status), update (status) on public.photo_albums to authenticated;
