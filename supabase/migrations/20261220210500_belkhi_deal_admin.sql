begin;

-- Keep the publication/file allow-list, search, pagination and account counts
-- from the original read models. None of these methods are callable by clients.
alter function public.belkhi_admin_tender(uuid) set schema belkhi_private;
alter function public.belkhi_admin_tenders(text,text,uuid,integer) set schema belkhi_private;
alter function public.belkhi_admin_overview() set schema belkhi_private;
revoke all on function belkhi_private.belkhi_admin_tender(uuid),
 belkhi_private.belkhi_admin_tenders(text,text,uuid,integer),
 belkhi_private.belkhi_admin_overview() from public,anon,authenticated,service_role;

create function public.belkhi_admin_overview()
returns jsonb language sql stable security definer set search_path='' as $$
 with data as (select belkhi_private.belkhi_admin_overview() as stats),
 totals as (
   select count(*) filter(where d.status='closed') as closed,
          count(*) filter(where d.status is distinct from 'closed') as active
   from public.belkhi_tenders t left join public.belkhi_deals d on t.id=d.tender_id
   where t.winner is not null
 )
 select jsonb_set(stats,'{tenders}',(stats->'tenders')||
             jsonb_build_object('closed',closed,'in_progress',active)) from data,totals;
$$;

-- The existing "in_progress" request filter means "has a winner" and must
-- keep closed projects discoverable under Objects, including on older clients.
create function public.belkhi_admin_tenders(
 search_text text,tender_status text,customer_id uuid,start_at integer
) returns table (
 id uuid,owner_id uuid,created_at timestamptz,status text,
 title text,kind text,district text,budget numeric,period text,bid_count bigint
) language sql stable security definer set search_path='' as $$
 select t.id,t.owner_id,t.created_at,
   case when d.status in ('review','closed') then d.status
        when t.status='open' then 'open'
        when p.tender_id is null or p.plan='[]'::jsonb then 'selected' else 'in_progress' end,
   t.title,t.kind,t.district,t.budget,t.period,t.bid_count
 from belkhi_private.belkhi_admin_tenders(search_text,tender_status,customer_id,start_at) t
 left join public.belkhi_deals d on d.tender_id=t.id
 left join public.belkhi_project_progress p on p.tender_id=t.id
 order by t.created_at desc,t.id desc;
$$;

-- Only the winning bid projects a name, price and period. Never return private
-- terms, losing bids, participant IDs, reports/photos, notes or message bodies.
create function public.belkhi_admin_tender(tender_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 with deal as (
   select t.id,t.created_at,t.owner_id,t.winner,b.price,b.period,
     nullif(left(b.profile->>'name',100),'') as name,
     p.plan,d.foreman_id,d.status,
     m.details->'quote' as q,
     coalesce((select min(e.created_at) from public.belkhi_deal_events e
                where e.tender_id=t.id and e.kind='winner'),
              (select n.created_at from public.belkhi_notifications n
      where n.tender_id=t.id and n.type='bid_selected' and n.recipient_id=t.winner
      order by n.created_at limit 1)) as selected_at
   from public.belkhi_tenders t
   left join public.belkhi_tender_bids b on b.tender_id=t.id and b.performer_id=t.winner
   left join public.belkhi_project_progress p on p.tender_id=t.id
   left join public.belkhi_deals d on d.tender_id=t.id
   left join belkhi_private.directory_messages m on m.tender_id=t.id
     and m.sender=t.owner_id and m.recipient=t.winner
   where t.id=$1
 ), stages as (
   select ord, stage->>'name' as name, count(task) as total,
     count(task) filter(where task->>'done'='true') as done
   from deal t cross join lateral jsonb_array_elements(t.plan) with ordinality as s(stage,ord)
   left join lateral jsonb_array_elements(stage->'tasks') as tasks(task) on true
   group by ord,stage->>'name'
 ), expenses as (
   select e.kind,e.amount,e.status,e.created_at,e.id
   from public.belkhi_deal_expenses e where e.tender_id=$1
 ), events as (
   select 'published' as kind,t.created_at as at,'customer' as actor,null::integer as revision from deal t
   union all select 'bid',b.created_at,'specialist',null from public.belkhi_tender_bids b where b.tender_id=$1
   union all select 'bid_changed',b.edited_at,'specialist',null from public.belkhi_tender_bids b
     where b.tender_id=$1 and b.edited_at is not null
   union all select 'selected',t.selected_at,'customer',null from deal t where t.winner is not null
   union all select case
     when e.kind='estimate' and e.note='Заказчик согласовал смету' then 'estimate_approved'
     when e.kind='estimate' and e.note='Запрошены изменения сметы' then 'estimate_changes'
     when e.kind='estimate' and e.note='Смета передана на согласование' then 'estimate_review'
     when e.kind='expense' and e.note like 'Запрос доплаты · %' then 'extra'
     else e.kind end,e.created_at,
     case e.actor_id when t.owner_id then 'customer' when t.winner then 'winner'
          when t.foreman_id then 'foreman' else 'member' end,e.quote_revision
     from public.belkhi_deal_events e join deal t on t.id=e.tender_id where e.kind<>'winner'
 )
 select belkhi_private.belkhi_admin_tender(t.id) || jsonb_build_object(
   'events',(select jsonb_agg(jsonb_build_object('kind',kind,'at',at,'actor',actor,
       'revision',revision) order by at nulls last,kind) from events),
   'status',case when t.status in ('review','closed') then t.status
                 when t.winner is null then 'open'
                 when t.plan is null or t.plan='[]'::jsonb then 'selected' else 'in_progress' end,
   'deal',case when t.winner is not null then jsonb_build_object(
     'name',t.name,'price',t.price,'period',t.period,'selected_at',t.selected_at,
     'quote_state',t.q->>'state',
     'contract',case when t.q->>'state'='approved' then
       jsonb_build_object('total',t.q->'total','approved',t.q->>'approved','due',t.q->>'due',
         'items',(select jsonb_agg(jsonb_build_object('name',line->>'name','qty',line->'qty',
                    'unit',line->>'unit','cost',line->'cost') order by ord)
                  from jsonb_array_elements(t.q->'items') with ordinality as i(line,ord))) end,
     'stages',coalesce((select jsonb_agg(jsonb_build_object('name',name,'done',done,'total',total)
                                       order by ord) from stages),'[]'::jsonb),
     'approved_extra',coalesce((select sum(amount) from expenses where kind='extra' and status='approved'),0),
     'expenses',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'amount',amount,'state',status,'at',created_at)
                                         order by created_at desc,id) from expenses),'[]'::jsonb)
   ) end
 ) from deal t;
$$;

revoke all on function public.belkhi_admin_tender(uuid),public.belkhi_admin_tenders(text,text,uuid,integer),
 public.belkhi_admin_overview() from public,anon,authenticated;
grant execute on function public.belkhi_admin_tender(uuid),public.belkhi_admin_tenders(text,text,uuid,integer),
 public.belkhi_admin_overview() to service_role;
notify pgrst,'reload schema';
commit;
