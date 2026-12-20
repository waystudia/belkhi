begin;
create or replace function belkhi_private.approved_file_extras(tender uuid)
 returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(e.amount),0) from public.belkhi_deal_expenses e
 where e.tender_id=tender and e.kind='extra' and e.status='approved'
$$;
revoke all on function belkhi_private.approved_file_extras(uuid) from public,anon,authenticated;
commit;
