begin;

-- Only counters and preferences. Billing remains the sole entitlement authority.
create table if not exists public.business_sms_quotas (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  period_start date not null default date_trunc('month', now() at time zone 'UTC')::date,
  included_used integer not null default 0 check (included_used >= 0),
  bonus_remaining integer not null default 0 check (bonus_remaining >= 0),
  custom_sender text check (custom_sender ~ '^[A-Za-z0-9]{1,11}$' and custom_sender ~ '[A-Za-z]')
);

create table if not exists public.sms_outbox (
  appointment_id uuid not null,
  kind text not null default 'reminder_j1' check (kind = 'reminder_j1'),
  business_id uuid not null,
  state text not null default 'pending' check (state in ('pending', 'sending', 'sent', 'rejected', 'unknown')),
  created_at timestamptz not null default now(),
  reserved_at timestamptz,
  finished_at timestamptz,
  provider_message_id text,
  primary key (appointment_id, kind),
  unique (appointment_id, kind, business_id),
  foreign key (appointment_id, business_id) references public.appointments(id, business_id) on delete cascade
);

create index if not exists sms_outbox_sending_idx on public.sms_outbox(reserved_at)
  where state = 'sending';

create table if not exists public.sms_ledger (
  appointment_id uuid not null,
  kind text not null,
  business_id uuid not null,
  period_start date not null,
  bucket text not null check (bucket in ('included', 'bonus')),
  outcome text not null default 'reserved' check (outcome in ('reserved', 'sent', 'refunded', 'unknown')),
  recorded_at timestamptz not null default now(),
  primary key (appointment_id, kind),
  foreign key (appointment_id, kind, business_id)
    references public.sms_outbox(appointment_id, kind, business_id) on delete cascade
);

create index if not exists sms_ledger_business_period_idx
  on public.sms_ledger(business_id, period_start);

alter table public.business_sms_quotas enable row level security;
alter table public.sms_outbox enable row level security;
alter table public.sms_ledger enable row level security;
revoke all on public.business_sms_quotas, public.sms_outbox, public.sms_ledger from public, anon, authenticated;
grant select, insert, update on public.business_sms_quotas to service_role;
grant select on public.sms_outbox, public.sms_ledger to service_role;

create or replace function private.sms_month(p_now timestamptz)
returns date language sql immutable set search_path = '' as $$
  select pg_catalog.date_trunc('month', p_now at time zone 'UTC')::date;
$$;

-- A scheduled change is not a payment. Read the applied subscription even
-- when Studio exposes a more generous plan to a beta tester.
create or replace function private.sms_plan(s private.platform_subscriptions, p_now timestamptz)
returns text language sql immutable set search_path = '' as $$
  select case
    when s.state = 'trialing' then 'trial'
    when s.source = 'billing' and s.state = 'active'
      and s.current_period_start <= p_now and p_now < s.current_period_end
      and (s.cancel_at is null or p_now < s.cancel_at) then s.plan
    else 'beta' end;
$$;

create or replace function private.sms_included(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'core' then 50 when 'signature' then 150 else 0 end;
$$;

create or replace function private.sms_mobile_fr(p_phone text)
returns text language plpgsql immutable strict set search_path = '' as $$
declare
  v_phone text := pg_catalog.translate(p_phone, pg_catalog.chr(160) || pg_catalog.chr(8239), '  ');
begin
  v_phone := pg_catalog.regexp_replace(v_phone, '^[[:space:]]*(\+33|0033)[[:space:]]*\(0\)', '\1');
  v_phone := pg_catalog.regexp_replace(v_phone, '[[:space:].()-]', '', 'g');
  if v_phone ~ '^0[67][0-9]{8}$' then
    return '+33' || pg_catalog.substr(v_phone, 2);
  elsif v_phone ~ '^(\+|00)?33[67][0-9]{8}$' then
    return '+' || pg_catalog.right(v_phone, 11);
  end if;
  return null;
end;
$$;

-- No appointment trigger: a failure or a change to this worker can never
-- roll back a booking. Seed due reminders independently of the email queue.
create or replace function private.sms_next_candidates_at(p_now timestamptz, p_limit integer, p_business_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz := p_now;
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 50));
  v_result jsonb;
begin
  -- With no documented provider idempotency, interruption after reservation
  -- means unknown delivery. Never move a sending row back to pending.
  with expired as (
    select o.appointment_id, o.kind
    from public.sms_outbox o
    where o.state = 'sending' and o.reserved_at < v_now - interval '2 minutes'
      and (p_business_id is null or o.business_id = p_business_id)
    order by o.reserved_at
    limit 100
    for update skip locked
  ), closed as (
    update public.sms_outbox o set state = 'unknown', finished_at = v_now
    from expired x where (o.appointment_id, o.kind) = (x.appointment_id, x.kind)
    returning o.appointment_id, o.kind
  )
  update public.sms_ledger l set outcome = 'unknown'
  from closed c where (l.appointment_id, l.kind) = (c.appointment_id, c.kind);

  select coalesce(pg_catalog.jsonb_agg(d.id order by d.starts_at, d.id), '[]'::jsonb)
  into v_result
  from (
    select a.id, a.starts_at
    from public.appointments a
    join public.businesses b on b.id = a.business_id
    join private.platform_subscriptions s on s.business_id = a.business_id
    left join public.business_sms_quotas q on q.business_id = a.business_id
    left join public.sms_outbox o on o.appointment_id = a.id and o.kind = 'reminder_j1'
    where a.status = 'confirmed'
      and a.starts_at > v_now and a.starts_at < v_now + interval '2 days'
      and (p_business_id is null or a.business_id = p_business_id)
      and (o.state is null or o.state = 'pending')
      and private.sms_mobile_fr(a.client_phone_snapshot) is not null
      and private.sms_included(private.sms_plan(s, v_now)) > 0
      and (
        q.business_id is null or q.bonus_remaining > 0
        or q.period_start < private.sms_month(v_now)
        or (q.period_start = private.sms_month(v_now)
            and q.included_used < private.sms_included(private.sms_plan(s, v_now)))
      )
      and private.email_reminder_at(a.starts_at, b.timezone)
            between v_now - interval '30 minutes' and v_now
    order by a.starts_at, a.id
    limit v_limit
  ) d;

  insert into public.sms_outbox(appointment_id, business_id)
  select a.id, a.business_id
  from pg_catalog.jsonb_array_elements_text(v_result) as id(value)
  join public.appointments a on a.id = id.value::uuid
  order by a.id
  -- Both the primary key and the tenant-scoped foreign-key target are unique.
  on conflict do nothing;
  return v_result;
end;
$$;

create or replace function public.sms_next_candidates(p_limit integer default 20, p_business_id uuid default null)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select private.sms_next_candidates_at(pg_catalog.now(), p_limit, p_business_id);
$$;

-- Locks the outbox entry, reads the current appointment, and atomically
-- reserves one credit in the tenant row. The HTTP call starts only after
-- this transaction committed and returned its payload.
create or replace function private.sms_reserve_reminder_at(p_appointment_id uuid, p_now timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_now timestamptz;
  v_month date;
  v_outbox public.sms_outbox;
  v_appointment public.appointments;
  v_subscription private.platform_subscriptions;
  v_plan text;
  v_quota public.business_sms_quotas;
  v_included integer;
  v_used integer;
  v_due timestamptz;
  v_phone text;
  v_timezone text;
  v_business_name text;
  v_bucket text;
begin
  select o.* into v_outbox from public.sms_outbox o
  where o.appointment_id = p_appointment_id and o.kind = 'reminder_j1' and o.state = 'pending'
  for update;
  if not found then return null; end if;

  select a.* into v_appointment from public.appointments a
  where a.id = p_appointment_id and a.business_id = v_outbox.business_id for share;
  if not found or v_appointment.status <> 'confirmed' then return null; end if;
  select b.timezone, b.name into v_timezone, v_business_name
  from public.businesses b where b.id = v_outbox.business_id;
  v_phone := private.sms_mobile_fr(v_appointment.client_phone_snapshot);
  if v_phone is null then return null; end if;

  select * into v_subscription from private.platform_subscriptions
  where business_id = v_outbox.business_id for share;
  if not found then return null; end if;
  insert into public.business_sms_quotas(business_id, period_start)
  values (v_outbox.business_id, private.sms_month(coalesce(p_now, pg_catalog.clock_timestamp())))
  on conflict do nothing;
  select q.* into v_quota from public.business_sms_quotas q
  where q.business_id = v_outbox.business_id for update;
  if not found then return null; end if;
  v_now := coalesce(p_now, pg_catalog.clock_timestamp());
  v_month := private.sms_month(v_now);
  v_due := private.email_reminder_at(v_appointment.starts_at, v_timezone);
  v_plan := private.sms_plan(v_subscription, v_now);
  v_included := private.sms_included(v_plan);
  if v_included = 0 or v_quota.period_start > v_month
    or v_due is null or v_due > v_now or v_due < v_now - interval '30 minutes'
    or v_appointment.starts_at <= v_now then return null; end if;

  v_used := case when v_quota.period_start = v_month then v_quota.included_used else 0 end;
  if v_used < v_included then
    v_bucket := 'included';
  elsif v_quota.bonus_remaining > 0 then
    v_bucket := 'bonus';
  else
    return null;
  end if;

  update public.business_sms_quotas
  set period_start = v_month,
      included_used = v_used + case when v_bucket = 'included' then 1 else 0 end,
      bonus_remaining = bonus_remaining - case when v_bucket = 'bonus' then 1 else 0 end
  where business_id = v_outbox.business_id;

  update public.sms_outbox set state = 'sending', reserved_at = v_now
  where appointment_id = p_appointment_id and kind = v_outbox.kind;
  insert into public.sms_ledger(appointment_id, kind, business_id, period_start, bucket)
  values (p_appointment_id, v_outbox.kind, v_outbox.business_id, v_month, v_bucket);

  return pg_catalog.jsonb_build_object(
    'appointmentId', p_appointment_id,
    'businessId', v_outbox.business_id,
    'recipient', v_phone,
    'businessName', v_business_name,
    'sender', case when v_plan = 'signature' then coalesce(v_quota.custom_sender, 'HIGANI') else 'HIGANI' end,
    'localStartsAt', pg_catalog.to_char(v_appointment.starts_at at time zone v_timezone, 'DD/MM/YYYY "a" HH24:MI')
  );
end;
$$;

create or replace function public.sms_reserve_reminder(p_appointment_id uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$
  select private.sms_reserve_reminder_at(p_appointment_id, null);
$$;

create or replace function public.sms_finish_reminder(
  p_appointment_id uuid, p_outcome text, p_provider_message_id text default null
)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_charge public.sms_ledger;
begin
  if p_outcome is null or p_outcome not in ('sent', 'rejected', 'unknown') then
    raise exception 'invalid SMS outcome' using errcode = '22023';
  end if;
  update public.sms_outbox
  set state = p_outcome, finished_at = pg_catalog.now(),
      provider_message_id = case when p_outcome = 'sent' then p_provider_message_id end
  where appointment_id = p_appointment_id and kind = 'reminder_j1' and state = 'sending';
  if not found then return false; end if;

  update public.sms_ledger
  set outcome = case when p_outcome = 'rejected' then 'refunded' else p_outcome end
  where appointment_id = p_appointment_id and kind = 'reminder_j1'
  returning * into strict v_charge;

  if p_outcome = 'rejected' then
    update public.business_sms_quotas
    set included_used = case
          when v_charge.bucket = 'included' and period_start = v_charge.period_start
          then greatest(included_used - 1, 0) else included_used end,
        bonus_remaining = bonus_remaining + case when v_charge.bucket = 'bonus' then 1 else 0 end
    where business_id = v_charge.business_id;
  end if;
  return true;
end;
$$;

create or replace function public.sms_usage(p_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_month date := private.sms_month(v_now);
  v_subscription private.platform_subscriptions;
  v_plan text;
  v_quota public.business_sms_quotas;
  v_included integer;
  v_used integer;
  v_total bigint;
begin
  if not public.is_business_member(p_business_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_subscription from private.platform_subscriptions where business_id = p_business_id;
  v_plan := private.sms_plan(v_subscription, v_now);
  select q.* into v_quota from public.business_sms_quotas q where q.business_id = p_business_id;
  v_included := case when v_quota.period_start > v_month then 0
    else private.sms_included(v_plan) end;
  v_used := case when v_quota.period_start = v_month then v_quota.included_used else 0 end;
  select count(*) into v_total from public.sms_ledger l
  where l.business_id = p_business_id and l.period_start = v_month and l.outcome <> 'refunded';

  return pg_catalog.jsonb_build_object(
    'plan', v_plan,
    'enabled', v_included > 0,
    'periodStart', v_month,
    'periodEnd', (v_month + interval '1 month')::date,
    'included', v_included,
    'includedUsed', v_used,
    'bonusRemaining', coalesce(v_quota.bonus_remaining, 0),
    'usedThisPeriod', v_total,
    'remaining', case when v_included = 0 then 0
      else greatest(v_included - v_used, 0) + coalesce(v_quota.bonus_remaining, 0) end,
    'sender', case when v_included > 0 and v_plan = 'signature'
      then coalesce(v_quota.custom_sender, 'HIGANI') else 'HIGANI' end
  );
end;
$$;

create or replace function public.sms_set_sender(p_business_id uuid, p_sender text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.has_business_role(p_business_id, array['owner']::public.business_member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from private.platform_subscriptions s where s.business_id = p_business_id
     and private.sms_plan(s, pg_catalog.clock_timestamp()) = 'signature' for share;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.business_sms_quotas(business_id, custom_sender) values (p_business_id, p_sender)
  on conflict (business_id) do update set custom_sender = excluded.custom_sender;
  return public.sms_usage(p_business_id);
end;
$$;

revoke all on function private.sms_month(timestamptz), private.sms_plan(private.platform_subscriptions, timestamptz), private.sms_included(text),
  private.sms_mobile_fr(text), private.sms_next_candidates_at(timestamptz, integer, uuid),
  private.sms_reserve_reminder_at(uuid, timestamptz) from public, anon, authenticated;

revoke all on function public.sms_next_candidates(integer, uuid), public.sms_reserve_reminder(uuid),
  public.sms_finish_reminder(uuid, text, text), public.sms_usage(uuid), public.sms_set_sender(uuid, text)
  from public, anon, authenticated;

grant execute on function public.sms_next_candidates(integer, uuid), public.sms_reserve_reminder(uuid),
  public.sms_finish_reminder(uuid, text, text) to service_role;
grant execute on function public.sms_usage(uuid), public.sms_set_sender(uuid, text) to authenticated;

notify pgrst, 'reload schema';

commit;
