-- Owner request (2026-12-30): staff add customer opinions they collected (with the customer's consent) straight
-- from «التقييمات», and approved ones show on the home page. Such a review is not tied to a customer account.
-- Customer-submitted reviews are unchanged: reviews_guard still forces their status to pending and their own id.
alter table public.reviews alter column customer_id drop not null;

grant insert (status) on public.reviews to authenticated;

drop policy if exists reviews_admin_insert on public.reviews;
create policy reviews_admin_insert on public.reviews for insert to authenticated
  with check (app.is_admin() and customer_id is null);
