-- Her invoices paid through Stripe are real: `simulated` is false for an
-- invoice issued from a Stripe event (its eventId is `<type>:<object id>`,
-- docs/PLATFORM_BILLING_CONTRACT.md, "Stripe"), true for any other source.
-- Decided at insert, so the billing engine (platform_ingest_event) stays as
-- it is.
create function private.platform_invoice_simulated()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.simulated := new.event_id !~ '^(checkout\.session\.completed:cs_|payment_intent\.succeeded:pi_)';
  return new;
end;
$$;
revoke all on function private.platform_invoice_simulated() from public;

create trigger platform_invoice_simulated
before insert on private.platform_invoices
for each row execute function private.platform_invoice_simulated();

update private.platform_invoices
set simulated = false
where simulated
  and event_id ~ '^(checkout\.session\.completed:cs_|payment_intent\.succeeded:pi_)';
