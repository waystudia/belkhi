begin;
-- Deal rows, including their attachments, are never part of a public tender.
-- The two signatories are resolved afresh for every request, including downloads.
create table belkhi_private.deal_files (
 id uuid primary key default gen_random_uuid(),
 project text not null,
 author uuid not null references auth.users,
 request_id uuid not null,
 created timestamptz not null default now(),
 day date not null,
 kind text not null check (kind in ('Договор','Смета','Акт','Чек','Оплата')),
 title text not null,
 amount numeric(15,2),
 method text,
 filename text,
 mime text,
 content bytea check (octet_length(content) between 1 and 5242880),
 received timestamptz,
 unique(author,request_id)
);
create index deal_files_by_project on belkhi_private.deal_files(project,created);
alter table belkhi_private.deal_files enable row level security;
revoke all on belkhi_private.deal_files from public,anon,authenticated;

-- Replaced once the change-order ledger is installed.
create function belkhi_private.approved_file_extras(tender uuid)
 returns numeric language sql stable set search_path='' as $$select 0::numeric$$;
revoke all on function belkhi_private.approved_file_extras(uuid) from public,anon,authenticated;

create function belkhi_private.deal_files_rpc(project_id text, action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=belkhi_private.team_actor();
 buyer uuid; manager uuid; project_key text; tender uuid; agreement uuid;
 total numeric; paid numeric; n numeric; nfiles int; kind text; title text; day date;
 method text; filename text; mime text; data bytea; file_id uuid; token uuid;
 result jsonb; previous belkhi_private.deal_files;
begin
 if project_id is null or project_id !~ '^(agreement-)?[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
   raise exception 'Проверьте объект.';
 end if;
 if starts_with(project_id,'agreement-') then
   agreement:=substr(project_id,11)::uuid;
   select case when d.vacancy_id is null then d.sender else d.recipient end,
          case when d.vacancy_id is null then d.recipient else d.sender end,
          (d.details->'quote'->>'total')::numeric, d.tender_id
   into buyer,manager,total,tender
   from belkhi_private.directory_messages d where d.id=agreement and actor in (d.sender,d.recipient)
     and d.status='accepted' and d.details->'quote'->>'state'='approved';
   if buyer is null then raise exception 'Договор недоступен.' using errcode='42501';end if;
 else
   tender:=project_id::uuid;
 end if;
 -- An estimate approved on a tender shares the tender ledger.
 if tender is not null then
   select t.owner_id,t.winner,coalesce((
      select (d.details->'quote'->>'total')::numeric from belkhi_private.directory_messages d
      where d.tender_id=t.id and d.status='accepted' and d.details->'quote'->>'state'='approved'
       and d.sender=t.owner_id and d.recipient=t.winner order by d.created_at desc limit 1
   ),b.price) into buyer,manager,total
   from public.belkhi_tenders t join public.belkhi_tender_bids b on b.tender_id=t.id and b.performer_id=t.winner
   where t.id=tender and actor in (t.owner_id,t.winner);
 end if;
 if buyer is null or manager is null or actor not in (buyer,manager)
    or exists(select from public.belkhi_account_blocks where user_id in (buyer,manager)) then
   raise exception 'Документы доступны только заказчику и исполнителю.' using errcode='42501';
 end if;
 project_key:=coalesce(tender::text,project_id);
 if tender is not null then total:=total+belkhi_private.approved_file_extras(tender);end if;
 if action='file' then
   select f.filename,f.mime,f.content into filename,mime,data from belkhi_private.deal_files f
     where f.project=project_key and f.id=(payload->>'id')::uuid;
   if data is null then raise exception 'Файл недоступен.'; end if;
   return jsonb_build_object('name',filename,'mime',mime,'data',encode(data,'base64'));
 end if;
 if action='receive' then
   update belkhi_private.deal_files f set received=coalesce(f.received,clock_timestamp())
   where f.project=project_key and f.id=(payload->>'id')::uuid and f.author<>actor and f.kind<>'Оплата';
   if not found then raise exception 'Подтверждение недоступно.' using errcode='42501';end if;
 elsif action in ('document','payment') then
   if action='payment' and actor<>manager then raise exception 'Поступления записывает исполнитель.' using errcode='42501';end if;
   -- Serialize the balance check and insertion across simultaneous clients.
   perform pg_advisory_xact_lock(hashtextextended(project_key,42));
   token:=(payload->>'request')::uuid;
   if token is null then raise exception 'Обновите страницу.';end if;
   select * into previous from belkhi_private.deal_files f where f.author=actor and f.request_id=token;
   if found then
     file_id:=previous.id;
     if previous.project<>project_key then raise exception 'Запрос уже обработан.';end if;
   else
     select count(*), coalesce(sum(f.amount),0) into nfiles,paid from belkhi_private.deal_files f where f.project=project_key;
     if nfiles>=500 then raise exception 'Достигнут лимит записей на объекте.';end if;
     if payload->>'date' is null or payload->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Проверьте дату.';end if;
     day:=(payload->>'date')::date;
     if day>(now() at time zone 'Europe/Moscow')::date then raise exception 'Выберите дату не позже сегодняшней.';end if;
     title:=btrim(coalesce(payload->>'title',''));
     if length(title)>120 then raise exception 'Сократите название до 120 символов.';end if;
     if action='payment' then
       kind:='Оплата';method:=payload->>'method';
       if title='' then title:='Получена оплата';end if;
       if method is null or method not in ('Перевод','Наличные') or payload->>'amount' is null
          or payload->>'amount' !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then raise exception 'Проверьте сумму и способ оплаты.';end if;
       n:=(payload->>'amount')::numeric;
       if n<=0 or total is null or n+paid>total then raise exception 'Проверьте сумму. Поступление превышает остаток или равно нулю.';end if;
     else
       kind:=payload->>'kind';
       if kind is null or kind not in ('Акт','Договор','Смета','Чек') or title='' then raise exception 'Проверьте тип и название документа.';end if;
     end if;
     if payload ? 'data' then
       filename:=btrim(payload->>'name');mime:=payload->>'mime';
       if filename is null or length(filename) not between 1 and 180 or filename ~ '[[:cntrl:]/\\]'
          or mime is null or mime not in ('image/png','image/jpeg','image/webp','application/pdf')
          or coalesce(length(payload->>'data'),0) not between 1 and 6990508 then
         raise exception 'Выберите PDF, PNG, JPEG или WebP до 5 МБ.';
       end if;
       data:=decode(payload->>'data','base64');
       if octet_length(data) not between 1 and 5242880 or not (case mime
         when 'image/png' then substr(data,1,8)=decode('89504e470d0a1a0a','hex')
         when 'image/jpeg' then substr(data,1,3)=decode('ffd8ff','hex')
         when 'image/webp' then substr(data,1,4)='RIFF'::bytea and substr(data,9,4)='WEBP'::bytea
         else substr(data,1,5)='%PDF-'::bytea end) then
          raise exception 'Проверьте формат и размер файла.';
       end if;
     elsif action='document' then
       raise exception 'Прикрепите файл документа.';
     end if;
     insert into belkhi_private.deal_files(project,author,request_id,kind,title,day,amount,method,filename,mime,content)
       values(project_key,actor,token,kind,title,day,n,method,filename,mime,data) returning id into file_id;
   end if;
 elsif action is distinct from 'list' then
   raise exception 'Проверьте действие.';
 end if;
 -- Lists intentionally omit contents. A download checks the current parties again.
 select jsonb_build_object('role',case when actor=manager then 'manager' else 'customer' end,
   'saved',file_id,'total',total,'paid',coalesce(sum(f.amount),0),'items',coalesce(jsonb_agg(jsonb_build_object(
   'id',f.id,'mine',f.author=actor,'kind',f.kind,'title',f.title,'date',f.day,
   'amount',f.amount,'method',f.method,'filename',f.filename,'received',f.received)
   order by f.created desc,f.id),'[]'::jsonb)) into result
 from belkhi_private.deal_files f where f.project=project_key;
 return result;
end;$$;
create function public.belkhi_deal_files(project_id text,action text,payload jsonb default '{}')
 returns jsonb language sql security invoker set search_path='' as $$
 select belkhi_private.deal_files_rpc(project_id,action,payload)
$$;
revoke all on function public.belkhi_deal_files(text,text,jsonb),belkhi_private.deal_files_rpc(text,text,jsonb) from public,anon;
grant execute on function public.belkhi_deal_files(text,text,jsonb),belkhi_private.deal_files_rpc(text,text,jsonb) to authenticated;
commit;
