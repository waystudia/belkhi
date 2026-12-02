begin;

-- Only Belkhi tender events produce these in-app notifications. No historical
-- backfill or notifications to unrelated accounts in the shared Auth project.
create table public.belkhi_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null unique,
  type text not null check(type in ('new_bid', 'bid_selected', 'bid_declined')),
  title text not null check(char_length(title) between 1 and 120),
  body text not null check(char_length(body) between 1 and 300),
  tender_id uuid not null references public.belkhi_tenders(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index belkhi_notifications_recipient_created_idx
  on public.belkhi_notifications(recipient_id, created_at desc, id desc);
create index belkhi_notifications_unread_idx
  on public.belkhi_notifications(recipient_id) where read_at is null;

alter table public.belkhi_notifications enable row level security;
revoke all on public.belkhi_notifications from public, anon, authenticated;
grant select on public.belkhi_notifications to authenticated;
-- A recipient may acknowledge an event, but cannot alter its recipient, content,
-- type, target, event key, ID or creation time, or create/delete events.
grant update(read_at) on public.belkhi_notifications to authenticated;
create policy notification_recipient_read on public.belkhi_notifications
  for select to authenticated using(recipient_id=(select auth.uid()));
create policy notification_recipient_read_at on public.belkhi_notifications
  for update to authenticated
  using(recipient_id=(select auth.uid()))
  with check(recipient_id=(select auth.uid()) and read_at is not null);
create policy notification_unblocked on public.belkhi_notifications
  as restrictive for all to authenticated
  using(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())))
  with check(not exists(select 1 from public.belkhi_account_blocks where user_id=(select auth.uid())));

create function public.belkhi_unread_notification_count()
returns bigint
language sql stable security invoker set search_path=''
as $$
  select count(*) from public.belkhi_notifications
  where recipient_id=(select auth.uid()) and read_at is null;
$$;
revoke execute on function public.belkhi_unread_notification_count() from public, anon, authenticated;
grant execute on function public.belkhi_unread_notification_count() to authenticated;

-- Trigger functions must insert for another recipient. They are kept outside the
-- exposed schema, have a fixed search_path and no directly callable privileges.
create function belkhi_private.notify_new_bid()
returns trigger
language plpgsql security definer set search_path=''
as $$
declare customer uuid; decision uuid;
begin
  -- Serialize a last-minute bid with the owner's winner update so every accepted
  -- bid participates in the decision event, rather than arriving after closure.
  select owner_id,winner into customer,decision from public.belkhi_tenders where id=new.tender_id for update;
  if decision is not null then
    raise exception 'Приём откликов по этому тендеру завершён.' using errcode='23514';
  end if;
  if customer is not null and customer<>new.performer_id then
    insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
    values(customer,'new_bid:'||new.tender_id::text||':'||new.performer_id::text,
      'new_bid','Новый отклик на тендер',
      'Специалист отправил предложение. Откройте тендер, чтобы посмотреть отклик.',new.tender_id)
    on conflict(event_key) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function belkhi_private.notify_new_bid() from public, anon, authenticated, service_role;
create trigger belkhi_notify_new_bid
  after insert on public.belkhi_tender_bids
  for each row execute function belkhi_private.notify_new_bid();

create function belkhi_private.notify_tender_decision()
returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  insert into public.belkhi_notifications(recipient_id,event_key,type,title,body,tender_id)
  select b.performer_id,'decision:'||new.id::text||':'||b.performer_id::text,
    case when b.performer_id=new.winner then 'bid_selected' else 'bid_declined' end,
    case when b.performer_id=new.winner then 'Ваш отклик принят' else 'Решение по вашему отклику' end,
    case when b.performer_id=new.winner
      then 'Заказчик выбрал ваше предложение. Откройте тендер, чтобы продолжить работу.'
      else 'Заказчик выбрал другого исполнителя. Спасибо за участие в тендере.' end,
    new.id
  from public.belkhi_tender_bids b
  where b.tender_id=new.id
  on conflict(event_key) do nothing;
  return new;
end;
$$;
revoke all on function belkhi_private.notify_tender_decision() from public, anon, authenticated, service_role;
create trigger belkhi_notify_tender_decision
  after update of winner on public.belkhi_tenders
  for each row when(old.winner is null and new.winner is not null)
  execute function belkhi_private.notify_tender_decision();

commit;
