alter table public.mp_maquis drop constraint mp_maquis_annuel_fcfa_check;
alter table public.mp_maquis alter column annuel_fcfa set default 50000;
update public.mp_maquis set annuel_fcfa=50000 where annuel_fcfa<>50000;
alter table public.mp_maquis add constraint mp_maquis_annuel_fcfa_check check (annuel_fcfa=50000);
