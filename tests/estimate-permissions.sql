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
  app jsonb;
  args jsonb:='{"name":"Отделка","items":[{"name":"Пол","unit":"м²","qty":2.5,"rate":600,"discount":10,"cost":1}],"due":"2099-01-01","terms":"После приёмки","address":"Грозный","revision":0,"total":1}';
  q jsonb;
begin
 perform set_config('request.jwt.claim.sub',worker::text,true);
 perform public.belkhi_directory('save_resume',cv||'{"published":true}');
 perform public.belkhi_estimate('save_template',args);
 assert public.belkhi_estimate('templates')->0->'items'->0->>'name'='Пол';
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 assert public.belkhi_estimate('templates')='[]';
 offer:=public.belkhi_directory('offer',offer||jsonb_build_object('recipient_id',worker));
 args:=args||jsonb_build_object('id',offer->>'id');
 begin perform public.belkhi_estimate('submit',args);raise exception 'FAIL customer submit';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',worker::text,true);
 q:=public.belkhi_estimate('submit',args);
 assert (q->>'total')::numeric=1350 and q->>'state'='review';
 args:=args||'{"revision":1}';
 begin perform public.belkhi_estimate('approve',args);raise exception 'FAIL own approval';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.belkhi_estimate('revise',args||'{"comment":"Измените цену"}');
 perform set_config('request.jwt.claim.sub',worker::text,true);
 q:=public.belkhi_estimate('submit',jsonb_set(args,'{items,0,rate}','500'));
 assert q->>'revision'='2' and (q->>'total')::numeric=1125;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 begin perform public.belkhi_estimate('approve',args);raise exception 'FAIL stale';
 exception when raise_exception then if SQLERRM not like 'Версия%' then raise;end if;end;
 args:=args||'{"revision":2}';
 q:=public.belkhi_estimate('approve',args);
 assert q->>'state'='approved' and q->>'number'=offer->>'id';
 begin perform public.belkhi_estimate('approve',args);raise exception 'FAIL repeat';
 exception when insufficient_privilege then null;end;
 assert jsonb_array_length(public.belkhi_estimate('contracts'))=1;
 perform set_config('request.jwt.claim.sub',worker::text,true);
 begin perform public.belkhi_estimate('submit',args);raise exception 'FAIL mutate';
 exception when insufficient_privilege then null;end;
 perform public.belkhi_estimate('progress',args||'{"index":0,"count":2.5}');
 assert (public.belkhi_estimate('contracts')->0->'quote'->'progress'->>'0')::numeric=2.5;
 assert public.belkhi_directory('list')->'offers'->0->'quote'->>'state'='approved';
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 vacancy:=public.belkhi_directory('save_vacancy','{"title":"Крыша","skill":"Кровля","city":"Грозный","company":"Стройка","description":"Кровля","pay":0,"unit":"день","employment":"Вахта","published":true}');
 perform set_config('request.jwt.claim.sub',worker::text,true);
 app:=public.belkhi_directory('apply',jsonb_build_object('vacancy_id',vacancy->>'id'));
 args:=args||jsonb_build_object('id',app->>'id','revision',0);
 begin perform public.belkhi_estimate('submit',args);raise exception 'FAIL unaccepted application';
 exception when raise_exception then if SQLERRM not like 'Дождитесь%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.belkhi_directory('respond',app||'{"status":"accepted"}');
 perform set_config('request.jwt.claim.sub',worker::text,true);
 q:=public.belkhi_estimate('submit',args);
 assert q->>'customer'='Стройка' and q->>'worker'='Специалист';
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.belkhi_estimate('approve',args||'{"revision":1}');
 assert jsonb_array_length(public.belkhi_estimate('contracts'))=2;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 assert public.belkhi_estimate('contracts')='[]';
 begin perform public.belkhi_estimate('approve',args);raise exception 'FAIL stranger';
 exception when raise_exception then if SQLERRM not like 'Предложение%' then raise;end if;end;
end $$;
select 'ok' as estimate_permissions;
rollback;
