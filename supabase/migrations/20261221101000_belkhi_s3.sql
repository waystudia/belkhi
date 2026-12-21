begin;
-- The browser cannot choose a bucket key. Access to an attachment always goes
-- through the same signatory/blocked-account checks as the original ledger.
create table belkhi_private.file_outbox (
 id uuid primary key default gen_random_uuid(),
 document uuid unique references belkhi_private.deal_files(id) on delete cascade,
 tender uuid references public.belkhi_tenders(id) on delete cascade,
 digest text not null,
 pending bytea,
 retry_at timestamptz not null default now(),
 check (num_nonnulls(document,tender)=1),
 unique(tender,digest)
);
create index file_outbox_due on belkhi_private.file_outbox(retry_at) where pending is not null;
create table belkhi_private.personal_files (
 actor uuid not null references auth.users(id) on delete cascade,
 file_id uuid not null,
 id uuid not null unique default gen_random_uuid(),
 mime text not null,
 digest text not null,
 ready boolean not null default false,
 primary key(actor,file_id)
);
alter table belkhi_private.file_outbox enable row level security;
alter table belkhi_private.personal_files enable row level security;
revoke all on belkhi_private.file_outbox,belkhi_private.personal_files from public,anon,authenticated;

create function belkhi_private.file_photo(project uuid, photo text) returns void
language plpgsql set search_path='' as $$
declare raw bytea;
begin
 if photo is null then return; end if;
 begin
  raw:=decode(split_part(photo,',',2),'base64');
 exception when data_exception then return;
 end;
 if octet_length(raw) between 1 and 5505024 then
   insert into belkhi_private.file_outbox(tender,digest,pending)
      values(project,encode(sha256(raw),'hex'),raw) on conflict (tender,digest) do nothing;
 end if;
end;$$;
create function belkhi_private.file_enqueue() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='deal_files' then
   if new.content is not null then
     insert into belkhi_private.file_outbox(document,digest,pending)
       values(new.id,encode(sha256(new.content),'hex'),new.content);
   end if;
 elsif tg_table_name='deal_reports' then
   perform belkhi_private.file_photo(new.tender_id,new.entry->>'photo');
 else
   if tg_op='UPDATE' and new.log=old.log then return new; end if;
   perform belkhi_private.file_photo(new.tender_id,item->>'photo')
     from jsonb_array_elements(new.log) item where item->>'photo' is not null;
 end if;
 return new;
end;$$;
revoke all on function belkhi_private.file_enqueue(),belkhi_private.file_photo(uuid,text) from public,anon,authenticated;
create trigger file_document after insert on belkhi_private.deal_files for each row execute function belkhi_private.file_enqueue();
create trigger file_report after insert on belkhi_private.deal_reports for each row execute function belkhi_private.file_enqueue();
create trigger file_log after insert or update of log on public.belkhi_project_progress for each row execute function belkhi_private.file_enqueue();
insert into belkhi_private.file_outbox(document,digest,pending)
  select id,encode(sha256(content),'hex'),content from belkhi_private.deal_files where content is not null;
do $$
begin
 perform belkhi_private.file_photo(tender_id,entry->>'photo') from belkhi_private.deal_reports where entry->>'photo' is not null;
 perform belkhi_private.file_photo(tender_id,item->>'photo')
   from public.belkhi_project_progress cross join lateral jsonb_array_elements(log) item where item->>'photo' is not null;
end;$$;

create function public.belkhi_attachment(project_id text, file_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ledger jsonb;
begin
 ledger:=belkhi_private.deal_files_rpc(project_id,'list','{}'::jsonb);
 if not exists(select from jsonb_array_elements(ledger->'items') item
   where item->>'id'=file_id::text and item->>'filename' is not null) then
   raise exception 'Файл недоступен.' using errcode='42501';
 end if;
 return (select jsonb_build_object('id',q.id,'name',d.filename,'digest',q.digest,'mime',d.mime)
   from belkhi_private.file_outbox q join belkhi_private.deal_files d on q.document=d.id
   where q.document=file_id and q.pending is null);
end;$$;
create function public.belkhi_file_actor() returns uuid language sql stable security definer set search_path='' as $$
 select belkhi_private.team_actor()
$$;
revoke all on function public.belkhi_attachment(text,uuid),public.belkhi_file_actor() from public,anon;
grant execute on function public.belkhi_attachment(text,uuid),public.belkhi_file_actor() to authenticated;

-- Only the server can reserve / publish a personal blob or claim a mirror job.
create function public.belkhi_file_worker(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 person uuid := (args->>'actor')::uuid;
 fid uuid := (args->>'id')::uuid;
 rowdata belkhi_private.personal_files;
 job belkhi_private.file_outbox;
begin
 if op='next' then
   update belkhi_private.file_outbox set retry_at=now()+interval '60 seconds'
     where id=(select id from belkhi_private.file_outbox where pending is not null and retry_at<=now()
       order by retry_at limit 1 for update skip locked) returning * into job;
   if not found then return null;end if;
   return jsonb_build_object('id',job.id,'digest',job.digest,'data',encode(job.pending,'base64'));
 elsif op='done' then
   update belkhi_private.file_outbox set pending=null where id=fid and digest=args->>'digest';
   return to_jsonb(found);
 end if;
 if person is null or exists(select from public.belkhi_account_blocks where user_id=person) then
   raise exception 'Нет доступа.' using errcode='42501';
 end if;
 if op='exists' then
   return jsonb_build_object('ids',coalesce((select jsonb_agg(file_id) from belkhi_private.personal_files
      where actor=person and ready and file_id in (select value::uuid from jsonb_array_elements_text(args->'ids'))),'[]'::jsonb));
 elsif op='reserve' then
   insert into belkhi_private.personal_files(actor,file_id,mime,digest)
      values(person,fid,args->>'mime',args->>'digest') on conflict(actor,file_id) do nothing;
 elsif op='publish' then
   update belkhi_private.personal_files set ready=true where actor=person and file_id=fid and digest=args->>'digest';
   return to_jsonb(found);
 elsif op is distinct from 'read' then
   raise exception 'Неизвестная операция.';
 end if;
 select * into rowdata from belkhi_private.personal_files where actor=person and file_id=fid;
 if not found or (op='read' and not rowdata.ready) then return null;end if;
 return jsonb_build_object('id',rowdata.id,'digest',rowdata.digest,'mime',rowdata.mime,'ready',rowdata.ready);
end;$$;
revoke all on function public.belkhi_file_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.belkhi_file_worker(text,jsonb) to service_role;
commit;
