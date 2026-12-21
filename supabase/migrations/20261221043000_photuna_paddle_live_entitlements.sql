begin;
set local lock_timeout = '3s';
alter table public.licenses drop constraint licenses_payment_provider_check,
 add constraint licenses_payment_provider_check check (payment_provider in ('paymongo','stripe','manual_gcash','xendit','paypal','paddle')),
 add column paddle_subscription_id text unique;
alter table public.subscription_payments drop constraint subscription_payments_provider_check,
 add constraint subscription_payments_provider_check check (provider in ('paypal','paymongo','paddle'));

create table public.paddle_live_orders(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 plan text not null check(plan in ('pro_monthly','pro_yearly')),
 created_at timestamptz not null default now(),
 sub_id text unique, status text, scheduled_cancel boolean default false,
 status_time timestamptz, last_tx text, paid_until timestamptz
);
create index paddle_live_by_user on public.paddle_live_orders(user_id,created_at desc);
create table public.paddle_live_events(
 event_id text primary key, kind text not null, occurred timestamptz not null,
 order_id uuid references public.paddle_live_orders on delete cascade,
 sub_id text, tx text, period_start timestamptz, period_end timestamptz,
 amount integer, currency text, outcome text not null
);
create index paddle_events_tx on public.paddle_live_events(tx);
create index paddle_events_order on public.paddle_live_events(order_id);
alter table public.paddle_live_orders enable row level security;
alter table public.paddle_live_events enable row level security;
revoke all on public.paddle_live_orders,public.paddle_live_events from public,anon,authenticated;
grant select,insert,update on public.paddle_live_orders,public.paddle_live_events to service_role;

create function public.photuna_paddle_order(u uuid, p text) returns uuid
language plpgsql set search_path='' as $$
declare oid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(u::text,42));
 if exists(select from public.licenses where user_id=u and
  (state='pending_verification' or (state='active' and plan not in ('free','trial') and coalesce(current_period_end,expires_at,'infinity')>now())))
 or exists(select from public.paddle_live_orders where user_id=u and status in ('active','past_due','paused','trialing')) then
  return null;
 end if;
 insert into public.paddle_live_orders(user_id,plan) values(u,p) returning id into oid;
 return oid;
end $$;

-- No browser grants. Join the first paid transaction to subscription.created,
-- whichever arrives first. Subsequent periods come from settled renewals.
create function public.photuna_paddle_event(e jsonb) returns text
language plpgsql set search_path='' as $$
declare
 o public.paddle_live_orders; l public.licenses; pay public.paddle_live_events;
 k text:=e->>'kind'; sid text:=e->>'sub'; tid text:=e->>'tx'; eid text:=e->>'id';
 tm timestamptz:=(e->>'time')::timestamptz; end_at timestamptz; start_at timestamptz;
 cancel boolean; rev boolean:=k='reversal';
begin
 if tid is not null then perform pg_advisory_xact_lock(hashtextextended(tid,41)); end if;
 if exists(select from public.paddle_live_events where event_id=eid) then return 'duplicate'; end if;
 if rev then
  select a.* into o from public.paddle_live_orders a join public.paddle_live_events b on a.id=b.order_id where b.tx=tid and b.kind in ('paid','renewal') limit 1;
 else
  select * into o from public.paddle_live_orders where id=(e->>'order')::uuid and plan=e->>'plan';
 end if;
 if o.id is not null then
  perform pg_advisory_xact_lock(hashtextextended(o.user_id::text,42));
  select * into o from public.paddle_live_orders where id=o.id for update;
 end if;
 insert into public.paddle_live_events(event_id,kind,occurred,order_id,sub_id,tx,period_start,period_end,amount,currency,outcome)
 values(eid,k,tm,o.id,sid,tid,(e->>'start')::timestamptz,(e->>'end')::timestamptz,(e->>'amount')::int,e->>'currency','review')
 on conflict do nothing;
 if not found then return 'duplicate'; end if;
 if o.id is null then return 'review'; end if;
 select * into l from public.licenses where user_id=o.user_id for update;
 if rev then
  if l.payment_provider='paddle' and l.paddle_subscription_id=o.sub_id and o.last_tx=tid then
   update public.licenses set current_period_end=now()-interval '1 second',auto_renews=false where user_id=o.user_id;
  end if;
  update public.paddle_live_events set outcome='reversed' where event_id=eid;
  return 'reversed';
 end if;
 if sid is null or (o.sub_id is not null and o.sub_id<>sid) or
 exists(select from public.paddle_live_orders where sub_id=sid and id<>o.id) then return 'review'; end if;
 if o.sub_id is null then
  update public.paddle_live_orders set sub_id=sid where id=o.id;
 end if;
 if k like 'subscription.%' and (o.status_time is null or o.status_time<tm) then
  update public.paddle_live_orders set status_time=tm,status=e->>'status',
    scheduled_cancel=coalesce((e->>'cancel')::boolean,false) where id=o.id returning * into o;
  if l.payment_provider='paddle' and l.paddle_subscription_id=sid then
   update public.licenses set auto_renews=o.status='active' and not o.scheduled_cancel,
    cancel_at_period_end=o.scheduled_cancel or o.status='canceled'
    where user_id=o.user_id;
  end if;
 end if;
 update public.paddle_live_events set outcome='recorded' where event_id=eid;
 if k not in ('subscription.created','paid','renewal') then return 'recorded'; end if;
 select * into pay from public.paddle_live_events where order_id=o.id and tx=tid and sub_id=sid and kind in ('paid','renewal') order by occurred desc limit 1;
 if pay.event_id is null then return 'waiting'; end if;
 if pay.kind='paid' then
  select period_start,period_end into start_at,end_at from public.paddle_live_events
   where kind='subscription.created' and tx=tid and order_id=o.id and sub_id=sid limit 1;
  if not found then return 'waiting'; end if;
 else
  start_at:=pay.period_start; end_at:=pay.period_end;
 end if;
 if exists(select from public.subscription_payments where provider='paddle' and reference=tid) then return 'duplicate'; end if;
 if exists(select from public.paddle_live_events where kind='reversal' and tx=tid) then return 'reversed'; end if;
 if end_at<=now() or end_at<=o.paid_until then
  update public.paddle_live_events set outcome='stale' where event_id=pay.event_id;
  return 'stale';
 end if;
 if start_at is null or end_at is null or end_at<=start_at or pay.amount<=0 or
 l.state='pending_verification' or (l.state='active' and l.plan not in ('trial','free')
 and coalesce(l.current_period_end,l.expires_at,'infinity')>now()
 and (l.payment_provider is distinct from 'paddle' or l.paddle_subscription_id is distinct from sid or l.current_period_end>end_at)) then
  update public.paddle_live_events set outcome='review' where event_id=pay.event_id;
  return 'review';
 end if;
 cancel:=o.scheduled_cancel or coalesce(o.status='canceled',false);
 insert into public.subscription_payments(provider,reference,user_id,plan,plan_type,amount_centavos,currency,applied_at,expires_at,paid_at,period_start,period_end,method,description,source)
 values('paddle',tid,o.user_id,o.plan,'subscription',pay.amount,pay.currency,now(),end_at,pay.occurred,start_at,end_at,'Paddle',case when o.plan='pro_yearly' then 'Studio Photuna Pro Yearly' else 'Studio Photuna Pro Monthly' end,'paddle');
 insert into public.licenses(user_id,plan,state,current_period_end,expires_at,payment_provider,paddle_subscription_id,auto_renews,cancel_at_period_end,last_payment_verified_at)
 values(o.user_id,o.plan,'active',end_at,end_at,'paddle',sid,not cancel and coalesce(o.status,'active')='active',cancel,now())
 on conflict(user_id) do update set plan=excluded.plan,state='active',current_period_end=end_at,expires_at=end_at,
 payment_provider='paddle',paddle_subscription_id=sid,auto_renews=excluded.auto_renews,cancel_at_period_end=cancel,last_payment_verified_at=now(),
 payment_session_id=null,pending_billing=null,pending_discount_code_id=null;
 update public.paddle_live_orders set last_tx=tid,paid_until=end_at where id=o.id;
 update public.paddle_live_events set outcome='applied' where event_id=pay.event_id;
 return 'applied';
end $$;
revoke all on function public.photuna_paddle_order(uuid,text), public.photuna_paddle_event(jsonb) from public,anon,authenticated;
grant execute on function public.photuna_paddle_order(uuid,text), public.photuna_paddle_event(jsonb) to service_role;
commit;
