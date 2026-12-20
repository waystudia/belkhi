begin;

-- A tender has one negotiation thread for the two real parties, even if they
-- open it concurrently. Independent offers with the same title remain separate.
alter table belkhi_private.directory_messages
 add column tender_id uuid unique references public.belkhi_tenders(id) on delete cascade,
 add column contract_tasks text[] not null default '{}',
 add constraint tender_quote_is_direct check(tender_id is null or vacancy_id is null);

-- The current bid editor writes the selected scope into these two lines.
-- Legacy bids with only a note have no reliable item list. Do not invent one.
create function belkhi_private.plan_from_bid() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 terms text; part text; item text; names text[]:='{}'; tasks jsonb:='[]';
begin
 select b.terms into terms from public.belkhi_tender_bids b
   where b.tender_id=new.id and b.performer_id=new.winner;
 foreach part in array string_to_array(coalesce(terms,''),E'\n') loop
   part:=btrim(part,E' \r\t');
   if part like 'Беру на себя: %' then
     names:=names||string_to_array(substr(part,length('Беру на себя: ')+1),', ');
   elsif part like 'Доп. работа: %' then
     names:=array_append(names,substr(part,length('Доп. работа: ')+1));
   end if;
 end loop;
 foreach item in array names loop
   item:=left(btrim(item),120);
   if item<>'' and not tasks @> jsonb_build_array(jsonb_build_object('name',item)) then
     tasks:=tasks||jsonb_build_object('id','bid-'||jsonb_array_length(tasks),'name',item,
        'type','Галочка','assignee','','due','','done',false);
   end if;
   exit when jsonb_array_length(tasks)>=120;
 end loop;
 if jsonb_array_length(tasks)>0 then
   insert into public.belkhi_project_progress(tender_id,plan)
   values(new.id,jsonb_build_array(jsonb_build_object('id','bid-scope',
     'name',left(coalesce(nullif(btrim(new.details->>'kind'),''),'Работы по отклику'),120),'tasks',tasks)))
   on conflict(tender_id) do nothing;
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.plan_from_bid() from public,anon,authenticated;
create trigger tender_plan_from_bid after update of winner on public.belkhi_tenders
 for each row when(old.winner is null and new.winner is not null)
 execute function belkhi_private.plan_from_bid();

-- The agreement and its plan are committed together. Preserve manual stages
-- and all started or assigned tasks. Only labour rows become crew tasks.
create function belkhi_private.plan_from_quote(source jsonb, quote jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
 work jsonb:='{"id":"bid-scope","name":"Работы по смете","tasks":[]}';
 result jsonb:='[]'; remaining jsonb:='[]'; selected jsonb:='[]';
 stage jsonb; task jsonb; item jsonb; n int:=-1; seen text[]:='{}';
 grouped jsonb:='[]'; stage_name text; position_idx int;
begin
 for stage in select value from jsonb_array_elements(source) loop
   if stage->>'id'='bid-scope' then
     work:=stage;
     remaining:=stage->'tasks';
   else result:=result||stage;
   end if;
 end loop;
 for item in select value from jsonb_array_elements(quote->'items') loop
   n:=n+1;
   continue when coalesce(item->>'category','Работы')<>'Работы';
   select a.value into task from jsonb_array_elements(remaining) a
     where a.value->>'id' ~ '^bid-[0-9]+$' and a.value->>'name'=item->>'name'
       and not (a.value->>'id'=any(seen)) limit 1;
   if found then
     seen:=array_append(seen,task->>'id');
     if task->>'type'='Количество' and
        ((task->>'target')::numeric<>(item->>'qty')::numeric or task->>'unit'<>item->>'unit') then
       raise exception 'Смета расходится с планом по работе «%». Сверьте объём и единицу измерения.',item->>'name';
     end if;
   else
     task:=jsonb_build_object('id','quote-'||n,'name',item->>'name','type','Галочка',
       'assignee','','done',false);
   end if;
   if coalesce(task->>'due','')='' then task:=task||jsonb_build_object('due',quote->>'due');end if;
   if task->>'type'='Галочка' and not (task->>'done')::boolean
      and mod((item->>'qty')::numeric,1)=0 and length(item->>'unit')<=24 then
     task:=task||jsonb_build_object('type','Количество','target',(item->>'qty')::numeric::int,
       'unit',item->>'unit','count',0);
   end if;
   stage_name:=item->>'stage';
   if coalesce(stage_name,'')<>'' and stage_name<>work->>'name' then
     select ordinality-1 into position_idx from jsonb_array_elements(grouped) with ordinality
       where value->>'name'=stage_name;
     if not found then
       grouped:=grouped||jsonb_build_object('id','quote-stage-'||n,'name',stage_name,'tasks',jsonb_build_array(task));
     else
       grouped:=jsonb_set(grouped,array[position_idx::text,'tasks'],(grouped->position_idx->'tasks')||task);
     end if;
   else selected:=selected||task;
   end if;
 end loop;
 for task in select value from jsonb_array_elements(remaining) loop
   continue when task->>'id'=any(seen);
   if task->>'id' ~ '^bid-[0-9]+$' and ((task->>'done')::boolean or coalesce((task->>'count')::int,0)>0) then
     raise exception 'В смете нет начатой работы «%». Верните смету на доработку.',task->>'name';
   end if;
   if task->>'id'!~'^bid-[0-9]+$' or coalesce(task->>'assignee','')<>''
      or coalesce(task->>'due','')<>'' or task->>'type'<>'Галочка' then
     selected:=selected||task;
   end if;
 end loop;
 if selected<>'[]'::jsonb then result:=result||jsonb_set(work,'{tasks}',selected);end if;
 return result||grouped;
end;$$;
revoke all on function belkhi_private.plan_from_quote(jsonb,jsonb) from public,anon,authenticated;

-- Protect only the task IDs linked on approval. The normal project editor
-- can still add or delete unrelated tasks and reassign contract work.
create function belkhi_private.guard_contract_tasks() returns trigger
language plpgsql security definer set search_path='' as $$
declare protected_ids text[]; previous jsonb; current_task jsonb;
begin
 select d.contract_tasks into protected_ids from belkhi_private.directory_messages d
   where d.tender_id=old.tender_id;
 if coalesce(cardinality(protected_ids),0)=0 then return new;end if;
 for previous in select t.value from jsonb_array_elements(old.plan) s
    cross join lateral jsonb_array_elements(s.value->'tasks') t
    where t.value->>'id'=any(protected_ids) loop
   select t.value into current_task from jsonb_array_elements(new.plan) s
     cross join lateral jsonb_array_elements(s.value->'tasks') t
     where t.value->>'id'=previous->>'id';
   if not found or current_task->>'name' is distinct from previous->>'name'
      or current_task->>'type' is distinct from previous->>'type'
      or coalesce(current_task->>'target','0')<>coalesce(previous->>'target','0')
      or coalesce(current_task->>'unit','')<>coalesce(previous->>'unit','')
      or (previous->>'done')::boolean and not (current_task->>'done')::boolean
      or coalesce((current_task->>'count')::int,0)<coalesce((previous->>'count')::int,0) then
     raise exception 'Нельзя удалить работу по договору, изменить объём или уменьшить результат.';
   end if;
 end loop;
 return new;
end;$$;
revoke all on function belkhi_private.guard_contract_tasks() from public,anon,authenticated;
create trigger protect_agreed_tasks before update of plan on public.belkhi_project_progress
 for each row execute function belkhi_private.guard_contract_tasks();

-- Keep a single implementation of line pricing, state transitions and roles.
-- Only this guarded entry point can invoke that implementation.
alter function belkhi_private.estimate(text,jsonb) rename to estimate_core;
revoke all on function belkhi_private.estimate_core(text,jsonb) from public,anon,authenticated;
create function belkhi_private.estimate(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor();
 t public.belkhi_tenders;
 b public.belkhi_tender_bids;
 m belkhi_private.directory_messages;
 q jsonb; assigned_plan jsonb;
 idx int;
begin
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>250000 then
   raise exception 'Проверьте данные и размер сметы.';
 end if;
 if action='tender' then
   select * into t from public.belkhi_tenders j
    where j.id=(payload->>'tender_id')::uuid and j.winner is not null
      and actor in (j.owner_id,j.winner) and j.owner_id<>j.winner
      and not exists(select from public.belkhi_account_blocks where user_id in (j.owner_id,j.winner))
    for update;
   if not found then raise exception 'Смета недоступна. Проверьте, выбран ли исполнитель.' using errcode='42501';end if;
   select * into m from belkhi_private.directory_messages d where d.tender_id=t.id;
   if not found then
     select * into strict b from public.belkhi_tender_bids
       where tender_id=t.id and performer_id=t.winner;
     insert into belkhi_private.directory_messages(tender_id,sender,recipient,status,decided_at,phone,details)
       values(t.id,t.owner_id,t.winner,'accepted',now(),'',jsonb_build_object(
         'tender_id',t.id,'sender_name',belkhi_private.team_name(t.owner_id),
         'recipient_name',belkhi_private.team_name(t.winner),
         'title',left(coalesce(nullif(btrim(t.details->>'title'),''),t.details->>'kind','Объект'),120),
         'city',left(coalesce(t.details->>'district',''),200),
         'address',left(concat_ws(', ',nullif(t.details->>'district',''),nullif(t.details->>'locationNote','')),200),
         'description',b.terms,'pay',b.price,'period',b.period
       )) returning * into m;
   end if;
   if (m.sender,m.recipient) is distinct from (t.owner_id,t.winner) then
     raise exception 'Участники объекта изменились.' using errcode='42501';
   end if;
   return belkhi_private.directory_message(m);
 end if;
 if action in ('submit','revise','approve','progress','actual') then
   select * into m from belkhi_private.directory_messages d
     where d.id=(payload->>'id')::uuid and actor in (d.sender,d.recipient) for update;
   if not found then raise exception 'Предложение недоступно.';end if;
   if m.tender_id is not null and not exists(
     select from public.belkhi_tenders j where j.id=m.tender_id and j.owner_id=m.sender and j.winner=m.recipient
   ) then raise exception 'Участники объекта изменились.' using errcode='42501';end if;
   q:=m.details->'quote';
   if action='actual' and m.tender_id is not null then
     raise exception 'Добавьте расход в карточке объекта.';
   end if;
   if action='progress' then
     if m.tender_id is not null then raise exception 'Отметьте выполнение в задачах объекта.';end if;
     idx:=(payload->>'index')::int;
     if belkhi_private.directory_amount(payload->'count') < coalesce((q->'progress'->>idx::text)::numeric,0) then
       raise exception 'Объём уже зафиксирован. Нельзя уменьшить выполненную работу.';
     end if;
   end if;
 end if;
 q:=belkhi_private.estimate_core(action,payload);
 if action='approve' and m.tender_id is not null then
   insert into public.belkhi_project_progress(tender_id,plan)
     values(m.tender_id,belkhi_private.plan_from_quote('[]',q))
   on conflict(tender_id) do update
     set plan=belkhi_private.plan_from_quote(public.belkhi_project_progress.plan,q)
     returning plan into assigned_plan;
   update belkhi_private.directory_messages set contract_tasks=array(
     select a.value->>'id' from jsonb_array_elements(assigned_plan) s
       cross join lateral jsonb_array_elements(s.value->'tasks') a
       where (s.value->>'id'='bid-scope' or s.value->>'id' ~ '^quote-stage-[0-9]+$')
         and a.value->>'id' ~ '^(bid|quote)-[0-9]+$'
         and exists(select from jsonb_array_elements(q->'items') i
           where i.value->>'category'='Работы' and i.value->>'name'=a.value->>'name')
   ) where id=m.id;
 end if;
 return q;
end;$$;
revoke all on function belkhi_private.estimate(text,jsonb) from public,anon;
grant execute on function belkhi_private.estimate(text,jsonb) to authenticated;
commit;
