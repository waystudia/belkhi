begin;
-- Team members can join without supplying a portrait or job history.
-- Preserve authorization, expiry, membership and single-use checks.
do $pilot$
declare
  source text := pg_get_functiondef('belkhi_private.team_join_link(text)'::regprocedure);
  needle text := $old$and avatar is not null
     and jsonb_typeof(profile->'years')='number' and length(trim(profile->>'name'))>0$old$;
begin
  if strpos(source,needle)=0 then raise exception 'Unexpected team_join_link version'; end if;
  source:=replace(source,needle,$new$and length(trim(profile->>'name'))>0$new$);
  execute replace(source,'Заполните профиль специалиста: добавьте фото, имя и стаж.','Заполните профиль специалиста.');
end;
$pilot$;
commit;
