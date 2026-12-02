-- fix-11: what a cost was for (eat, drinks, stay, tickets, coffee, transport, shopping, other),
-- for the Split breakdown. Empty means "work it out from the plan and the name".
alter table public.expenses add column if not exists category text;
notify pgrst, 'reload schema';
