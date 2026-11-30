-- fix-10: a few details on where you're staying, for the "Where you're staying" page and moving days.
-- check_in / check_out are times ("15:00", "11:00"); booking_ref and phone are as written.
alter table public.stays add column if not exists check_in text;
alter table public.stays add column if not exists check_out text;
alter table public.stays add column if not exists booking_ref text;
alter table public.stays add column if not exists phone text;
notify pgrst, 'reload schema';
