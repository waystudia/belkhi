begin;

-- Context is taken only from the public tender title/kind. No offer identity,
-- terms, price or attachment content is copied into notification text. Existing
-- notifications remain unchanged; CREATE OR REPLACE retains the private ACLs.
create or replace function belkhi_private.notify_new_bid()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare customer uuid; decision uuid; tender_title text;
begin
  select owner_id,winner,left(coalesce(
    nullif(btrim(regexp_replace(coalesce(details->>'title',''),'[[:space:]]+',' ','g')),''),
    nullif(btrim(regexp_replace(coalesce(details->>'kind',''),'[[:space:]]+',' ','g')),''),
    'Тендер'),100)
  into customer,decision,tender_title
  from public.belkhi_tenders where id=new.tender_id for update;
  if decision is not null then
    raise exception 'Приём откликов по этому тендеру завершён.' using errcode='23514';
  end if;
  if customer is not null and customer<>new.performer_id then
    insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
    values(customer,'new_bid:'||new.tender_id::text||':'||new.performer_id::text,
      'new_bid','Новый отклик на тендер',
      left('«'||tender_title||'»: специалист отправил предложение. Откройте тендер, чтобы посмотреть отклик.',300),new.tender_id)
    on conflict(event_key) do nothing;
  end if;
  return new;
end;
$$;

create or replace function belkhi_private.notify_tender_decision()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare tender_title text;
begin
  tender_title:=left(coalesce(
    nullif(btrim(regexp_replace(coalesce(new.details->>'title',''),'[[:space:]]+',' ','g')),''),
    nullif(btrim(regexp_replace(coalesce(new.details->>'kind',''),'[[:space:]]+',' ','g')),''),
    'Тендер'),100);
  insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
  select b.performer_id,'decision:'||new.id::text||':'||b.performer_id::text,
    case when b.performer_id=new.winner then 'bid_selected' else 'bid_declined' end,
    case when b.performer_id=new.winner then 'Ваш отклик принят' else 'Решение по вашему отклику' end,
    left('«'||tender_title||'»: '||case when b.performer_id=new.winner
      then 'заказчик выбрал ваше предложение. Откройте тендер, чтобы продолжить работу.'
      else 'заказчик выбрал другого исполнителя. Спасибо за участие в тендере.' end,300),
    new.id
  from public.belkhi_tender_bids b
  where b.tender_id=new.id
  on conflict(event_key) do nothing;
  return new;
end;
$$;

commit;
