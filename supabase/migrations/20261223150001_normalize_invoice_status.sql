-- BizPilot AI — Stage 3 invoice status normalisation
-- Runs after the enum additions in 20261223150000_stage3_finance.sql are committed.

update public.invoices
set status = 'pending'
where status = 'sent';

update public.invoices
set status = 'cancelled'
where status = 'void';
