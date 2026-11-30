-- Undo fix-10 (the details are lost).
alter table public.stays drop column if exists check_in;
alter table public.stays drop column if exists check_out;
alter table public.stays drop column if exists booking_ref;
alter table public.stays drop column if exists phone;
notify pgrst, 'reload schema';
