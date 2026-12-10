alter table public.belkhi_tender_bids add column edited_at timestamptz;
create function belkhi_private.edit_bid(p_tender uuid,p_price bigint,p_period text,p_terms text)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); saved timestamptz;
begin
 if actor is null or exists(select 1 from public.belkhi_account_blocks where user_id=actor) then raise exception 'Доступ закрыт'; end if;
 perform 1 from public.belkhi_tenders where id=p_tender and winner is null for update;
 if not found then raise exception 'Приём откликов завершён'; end if;
 update public.belkhi_tender_bids set price=p_price,period=trim(p_period),terms=trim(p_terms),edited_at=clock_timestamp()
 where tender_id=p_tender and performer_id=actor returning edited_at into saved;
 if not found then raise exception 'Отклик не найден'; end if;
 return saved;
end;$$;
create function public.belkhi_edit_bid(p_tender uuid,p_price bigint,p_period text,p_terms text)
returns timestamptz language sql security invoker set search_path='' as $$
 select belkhi_private.edit_bid(p_tender,p_price,p_period,p_terms);
$$;
revoke all on function public.belkhi_edit_bid(uuid,bigint,text,text),belkhi_private.edit_bid(uuid,bigint,text,text) from public,anon;
grant execute on function public.belkhi_edit_bid(uuid,bigint,text,text),belkhi_private.edit_bid(uuid,bigint,text,text) to authenticated;
notify pgrst,'reload schema';
