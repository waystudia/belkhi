-- Run as migration owner. All fixtures and directory changes roll back.
begin;
insert into auth.users(id) values ('af991234-0001-4ec1-a000-000000000001'),
 ('af991234-0002-4ec1-a000-000000000002'),('af991234-0003-4ec1-a000-000000000003');
insert into public.belkhi_identities(user_id,birth_date,username) values
 ('af991234-0001-4ec1-a000-000000000001','1990-01-01','dir_test_1_af991234'),
 ('af991234-0002-4ec1-a000-000000000002','1990-01-01','dir_test_2_af991234'),
 ('af991234-0003-4ec1-a000-000000000003','1990-01-01','dir_test_3_af991234');
insert into public.belkhi_profiles(user_id,role,profile) values
 ('af991234-0001-4ec1-a000-000000000001','customer',
  '{"name":"Заказчик","type":"Частный заказчик","city":"Грозный","about":"Тест"}'),
 ('af991234-0002-4ec1-a000-000000000002','worker',
  '{"name":"Специалист","type":"Частный мастер","city":"Грозный","about":"Личный текст","skills":["Кровля"],"years":2,"areas":"Грозный"}');

set local role anon;
do $$ begin
  begin perform public.belkhi_directory('list');raise exception 'FAIL anonymous access';
  exception when insufficient_privilege then null;end;
end $$;

set local role authenticated;
do $$
declare
  owner_id uuid:='af991234-0001-4ec1-a000-000000000001';
  worker uuid:='af991234-0002-4ec1-a000-000000000002';
  outsider uuid:='af991234-0003-4ec1-a000-000000000003';
  vacancy jsonb:='{"title":"Строитель","skill":"Кровля","city":"Грозный","company":"Сервис","description":"Работа","pay":0,"unit":"день","employment":"Вахта","published":false}';
  cv jsonb:='{"published":false,"available":true,"about":"Публичный текст","photos":["data:image/jpeg;base64,/9j/2Q=="],"services":[{"name":"Монтаж","price":150.5,"unit":"м²"}]}';
  offer jsonb:='{"title":"Укладка","city":"Грозный","description":"Полы","pay":30000,"period":"5 дней"}';
  app jsonb; outbox jsonb; listing jsonb; row_data jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  begin perform 1 from belkhi_private.directory_messages;raise exception 'FAIL direct access';
  exception when insufficient_privilege then null;end;
  begin perform public.belkhi_directory('save_resume',cv);raise exception 'FAIL missing profile';
  exception when insufficient_privilege then null;end;
  vacancy:=public.belkhi_directory('save_vacancy',vacancy||jsonb_build_object('owner_id',worker));
  if vacancy->>'owner_id' is distinct from owner_id::text then raise exception 'FAIL forged vacancy owner';end if;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  listing:=public.belkhi_directory('list');
  if listing->'vacancies' @> jsonb_build_array(vacancy) then raise exception 'FAIL private vacancy';end if;
  begin perform public.belkhi_directory('save_vacancy',vacancy);raise exception 'FAIL vacancy overwrite';
  exception when insufficient_privilege then null;end;
  begin perform public.belkhi_directory('save_resume',cv||'{"phone":"invalid"}');raise exception 'FAIL bad phone';
  exception when invalid_parameter_value then null;end;
  begin perform public.belkhi_directory('save_resume',cv||'{"photos":["https://invalid.invalid/x.jpg"]}');raise exception 'FAIL external media';
  exception when invalid_parameter_value then null;end;
  begin perform public.belkhi_directory('save_resume',cv||'{"services":[{"name":"test","price":-1,"unit":"м"}]}');raise exception 'FAIL negative rate';
  exception when invalid_parameter_value then null;end;
  row_data:=public.belkhi_directory('save_resume',cv||'{"name":"Чужое имя","areas":"Секрет"}');
  if row_data->>'name' is distinct from 'Специалист' or row_data?'areas' then raise exception 'FAIL unapproved fields';end if;
  if not (public.belkhi_directory('list')->'resumes' @> jsonb_build_array(row_data)) then raise exception 'FAIL own draft';end if;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  offer:=offer||jsonb_build_object('recipient_id',worker);
  begin perform public.belkhi_directory('resume',jsonb_build_object('id',worker));raise exception 'FAIL private resume';
  exception when insufficient_privilege then null;end;
  begin perform public.belkhi_directory('offer',offer);raise exception 'FAIL offer to hidden worker';
  exception when insufficient_privilege then null;end;
  vacancy:=public.belkhi_directory('save_vacancy',vacancy||'{"published":true}');
  perform set_config('request.jwt.claim.sub',worker::text,true);
  app:=jsonb_build_object('vacancy_id',vacancy->'id','message','Готов');
  begin perform public.belkhi_directory('apply',app);raise exception 'FAIL unpublished resume applied';
  exception when insufficient_privilege then null;end;
  row_data:=public.belkhi_directory('save_resume',cv||'{"published":true}');
  begin perform public.belkhi_directory('offer',offer);raise exception 'FAIL self offer';
  exception when insufficient_privilege then null;end;
  outbox:=public.belkhi_directory('apply',app);
  if outbox->>'applicant_id' is distinct from worker::text or outbox->>'owner_id' is distinct from owner_id::text
    or outbox->>'status' is distinct from 'pending' then raise exception 'FAIL application shape';end if;
  begin perform public.belkhi_directory('apply',app);raise exception 'FAIL duplicate application';
  exception when unique_violation then null;end;
  begin perform public.belkhi_directory('respond',outbox||'{"status":"accepted"}');raise exception 'FAIL self accept';
  exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  listing:=public.belkhi_directory('list');
  if not (listing->'applications' @> jsonb_build_array(outbox)) or
     not (listing->'resumes' @> jsonb_build_array(row_data||'{"photos":[]}')) or listing->'resumes' @> jsonb_build_array(row_data)
    then raise exception 'FAIL list fields or gallery';end if;
  if public.belkhi_directory('resume',jsonb_build_object('id',worker)) is distinct from row_data then raise exception 'FAIL resume details';end if;
  offer:=public.belkhi_directory('offer',offer);
  if offer->>'sender_name' is distinct from 'Заказчик' or offer->>'recipient_name' is distinct from 'Специалист' then raise exception 'FAIL offer shape';end if;
  begin perform public.belkhi_directory('offer',offer);raise exception 'FAIL duplicate offer';
  exception when unique_violation then null;end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  listing:=public.belkhi_directory('list');
  if listing->'applications'<>'[]' or listing->'offers'<>'[]' then raise exception 'FAIL private messages leaked';end if;
  begin perform public.belkhi_directory('respond',offer||'{"status":"declined"}');raise exception 'FAIL outsider decision';
  exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  if public.belkhi_directory('respond',outbox||'{"status":"accepted"}')->>'status' is distinct from 'accepted' then raise exception 'FAIL accept';end if;
  begin perform public.belkhi_directory('respond',outbox||'{"status":"declined"}');raise exception 'FAIL repeat decision';
  exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',worker::text,true);
  if public.belkhi_directory('respond',offer||'{"status":"declined"}')->>'status' is distinct from 'declined' then raise exception 'FAIL decline';end if;
end $$;
reset role;
insert into public.belkhi_account_blocks(user_id) values('af991234-0002-4ec1-a000-000000000002');
set local role authenticated;
do $$ begin
  begin perform public.belkhi_directory('list');raise exception 'FAIL blocked access';
  exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub','af991234-0001-4ec1-a000-000000000001',true);
  if public.belkhi_directory('list')->'resumes' @> '[{"id":"af991234-0002-4ec1-a000-000000000002"}]'
    then raise exception 'FAIL blocked participant visible';end if;
end $$;
select 'ok' as directory_permissions;
rollback;
