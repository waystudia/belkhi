begin;
-- Only the author can load a price template. Negotiated rates never update it.
create table belkhi_private.estimate_templates (
 owner_id uuid not null references auth.users on delete cascade,
 name text not null, items jsonb not null, primary key(owner_id,name)
);
alter table belkhi_private.estimate_templates enable row level security;
revoke all on belkhi_private.estimate_templates from public,anon,authenticated;

-- Never accept computed amounts or status/participants from the client.
create function belkhi_private.estimate_lines(items jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
 line jsonb; qty numeric; rate numeric; discount numeric;
 result jsonb:='[]'; cost numeric; total numeric:=0;
begin
 if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 40 then
   raise exception 'Выберите от 1 до 40 работ.';
 end if;
 for line in select value from jsonb_array_elements(items) loop
   qty:=belkhi_private.directory_amount(line->'qty');
   rate:=belkhi_private.directory_amount(line->'rate');
   discount:=belkhi_private.directory_amount(line->'discount');
   if qty<=0 or qty>1000000 or rate<=0 or discount>100 then raise exception 'Проверьте объём, цену и скидку.';end if;
   cost:=round(qty*rate*(100-discount)/100,2);
   total:=total+cost;
   result:=result||jsonb_build_object('name',belkhi_private.directory_text(line,'name',120),
     'unit',belkhi_private.directory_text(line,'unit',50),'qty',qty,'rate',rate,'discount',discount,'cost',cost);
 end loop;
 if total<=0 or total>100000000000 then raise exception 'Проверьте итоговую стоимость.';end if;
 return jsonb_build_object('items',result,'total',total);
end;$$;
revoke all on function belkhi_private.estimate_lines(jsonb) from public,anon,authenticated;

create function belkhi_private.estimate(action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor();
 m belkhi_private.directory_messages;
 v belkhi_private.directory_vacancies;
 q jsonb; revision int; worker uuid; customer uuid; template_name text; due date;
 idx int; count_done numeric; stamp timestamptz:=clock_timestamp();
begin
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>60000 then raise exception 'Проверьте данные.';end if;
 if action='templates' then
   return (select coalesce(jsonb_agg(jsonb_build_object('name',t.name,'items',t.items) order by t.name),'[]')
     from belkhi_private.estimate_templates t where t.owner_id=actor);
 elsif action in ('save_template','delete_template') then
   template_name:=belkhi_private.directory_text(payload,'name',60);
   if action='delete_template' then
     delete from belkhi_private.estimate_templates where owner_id=actor and name=template_name;
   else
     perform 1 from public.belkhi_identities where user_id=actor for update;
     if (select count(*) from belkhi_private.estimate_templates where owner_id=actor and name<>template_name)>=30 then
       raise exception 'Можно сохранить до 30 шаблонов.';
     end if;
     insert into belkhi_private.estimate_templates values(actor,template_name,belkhi_private.estimate_lines(payload->'items')->'items')
       on conflict(owner_id,name) do update set items=excluded.items;
   end if;
   return '{}'::jsonb;
 elsif action='contracts' then
   return (select coalesce(jsonb_agg(belkhi_private.directory_message(d) order by d.details->'quote'->>'approved' desc),'[]')
     from belkhi_private.directory_messages d where actor in (d.sender,d.recipient) and d.details->'quote'->>'state'='approved'
     and not exists(select from public.belkhi_account_blocks where user_id in (d.sender,d.recipient)));
 end if;
 -- The message is the single lock and permanent key for both copies in Works.
 select * into m from belkhi_private.directory_messages d
 where d.id=(payload->>'id')::uuid and actor in (d.sender,d.recipient)
 and not exists(select from public.belkhi_account_blocks where user_id in (d.sender,d.recipient))
 for update;
 if not found or m.status='declined' then raise exception 'Предложение недоступно.';end if;
 if m.vacancy_id is null then worker:=m.recipient;customer:=m.sender;
 else
   if m.status<>'accepted' then raise exception 'Дождитесь принятия отклика.';end if;
   worker:=m.sender;customer:=m.recipient;
   select * into v from belkhi_private.directory_vacancies where id=m.vacancy_id;
 end if;
 q:=m.details->'quote';
 revision:=coalesce((q->>'revision')::int,0);
 if revision is distinct from (payload->>'revision')::int then raise exception 'Версия изменилась. Откройте смету заново.';end if;
 if action='submit' and actor=worker and (q is null or q->>'state'='changes') then
   due:=belkhi_private.directory_text(payload,'due',10)::date;
   if due<(now() at time zone 'Europe/Moscow')::date or due>date '9999-12-31' then raise exception 'Выберите актуальный срок.';end if;
   q:=belkhi_private.estimate_lines(payload->'items')||jsonb_build_object(
     'state','review','revision',revision+1,'sent',stamp,'due',due,
     'title',coalesce(m.details->>'title',m.details->>'vacancy_title'),
     'address',belkhi_private.directory_text(payload,'address',200),
     'terms',belkhi_private.directory_text(payload,'terms',1200),
     'customer',coalesce(m.details->>'sender_name',v.company),'worker',coalesce(m.details->>'recipient_name',m.details->>'applicant_name'));
   m.status:='accepted'; m.decided_at:=coalesce(m.decided_at,stamp);
 elsif action='revise' and actor=customer and q->>'state'='review' then
   q:=q||jsonb_build_object('state','changes','comment',belkhi_private.directory_text(payload,'comment',800));
 elsif action='approve' and actor=customer and q->>'state'='review' then
   if (q->>'due')::date<(now() at time zone 'Europe/Moscow')::date then raise exception 'Срок прошёл. Верните смету на доработку.';end if;
   q:=q||jsonb_build_object('state','approved','approved',stamp,'number',m.id,'progress','{}'::jsonb);
 elsif action='progress' and actor=worker and q->>'state'='approved' then
   idx:=(payload->>'index')::int;
   count_done:=belkhi_private.directory_amount(payload->'count');
   if idx is null or idx<0 or idx>=jsonb_array_length(q->'items') or count_done>(q->'items'->idx->>'qty')::numeric then
     raise exception 'Проверьте объём выполнения.';
   end if;
   q:=jsonb_set(q,array['progress',idx::text],to_jsonb(count_done));
 else raise exception 'Действие недоступно. Проверьте статус сметы.' using errcode='42501';
 end if;
 update belkhi_private.directory_messages set details=jsonb_set(m.details,'{quote}',q),
   status=m.status,decided_at=m.decided_at where id=m.id;
 return q;
end;$$;
create function public.belkhi_estimate(action text,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
 select belkhi_private.estimate(action,payload)
$$;
revoke all on function public.belkhi_estimate(text,jsonb),belkhi_private.estimate(text,jsonb) from public,anon;
grant execute on function public.belkhi_estimate(text,jsonb),belkhi_private.estimate(text,jsonb) to authenticated;
commit;
