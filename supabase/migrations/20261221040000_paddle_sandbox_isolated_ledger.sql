-- Test ledger only. No triggers or links to live subscriptions.
create table public.paddle_sandbox_checkouts (
  id uuid primary key default gen_random_uuid(),
  tester uuid references auth.users(id) on delete cascade not null,
  plan text not null check (plan in ('monthly','yearly')),
  price_id text not null,
  created_at timestamptz not null default now()
);
create index paddle_sandbox_tester on public.paddle_sandbox_checkouts(tester);
create table public.paddle_sandbox_events (
  event_id text primary key,
  checkout_id uuid not null references public.paddle_sandbox_checkouts(id) on delete cascade,
  event_type text not null,
  occurred_at timestamptz not null,
  entity_id text not null,
  subscription_id text,
  status text,
  received_at timestamptz not null default now()
);
create index paddle_sandbox_history on public.paddle_sandbox_events(checkout_id, occurred_at desc);
alter table public.paddle_sandbox_checkouts enable row level security;
alter table public.paddle_sandbox_events enable row level security;
revoke all on public.paddle_sandbox_checkouts, public.paddle_sandbox_events from public, anon, authenticated;
grant select,insert on public.paddle_sandbox_checkouts, public.paddle_sandbox_events to service_role;
-- Latest state derives from provider time, never delivery order.
create view public.paddle_sandbox_subscriptions with (security_invoker=true) as
select distinct on (e.subscription_id) e.subscription_id,c.plan,c.tester,e.status,e.occurred_at,e.event_type
from public.paddle_sandbox_events e join public.paddle_sandbox_checkouts c on c.id=e.checkout_id
where e.event_type like 'subscription.%' and e.subscription_id is not null
order by e.subscription_id,e.occurred_at desc,e.event_id desc;
revoke all on public.paddle_sandbox_subscriptions from public, anon, authenticated;
grant select on public.paddle_sandbox_subscriptions to service_role;
