-- Signing in with wrong passwords from our page: a pause that grows, for one
-- account from one network, and for one network whatever the accounts. Never
-- a lock: another network is not held back, and no pause exceeds 15 minutes.
-- Whether the account exists is neither read nor told.
create table private.sign_in_pauses (
 key text primary key,
 failures integer not null default 0 check(failures>=0),
 paused_until timestamptz,
 last_at timestamptz not null
);
create index sign_in_pauses_last_idx on private.sign_in_pauses(last_at);
comment on table private.sign_in_pauses is
 'Attempts to sign in not yet proven good: keyed pseudonyms (private.abuse_key) of the network, alone or with the address. Forgotten after an hour without any, deleted after a day.';
revoke all on private.sign_in_pauses from public,anon,authenticated;

-- The two keys, always in this order (locks): the network, then the account.
create function private.sign_in_keys(p_email text,p_client_ip inet)
returns text[] language sql stable set search_path='' as $$
 select array[private.abuse_key('sign_in_network:'||n),
  private.abuse_key('sign_in_account:'||n||':'||lower(btrim(p_email)))]
 from private.client_hub_network_key(p_client_ip) n
$$;
revoke all on function private.sign_in_keys(text,inet) from public,anon,authenticated;

-- Before the password is checked: 0 to go on, or the seconds left to wait.
-- The attempt is counted here, so that a burst cannot slip through.
create function public.sign_in_begin(p_email text,p_client_ip inet)
returns integer language plpgsql security definer set search_path='' as $$
declare k text[];r private.sign_in_pauses;i integer;over integer;wait integer:=0;
begin
 if p_email is null or p_client_ip is null then
  raise exception using errcode='22023',message='invalid_input';end if;
 k:=private.sign_in_keys(p_email,p_client_ip);
 for i in 1..2 loop
  insert into private.sign_in_pauses(key,last_at) values(k[i],clock_timestamp()) on conflict(key) do nothing;
  select * into r from private.sign_in_pauses where key=k[i] for update;
  wait:=greatest(wait,ceil(extract(epoch from r.paused_until-clock_timestamp()))::integer);
 end loop;
 if wait>0 then return wait;end if;
 for i in 1..2 loop
  update private.sign_in_pauses set last_at=clock_timestamp(),paused_until=null,
   failures=case when last_at<clock_timestamp()-interval '1 hour' then 1 else failures+1 end
  where key=k[i] returning * into r;
  -- Shared networks (a salon, a phone operator): more tries, a short pause.
  over:=r.failures-case i when 1 then 29 else 4 end;
  if over>0 then
   update private.sign_in_pauses set paused_until=clock_timestamp()+case
     when i=1 then interval '1 minute'
     else (array['30 seconds','1 minute','2 minutes','5 minutes','15 minutes'])[least(over,5)]::interval end
   where key=k[i];
  end if;
 end loop;
 delete from private.sign_in_pauses where key in(
  select key from private.sign_in_pauses where last_at<clock_timestamp()-interval '1 day'
  limit 100 for update skip locked);
 return 0;
end;$$;

-- The attempt was no wrong password: the good one (p_proven, the account
-- starts afresh), or one Auth could not check. It is taken back.
create function public.sign_in_settle(p_email text,p_client_ip inet,p_proven boolean)
returns void language plpgsql security definer set search_path='' as $$
declare k text[]:=private.sign_in_keys(p_email,p_client_ip);
begin
 update private.sign_in_pauses set failures=greatest(failures-1,0),
  paused_until=case when failures>30 then paused_until end where key=k[1];
 if p_proven then delete from private.sign_in_pauses where key=k[2];
 else update private.sign_in_pauses set failures=greatest(failures-1,0),
  paused_until=case when failures>5 then paused_until end where key=k[2];end if;
end;$$;
revoke all on function public.sign_in_begin(text,inet),public.sign_in_settle(text,inet,boolean) from public,anon,authenticated;
grant execute on function public.sign_in_begin(text,inet),public.sign_in_settle(text,inet,boolean) to service_role;
