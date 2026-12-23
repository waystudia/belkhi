-- Regression checks for the closed deployment. Run in isolated QA after migrations.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  fn text;
  principal text;
begin
  foreach principal in array array['anon','authenticated'] loop
    foreach fn in array array['public.belkhi_directory(text,jsonb)',
      'belkhi_private.directory(text,jsonb)','public.belkhi_edit_bid(uuid,bigint,text,text)',
      'public.belkhi_team_search(uuid,text)','belkhi_private.team_search(uuid,text)',
      'public.belkhi_team_invite(uuid,text)']
    loop
      assert not has_function_privilege(principal,fn,'execute'),fn;
    end loop;
    assert not has_any_column_privilege(principal,'public.belkhi_tenders','INSERT,UPDATE');
    assert not has_any_column_privilege(principal,'public.belkhi_tender_bids','INSERT,UPDATE');
    assert has_function_privilege(principal,'public.belkhi_team_preview_link(text)','execute');
  end loop;
  foreach fn in array array['public.belkhi_create_company_project(text,text,text,date)',
    'public.belkhi_team_create_link(uuid)','public.belkhi_team_join_link(text)',
    'public.belkhi_team_members(uuid)','public.belkhi_team_assigned_projects()',
    'public.belkhi_team_revoke(uuid)','public.belkhi_team_report(uuid,text,bigint,bigint,text,text)']
  loop
    assert has_function_privilege('authenticated',fn,'execute'),fn;
    assert not has_function_privilege('anon',fn,'execute'),fn;
  end loop;
end$$;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  assert not exists(select from public.belkhi_tenders);
  assert not exists(select from public.belkhi_tender_bids);
  assert not exists(select from public.belkhi_profiles);
  assert not exists(select from public.belkhi_demo_tenders);
  assert not exists(select from public.belkhi_people);
  assert not exists(select from public.belkhi_bids);
end$$;
rollback;
