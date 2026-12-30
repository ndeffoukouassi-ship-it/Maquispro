begin;
do $$ begin
 if(select count(*) from public.mp_catalogue_produits where seed_reference is not null)<>70 then raise exception 'Nombre de références incorrect';end if;
 if(select count(*) from public.mp_catalogue_produits where seed_reference is not null and statut='publie')<>27 then raise exception 'Formats publiés incorrects';end if;
 if exists(select 1 from public.mp_catalogue_produits where seed_reference is not null and code_barres is not null) then raise exception 'EAN non vérifié';end if;
end $$;
set local role authenticated;
do $$ begin
 if(select count(*) from public.mp_catalogue_produits where seed_reference is not null)<>27 then raise exception 'Droits de lecture incorrects';end if;
 if exists(select 1 from public.mp_catalogue_produits where statut<>'publie') then raise exception 'Brouillons visibles';end if;
 begin
 insert into public.mp_catalogue_produits(seed_reference,nom,categorie,source_donnees) values('CLIENT-INTERDIT','Test','autres','autre');
 raise exception 'Import IGC autorisé au client';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
