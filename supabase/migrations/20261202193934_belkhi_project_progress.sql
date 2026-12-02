begin;

-- Only the accepted specialist and the tender's customer share this project state.
-- Validator functions are pure: they never inspect another account or bypass RLS.
create function belkhi_private.valid_project_plan(candidate jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare stage jsonb; task jsonb; stage_ids text[]:=array[]::text[]; task_ids text[]:=array[]::text[];
 task_total integer:=0; planned bigint; completed bigint;
begin
 if jsonb_typeof(candidate) is distinct from 'array' then return false; end if;
 if jsonb_array_length(candidate)>200 then return false; end if;
 for stage in select value from jsonb_array_elements(candidate) loop
  if jsonb_typeof(stage) is distinct from 'object' or stage-array['id','name','due','tasks']<>'{}'::jsonb then return false; end if;
  if jsonb_typeof(stage->'id') is distinct from 'string' or length(btrim(stage->>'id')) not between 1 and 90 or length(stage->>'id')>90 or
     jsonb_typeof(stage->'name') is distinct from 'string' or length(btrim(stage->>'name'))<1 or length(stage->>'name')>120 or
     jsonb_typeof(stage->'tasks') is distinct from 'array' then return false; end if;
  if stage->>'id'=any(stage_ids) or jsonb_array_length(stage->'tasks')>500 then return false; end if;
  stage_ids:=array_append(stage_ids,stage->>'id');
  if stage?'due' and (jsonb_typeof(stage->'due') is distinct from 'string' or not (stage->>'due' ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$')) then return false; end if;
  for task in select value from jsonb_array_elements(stage->'tasks') loop
   task_total:=task_total+1;
   if task_total>2000 or jsonb_typeof(task) is distinct from 'object' or
      task-array['id','name','due','assignee','type','target','unit','count','done']<>'{}'::jsonb then return false; end if;
   if jsonb_typeof(task->'id') is distinct from 'string' or length(btrim(task->>'id'))<1 or length(task->>'id')>90 or
      jsonb_typeof(task->'name') is distinct from 'string' or length(btrim(task->>'name'))<1 or length(task->>'name')>120 or
      jsonb_typeof(task->'type') is distinct from 'string' or task->>'type' not in ('Галочка','Количество','Текст','Фото') or
      jsonb_typeof(task->'done') is distinct from 'boolean' then return false; end if;
   if task->>'id'=any(task_ids) then return false; end if;
   task_ids:=array_append(task_ids,task->>'id');
   if task?'due' and (jsonb_typeof(task->'due') is distinct from 'string' or not (task->>'due' ~ '^([0-9]{4}-[0-9]{2}-[0-9]{2})?$')) then return false; end if;
   if task?'assignee' and (jsonb_typeof(task->'assignee') is distinct from 'string' or length(task->>'assignee')>90) then return false; end if;
   if task?'unit' and (jsonb_typeof(task->'unit') is distinct from 'string' or length(task->>'unit')>24) then return false; end if;
   if jsonb_typeof(coalesce(task->'target','0'::jsonb)) is distinct from 'number' or
      not (coalesce(task->>'target','0') ~ '^[0-9]{1,10}$') or
      jsonb_typeof(coalesce(task->'count','0'::jsonb)) is distinct from 'number' or
      not (coalesce(task->>'count','0') ~ '^[0-9]{1,10}$') then return false; end if;
   planned:=coalesce(task->>'target','0')::bigint; completed:=coalesce(task->>'count','0')::bigint;
   if planned>1000000000 or completed>1000000000 then return false; end if;
   if task->>'type'='Количество' and (planned<1 or completed>planned or
      length(btrim(coalesce(task->>'unit','')))<1 or (task->>'done')::boolean<>(completed=planned)) then return false; end if;
  end loop;
 end loop;
 return true;
end;
$$;
create function belkhi_private.valid_project_log(candidate jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare entry jsonb; photo text;
begin
 if jsonb_typeof(candidate) is distinct from 'array' then return false; end if;
 if jsonb_array_length(candidate)>1000 then return false; end if;
 for entry in select value from jsonb_array_elements(candidate) loop
  if jsonb_typeof(entry) is distinct from 'object' or entry-array['at','text','photo']<>'{}'::jsonb then return false; end if;
  if jsonb_typeof(entry->'at') is distinct from 'number' or not (entry->>'at' ~ '^[0-9]{1,16}$') or
     jsonb_typeof(entry->'text') is distinct from 'string' or length(btrim(entry->>'text'))<1 or length(entry->>'text')>2000 then return false; end if;
  if (entry->>'at')::numeric>8640000000000000 then return false; end if;
  if entry?'photo' and entry->'photo'<>'null'::jsonb then
   photo:=entry->>'photo';
   if jsonb_typeof(entry->'photo') is distinct from 'string' or length(photo)>7*1024*1024 or
      not (photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$') then return false; end if;
  end if;
 end loop;
 return true;
end;
$$;
revoke all on function belkhi_private.valid_project_plan(jsonb),belkhi_private.valid_project_log(jsonb) from public,anon,authenticated;
grant execute on function belkhi_private.valid_project_plan(jsonb),belkhi_private.valid_project_log(jsonb) to authenticated;

create table public.belkhi_project_progress (
 tender_id uuid primary key references public.belkhi_tenders(id) on delete cascade,
 plan jsonb not null default '[]'::jsonb check(belkhi_private.valid_project_plan(plan)),
 log jsonb not null default '[]'::jsonb check(belkhi_private.valid_project_log(log)),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 constraint project_progress_size check(octet_length(plan::text)+octet_length(log::text)<=12*1024*1024)
);
alter table public.belkhi_project_progress enable row level security;
revoke all on public.belkhi_project_progress from public,anon,authenticated;
grant select on public.belkhi_project_progress to authenticated;
grant insert(tender_id,plan,log) on public.belkhi_project_progress to authenticated;
grant update(plan,log) on public.belkhi_project_progress to authenticated;
create policy project_participants_read on public.belkhi_project_progress for select to authenticated
 using(exists(select 1 from public.belkhi_tenders t where t.id=tender_id and
  (t.owner_id=(select auth.uid()) or t.winner=(select auth.uid()))));
create policy project_winner_insert on public.belkhi_project_progress for insert to authenticated
 with check(exists(select 1 from public.belkhi_tenders t where t.id=tender_id and t.winner=(select auth.uid())));
create policy project_winner_update on public.belkhi_project_progress for update to authenticated
 using(exists(select 1 from public.belkhi_tenders t where t.id=tender_id and t.winner=(select auth.uid())))
 with check(exists(select 1 from public.belkhi_tenders t where t.id=tender_id and t.winner=(select auth.uid())));
create policy project_unblocked on public.belkhi_project_progress as restrictive for all to authenticated
 using(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())))
 with check(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())));

create function belkhi_private.project_progress_revision() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then new.revision:=1;
 else
  if new.tender_id is distinct from old.tender_id then raise exception 'Нельзя перенести план на другой объект.' using errcode='23514'; end if;
  new.revision:=old.revision+1;
 end if;
 new.updated_at:=now();
 new.updated_by:=auth.uid();
 return new;
end;
$$;
revoke all on function belkhi_private.project_progress_revision() from public,anon,authenticated,service_role;
create trigger project_progress_before_write before insert or update on public.belkhi_project_progress
 for each row execute function belkhi_private.project_progress_revision();

commit;
