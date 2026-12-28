alter table public.mp_commerciaux add column telephone text;
alter table public.mp_commerciaux add constraint mp_commerciaux_telephone_ci check (telephone is null or telephone ~ '^225[0-9]{10}$');
create unique index mp_commerciaux_telephone_unique on public.mp_commerciaux(telephone) where telephone is not null;
