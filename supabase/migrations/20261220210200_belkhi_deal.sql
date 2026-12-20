begin;
-- Only the RPC projects role-appropriate fields. Never expose a ledger directly.
create table public.belkhi_deals(
 tender_id uuid primary key references public.belkhi_tenders on delete cascade,
 foreman_id uuid references auth.users on delete set null,
 status text not null default 'active' check(status in ('active','review','closed')),
 updated_at timestamptz not null default now()
);
create table public.belkhi_deal_events(
 id uuid primary key default gen_random_uuid(), tender_id uuid not null references public.belkhi_tenders on delete cascade,
 actor_id uuid references auth.users on delete set null, kind text not null, note text not null,
 quote_revision integer, quote_total numeric,
 created_at timestamptz not null default clock_timestamp()
);
create table public.belkhi_deal_expenses(
 id uuid primary key default gen_random_uuid(), tender_id uuid not null references public.belkhi_tenders on delete cascade,
 actor_id uuid references auth.users on delete set null, kind text not null check(kind in ('materials','delivery','other','extra')),
 purpose text not null check(length(btrim(purpose)) between 1 and 200),
 amount numeric(14,2) not null check(amount>0 and amount<1000000000000),
 reason text not null check(length(reason)<=500 and (kind<>'extra' or length(btrim(reason))>0)),
 status text not null check((kind='extra' and status in ('pending','approved','rejected')) or (kind<>'extra' and status='recorded')),
 file_id uuid references belkhi_private.deal_files(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table belkhi_private.deal_reports(
 id uuid primary key default gen_random_uuid(), tender_id uuid not null references public.belkhi_tenders on delete cascade,
 task_id text not null, actor_id uuid not null references auth.users on delete cascade,
 original jsonb not null, result jsonb not null, entry jsonb not null,
 status text not null default 'pending' check(status in ('pending','accepted','returned')),
 reply text, created_at timestamptz not null default clock_timestamp()
);
create unique index deal_pending on belkhi_private.deal_reports(tender_id,task_id) where status='pending';
create index deal_reports_by_project on belkhi_private.deal_reports(tender_id,created_at desc);
create index deal_expenses_by_project on public.belkhi_deal_expenses(tender_id,created_at desc);
create index deal_events_by_project on public.belkhi_deal_events(tender_id,created_at desc);
alter table public.belkhi_deals enable row level security;
alter table public.belkhi_deal_events enable row level security;
alter table public.belkhi_deal_expenses enable row level security;
alter table belkhi_private.deal_reports enable row level security;
revoke all on public.belkhi_deals,public.belkhi_deal_events,public.belkhi_deal_expenses,belkhi_private.deal_reports from public,anon,authenticated;

create function belkhi_private.deal_created() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.winner is not null and (tg_op='INSERT' or old.winner is null) then
  insert into public.belkhi_deals(tender_id,foreman_id) values(new.id,
   case when exists(select from public.belkhi_tender_bids b where b.tender_id=new.id and b.performer_id=new.winner and b.terms ~ '(^|\n)(Беру на себя|Доп. работа): ') then new.winner end) on conflict do nothing;
  insert into public.belkhi_deal_events(tender_id,actor_id,kind,note) values(new.id,new.owner_id,'winner','Заказчик выбрал исполнителя');
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.deal_created() from public,anon,authenticated;
create trigger deal_selected after insert or update of winner on public.belkhi_tenders for each row execute function belkhi_private.deal_created();
insert into public.belkhi_deals(tender_id) select id from public.belkhi_tenders where winner is not null on conflict do nothing;

-- A report updates the shared plan only once the reviewer accepts it.
-- For legacy teams without a reviewer the existing submission API remains immediate.
create function belkhi_private.guard_deal_plan() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.belkhi_deals where tender_id=new.tender_id and status<>'active') then
   raise exception 'Объект передан на приёмку или закрыт.';
 end if;
 if exists(select from belkhi_private.deal_reports r where r.tender_id=new.tender_id and r.status='pending'
   and not exists(select from jsonb_array_elements(new.plan) s,jsonb_array_elements(s->'tasks') q where q=r.original)) then
   raise exception 'Сначала примите отчёт или верните его на доработку.';
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.guard_deal_plan() from public,anon,authenticated;
create trigger guard_deal_plan before insert or update on public.belkhi_project_progress for each row execute function belkhi_private.guard_deal_plan();

create function belkhi_private.guard_deal_quote() returns trigger language plpgsql security definer set search_path='' as $$
declare state text:=new.details->'quote'->>'state';
begin
 if new.tender_id is not null and (tg_op='INSERT' or new.details->'quote' is distinct from old.details->'quote') then
  if (select status from public.belkhi_deals where tender_id=new.tender_id for update)<>'active' then
    raise exception 'Объект передан на приёмку или закрыт.';
  end if;
  if state='approved' then
   update public.belkhi_deals set foreman_id=new.recipient where tender_id=new.tender_id and foreman_id is null;
  end if;
  if state in ('review','approved','changes') and (tg_op='INSERT' or state is distinct from old.details->'quote'->>'state') then
   insert into public.belkhi_deal_events(tender_id,actor_id,kind,quote_revision,quote_total,note)
    values(new.tender_id,auth.uid(),'estimate',(new.details->'quote'->>'revision')::int,(new.details->'quote'->>'total')::numeric,
    case state when 'approved' then 'Заказчик согласовал смету' when 'review' then 'Смета передана на согласование' else 'Запрошены изменения сметы' end);
  end if;
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.guard_deal_quote() from public,anon,authenticated;
create trigger guard_deal_quote before insert or update on belkhi_private.directory_messages for each row execute function belkhi_private.guard_deal_quote();

create or replace function belkhi_private.team_report(p_tender_id uuid,p_task_id text,p_revision bigint,p_amount bigint default null,p_note text default '',p_photo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); m public.belkhi_project_members; progress public.belkhi_project_progress;
 task jsonb; stage_position integer; task_position integer; new_count bigint; report_text text; label text; original jsonb;
begin
 select * into m from public.belkhi_project_members where tender_id=p_tender_id and member_id=actor and status='accepted' for share;
 if not found or exists(select 1 from public.belkhi_account_blocks where user_id=m.inviter_id)
  or not exists(select 1 from public.belkhi_tenders t where t.id=p_tender_id and t.winner is not null and (m.inviter_id=t.owner_id or m.inviter_id=t.winner) and not exists(select 1 from public.belkhi_account_blocks b where b.user_id=t.winner)) then
  raise exception 'Доступ к объекту отозван или приглашение не принято.' using errcode='42501';end if;
 select * into progress from public.belkhi_project_progress where tender_id=p_tender_id for update;
 if not found then raise exception 'План объекта ещё не создан.';end if;
 if not coalesce(belkhi_private.valid_project_plan(progress.plan),false) or not coalesce(belkhi_private.valid_project_log(progress.log),false) then raise exception 'План объекта содержит неподдерживаемые данные. Обновите объект.';end if;
 if jsonb_array_length(progress.log)>=1000 then raise exception 'В журнале слишком много записей. Обратитесь к руководителю.';end if;
 if p_revision is null or p_revision<>progress.revision then raise exception 'План уже изменился. Обновите задачи перед отправкой отчёта.' using errcode='40001';end if;
 select s.ordinality::integer-1,q.ordinality::integer-1,q.value into stage_position,task_position,task
  from jsonb_array_elements(progress.plan) with ordinality s(value,ordinality),jsonb_array_elements(s.value->'tasks') with ordinality q(value,ordinality)
  where q.value->>'id'=p_task_id;
 if task is null or task->>'assignee' is distinct from actor::text then raise exception 'Эта задача вам не назначена.' using errcode='42501';end if;
 if (task->>'done')::boolean then raise exception 'Задача уже выполнена.';end if;
 if length(coalesce(p_note,''))>1000 then raise exception 'Сократите отчёт до 1000 символов.';end if;
 if p_photo is not null and (length(p_photo)>7*1024*1024 or p_photo !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$') then raise exception 'Выберите фотографию JPG, PNG или WebP до 5 МБ.';end if;
 original:=task;
 label:=belkhi_private.team_name(actor);
 if task->>'type'='Количество' then
  new_count:=(task->>'count')::bigint+coalesce(p_amount,0);
  if p_amount is null or p_amount<1 or new_count>(task->>'target')::bigint then raise exception 'Объём превышает остаток или введён неверно.';end if;
  task:=jsonb_set(jsonb_set(task,'{count}',to_jsonb(new_count)),'{done}',to_jsonb(new_count=(task->>'target')::bigint));
  report_text:=label||' · '||(task->>'name')||' · +'||p_amount::text||' '||(task->>'unit')||case when nullif(btrim(coalesce(p_note,'')),'') is null then '' else ' · '||btrim(p_note) end;
 else
  if task->>'type'='Фото' and p_photo is null then raise exception 'Добавьте фотографию результата.';end if;
  if task->>'type'='Текст' and length(btrim(coalesce(p_note,'')))=0 then raise exception 'Опишите выполненную работу.';end if;
  task:=jsonb_set(task,'{done}','true'::jsonb);
  report_text:=label||' · '||(task->>'name')||' · '||coalesce(nullif(btrim(p_note),''),'Выполнено');
 end if;
 progress.plan:=jsonb_set(progress.plan,array[stage_position::text,'tasks',task_position::text],task);
 progress.log:=progress.log||jsonb_build_array(jsonb_build_object('at',floor(extract(epoch from clock_timestamp())*1000)::bigint,'text',report_text,'photo',p_photo));
 if octet_length(progress.plan::text)+octet_length(progress.log::text)>12*1024*1024 then raise exception 'Размер плана и фотоотчётов превышает 12 МБ. Уменьшите фотографию.';end if;
 if exists(select from public.belkhi_deals where tender_id=p_tender_id and foreman_id is not null) then
  if exists(select from belkhi_private.deal_reports where tender_id=p_tender_id and task_id=p_task_id and status='pending') then
   raise exception 'Отчёт уже на проверке.';
  end if;
  insert into belkhi_private.deal_reports(tender_id,task_id,actor_id,original,result,entry)
    values(p_tender_id,p_task_id,actor,original,task,progress.log->-1);
  insert into public.belkhi_deal_events(tender_id,actor_id,kind,note) values(p_tender_id,actor,'submitted','На проверке · '||(task->>'name'));
  update public.belkhi_project_progress set plan=plan where tender_id=p_tender_id returning * into progress;
  return jsonb_build_object('task',original,'revision',progress.revision,'pending',true);
 end if;
 update public.belkhi_project_progress set plan=progress.plan,log=progress.log where tender_id=p_tender_id returning * into progress;
 return jsonb_build_object('task',task,'revision',progress.revision);
end;$$;


create function belkhi_private.deal(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor(); tid uuid:=(payload->>'tender_id')::uuid;
 t public.belkhi_tenders; d public.belkhi_deals; p public.belkhi_project_progress;
 r belkhi_private.deal_reports; x public.belkhi_deal_expenses;
 viewer text; uid uuid; note text; event_kind text; team jsonb; reports jsonb; events jsonb;
 stage_i int; task_i int; current_task jsonb; new_task jsonb; quote jsonb; base numeric;
 reason text:=btrim(coalesce(payload->>'reason','')); cnt int; completed int; out_data jsonb;
begin
 if action='labels' then
  return coalesce((select jsonb_object_agg(j.id::text,jsonb_build_object('status',a.status,'due',
    (select m.details->'quote'->>'due' from belkhi_private.directory_messages m where m.tender_id=a.tender_id and m.details->'quote'->>'state'='approved'),'role',
    case actor when j.winner then 'manager' when j.owner_id then 'customer' when a.foreman_id then 'foreman' else 'worker' end))
   from public.belkhi_deals a join public.belkhi_tenders j on j.id=a.tender_id
   where j.winner is not null and (actor in (j.owner_id,j.winner) or exists(select from public.belkhi_project_members m
    where m.tender_id=j.id and m.member_id=actor and m.inviter_id in (j.owner_id,j.winner) and m.status='accepted'))
    and not exists(select from public.belkhi_account_blocks where user_id in(j.owner_id,j.winner))),'{}');
 end if;
 if tid is null or action is null or octet_length(payload::text)>8192 then raise exception 'Проверьте объект и данные формы.';end if;
 select * into t from public.belkhi_tenders where id=tid and winner is not null;
 if not found or exists(select from public.belkhi_account_blocks where user_id in (t.winner,t.owner_id)) then
  raise exception 'Объект недоступен.' using errcode='42501';
 end if;
 if actor=t.winner then viewer:='manager';
 elsif actor=t.owner_id then viewer:='customer';
 elsif exists(select from public.belkhi_project_members where tender_id=tid and member_id=actor and status='accepted' and inviter_id in (t.winner,t.owner_id)) then viewer:='worker';
 else raise exception 'Нет доступа к объекту.' using errcode='42501';end if;
 if action='get' then
  select * into p from public.belkhi_project_progress where tender_id=tid;
  select * into d from public.belkhi_deals where tender_id=tid;
 else
  select * into p from public.belkhi_project_progress where tender_id=tid for update;
  select * into d from public.belkhi_deals where tender_id=tid for update;
  if d.status='closed' or (d.status='review' and action not in ('close','reopen')) then
    raise exception 'Объект передан на приёмку или закрыт.';
  end if;
 end if;
 if d.tender_id is null then raise exception 'Нет общей карточки заказа.';end if;
 if viewer='worker' and actor=d.foreman_id then viewer:='foreman';end if;
 if length(reason)>500 then raise exception 'Сократите комментарий до 500 символов.';end if;
 select details->'quote' into quote from belkhi_private.directory_messages where tender_id=tid;
 select price into base from public.belkhi_tender_bids where tender_id=tid and performer_id=t.winner;
 select count(*),count(*) filter(where (q->>'done')::boolean) into cnt,completed
   from jsonb_array_elements(p.plan) s,jsonb_array_elements(s->'tasks') q;
 if action='get' then
  select coalesce(jsonb_agg(jsonb_build_object('id',m.member_id,'name',belkhi_private.team_name(m.member_id)) order by m.created_at),'[]') into team
    from public.belkhi_project_members m where m.tender_id=tid and m.status='accepted' and m.inviter_id in(t.winner,t.owner_id)
    and (viewer in ('foreman','manager','customer') or m.member_id in (actor,d.foreman_id))
    and not exists(select from public.belkhi_account_blocks where user_id=m.member_id);
  select coalesce(jsonb_agg(jsonb_build_object('id',z.id,'author',belkhi_private.team_name(z.actor_id),
    'task',z.task_id,'name',z.original->>'name','status',z.status,'reply',z.reply,'text',z.entry->>'text',
    'photo',case when z.status='pending' and viewer in ('manager','foreman') then z.entry->>'photo' end,
    'canReview',viewer in ('manager','foreman') and z.actor_id<>actor) order by z.created_at desc),'[]') into reports
    from (select distinct on(task_id) * from belkhi_private.deal_reports where tender_id=tid
      and (viewer in ('manager','foreman') or actor_id=actor) order by task_id,(status='pending') desc,created_at desc) z;
  out_data:=jsonb_build_object('role',viewer,'status',d.status,'manager',belkhi_private.team_name(t.winner),'owner',t.winner,
   'foreman',d.foreman_id,'team',team,'reports',reports,'revision',p.revision);
  if viewer='worker' then return out_data;end if;
  out_data:=out_data||jsonb_build_object('protected',(select contract_tasks from belkhi_private.directory_messages where tender_id=tid));
  if viewer='foreman' then return out_data||jsonb_build_object('plan',coalesce(p.plan,'[]'));end if;
  select coalesce(jsonb_agg(jsonb_build_object('note',e.note,'revision',e.quote_revision,'price',e.quote_total,'at',e.created_at,'who',belkhi_private.team_name(e.actor_id)) order by e.created_at desc),'[]')
    into events from public.belkhi_deal_events e where e.tender_id=tid;
  return out_data||jsonb_build_object('events',events,'total',cnt,'done',completed,'price',base,
    'quote',quote->>'state','contract',case when quote->>'state'='approved' then (quote->>'total')::numeric else base end,
    'expenses',coalesce((select jsonb_agg(to_jsonb(ex)||jsonb_build_object('file',fi.title) order by ex.created_at desc)
      from public.belkhi_deal_expenses ex left join belkhi_private.deal_files fi on fi.id=ex.file_id where ex.tender_id=tid),'[]'));
 elsif action='foreman' and viewer='manager' then
  uid:=(payload->>'member')::uuid;
  if uid is null or uid<>actor and not exists(select from public.belkhi_project_members m where m.tender_id=tid and m.member_id=uid
    and m.inviter_id in(t.winner,t.owner_id) and m.status='accepted' and not exists(select from public.belkhi_account_blocks where user_id=uid)) then
   raise exception 'Выберите сотрудника, принявшего приглашение.';
  end if;
  update public.belkhi_deals set foreman_id=uid,updated_at=now() where tender_id=tid;
  event_kind:='foreman';note:='Принимает отчёты · '||belkhi_private.team_name(uid);
 elsif action in ('assign','create') and viewer in ('foreman','manager') then
  if p.revision is distinct from (payload->>'revision')::bigint or p.revision is null then raise exception 'Обновите план работ.';end if;
  uid:=(payload->>'member')::uuid;
  if uid is null or (uid<>t.winner and not exists(select from public.belkhi_project_members m where m.tender_id=tid and m.member_id=uid
    and m.inviter_id in(t.winner,t.owner_id) and m.status='accepted' and not exists(select from public.belkhi_account_blocks where user_id=uid))) then
    raise exception 'Выберите сотрудника объекта.';end if;
  select ordinality-1 into stage_i from jsonb_array_elements(p.plan) with ordinality where value->>'id'=payload->>'stage';
  if stage_i is null then raise exception 'Этап не найден.';end if;
  if action='assign' then
   select ordinality-1,value into task_i,current_task from jsonb_array_elements(p.plan->stage_i->'tasks') with ordinality where value->>'id'=payload->>'task';
   if task_i is null or (current_task->>'done')::boolean then raise exception 'Нет активной задачи.';end if;
  else
   task_i:=jsonb_array_length(p.plan->stage_i->'tasks');
   current_task:=jsonb_build_object('id',gen_random_uuid(),'done',false,'type','Галочка');
  end if;
  new_task:=current_task||jsonb_build_object('assignee',case when uid=t.winner then '' else uid::text end,'due',coalesce(payload->>'due',''),'name',btrim(payload->>'name'));
  if coalesce((current_task->>'count')::int,0)=0 and payload?'type' then
    new_task:=new_task||jsonb_build_object('type',payload->>'type','unit',coalesce(payload->>'unit',''),'target',coalesce(nullif(payload->>'target','')::int,0),'count',0);
  end if;
  note:=case action when 'assign' then 'Назначено' else 'Добавлено' end||' · '||(new_task->>'name')||' · '||belkhi_private.team_name(uid);
  event_kind:=action;
  update public.belkhi_project_progress set plan=jsonb_set(plan,array[stage_i::text,'tasks',task_i::text],new_task),
    log=log||jsonb_build_array(jsonb_build_object('at',floor(extract(epoch from now())*1000)::bigint,'text',note,'photo',null)) where tender_id=tid;
 elsif action in ('accept','return') and viewer in ('manager','foreman') then
  select * into r from belkhi_private.deal_reports where tender_id=tid and status='pending' and id=(payload->>'id')::uuid for update;
  if not found or r.actor_id=actor then raise exception 'Этот отчёт недоступен для проверки.';end if;
  if action='return' and reason='' then raise exception 'Укажите, что исправить.';end if;
  event_kind:=case action when 'accept' then 'accepted' else 'returned' end;
  update belkhi_private.deal_reports set status=event_kind,reply=reason where id=r.id;
  note:=(case action when 'accept' then 'Принято' else 'На доработку' end)||' · '||(r.original->>'name')||case when reason<>'' then ' · '||reason else '' end;
  if action='accept' then
   select s.ordinality-1,q.ordinality-1 into stage_i,task_i from jsonb_array_elements(p.plan) with ordinality s(value,ordinality),
    jsonb_array_elements(s.value->'tasks') with ordinality q(value,ordinality) where q.value=r.original;
   if task_i is null then raise exception 'Задача изменилась. Верните отчёт на доработку.';end if;
   update public.belkhi_project_progress set plan=jsonb_set(plan,array[stage_i::text,'tasks',task_i::text],r.result),log=log||jsonb_build_array(r.entry) where tender_id=tid;
  else
   update public.belkhi_project_progress set plan=plan where tender_id=tid;
  end if;
 elsif action='expense' and viewer in ('manager','customer') then
  if viewer='customer' and payload->>'kind'='extra' then raise exception 'Допработы запрашивает исполнитель.';end if;
  uid:=nullif(payload->>'file','')::uuid;
  if uid is not null and not exists(select from belkhi_private.deal_files where id=uid and project=tid::text and kind<>'Оплата') then raise exception 'Выберите документ этого объекта.';end if;
  insert into public.belkhi_deal_expenses(tender_id,actor_id,kind,purpose,amount,reason,status,file_id)
    values(tid,actor,payload->>'kind',btrim(payload->>'purpose'),(payload->>'amount')::numeric,reason,
     case when payload->>'kind'='extra' then 'pending' else 'recorded' end,uid) returning * into x;
  event_kind:='expense';note:=(case when x.status='pending' then 'Запрос доплаты' else 'Расход' end)||' · '||x.purpose||' · '||x.amount||' ₽';
 elsif action in ('approve','reject') and viewer='customer' then
  event_kind:=case action when 'approve' then 'approved' else 'rejected' end;
  update public.belkhi_deal_expenses set status=event_kind where tender_id=tid and id=(payload->>'id')::uuid and status='pending' returning * into x;
  if not found then raise exception 'Запрос уже рассмотрен или недоступен.';end if;
  note:=(case action when 'approve' then 'Согласовано' else 'Отклонено' end)||' · '||x.purpose||' · '||x.amount||' ₽';
 elsif (action='review' and viewer='manager' and d.status='active') or
       (action in ('close','reopen') and viewer='customer' and d.status='review') then
  if action<>'reopen' and (cnt=0 or completed<>cnt or quote->>'state' in ('review','changes') or
    exists(select from public.belkhi_deal_expenses where tender_id=tid and status='pending') or
    exists(select from belkhi_private.deal_reports where tender_id=tid and status='pending')) then
   raise exception 'Завершите задачи и согласуйте смету, отчёты и доплаты.';
  end if;
  if action='reopen' and reason='' then raise exception 'Укажите причину возврата.';end if;
  update public.belkhi_deals set status=case action when 'review' then 'review' when 'close' then 'closed' else 'active' end,updated_at=now() where tender_id=tid;
  event_kind:=case action when 'review' then 'review' when 'close' then 'closed' else 'reopened' end;
  note:=case action when 'review' then 'Работы переданы заказчику' when 'close' then 'Заказчик принял работы. Объект закрыт' else 'Заказчик вернул объект · '||reason end;
 else raise exception 'Действие недоступно.' using errcode='42501';end if;
 insert into public.belkhi_deal_events(tender_id,actor_id,kind,note) values(tid,actor,event_kind,note);
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function belkhi_private.deal(text,jsonb) from public,anon,authenticated;
grant execute on function belkhi_private.deal(text,jsonb) to authenticated;
create function public.belkhi_deal(action text,payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.deal(action,payload)$$;
revoke all on function public.belkhi_deal(text,jsonb) from public,anon,authenticated;
grant execute on function public.belkhi_deal(text,jsonb) to authenticated;
-- Only an event descriptor goes to the audit trail, never the attachment.
create function belkhi_private.deal_file_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.project like 'agreement-%' then return new;end if;
 if tg_op='UPDATE' and old.received is not distinct from new.received then return new;end if;
 insert into public.belkhi_deal_events(tender_id,actor_id,kind,note) values(new.project::uuid,auth.uid(),
  case when tg_op='UPDATE' then 'receipt' when new.kind='Оплата' then 'payment' else 'document' end,
  case when tg_op='UPDATE' then 'Получение подтверждено · '||new.kind
   when new.kind='Оплата' then 'Получено · '||new.amount||' ₽' else 'Добавлен документ · '||new.kind end);
 return new;
end;$$;
revoke all on function belkhi_private.deal_file_event() from public,anon,authenticated;
create trigger deal_file_event after insert or update of received on belkhi_private.deal_files for each row execute function belkhi_private.deal_file_event();

notify pgrst,'reload schema';
commit;
