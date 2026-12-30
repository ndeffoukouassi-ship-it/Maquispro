create function public.mp_proteger_prix() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or new.prix_achat is distinct from old.prix_achat
    or new.prix_vente is distinct from old.prix_vente or new.maquis_id is distinct from old.maquis_id then
   if public.mp_role(new.maquis_id) is distinct from 'proprietaire'
     or (tg_op='UPDATE' and public.mp_role(old.maquis_id) is distinct from 'proprietaire') then
     raise exception 'Seul le propriétaire peut fixer les prix' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
revoke all on function public.mp_proteger_prix() from public,anon,authenticated;
create trigger mp_prix_proprietaire before insert or update of prix_achat,prix_vente,maquis_id on public.mp_boissons
for each row execute function public.mp_proteger_prix();

create or replace function public.mp_approvisionner(p_maquis uuid,p_boisson uuid,p_quantite integer,p_cout_unitaire integer)
returns integer language plpgsql security definer set search_path='' as $$
declare v_rec public.mp_boissons%rowtype; v_stock integer; v_avg integer; v_role text:=public.mp_role(p_maquis);
begin
 if not coalesce(v_role in ('proprietaire','gerant'),false) or not public.mp_est_actif(p_maquis)
   then raise exception 'Accès interdit';end if;
 if p_quantite is null or p_cout_unitaire is null or p_quantite<1 or p_quantite>100000 or p_cout_unitaire<0 or p_cout_unitaire>1000000000
   then raise exception 'Approvisionnement invalide';end if;
 select * into v_rec from public.mp_boissons
   where id=p_boisson and maquis_id=p_maquis and actif=true for update;
 if not found then raise exception 'Boisson introuvable';end if;
 if v_role='gerant' and p_cout_unitaire is distinct from v_rec.prix_achat then
   raise exception 'Prix réservé au propriétaire. Actualisez le stock.' using errcode='42501';
 end if;
 v_stock:=v_rec.stock+p_quantite;
 if v_stock>1000000000 then raise exception 'Stock trop important';end if;
 v_avg:=round((v_rec.stock::numeric*v_rec.prix_achat+p_quantite::numeric*p_cout_unitaire)/v_stock)::integer;
 update public.mp_boissons set stock=v_stock,prix_achat=v_avg,modifie_le=now() where id=p_boisson;
 insert into public.mp_mouvements(maquis_id,boisson_id,type_mouvement,quantite_signee,cout_unitaire,auteur_uid)
   values(p_maquis,p_boisson,'entree',p_quantite,p_cout_unitaire,auth.uid());
 return v_stock;
end $$;
