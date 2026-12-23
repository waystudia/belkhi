begin;
alter table belkhi_private.privacy_requests drop constraint privacy_requests_kind_check,
  add constraint privacy_requests_kind_check check(kind in ('access','withdraw','delete','correct','block','stop'));
do $$
declare src text;
begin
 src:=pg_get_functiondef('public.belkhi_privacy_submit(text)'::regprocedure);
 if strpos(src,'''withdraw'',''delete''')=0 then raise exception 'Unexpected request function';end if;
 execute replace(src,'''withdraw'',''delete''','''withdraw'',''delete'',''correct'',''block'',''stop''');
 -- Retain prior statistics for the operator's disposition, exclude them from reports.
 src:=pg_get_functiondef('public.belkhi_metrics(integer)'::regprocedure);
 if strpos(src,'visits where day>=first_day')=0 then raise exception 'Unexpected report function';end if;
 execute replace(src,'visits where day>=first_day','visits where false');
end;$$;
notify pgrst,'reload schema';
commit;
