begin;
-- Apply only to the closed company deployment. Internal projects are inserted
-- by the definer RPC and shared via scoped membership, never via the feed.
revoke insert, update(winner) on public.belkhi_tenders from public,anon,authenticated;
revoke insert on public.belkhi_tender_bids from public,anon,authenticated;
create policy pilot_private_projects on public.belkhi_tenders as restrictive
  for select to authenticated using (owner_id=(select auth.uid()) and winner=owner_id);
create policy pilot_hide_bids on public.belkhi_tender_bids as restrictive
  for select to authenticated using (false);

-- Directory includes resumes, vacancies, search and offers. Do not rely on
-- hiding their entry points in the web client. Existing records stay intact.
revoke execute on function public.belkhi_directory(text,jsonb),
  belkhi_private.directory(text,jsonb), public.belkhi_edit_bid(uuid,bigint,text,text),
  belkhi_private.edit_bid(uuid,bigint,text,text),
  public.belkhi_team_search(uuid,text), belkhi_private.team_search(uuid,text),
  public.belkhi_team_invite(uuid,text) from public,anon,authenticated;

-- The shared action helper also powers roster and invitation management.
-- Keep it operational but exclude direct invitations (including NULL actions).
do $pilot$
declare
  source text := pg_get_functiondef('belkhi_private.team_action(text,uuid,text,uuid,boolean)'::regprocedure);
  needle text := $old$elsif action<>'invite' then raise exception 'Неизвестное действие команды.';end if;$old$;
begin
  if strpos(source,needle)=0 then raise exception 'Unexpected team_action version'; end if;
  execute replace(source,needle,$new$else raise exception 'Приглашайте сотрудников по личной ссылке.' using errcode='42501';end if;$new$);
end;
$pilot$;

-- Legacy examples remain accessible for administrative maintenance only.
do $pilot$
declare name text;
begin
  foreach name in array array['belkhi_people','belkhi_bids','belkhi_demo_tenders'] loop
    execute format('create policy pilot_catalog_owner on public.%I as restrictive for select to public using ((select auth.jwt()->''app_metadata''->>''belkhi_role'')=''owner'')',name);
  end loop;
end;
$pilot$;
notify pgrst,'reload schema';
commit;
