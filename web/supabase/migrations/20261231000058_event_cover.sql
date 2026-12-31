-- 0058 Owner request (2026-12-31): «صورة الغلاف» for an event in the admin, separate from any album cover.
--
-- * events.cover_media_id: one of the event's own private images (media_assets, bucket private-media, kind image).
--   Uploads reuse the existing event media pipeline (prepareUploads/finalizeUpload); nothing new in storage.
-- * Admin-only: not granted to anon, and no public page reads it. Staff assigned to an event can read the column
--   (same row rules as the rest of events) but only admins can change it (events_admin_update policy).
-- * Deleting the image clears the cover (on delete set null). A constraint trigger keeps the cover inside the event.
-- Additive only; storage policies and RLS policies are unchanged.

alter table public.events
  add column cover_media_id uuid references public.media_assets(id) on delete set null;
create index events_cover_media_idx on public.events (cover_media_id);

create or replace function app.events_cover_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.cover_media_id is not null and not exists (
       select 1 from public.media_assets m
       where m.id = new.cover_media_id and m.event_id = new.id
         and m.bucket = 'private-media' and m.kind = 'image') then
    raise exception 'cover must be an image of this event' using errcode = '23514';
  end if;
  return null;
end $$;

create constraint trigger events_cover_check after insert or update of cover_media_id on public.events
  deferrable initially immediate for each row execute function app.events_cover_check();

grant select (cover_media_id) on public.events to authenticated;
grant update (cover_media_id) on public.events to authenticated;
