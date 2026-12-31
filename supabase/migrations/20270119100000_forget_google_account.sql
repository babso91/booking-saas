-- Disconnected, Higani forgets which Google account it was: its address and its
-- identifier, everywhere, for those already disconnected too.
--
-- The calendar Higani created is still found on return, so that no second one is
-- made: it carries our own random marker, kept, and its id stays in the history.
-- An account forgotten (null) is anyone's of this business; one known is only its own.
alter table public.calendar_connections alter column provider_account_id drop not null;
alter table private.calendar_outbound alter column provider_account_id drop not null;
alter table private.calendar_outbound_calendars alter column provider_account_id drop not null;

create function private.forget_google_account()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 new.provider_account_id:=null;new.account_email:=null;
 update private.calendar_outbound set provider_account_id=null
  where business_id=new.business_id and provider_account_id is not null;
 update private.calendar_outbound_calendars set provider_account_id=null
  where business_id=new.business_id and provider_account_id is not null;
 return new;
end;$$;
revoke all on function private.forget_google_account() from public;
create trigger calendar_connections_forget before insert or update on public.calendar_connections
 for each row when (new.status='disconnected') execute function private.forget_google_account();
-- Those already disconnected.
update public.calendar_connections set status=status where status='disconnected';
alter table public.calendar_connections add constraint calendar_connections_account_known
 check(status='disconnected' or provider_account_id is not null);

-- Replaces words of an existing function; stops if they are not there.
create function pg_temp.amend(p_function regprocedure,variadic p_words text[])
returns void language plpgsql as $$
declare def text:=pg_get_functiondef(p_function); i int;
begin
 for i in 1..array_length(p_words,1)/2 loop
  if position(p_words[2*i-1] in def)=0 then
   raise exception '% changed: %',p_function,p_words[2*i-1];end if;
  def:=replace(def,p_words[2*i-1],p_words[2*i]);
 end loop;
 execute def;
end;$$;
select pg_temp.amend('public.calendar_outbound_enable(uuid)',
 'when o.provider_account_id = v_connection.provider_account_id then o.calendar_marker',
 'when o.provider_account_id is null or o.provider_account_id = v_connection.provider_account_id then o.calendar_marker');
select pg_temp.amend('public.calendar_outbound_attributed_elsewhere(uuid,text[])',
 'or h.provider_account_id is distinct from o.provider_account_id)',
 'or h.provider_account_id <> o.provider_account_id
         or o.provider_account_id is null)');
select pg_temp.amend('public.calendar_outbound_adopt_calendar(uuid,uuid,uuid,uuid,text)',
 'on conflict (provider, provider_calendar_id) do nothing;',
 'on conflict (provider, provider_calendar_id) do update
  set provider_account_id = excluded.provider_account_id
  where calendar_outbound_calendars.business_id = excluded.business_id
    and calendar_outbound_calendars.provider_account_id is null;');
