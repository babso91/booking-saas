begin;
-- docs/FREE_TRIAL_CONTRACT.md. Fourteen days from the first opening of the
-- page, no card; then the page takes no new booking until it is paid for.
-- The same stop follows a cancellation, a week after the period paid, and an
-- unpaid renewal, at the end of its grace. Nothing else stops, nothing is
-- deleted.

-- settled_at: the trial rules nothing any more (money came in, or the
-- business is older than this rule). ends_at is null for those older ones.
create table if not exists private.platform_trials(
 business_id uuid primary key references public.businesses on delete cascade,
 started_at timestamptz not null default now(),
 ends_at timestamptz, settled_at timestamptz, check(ends_at is not null or settled_at is not null),
 reminded_at timestamptz, ended_told_at timestamptz, mail_claimed_at timestamptz
);
revoke all on private.platform_trials from public,anon,authenticated;
insert into private.platform_trials(business_id,settled_at) select id,now() from public.businesses on conflict do nothing;

alter table private.platform_subscriptions add column if not exists stop_at timestamptz;
-- The first charge waits until then: what the quote promised, kept.
alter table private.platform_quotes add column if not exists defer_until timestamptz;

-- Closed until a subscription can be paid: nobody is stopped with no way to
-- go on. Opened once, by hand: select private.open_trials();
create table if not exists private.platform_trials_opening(
 one boolean primary key default true check(one), opened_at timestamptz not null default now()
);
revoke all on private.platform_trials_opening from public,anon,authenticated;

-- One trial per owner: another business of hers shares the first one's end.
create or replace function private.start_trial(p_business_id uuid)
returns void language sql security definer set search_path='' as $$
 insert into private.platform_trials(business_id,ends_at)
 select p_business_id,coalesce((select min(t.ends_at) from public.business_members mine
   join public.business_members other on other.user_id=mine.user_id and other.role='owner'
   join private.platform_trials t on t.business_id=other.business_id
   where mine.business_id=p_business_id and mine.role='owner'),now()+interval '14 days')
 where exists(select from private.platform_trials_opening)
 on conflict(business_id) do nothing
$$;
revoke all on function private.start_trial(uuid) from public;

-- The pages already open since get their fourteen days from now. Once only:
-- the businesses it started, 0 when it was already open.
create or replace function private.open_trials()
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 insert into private.platform_trials_opening default values on conflict do nothing;
 if not found then return 0;end if;
 select count(private.start_trial(b.id)) into n from public.businesses b
 where not exists(select from private.platform_trials t where t.business_id=b.id)
  and (exists(select from public.sites s where s.business_id=b.id and s.published_version_id is not null)
   or exists(select from public.appointments a where a.business_id=b.id and a.created_by is null)
   or exists(select from public.booking_requests r where r.business_id=b.id));
 return n;
end;$$;
revoke all on function private.open_trials() from public,anon,authenticated;

create or replace function private.page_opened()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.start_trial(new.business_id);
 return null;
end;$$;
revoke all on function private.page_opened() from public;
create or replace trigger page_opened after insert or update of published_version_id on public.sites
 for each row when(new.published_version_id is not null) execute function private.page_opened();

-- When the page stops, or stopped; null: nothing planned. Read at the time
-- asked, it waits for no periodic job.
create or replace function private.booking_stop_at(p_business_id uuid)
returns timestamptz language sql stable security definer set search_path='' as $$
 select case
  when t.ends_at is not null and t.settled_at is null then case
   when s.source='billing' and s.state='past_due' then s.grace_until
   when s.source='billing' and s.state in ('trialing','active') and s.cancel_at is null then null
   else t.ends_at end
  when s.state='ended' then s.stop_at
  when s.cancel_at is not null then s.cancel_at+interval '7 days'
  when s.state='past_due' then s.grace_until end
 from (select p_business_id as id) b
 left join private.platform_trials t on t.business_id=b.id
 left join private.platform_subscriptions s on s.business_id=b.id
$$;
revoke all on function private.booking_stop_at(uuid) from public;

create or replace function private.booking_paused_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb:=to_jsonb(new);
begin
 if tg_table_name='appointments' and (n->>'created_by' is not null
  -- Already being paid when the page stopped: it goes to its end.
  or exists(select from private.client_checkouts where business_id=new.business_id
   and request_id=(n->>'creation_request_id')::uuid and state='committing')) then return new;end if;
 -- Booked without ever publishing a page: it is open all the same.
 perform private.start_trial(new.business_id);
 if private.booking_stop_at(new.business_id)<=now() then raise exception 'booking_paused';end if;
 return new;
end;$$;
revoke all on function private.booking_paused_guard() from public;
create or replace trigger booking_paused_guard before insert on public.appointments
 for each row execute function private.booking_paused_guard();
create or replace trigger booking_paused_guard before insert on public.booking_requests
 for each row execute function private.booking_paused_guard();
create or replace trigger booking_paused_guard before insert on private.waitlist_requests
 for each row execute function private.booking_paused_guard();
create or replace trigger booking_paused_guard before insert on private.client_checkouts
 for each row execute function private.booking_paused_guard();

-- Told before a slot is chosen. Never why.
create or replace function public.get_public_booking_paused(p_slug text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(private.booking_stop_at(private.business_id_by_slug(p_slug))<=now(),false)
$$;
revoke all on function public.get_public_booking_paused(text) from public;
grant execute on function public.get_public_booking_paused(text) to anon,authenticated,service_role;

-- A card given during the trial is charged at its end. Stripe wants two days
-- ahead; the quote and its payment page can take a little over an hour.
create or replace function private.trial_deferral(p_business_id uuid)
returns timestamptz language sql stable security definer set search_path='' as $$
 select ends_at from private.platform_trials
 where business_id=p_business_id and settled_at is null and ends_at>now()+interval '50 hours'
$$;
revoke all on function private.trial_deferral(uuid) from public;

-- The first money ends the trial. Nothing charged is no invoice.
create or replace function private.trial_paid()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.amount_minor=0 then return null;end if;
 -- Paid before the page ever opened: settled all the same, no trial starts later.
 insert into private.platform_trials(business_id,settled_at) values(new.business_id,now())
 on conflict(business_id) do update set settled_at=now() where platform_trials.settled_at is null;
 return new;
end;$$;
revoke all on function private.trial_paid() from public;
create or replace trigger trial_paid before insert on private.platform_invoices
 for each row execute function private.trial_paid();

create or replace function private.trial_json(p_business_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when t.settled_at is not null then null else jsonb_build_object(
  'state',case when t.business_id is null then 'not_started'
   when private.booking_stop_at(b.id) is null then 'secured'
   when private.booking_stop_at(b.id)<=now() then 'ended' else 'running' end,
  'endsAt',t.ends_at,
  'chargesImmediately',t.business_id is not null and private.trial_deferral(b.id) is null) end
 from (select p_business_id as id) b left join private.platform_trials t on t.business_id=b.id
$$;
revoke all on function private.trial_json(uuid) from public;

-- Three days before the end, then once it stopped; never with a card given.
create or replace function public.platform_claim_trial_emails()
returns table(business_id uuid,kind text,ends_at timestamptz,email text)
language sql security definer set search_path='' as $$
 with due as (
  select t.business_id from private.platform_trials t
  where t.settled_at is null and (t.mail_claimed_at is null or t.mail_claimed_at<=now()-interval '15 minutes')
   and (t.reminded_at is null and t.ends_at>now() and t.ends_at<=now()+interval '3 days'
    or t.ended_told_at is null and t.ends_at<=now() and t.ends_at>now()-interval '3 days')
   and private.booking_stop_at(t.business_id)=t.ends_at
  order by t.ends_at limit 20 for update skip locked
 ), claimed as (
  update private.platform_trials t set mail_claimed_at=now() from due where t.business_id=due.business_id
  returning t.business_id,t.ends_at
 )
 select c.business_id,case when c.ends_at>now() then 'soon' else 'ended' end,c.ends_at,
  (select u.email::text from public.business_members m join auth.users u on u.id=m.user_id
   where m.business_id=c.business_id and m.role='owner' and u.email is not null order by m.created_at,m.user_id limit 1)
 from claimed c
$$;
create or replace function public.platform_settle_trial_email(p_business_id uuid,p_kind text)
returns void language sql security definer set search_path='' as $$
 update private.platform_trials set mail_claimed_at=null,
  reminded_at=case when p_kind='soon' then now() else reminded_at end,
  ended_told_at=case when p_kind='ended' then now() else ended_told_at end
 where business_id=p_business_id
$$;
revoke all on function public.platform_claim_trial_emails(),public.platform_settle_trial_email(uuid,text) from public,anon,authenticated;
grant execute on function public.platform_claim_trial_emails(),public.platform_settle_trial_email(uuid,text) to service_role;

-- What the pro says of Higani, always optional: at the end of the trial, and
-- on leaving. The last answer of each; an empty one is « not now ».
create table if not exists private.platform_feedback(
 business_id uuid not null references public.businesses on delete cascade,
 kind text not null check(kind in ('trial','leaving')),
 answer text, liked text check(char_length(liked)<=500), disliked text check(char_length(disliked)<=500),
 note text check(char_length(note)<=500), created_at timestamptz not null default now(),
 primary key(business_id,kind),
 check(answer is null or answer=any(case kind when 'trial' then array['loved','mixed','disliked']
  else array['price','bookings','missing','hard','closing','other'] end))
);
revoke all on private.platform_feedback from public,anon,authenticated;

create or replace function public.platform_give_feedback(p_business_id uuid,p_kind text,p_answer text,p_liked text,p_disliked text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.platform_owner(p_business_id);
 insert into private.platform_feedback(business_id,kind,answer,liked,disliked,note)
 values(p_business_id,p_kind,nullif(btrim(p_answer),''),nullif(btrim(p_liked),''),nullif(btrim(p_disliked),''),nullif(btrim(p_note),''))
 on conflict(business_id,kind) do update set answer=excluded.answer,liked=excluded.liked,
  disliked=excluded.disliked,note=excluded.note,created_at=now();
end;$$;
revoke all on function public.platform_give_feedback(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.platform_give_feedback(uuid,text,text,text,text,text) to authenticated;

-- The trial is over, paid or not, and nothing was answered yet.
create or replace function private.trial_feedback_due(p_business_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from private.platform_trials where business_id=p_business_id and ends_at<=now())
  and not exists(select from private.platform_feedback where business_id=p_business_id and kind='trial')
$$;
revoke all on function private.trial_feedback_due(uuid) from public;

-- A few lines of the billing engine, otherwise unchanged; stops if it is not
-- the one expected.
do $$
declare p record; def text;
begin
 for p in select * from (values
  ('public.platform_run_due()','set state = ''ended'', plan = ''core'',',
   'set state = ''ended'', stop_at = case when s.cancel_at <= pg_catalog.now()
          then s.cancel_at + interval ''7 days'' else s.grace_until end, plan = ''core'','),
  ('private.platform_summary(uuid)','''upcomingAppointments'', (',
   '''trial'', private.trial_json(p_business_id),
    ''trialFeedbackDue'', private.trial_feedback_due(p_business_id),
    ''bookingStopsAt'', private.booking_stop_at(p_business_id),
    ''upcomingAppointments'', ('),
  ('public.platform_quote_change(uuid,text,text,integer,text)','  v_remaining numeric;',
   '  v_remaining numeric;
  v_defer timestamptz;'),
  -- Another plan before the first charge: the same as choosing it now.
  ('public.platform_quote_change(uuid,text,text,integer,text)','if v_subscription.source = ''legacy'' or v_subscription.state = ''ended''',
   'if v_subscription.source = ''legacy'' or v_subscription.state in (''ended'', ''trialing'')'),
  ('public.platform_quote_change(uuid,text,text,integer,text)','  insert into private.platform_quotes (',
   '  if v_restarts then
    v_defer := private.trial_deferral(p_business_id);
    v_next_at := coalesce(v_defer, v_next_at);
  end if;
  insert into private.platform_quotes ('),
  ('public.platform_quote_change(uuid,text,text,integer,text)','  return pg_catalog.jsonb_build_object(
    ''quoteId'', v_id,',
   '  update private.platform_quotes q set defer_until = v_defer where q.id = v_id and v_defer is not null;
  return pg_catalog.jsonb_build_object(
    ''quoteId'', v_id,'),
  ('public.platform_quote_change(uuid,text,text,integer,text)','''dueNowMinor'', v_due,',
   '''dueNowMinor'', case when v_defer is null then v_due else 0 end,'),
  ('public.platform_checkout_target(uuid,uuid)','''restartsPeriod'', v_command.restarts_period,',
   '''restartsPeriod'', v_command.restarts_period,
    ''trialEnd'', (select q.defer_until from private.platform_quotes q where q.id = v_command.quote_id),'),
  ('public.platform_ingest_event(jsonb)','elsif v_amount is distinct from v_command.due_now_minor',
   'elsif v_amount is distinct from (select case when q.defer_until is null then v_command.due_now_minor else 0 end
                                     from private.platform_quotes q where q.id = v_command.quote_id)
          or (v_amount = 0 and not coalesce(v_period_end > v_period_start, false))'),
  ('public.platform_ingest_event(jsonb)','set current_period_start = case when v_period_end > v_period_start',
   'set state = case when v_amount = 0 then ''trialing'' else s.state end,
            current_period_start = case when v_period_end > v_period_start')
 ) v(fn,was,becomes) loop
  def:=pg_get_functiondef(p.fn::regprocedure);
  if position(p.becomes in def)>0 then continue;end if;
  if (length(def)-length(replace(def,p.was,'')))<>length(p.was) then raise exception 'unexpected definition: % (%)',p.fn,p.was;end if;
  execute replace(def,p.was,p.becomes);
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
