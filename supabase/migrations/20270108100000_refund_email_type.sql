-- Alone in its file: PostgreSQL only lets a new value be used once committed.
alter type public.email_event_type add value if not exists 'payment_refunded';
