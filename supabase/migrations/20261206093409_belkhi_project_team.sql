begin;

-- A team invitation belongs to one awarded project. It never grants access to bids,
-- budgets, contacts or the complete project plan. Assigned tasks are exposed by RPC.
create table public.belkhi_project_members (
 id uuid primary key default gen_random_uuid(),
 tender_id uuid not null references public.belkhi_tenders(id) on delete cascade,
 inviter_id uuid not null references auth.users(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','declined','revoked')),
 invitation_round integer not null default 1 check(invitation_round>0),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 updated_at timestamptz not null default now(),
 unique(tender_id,member_id),
 check(inviter_id<>member_id)
);
create index project_members_member_status_idx on public.belkhi_project_members(member_id,status);
create index project_members_inviter_idx on public.belkhi_project_members(inviter_id);
alter table public.belkhi_project_members enable row level security;
revoke all on public.belkhi_project_members from public,anon,authenticated;
grant select on public.belkhi_project_members to authenticated;
create policy project_member_read on public.belkhi_project_members for select to authenticated
 using(member_id=(select auth.uid()) or exists(select 1 from public.belkhi_tenders t where t.id=tender_id and (t.owner_id=(select auth.uid()) or t.winner=(select auth.uid()))));
create policy project_member_unblocked on public.belkhi_project_members as restrictive for all to authenticated
 using(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())))
 with check(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())));

alter table public.belkhi_notifications drop constraint belkhi_notifications_type_check;
alter table public.belkhi_notifications add constraint belkhi_notifications_type_check
 check(type in ('new_bid','bid_selected','bid_declined','team_invitation'));

create function belkhi_private.team_actor() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from public.belkhi_identities where user_id=actor and username is not null)
   or exists(select 1 from public.belkhi_account_blocks where user_id=actor) then
   raise exception 'Войдите в действующий аккаунт Белхи.' using errcode='42501';
 end if;
 return actor;
end;$$;
revoke all on function belkhi_private.team_actor() from public,anon,authenticated;

create function belkhi_private.team_name(person uuid) returns text
language sql stable set search_path='' as $$
 select coalesce((select p.profile->>'name' from public.belkhi_profiles p where p.user_id=person order by (p.role='worker') desc limit 1),
  (select i.username from public.belkhi_identities i where i.user_id=person),'Участник');
$$;
revoke all on function belkhi_private.team_name(uuid) from public,anon,authenticated;

create function belkhi_private.team_member_json(m public.belkhi_project_members) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',m.id,'tender_id',m.tender_id,
  'tender_title',left(coalesce(t.details->>'title',t.details->>'kind','Объект'),120),
  'inviter_id',m.inviter_id,'inviter_name',belkhi_private.team_name(m.inviter_id),
  'member_id',m.member_id,'member_name',belkhi_private.team_name(m.member_id),
  'member_handle',(select username from public.belkhi_identities where user_id=m.member_id),
  'status',m.status,'created_at',m.created_at,'decided_at',m.decided_at)
 from public.belkhi_tenders t where t.id=m.tender_id;
$$;
revoke all on function belkhi_private.team_member_json(public.belkhi_project_members) from public,anon,authenticated;

-- Only these authenticated, checked entry points can mutate membership records.
-- Definer code is kept in the non-exposed schema; public RPC wrappers are invokers.
create function belkhi_private.team_action(action text,p_tender_id uuid default null,p_handle text default null,p_invitation_id uuid default null,p_accept boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); t public.belkhi_tenders; m public.belkhi_project_members;
 target uuid; handle text; result jsonb; send_event boolean:=false;
begin
 if action='incoming' then
  select coalesce(jsonb_agg(belkhi_private.team_member_json(x) order by x.updated_at desc),'[]'::jsonb) into result
   from public.belkhi_project_members x join public.belkhi_tenders j on j.id=x.tender_id
   where x.member_id=actor and x.status='pending' and j.winner is not null and (x.inviter_id=j.owner_id or x.inviter_id=j.winner)
    and not exists(select 1 from public.belkhi_account_blocks b where b.user_id=x.inviter_id);
  return result;
 end if;
 if action in ('respond','revoke') then
  select * into m from public.belkhi_project_members where id=p_invitation_id for update;
  if not found then raise exception 'Приглашение не найдено.' using errcode='42501';end if;
  p_tender_id:=m.tender_id;
 end if;
 select * into t from public.belkhi_tenders where id=p_tender_id;
 if not found or t.winner is null then raise exception 'Выберите объект с назначенным исполнителем.' using errcode='42501';end if;
 if action='respond' then
  if m.member_id is distinct from actor or m.status<>'pending' or p_accept is null or (m.inviter_id is distinct from t.owner_id and m.inviter_id is distinct from t.winner)
   or exists(select 1 from public.belkhi_account_blocks where user_id=m.inviter_id) then
   raise exception 'Приглашение больше недоступно.' using errcode='42501';end if;
  update public.belkhi_project_members set status=case when p_accept then 'accepted' else 'declined' end,decided_at=now(),updated_at=now()
   where id=m.id returning * into m;
  update public.belkhi_notifications set read_at=coalesce(read_at,now()) where recipient_id=actor and tender_id=m.tender_id and type='team_invitation';
  return belkhi_private.team_member_json(m);
 end if;
 if actor is distinct from t.owner_id and actor is distinct from t.winner then
  raise exception 'Управлять командой может только заказчик или выбранный исполнитель этого объекта.' using errcode='42501';
 end if;
 if action='list' then
  select coalesce(jsonb_agg(belkhi_private.team_member_json(x) order by x.created_at),'[]'::jsonb) into result
   from public.belkhi_project_members x where x.tender_id=t.id;
  return result;
 elsif action='revoke' then
  update public.belkhi_project_members set status='revoked',updated_at=now() where id=m.id returning * into m;
  update public.belkhi_notifications set read_at=coalesce(read_at,now()) where recipient_id=m.member_id and tender_id=m.tender_id and type='team_invitation';
  return belkhi_private.team_member_json(m);
 elsif action<>'invite' then raise exception 'Неизвестное действие команды.';end if;
 handle:=lower(ltrim(btrim(coalesce(p_handle,'')),'@'));
 if not belkhi_private.valid_username(handle) then raise exception 'Укажите действующий ник без пробелов.';end if;
 select user_id into target from public.belkhi_identities where username=handle;
 if target is null or exists(select 1 from public.belkhi_account_blocks where user_id=target) then raise exception 'Пользователь с таким ником не найден.';end if;
 if target in (actor,t.owner_id,t.winner) then raise exception 'Этот пользователь уже является участником объекта.';end if;
 if (select count(*) from public.belkhi_project_members where tender_id=t.id)>=500
   and not exists(select 1 from public.belkhi_project_members where tender_id=t.id and member_id=target) then raise exception 'В команде слишком много участников.';end if;
 insert into public.belkhi_project_members(tender_id,inviter_id,member_id) values(t.id,actor,target)
  on conflict(tender_id,member_id) do nothing returning * into m;
 if found then send_event:=true;
 else
  select * into m from public.belkhi_project_members where tender_id=t.id and member_id=target for update;
  if m.status in ('declined','revoked') then
   update public.belkhi_project_members set inviter_id=actor,status='pending',invitation_round=invitation_round+1,created_at=now(),decided_at=null,updated_at=now()
    where id=m.id returning * into m;send_event:=true;
  end if;
 end if;
 if send_event then
  insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
   values(target,'team-invitation:'||m.id::text||':'||m.invitation_round::text,'team_invitation','Приглашение в команду',
    left(belkhi_private.team_name(actor)||' приглашает вас на объект «'||coalesce(t.details->>'title',t.details->>'kind','Объект')||'». Примите приглашение, чтобы видеть назначенные вам задачи.',300),t.id)
   on conflict(event_key) do nothing;
 end if;
 return belkhi_private.team_member_json(m);
end;$$;
revoke all on function belkhi_private.team_action(text,uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function belkhi_private.team_action(text,uuid,text,uuid,boolean) to authenticated;

create function public.belkhi_team_invite(p_tender_id uuid,p_handle text) returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.team_action('invite',p_tender_id,p_handle);$$;
create function public.belkhi_team_members(p_tender_id uuid) returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.team_action('list',p_tender_id);$$;
create function public.belkhi_team_invitations() returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.team_action('incoming');$$;
create function public.belkhi_team_respond(p_invitation_id uuid,p_accept boolean) returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.team_action('respond',null,null,p_invitation_id,p_accept);$$;
create function public.belkhi_team_revoke(p_invitation_id uuid) returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.team_action('revoke',null,null,p_invitation_id);$$;
revoke all on function public.belkhi_team_invite(uuid,text),public.belkhi_team_members(uuid),public.belkhi_team_invitations(),public.belkhi_team_respond(uuid,boolean),public.belkhi_team_revoke(uuid) from public,anon,authenticated;
grant execute on function public.belkhi_team_invite(uuid,text),public.belkhi_team_members(uuid),public.belkhi_team_invitations(),public.belkhi_team_respond(uuid,boolean),public.belkhi_team_revoke(uuid) to authenticated;

create function belkhi_private.assigned_projects() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); result jsonb;
begin
 select coalesce(jsonb_agg(j.payload),'[]'::jsonb) into result from (
  select jsonb_build_object('id',t.id,'cloud',true,'teamAccess',true,'title',left(coalesce(t.details->>'title',t.details->>'kind','Объект'),120),
   'kind','Работы команды','district','','budget',0,'period','','winner',t.winner,'log','[]'::jsonb,'projectRevision',p.revision,
   'plan',coalesce((select jsonb_agg(jsonb_build_object('id',s.value->>'id','name',s.value->>'name','due',coalesce(s.value->>'due',''),'tasks',
     (select jsonb_agg(task.value) from jsonb_array_elements(s.value->'tasks') task where task.value->>'assignee'=actor::text)))
     from jsonb_array_elements(p.plan) s where exists(select 1 from jsonb_array_elements(s.value->'tasks') task where task.value->>'assignee'=actor::text)),'[]'::jsonb)) payload
  from public.belkhi_project_members m join public.belkhi_tenders t on t.id=m.tender_id
   left join public.belkhi_project_progress p on p.tender_id=t.id
  where m.member_id=actor and m.status='accepted' and t.winner is not null and (m.inviter_id=t.owner_id or m.inviter_id=t.winner)
   and not exists(select 1 from public.belkhi_account_blocks b where b.user_id in (m.inviter_id,t.winner))
 ) j;
 return result;
end;$$;
revoke all on function belkhi_private.assigned_projects() from public,anon,authenticated;
grant execute on function belkhi_private.assigned_projects() to authenticated;
create function public.belkhi_team_assigned_projects() returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.assigned_projects();$$;
revoke all on function public.belkhi_team_assigned_projects() from public,anon,authenticated;
grant execute on function public.belkhi_team_assigned_projects() to authenticated;

create function belkhi_private.team_report(p_tender_id uuid,p_task_id text,p_revision bigint,p_amount bigint default null,p_note text default '',p_photo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); m public.belkhi_project_members; progress public.belkhi_project_progress;
 task jsonb; stage_position integer; task_position integer; new_count bigint; report_text text; label text;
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
 label:=belkhi_private.team_name(actor);
 if task->>'type'='Количество' then
  new_count:=(task->>'count')::bigint+coalesce(p_amount,0);
  if p_amount is null or p_amount<1 or new_count>(task->>'target')::bigint then raise exception 'Объём превышает остаток или введён неверно.';end if;
  task:=jsonb_set(jsonb_set(task,'{count}',to_jsonb(new_count)),'{done}',to_jsonb(new_count=(task->>'target')::bigint));
  report_text:=label||' · '||(task->>'name')||' · +'||p_amount::text||' '||(task->>'unit');
 else
  if task->>'type'='Фото' and p_photo is null then raise exception 'Добавьте фотографию результата.';end if;
  if task->>'type'='Текст' and length(btrim(coalesce(p_note,'')))=0 then raise exception 'Опишите выполненную работу.';end if;
  task:=jsonb_set(task,'{done}','true'::jsonb);
  report_text:=label||' · '||(task->>'name')||' · '||coalesce(nullif(btrim(p_note),''),'Выполнено');
 end if;
 progress.plan:=jsonb_set(progress.plan,array[stage_position::text,'tasks',task_position::text],task);
 progress.log:=progress.log||jsonb_build_array(jsonb_build_object('at',floor(extract(epoch from clock_timestamp())*1000)::bigint,'text',report_text,'photo',p_photo));
 if octet_length(progress.plan::text)+octet_length(progress.log::text)>12*1024*1024 then raise exception 'Размер плана и фотоотчётов превышает 12 МБ. Уменьшите фотографию.';end if;
 update public.belkhi_project_progress set plan=progress.plan,log=progress.log where tender_id=p_tender_id returning * into progress;
 return jsonb_build_object('task',task,'revision',progress.revision);
end;$$;
revoke all on function belkhi_private.team_report(uuid,text,bigint,bigint,text,text) from public,anon,authenticated;
grant execute on function belkhi_private.team_report(uuid,text,bigint,bigint,text,text) to authenticated;
create function public.belkhi_team_report(p_tender_id uuid,p_task_id text,p_revision bigint,p_amount bigint default null,p_note text default '',p_photo text default null) returns jsonb
language sql security invoker set search_path='' as $$select belkhi_private.team_report(p_tender_id,p_task_id,p_revision,p_amount,p_note,p_photo);$$;
revoke all on function public.belkhi_team_report(uuid,text,bigint,bigint,text,text) from public,anon,authenticated;
grant execute on function public.belkhi_team_report(uuid,text,bigint,bigint,text,text) to authenticated;

notify pgrst,'reload schema';
commit;
