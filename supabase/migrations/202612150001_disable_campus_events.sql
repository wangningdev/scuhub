begin;

update public.sources
set enabled = false, updated_at = now()
where id = 'campus-events' and enabled is distinct from false;

commit;
