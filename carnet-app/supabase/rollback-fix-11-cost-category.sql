-- Undo fix-11 (chosen categories are lost; the app goes back to guessing them).
alter table public.expenses drop column if exists category;
notify pgrst, 'reload schema';
