begin;
create table belkhi_private.specialty_requests (
 id uuid primary key default gen_random_uuid(),
 membership uuid not null references public.belkhi_project_members on delete cascade,
 round_no int not null,
 manager uuid not null references auth.users on delete cascade,
 skill text not null check(length(skill) between 1 and 100),
 status text not null default 'pending' check(status in ('pending','accepted','declined')),
 decided timestamptz
);
alter table belkhi_private.specialty_requests enable row level security;
revoke all on belkhi_private.specialty_requests from public,anon,authenticated;
create unique index specialty_pending on belkhi_private.specialty_requests(membership,round_no) where status='pending';
create index specialty_history on belkhi_private.specialty_requests(membership,round_no,decided desc);
alter table public.belkhi_notifications drop constraint belkhi_notifications_type_check;
alter table public.belkhi_notifications add constraint belkhi_notifications_type_check
 check(type in ('new_bid','bid_selected','bid_declined','team_invitation','team_joined','specialty_request','specialty_result'));

create function belkhi_private.specialties(mid uuid, skill_name text, request_id uuid, decision boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor();
 rec record;
 pending belkhi_private.specialty_requests;
 current_skill text;
 options jsonb;
 output jsonb:='[]';
begin
 if mid is null and (request_id is not null or decision is not null or skill_name is not null) then raise exception 'Выберите объект'; end if;
 if mid is not null then
  perform 1 from public.belkhi_project_members m join public.belkhi_tenders t on t.id=m.tender_id
    where m.id=mid and actor in (m.member_id,t.owner_id,t.winner) for update of m for share of t;
 end if;
 for rec in select m.*,t.owner_id,t.winner,coalesce(t.details->>'title',t.details->>'kind','Объект') as title,
 coalesce(t.details->>'city',t.details->>'district','') as city
 from public.belkhi_project_members m join public.belkhi_tenders t on t.id=m.tender_id
 where (mid is null or mid=m.id) and m.status='accepted' and t.winner is not null
 and m.inviter_id in (t.owner_id,t.winner) and actor in (m.member_id,t.owner_id,t.winner)
 and not exists(select from public.belkhi_account_blocks where user_id=m.member_id)
 loop
  select profile->'skills' into options from public.belkhi_profiles where user_id=rec.member_id and role='worker' for share;
  options:=coalesce(options,'[]');
  select skill into current_skill from belkhi_private.specialty_requests where membership=rec.id and round_no=rec.invitation_round and status='accepted' order by decided desc limit 1;
  current_skill:=coalesce(current_skill,options->>0,'Не указана');
  select * into pending from belkhi_private.specialty_requests where membership=rec.id and round_no=rec.invitation_round and status='pending';
  if mid is null then
   output:=output||jsonb_build_object('membership',rec.id,'tender_id',rec.tender_id,'tender_title',concat_ws(' · ',rec.title,nullif(rec.city,'')),
    'skills',options,'current',current_skill,'skill',pending.skill,'id',pending.id,'incoming',actor=rec.member_id,
    'inviter_name',case when pending.id is not null then belkhi_private.team_name(pending.manager) end);
  elsif actor=rec.member_id and decision is not null and request_id=pending.id then
   if decision and (not (options @> jsonb_build_array(pending.skill)) or pending.manager not in (rec.owner_id,rec.winner)
    or exists(select from public.belkhi_account_blocks where user_id=pending.manager)) then raise exception 'Запрос устарел. Отклоните его.'; end if;
   update belkhi_private.specialty_requests set status=case when decision then 'accepted' else 'declined' end,decided=clock_timestamp() where id=request_id returning * into pending;
   update public.belkhi_notifications set read_at=coalesce(read_at,now()),title=case when decision then 'Вы подтвердили специальность' else 'Вы отклонили запрос' end where id=request_id and recipient_id=actor;
   insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
   values(pending.manager,'specialty-result:'||pending.id,'specialty_result',case when decision then 'Запрос принят' else 'Запрос отклонён' end,
    left(belkhi_private.team_name(actor)||' · '||pending.skill||' · '||rec.title,300),rec.tender_id);
   return jsonb_build_object('id',pending.id,'status',pending.status);
  elsif actor<>rec.member_id and decision is null and request_id is null and pending.id is null and skill_name<>current_skill and options @> jsonb_build_array(skill_name) then
   insert into belkhi_private.specialty_requests(membership,round_no,manager,skill) values(rec.id,rec.invitation_round,actor,skill_name) returning * into pending;
   insert into public.belkhi_notifications(id,recipient_id,event_key,type,title,body,tender_id)
   values(pending.id,rec.member_id,'specialty:'||pending.id,'specialty_request','Смена специальности',left(current_skill||' → '||skill_name||' · '||rec.title,300),rec.tender_id);
   return jsonb_build_object('id',pending.id,'status','pending');
  end if;
 end loop;
 if mid is not null then raise exception 'Запрос недоступен. Обновите страницу.'; end if;
 return output;
end;$$;
create function public.belkhi_specialties(mid uuid default null, skill_name text default null, request_id uuid default null, decision boolean default null)
returns jsonb language sql security invoker set search_path='' as $$select belkhi_private.specialties(mid,skill_name,request_id,decision)$$;
revoke all on function public.belkhi_specialties(uuid,text,uuid,boolean),belkhi_private.specialties(uuid,text,uuid,boolean) from public,anon;
grant execute on function public.belkhi_specialties(uuid,text,uuid,boolean),belkhi_private.specialties(uuid,text,uuid,boolean) to authenticated;
commit;
