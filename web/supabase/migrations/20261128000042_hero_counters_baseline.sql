-- 0042 Owner request (2026-11-28): the home hero counters start from 12,500 photos and 4,600 videos and then grow by
-- themselves with what is published on the site:
--     shown photos = hero_stat_photos + (public photos now − hero_stat_photos_since)
--     shown videos = hero_stat_videos + (public videos now − hero_stat_videos_since)
-- hero_stat_photos / hero_stat_videos (0036) become the owner's STARTING numbers (still edited in «الواجهة»), and the
-- *_since columns hold how many public items existed when that starting number was set. They are captured here, at the
-- moment this migration runs, so everything already published is inside the starting number and never counted twice.
-- When the owner later changes a starting number, the admin save captures *_since again (cms-admin/actions.ts saveHome).
--
-- "Public" is exactly what a visitor can see (same predicates as the anon RLS policies album_photos_public_read and
-- showcase_public_read): ready, published, not deleted photos of published, not archived, not deleted albums, one per
-- original file (the same sha256 in two albums counts once; variants are not rows); published videos (youtube_id is
-- unique). Drafts, hidden, archived and trashed items are never counted, so hiding or deleting one lowers the number again.
-- The site reads the counts through a day-long cache expired by the album/video admin saves — never once per visitor.
--
-- Rollback: alter table public.business_settings drop column hero_stat_photos_since, drop column hero_stat_videos_since;
--           drop function public.hero_media_counts();  (the starting numbers can be put back by the owner in «الواجهة»)

create or replace function public.hero_media_counts()
returns table (photos bigint, videos bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(distinct coalesce(p.sha256, p.id::text))
       from public.album_photos p
      where p.is_published and p.upload_status = 'ready' and p.deleted_at is null and app.album_is_public(p.album_id)),
    (select count(*) from public.showcase_videos v where v.is_published);
$$;
revoke execute on function public.hero_media_counts() from public;
grant execute on function public.hero_media_counts() to anon, authenticated, service_role;

alter table public.business_settings
  add column hero_stat_photos_since integer check (hero_stat_photos_since is null or hero_stat_photos_since >= 0),
  add column hero_stat_videos_since integer check (hero_stat_videos_since is null or hero_stat_videos_since >= 0);
grant select (hero_stat_photos_since, hero_stat_videos_since) on public.business_settings to anon, authenticated;

-- Starting numbers from the owner, baseline = what is public right now.
update public.business_settings b
   set hero_stat_photos = 12500,
       hero_stat_videos = 4600,
       hero_stat_photos_since = c.photos,
       hero_stat_videos_since = c.videos
  from public.hero_media_counts() c
 where b.id = 1;
