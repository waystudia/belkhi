begin;
-- Serialize joining with acceptance/closure, even if an invitation form or
-- link was already open. Decline and revocation remain available.
create function belkhi_private.guard_team_admission() returns trigger
 language plpgsql security definer set search_path='' as $$
declare project_state text;
begin
 select status into project_state from public.belkhi_deals
   where tender_id=new.tender_id for share;
 if project_state='closed' then
   raise exception 'Объект закрыт. Присоединиться к команде уже нельзя.' using errcode='42501';
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.guard_team_admission() from public,anon,authenticated;
create trigger check_project_before_link before insert on belkhi_private.team_links
 for each row execute function belkhi_private.guard_team_admission();
create trigger check_project_before_invitation before insert or update of status on public.belkhi_project_members
 for each row when (new.status in ('pending','accepted'))
 execute function belkhi_private.guard_team_admission();

-- Do not present an action that can no longer be taken in the inbox.
create or replace function public.belkhi_team_invitations() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=belkhi_private.team_actor();
begin
 return (select coalesce(jsonb_agg(belkhi_private.team_member_json(x) order by x.updated_at desc),'[]'::jsonb)
   from public.belkhi_project_members x join public.belkhi_tenders j on j.id=x.tender_id
   join public.belkhi_deals d on d.tender_id=j.id and d.status<>'closed'
   where x.member_id=actor and x.status='pending' and j.winner is not null and x.inviter_id in(j.owner_id,j.winner)
   and not exists(select from public.belkhi_account_blocks b where b.user_id=x.inviter_id));
end;$$;

-- An already joined member can still follow their own link to the archive.
create or replace function belkhi_invites.preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_token ~ '^[0-9a-f]{64}$' then
  select jsonb_build_object('title',left(coalesce(t.details->>'title',t.details->>'kind','Объект'),120),'expires_at',l.expires_at)
  into result from belkhi_private.team_links l join public.belkhi_tenders t on t.id=l.tender_id
  where l.token_hash=sha256(convert_to(p_token,'UTF8')) and t.winner is not null and l.inviter_id in(t.owner_id,t.winner)
   and not exists(select 1 from public.belkhi_account_blocks b where b.user_id in(l.inviter_id,t.winner,auth.uid()))
   and ((l.expires_at>now() and l.claimed_by is null and not exists(select from public.belkhi_deals d where d.tender_id=t.id and d.status='closed')) or (l.claimed_by=auth.uid() and exists
    (select 1 from public.belkhi_project_members m where m.tender_id=l.tender_id and m.member_id=l.claimed_by and m.status='accepted' and m.inviter_id in(t.owner_id,t.winner))));
 end if;
 if result is null then raise exception 'Ссылка недействительна, уже использована или истёк срок приглашения.';end if;
 return result;
end;$$;
notify pgrst,'reload schema';
commit;
