begin;

alter table public.belkhi_profiles add column avatar text
 check (avatar is null or (role='worker' and octet_length(avatar)<=131072
 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'));
grant update(avatar) on public.belkhi_profiles to authenticated;

alter table public.belkhi_notifications drop constraint belkhi_notifications_type_check;
alter table public.belkhi_notifications add constraint belkhi_notifications_type_check
 check(type in ('new_bid','bid_selected','bid_declined','team_invitation','team_joined'));

create table belkhi_private.team_links (
 token_hash bytea primary key,
 tender_id uuid not null references public.belkhi_tenders(id) on delete cascade,
 inviter_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default (now()+interval '7 days'),
 claimed_by uuid references auth.users(id) on delete cascade,
 claimed_at timestamptz,
 check ((claimed_by is null)=(claimed_at is null))
);
create index team_links_tender_idx on belkhi_private.team_links(tender_id);
alter table belkhi_private.team_links enable row level security;
revoke all on belkhi_private.team_links from public,anon,authenticated;

create function belkhi_private.team_link_managed_project(p_tender_id uuid)
returns public.belkhi_tenders language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); project public.belkhi_tenders;
begin
 select * into project from public.belkhi_tenders t where t.id=p_tender_id and t.winner is not null
  and actor in (t.owner_id,t.winner)
  and not exists (select 1 from public.belkhi_account_blocks b where b.user_id=t.winner);
 if not found then raise exception 'Приглашать сотрудников может руководитель этого объекта.' using errcode='42501';end if;
 return project;
end;$$;
revoke all on function belkhi_private.team_link_managed_project(uuid) from public,anon,authenticated;

create function belkhi_private.team_search(p_tender_id uuid,p_query text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare project public.belkhi_tenders:=belkhi_private.team_link_managed_project(p_tender_id);
 term text:=lower(ltrim(btrim(p_query),'@')); result jsonb;
begin
 if term is null or length(term) not between 1 and 90 then return '[]';end if;
 with candidates as (
  select i.user_id as id,i.username as handle,
   coalesce(p.profile->>'name',left(nullif(trim(u.raw_user_meta_data->>'display_name'),''),90),i.username) as name,p.avatar
  from public.belkhi_identities i join auth.users u on u.id=i.user_id
   left join public.belkhi_profiles p on p.user_id=i.user_id and p.role='worker'
  where i.username is not null and i.user_id not in (project.owner_id,project.winner)
   and not exists(select 1 from public.belkhi_account_blocks b where b.user_id=i.user_id)
   and not exists(select 1 from public.belkhi_project_members m where m.tender_id=p_tender_id and m.member_id=i.user_id and m.status in ('pending','accepted'))
 ), matches as (
  select * from candidates where strpos(handle,term)>0 or strpos(lower(name),term)>0
  order by (handle=term) desc,(lower(name)=term) desc,starts_with(handle,term) desc,starts_with(lower(name),term) desc,name,handle limit 8
 )
 select coalesce(jsonb_agg(to_jsonb(matches)),'[]'::jsonb) into result from matches;
 return result;
end;$$;

create function belkhi_private.team_create_link(p_tender_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare project public.belkhi_tenders:=belkhi_private.team_link_managed_project(p_tender_id);
 token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''); expiry timestamptz;
begin
 perform 1 from public.belkhi_tenders where id=project.id for update;
 if (select count(*) from belkhi_private.team_links where tender_id=project.id and claimed_by is null and expires_at>now())>=500 then
  raise exception 'У объекта уже 500 действующих ссылок.';
 end if;
 insert into belkhi_private.team_links(token_hash,tender_id,inviter_id)
 values(sha256(convert_to(token,'UTF8')),project.id,auth.uid()) returning expires_at into expiry;
 return jsonb_build_object('token',token,'expires_at',expiry);
end;$$;

-- The guest entry point can resolve exactly one token. Keep the rest of the
-- private schema inaccessible to anon, even through future grants.
create schema belkhi_invites;
revoke all on schema belkhi_invites from public,anon,authenticated;
grant usage on schema belkhi_invites to anon,authenticated;

create function belkhi_invites.preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_token ~ '^[0-9a-f]{64}$' then
  select jsonb_build_object('title',left(coalesce(t.details->>'title',t.details->>'kind','Объект'),120),'expires_at',l.expires_at)
  into result from belkhi_private.team_links l join public.belkhi_tenders t on t.id=l.tender_id
  where l.token_hash=sha256(convert_to(p_token,'UTF8')) and t.winner is not null and l.inviter_id in(t.owner_id,t.winner)
   and not exists(select 1 from public.belkhi_account_blocks b where b.user_id in(l.inviter_id,t.winner,auth.uid()))
   and ((l.expires_at>now() and l.claimed_by is null) or (l.claimed_by=auth.uid() and exists
    (select 1 from public.belkhi_project_members m where m.tender_id=l.tender_id and m.member_id=l.claimed_by and m.status='accepted' and m.inviter_id in(t.owner_id,t.winner))));
 end if;
 if result is null then raise exception 'Ссылка недействительна, уже использована или истёк срок приглашения.';end if;
 return result;
end;$$;

create function belkhi_private.team_join_link(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor(); invite belkhi_private.team_links;
 project public.belkhi_tenders; membership public.belkhi_project_members;
begin
 if p_token ~ '^[0-9a-f]{64}$' then
  select * into invite from belkhi_private.team_links where token_hash=sha256(convert_to(p_token,'UTF8')) for update;
 end if;
 if invite.tender_id is null then raise exception 'Ссылка недействительна.';end if;
 select * into project from public.belkhi_tenders where id=invite.tender_id for update;
 perform belkhi_invites.preview(p_token);
 if actor in (project.owner_id,project.winner) then raise exception 'Вы уже руководите этим объектом.';end if;
 if invite.claimed_by=actor then
  select * into strict membership from public.belkhi_project_members where tender_id=project.id and member_id=actor and status='accepted';
  return belkhi_private.team_member_json(membership);
 end if;
 if not exists(select 1 from public.belkhi_profiles where user_id=actor and role='worker' and avatar is not null
     and jsonb_typeof(profile->'years')='number' and length(trim(profile->>'name'))>0) then
  raise exception 'Заполните профиль специалиста: добавьте фото, имя и стаж.';
 end if;
 select * into membership from public.belkhi_project_members where tender_id=project.id and member_id=actor for update;
 if not found and (select count(*) from public.belkhi_project_members where tender_id=project.id)>=500 then
  raise exception 'В команде слишком много участников.';
 end if;
 if membership.status='revoked' and membership.updated_at>=invite.created_at then
  raise exception 'Доступ к объекту отозван. Попросите новую ссылку.';
 end if;
 insert into public.belkhi_project_members as m(tender_id,inviter_id,member_id,status,decided_at)
 values(project.id,invite.inviter_id,actor,'accepted',now())
 on conflict(tender_id,member_id) do update set status='accepted',inviter_id=excluded.inviter_id,
   invitation_round=m.invitation_round+case when m.status in ('revoked','declined') then 1 else 0 end,
   decided_at=coalesce(case when m.status='accepted' then m.decided_at end,now()),updated_at=now()
 returning * into membership;
 update belkhi_private.team_links set claimed_by=actor,claimed_at=now() where token_hash=invite.token_hash;
 update public.belkhi_notifications set read_at=coalesce(read_at,now())
 where recipient_id=actor and tender_id=project.id and type='team_invitation' and read_at is null;
 insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
 values(actor,'team-joined:'||membership.id||':'||membership.invitation_round,'team_joined','Вы в команде',
 left('Вы присоединились к объекту «'||coalesce(project.details->>'title',project.details->>'kind','Объект')||'». Здесь появятся назначенные вам задачи.',300),project.id)
 on conflict(event_key) do nothing;
 return belkhi_private.team_member_json(membership);
end;$$;

create function public.belkhi_team_search(p_tender_id uuid,p_query text) returns jsonb language sql stable security invoker set search_path='' as $$
 select belkhi_private.team_search(p_tender_id,p_query);$$;
create function public.belkhi_team_create_link(p_tender_id uuid) returns jsonb language sql security invoker set search_path='' as $$
 select belkhi_private.team_create_link(p_tender_id);$$;
create function public.belkhi_team_join_link(p_token text) returns jsonb language sql security invoker set search_path='' as $$
 select belkhi_private.team_join_link(p_token);$$;
create function public.belkhi_team_preview_link(p_token text) returns jsonb language sql stable security invoker set search_path='' as $$
 select belkhi_invites.preview(p_token);$$;

revoke all on function belkhi_private.team_search(uuid,text),belkhi_private.team_create_link(uuid),belkhi_private.team_join_link(text),
 public.belkhi_team_search(uuid,text),public.belkhi_team_create_link(uuid),public.belkhi_team_join_link(text) from public,anon,authenticated;
grant execute on function belkhi_private.team_search(uuid,text),belkhi_private.team_create_link(uuid),belkhi_private.team_join_link(text),
 public.belkhi_team_search(uuid,text),public.belkhi_team_create_link(uuid),public.belkhi_team_join_link(text) to authenticated;
revoke all on function belkhi_invites.preview(text),public.belkhi_team_preview_link(text) from public,anon,authenticated;
grant execute on function belkhi_invites.preview(text),public.belkhi_team_preview_link(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
