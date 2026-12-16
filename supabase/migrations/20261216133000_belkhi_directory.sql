begin;

-- A profile is private. Only the worker's explicit publication snapshot enters search.
-- Keep galleries separate so browsing cards never has to read other workers' photos.
create table belkhi_private.directory_resumes (
  id uuid primary key references auth.users on delete cascade,
  name text not null, city text not null, skills jsonb not null, years jsonb not null,
  type text not null, avatar text, about text not null, services jsonb not null,
  available boolean not null, phone text not null, published boolean not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table belkhi_private.directory_galleries (
  id uuid primary key references belkhi_private.directory_resumes on delete cascade,
  photos jsonb not null
);
create table belkhi_private.directory_vacancies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  title text not null, skill text not null, city text not null, company text not null,
  description text not null, pay numeric not null, unit text not null,
  employment text not null, phone text not null, published boolean not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index directory_vacancies_owner on belkhi_private.directory_vacancies(owner_id,created_at);

-- Both offers and applications have exactly two participants and one possible decision.
-- The sender never supplies the recipient of a vacancy application or any display names.
create table belkhi_private.directory_messages (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references auth.users on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  vacancy_id uuid references belkhi_private.directory_vacancies on delete cascade,
  details jsonb not null, phone text not null,
  status text not null default 'pending' check(status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(), decided_at timestamptz,
  check (sender<>recipient), unique(vacancy_id,sender)
);
create index directory_sender on belkhi_private.directory_messages(sender,created_at);
create index directory_recipient on belkhi_private.directory_messages(recipient,created_at);
create unique index directory_duplicate_offers
  on belkhi_private.directory_messages(sender,recipient,(details->>'title'),(details->>'city'))
  where vacancy_id is null and status='pending';

alter table belkhi_private.directory_resumes enable row level security;
alter table belkhi_private.directory_galleries enable row level security;
alter table belkhi_private.directory_vacancies enable row level security;
alter table belkhi_private.directory_messages enable row level security;
revoke all on belkhi_private.directory_resumes,belkhi_private.directory_galleries,
  belkhi_private.directory_vacancies,belkhi_private.directory_messages from public,anon,authenticated;

create function belkhi_private.directory_text(data jsonb, field_name text, max_chars int, required boolean default true)
returns text language plpgsql immutable set search_path='' as $$
declare value text:=btrim(coalesce(data->>field_name,''),E' \n\t\r');
begin
  if (required and value='') or length(value)>max_chars
     or (data ? field_name and jsonb_typeof(data->field_name)<>'string') then
    raise exception 'Проверьте заполнение полей и длину текста.' using errcode='22023';
  end if;
  return value;
end;$$;
create function belkhi_private.directory_amount(value jsonb)
returns numeric language plpgsql immutable set search_path='' as $$
declare amount numeric;
begin
  if jsonb_typeof(value) is distinct from 'number' then
    raise exception 'Укажите сумму числом.' using errcode='22023';
  end if;
  amount:=value::numeric;
  if amount<0 or amount>100000000000 or amount<>round(amount,2) then
    raise exception 'Проверьте сумму в рублях и копейках.' using errcode='22023';
  end if;
  return amount;
end;$$;
create function belkhi_private.directory_message(m belkhi_private.directory_messages)
returns jsonb language sql stable set search_path='' as $$
  select m.details || jsonb_build_object('id',m.id,'phone',m.phone,'status',m.status,
    'created_at',m.created_at,'decided_at',m.decided_at) ||
    case when m.vacancy_id is null then jsonb_build_object('sender_id',m.sender,'recipient_id',m.recipient)
    else jsonb_build_object('applicant_id',m.sender,'owner_id',m.recipient,'vacancy_id',m.vacancy_id) end
$$;
revoke all on function belkhi_private.directory_text(jsonb,text,int,boolean),
 belkhi_private.directory_amount(jsonb),belkhi_private.directory_message(belkhi_private.directory_messages)
 from public,anon,authenticated;

create function belkhi_private.directory(action text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=belkhi_private.team_actor();
  profile_row public.belkhi_profiles;
  resume_row belkhi_private.directory_resumes;
  vacancy belkhi_private.directory_vacancies;
  msg belkhi_private.directory_messages;
  entry jsonb; gallery jsonb; services jsonb; contact text;
  requested uuid; publish boolean; result jsonb;
begin
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>750000 then
    raise exception 'Проверьте данные и размер фотографий.' using errcode='22023';
  end if;
  if action in ('list','resume') then
    if action='resume' then
      requested:=(payload->>'id')::uuid;
      if requested is null then raise exception 'Выберите резюме.' using errcode='22023';end if;
    end if;
    select coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object('photos',coalesce(g.photos,'[]'))
                              order by r.updated_at desc,r.id),'[]') into result
    from belkhi_private.directory_resumes r
    left join belkhi_private.directory_galleries g on g.id=r.id and (requested is not null or r.id=actor)
    where (requested is null or r.id=requested) and (r.published or r.id=actor)
      and not exists(select from public.belkhi_account_blocks where user_id=r.id);
    if action='resume' then
      if result->0 is null then raise exception 'Резюме недоступно.' using errcode='42501';end if;
      return result->0;
    end if;
    return jsonb_build_object(
      'resumes',result,
      'vacancies',(select coalesce(jsonb_agg(to_jsonb(v) order by v.updated_at desc,v.id),'[]')
        from belkhi_private.directory_vacancies v where (v.published or v.owner_id=actor)
        and not exists(select from public.belkhi_account_blocks where user_id=v.owner_id))
    ) || (select jsonb_build_object(
        'applications',coalesce(jsonb_agg(belkhi_private.directory_message(m) order by m.created_at desc)
            filter(where m.vacancy_id is not null),'[]'),
        'offers',coalesce(jsonb_agg(belkhi_private.directory_message(m) order by m.created_at desc)
            filter(where m.vacancy_id is null),'[]'))
      from belkhi_private.directory_messages m where actor in (m.sender,m.recipient)
      and not exists(select from public.belkhi_account_blocks where user_id in (m.sender,m.recipient)));
  end if;

  if action='respond' then
    if not coalesce(payload->>'status' in ('accepted','declined'),false) then
      raise exception 'Выберите ответ.' using errcode='22023';
    end if;
    update belkhi_private.directory_messages m
       set status=payload->>'status', decided_at=now()
     where m.id=(payload->>'id')::uuid and m.recipient=actor and m.status='pending'
       and not exists(select from public.belkhi_account_blocks where user_id=m.sender)
    returning * into msg;
    if not found then raise exception 'Запрос недоступен или ответ уже сохранён.' using errcode='42501';end if;
    return belkhi_private.directory_message(msg);
  end if;

  contact:=belkhi_private.directory_text(payload,'phone',32,false);
  if contact<>'' and (contact !~ '^[+]?[0-9 ()-]+$' or length(regexp_replace(contact,'[^0-9]','','g')) not between 7 and 15) then
    raise exception 'Проверьте номер телефона.' using errcode='22023';
  end if;
  if action in ('save_resume','save_vacancy') then
    if jsonb_typeof(payload->'published') is distinct from 'boolean' then
      raise exception 'Выберите, показывать ли запись в поиске.' using errcode='22023';
    end if;
    publish:=(payload->>'published')::boolean;
  end if;
  if action='save_resume' then
    select * into profile_row from public.belkhi_profiles where user_id=actor and role='worker' for share;
    if not found then raise exception 'Сначала заполните профиль специалиста.' using errcode='42501';end if;
    if exists(select from jsonb_array_elements(profile_row.profile->'skills') s
              where jsonb_typeof(s)<>'string' or length(btrim(s#>>'{}')) not between 1 and 120) then
      raise exception 'Проверьте специальности в профиле.' using errcode='22023';
    end if;
    gallery:=coalesce(payload->'photos','[]');
    services:=coalesce(payload->'services','[]');
    if jsonb_typeof(gallery)<>'array' or jsonb_typeof(services)<>'array'
       or jsonb_typeof(payload->'available') is distinct from 'boolean' then
      raise exception 'Проверьте услуги, фотографии и занятость.' using errcode='22023';
    end if;
    if jsonb_array_length(gallery)>4 or jsonb_array_length(services)>20 then
      raise exception 'Можно добавить до 4 фотографий и до 20 услуг.' using errcode='22023';
    end if;
    for entry in select value from jsonb_array_elements(gallery) loop
      if jsonb_typeof(entry)<>'string' or octet_length(entry#>>'{}')>160000 or
          (entry#>>'{}') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then
        raise exception 'Допустимы только фотографии JPEG до 160 000 символов.' using errcode='22023';
      end if;
    end loop;
    for entry in select value from jsonb_array_elements(services) loop
      if jsonb_typeof(entry)<>'object' or entry-array['name','price','unit']<>'{}' then
        raise exception 'Проверьте список услуг.' using errcode='22023';
      end if;
      perform belkhi_private.directory_text(entry,'name',120),belkhi_private.directory_text(entry,'unit',50),
              belkhi_private.directory_amount(entry->'price');
    end loop;
    insert into belkhi_private.directory_resumes(id,name,city,skills,years,type,avatar,about,services,available,phone,published)
      values(actor,profile_row.profile->>'name',profile_row.profile->>'city',profile_row.profile->'skills',
        profile_row.profile->'years',profile_row.profile->>'type',profile_row.avatar,
        belkhi_private.directory_text(payload,'about',1500,false),services,(payload->>'available')::boolean,contact,publish)
      on conflict (id) do update set
        name=excluded.name,city=excluded.city,skills=excluded.skills,years=excluded.years,type=excluded.type,
        avatar=excluded.avatar,about=excluded.about,services=excluded.services,available=excluded.available,
        phone=excluded.phone,published=excluded.published,updated_at=now()
      returning * into resume_row;
    insert into belkhi_private.directory_galleries(id,photos) values(actor,gallery)
      on conflict(id) do update set photos=excluded.photos;
    return to_jsonb(resume_row)||jsonb_build_object('photos',gallery);
  end if;

  -- Serialize the per-account quotas without locking other accounts' records.
  perform 1 from public.belkhi_identities where user_id=actor for update;
  if action='save_vacancy' then
    requested:=nullif(payload->>'id','')::uuid;
    vacancy.title:=belkhi_private.directory_text(payload,'title',120);
    vacancy.skill:=belkhi_private.directory_text(payload,'skill',120);
    vacancy.city:=belkhi_private.directory_text(payload,'city',100);
    vacancy.company:=belkhi_private.directory_text(payload,'company',120);
    vacancy.description:=belkhi_private.directory_text(payload,'description',3000);
    vacancy.pay:=belkhi_private.directory_amount(payload->'pay');
    vacancy.unit:=belkhi_private.directory_text(payload,'unit',50);
    vacancy.employment:=belkhi_private.directory_text(payload,'employment',80);
    if requested is null then
      if (select count(*) from belkhi_private.directory_vacancies where owner_id=actor
          and created_at>now()-interval '24 hours')>=30 then
        raise exception 'За сутки можно создать до 30 вакансий.' using errcode='22023';
      end if;
      insert into belkhi_private.directory_vacancies(owner_id,title,skill,city,company,description,pay,unit,employment,phone,published)
      values(actor,vacancy.title,vacancy.skill,vacancy.city,vacancy.company,vacancy.description,vacancy.pay,
             vacancy.unit,vacancy.employment,contact,publish) returning * into vacancy;
    else
      update belkhi_private.directory_vacancies v set title=vacancy.title,skill=vacancy.skill,city=vacancy.city,
        company=vacancy.company,description=vacancy.description,pay=vacancy.pay,unit=vacancy.unit,
        employment=vacancy.employment,phone=contact,published=publish,updated_at=now()
      where v.owner_id=actor and v.id=requested returning * into vacancy;
      if not found then raise exception 'Вакансия недоступна для изменения.' using errcode='42501';end if;
    end if;
    return to_jsonb(vacancy);
  end if;

  if action not in ('apply','offer') or action is null then
    raise exception 'Неизвестное действие.' using errcode='22023';
  end if;
  if (select count(*) from belkhi_private.directory_messages where sender=actor
      and created_at>now()-interval '24 hours')>=50 then
    raise exception 'За сутки можно отправить до 50 откликов и предложений.' using errcode='22023';
  end if;
  if action='apply' then
    select * into resume_row from belkhi_private.directory_resumes where id=actor and published for share;
    if not found then raise exception 'Сначала опубликуйте резюме.' using errcode='42501';end if;
    select * into vacancy from belkhi_private.directory_vacancies v
      where v.id=(payload->>'vacancy_id')::uuid and v.published and v.owner_id<>actor
      and not exists(select from public.belkhi_account_blocks where user_id=v.owner_id) for share;
    if not found then raise exception 'Вы не можете откликнуться на эту вакансию.' using errcode='42501';end if;
    msg.vacancy_id:=vacancy.id;
    msg.recipient:=vacancy.owner_id;
    msg.details:=jsonb_build_object('applicant_name',resume_row.name,'vacancy_title',vacancy.title,
      'message',belkhi_private.directory_text(payload,'message',1500,false));
  else
    select * into resume_row from belkhi_private.directory_resumes r
      where r.id=(payload->>'recipient_id')::uuid and r.published and r.id<>actor
      and not exists(select from public.belkhi_account_blocks where user_id=r.id) for share;
    if not found then raise exception 'Нельзя предложить работу этому специалисту.' using errcode='42501';end if;
    msg.recipient:=resume_row.id;
    msg.details:=jsonb_build_object('sender_name',belkhi_private.team_name(actor),'recipient_name',resume_row.name,
      'title',belkhi_private.directory_text(payload,'title',120),'city',belkhi_private.directory_text(payload,'city',100),
      'description',belkhi_private.directory_text(payload,'description',3000,false),
      'pay',belkhi_private.directory_amount(payload->'pay'),'period',belkhi_private.directory_text(payload,'period',80));
  end if;
  insert into belkhi_private.directory_messages(sender,recipient,vacancy_id,details,phone)
    values(actor,msg.recipient,msg.vacancy_id,msg.details,contact)
    on conflict do nothing returning * into msg;
  if not found then raise exception 'Отклик или предложение уже отправлены.' using errcode='23505';end if;
  return belkhi_private.directory_message(msg);
end;$$;

create function public.belkhi_directory(action text,payload jsonb default '{}')
returns jsonb language sql security invoker set search_path='' as $$
  select belkhi_private.directory(action,payload)
$$;
revoke all on function public.belkhi_directory(text,jsonb),belkhi_private.directory(text,jsonb) from public,anon;
grant execute on function public.belkhi_directory(text,jsonb),belkhi_private.directory(text,jsonb) to authenticated;
commit;
