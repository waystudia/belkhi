begin;
do $$
declare src text:=pg_get_functiondef('belkhi_private.team_actor()'::regprocedure);
begin
 execute replace(src,'аккаунт Белхи.', 'аккаунт Строй Болх.');
end;$$;
update auth.users set raw_user_meta_data=jsonb_set(raw_user_meta_data,'{display_name}','"Администратор Строй Болх"')
where raw_app_meta_data->>'belkhi_role'='owner' and raw_user_meta_data->>'display_name'='Администратор Белхи';
commit;
