begin;

-- Keep the optional employee comment with quantity reports, alongside the
-- measured progress and optional photo. Existing task/row authorization is unchanged.
create or replace function belkhi_private.team_report(p_tender_id uuid,p_task_id text,p_revision bigint,p_amount bigint default null,p_note text default '',p_photo text default null)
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
 update public.belkhi_project_progress set plan=progress.plan,log=progress.log where tender_id=p_tender_id returning * into progress;
 return jsonb_build_object('task',task,'revision',progress.revision);
end;$$;

notify pgrst,'reload schema';
commit;
