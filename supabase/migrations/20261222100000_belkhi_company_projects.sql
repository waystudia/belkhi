begin;
-- Keep one project id across plans, crew, reports and documents. The creator
-- manages their own project. There is no buyer, bid or contract to fabricate.
-- Ordinary winner selections still require a matching bid.
alter table public.belkhi_tenders
 add column selected_bid uuid generated always as (case when owner_id<>winner then winner end) stored,
 add constraint company_project_marker check (winner is distinct from owner_id or details @> '{"internal":true}');
alter table public.belkhi_tenders drop constraint winner_is_tender_bid,
 add constraint winner_is_tender_bid foreign key(id,selected_bid)
 references public.belkhi_tender_bids(tender_id,performer_id);

-- Only the definer RPC can create an owner-managed row. The public tender
-- catalog excludes these even for crew (they use their scoped team RPCs).
create policy company_visibility on public.belkhi_tenders as restrictive for select to authenticated
 using (winner is distinct from owner_id or owner_id=(select auth.uid()));
create policy company_insert on public.belkhi_tenders as restrictive for insert to authenticated
 with check (not (details ? 'internal'));
create policy company_update on public.belkhi_tenders as restrictive for update to authenticated
 using (winner is distinct from owner_id) with check (winner is distinct from owner_id);

create function public.belkhi_create_company_project(p_title text,p_city text,p_stage text,p_due date default null)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor();
 tid uuid:=gen_random_uuid();
 title text:=btrim(coalesce(p_title,''));
 city text:=btrim(coalesce(p_city,''));
 stage text:=btrim(coalesce(p_stage,''));
 due text:=coalesce(to_char(p_due,'YYYY-MM-DD'),'');
begin
 if length(title) not between 1 and 100 or length(city) not between 1 and 120 or
    length(stage) not between 1 and 120 or (p_due is not null and p_due not between date '1900-01-01' and date '9999-12-31') then
   raise exception 'Проверьте название объекта, город, этап и срок.' using errcode='22023';
 end if;
 insert into public.belkhi_tenders(id,owner_id,winner,details)
 values(tid,actor,actor,jsonb_build_object('internal',true,'title',title,'district',city,
    'kind',stage,'due',due,'budget',0,'description','','period','','files','[]'::jsonb));
 -- deal_selected also initializes the ledger. The owner reviews by default.
 update public.belkhi_deals set foreman_id=actor where tender_id=tid;
 update public.belkhi_deal_events set kind='created',note='Руководитель создал объект'
   where tender_id=tid and kind='winner';
 insert into public.belkhi_project_progress(tender_id,plan)
 values(tid,jsonb_build_array(jsonb_build_object('id','initial','name',stage,'due',due,'tasks','[]'::jsonb)));
 return tid;
end;$$;
revoke all on function public.belkhi_create_company_project(text,text,text,date) from public,anon;
grant execute on function public.belkhi_create_company_project(text,text,text,date) to authenticated;

-- Apply small exact edits to the existing RPCs, retaining their permission
-- checks, locking order, signatures and grants. Abort if the source drifted.
do $migration$
declare patch record; src text; last_fn text;
begin
 for patch in select * from (values
 ('belkhi_private.deal(text,jsonb)',
  $o$jsonb_build_object('status',a.status,'due',
    (select m.details->'quote'->>'due' from belkhi_private.directory_messages m where m.tender_id=a.tender_id and m.details->'quote'->>'state'='approved'),'role',$o$,
  $n$jsonb_build_object('status',a.status,'internal',j.owner_id=j.winner,'due',case when j.owner_id=j.winner then j.details->>'due' else
    (select m.details->'quote'->>'due' from belkhi_private.directory_messages m where m.tender_id=a.tender_id and m.details->'quote'->>'state'='approved') end,'role',$n$),
 ('belkhi_private.deal(text,jsonb)',
  $o$out_data:=jsonb_build_object('role',viewer,$o$,
  $n$out_data:=jsonb_build_object('internal',t.owner_id=t.winner,'role',viewer,$n$),
 ('belkhi_private.deal(text,jsonb)',
  $o$select price into base from public.belkhi_tender_bids where tender_id=tid and performer_id=t.winner;$o$,
  $n$if t.owner_id=t.winner then
    base:=0;
    if action='review' or (action='expense' and payload->>'kind'='extra') then
      raise exception 'На собственном объекте нет согласования с заказчиком.' using errcode='42501';
    end if;
  else
    select price into base from public.belkhi_tender_bids where tender_id=tid and performer_id=t.winner;
  end if;$n$),
 ('belkhi_private.deal(text,jsonb)',
  $o$elsif (action='review' and viewer='manager' and d.status='active') or$o$,
  $n$elsif (action='close' and t.winner=t.owner_id and viewer='manager' and d.status='active') or
       (action='review' and viewer='manager' and d.status='active') or$n$),
 ('belkhi_private.deal(text,jsonb)',
  $o$when 'close' then 'Заказчик принял работы. Объект закрыт'$o$,
  $n$when 'close' then case when t.winner=t.owner_id then 'Руководитель закрыл объект' else 'Заказчик принял работы. Объект закрыт' end$n$),
 ('belkhi_private.deal_files_rpc(text,text,jsonb)',
  $o$),b.price) into buyer,manager,total
   from public.belkhi_tenders t join public.belkhi_tender_bids b$o$,
  $n$),b.price,0) into buyer,manager,total
   from public.belkhi_tenders t left join public.belkhi_tender_bids b$n$),
 ('public.belkhi_metrics(integer)',
  $o$from public.belkhi_tenders where created_at>=since$o$,
  $n$from public.belkhi_tenders where winner is distinct from owner_id and created_at>=since$n$)
 ) changes(fn,old_text,new_text)
 loop
   if last_fn is distinct from patch.fn then
     if last_fn is not null then execute src; end if;
     src:=pg_get_functiondef(patch.fn::regprocedure);
     last_fn:=patch.fn;
   end if;
   if strpos(src,patch.old_text)=0 then raise exception 'Unexpected RPC version %',patch.fn; end if;
   src:=replace(src,patch.old_text,patch.new_text);
 end loop;
 execute src;
end;$migration$;
notify pgrst,'reload schema';
commit;
