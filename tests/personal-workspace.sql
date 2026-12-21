-- Disposable signed-in participants. Roll back even the synthetic accounts.
begin;
insert into auth.users(id) values ('b1280100-0000-4000-8000-000000000001'),('b1280100-0000-4000-8000-000000000002');
insert into public.belkhi_identities(user_id,birth_date,username) values
 ('b1280100-0000-4000-8000-000000000001','1990-01-01','personal_sync_a'),
 ('b1280100-0000-4000-8000-000000000002','1990-01-01','personal_sync_b');
set local role authenticated;
do $$
declare
 a uuid:='b1280100-0000-4000-8000-000000000001';
 b uuid:='b1280100-0000-4000-8000-000000000002';
 v1 text:='{"version":1,"projects":[{"id":"a"}],"people":[],"tasks":[],"documents":[],"journal":[],"locations":{}}';
 v2 text:=replace(v1,'"a"','"b"');
 response jsonb;
begin
 perform set_config('request.jwt.claim.sub', a::text, true);
 response:=public.belkhi_sync_workspace(a,0);
 if response->>'revision'<>'0' or response->>'snapshot' is not null then raise exception 'not empty'; end if;
 response:=public.belkhi_sync_workspace(a,0,v1);
 if response->>'revision'<>'1' or response->>'accepted'<>'true' then raise exception 'first write'; end if;
 response:=public.belkhi_sync_workspace(a,0,v1);
 if response->>'revision'<>'1' or response->>'accepted'<>'true' then raise exception 'replay'; end if;
 response:=public.belkhi_sync_workspace(a,0,v2);
 if response->>'snapshot' is distinct from v1 or response->>'accepted'<>'false' then raise exception 'first write conflict'; end if;
 response:=public.belkhi_sync_workspace(a,1,v2);
 if response->>'revision'<>'2' or response->>'accepted'<>'true' then raise exception 'update'; end if;
 response:=public.belkhi_sync_workspace(a,1,v1);
 if response->>'snapshot' is distinct from v2 or response->>'accepted'<>'false' then raise exception 'stale write'; end if;
 if public.belkhi_sync_workspace(a,2)->>'snapshot' is not null then raise exception 'unexpected download'; end if;
 perform set_config('request.jwt.claim.sub', b::text, true);
 if public.belkhi_sync_workspace(b,0)->>'revision'<>'0' then raise exception 'actor leak'; end if;
 begin perform public.belkhi_sync_workspace(a,2,v1); raise exception 'actor changed';
 exception when insufficient_privilege then null; end;
 begin perform 1 from belkhi_private.personal_workspace; raise exception 'direct read';
 exception when insufficient_privilege then null; end;
end;$$;
set local role anon;
do $$begin
 perform public.belkhi_sync_workspace('b1280100-0000-4000-8000-000000000001',0);
 raise exception 'guest read';
exception when insufficient_privilege then null;end;$$;
rollback;
