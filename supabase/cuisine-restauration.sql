-- Module optionnel, à appliquer uniquement après recette. Aucun enregistrement
-- des aliments dans le catalogue boissons. Aucune donnée existante modifiée.
begin;
create schema mp_cuisine_private;
revoke all on schema mp_cuisine_private from public, anon, authenticated;
grant usage on schema mp_cuisine_private to authenticated;

create table mp_cuisine_private.config (
 maquis_id uuid primary key references public.mp_maquis(id) on delete cascade,
 mode text not null check(mode in ('boissons','mixte','restauration'))
);
create table mp_cuisine_private.ingredients (
 id uuid primary key default gen_random_uuid(),
 maquis_id uuid not null references public.mp_maquis(id) on delete cascade,
 nom text not null check(length(trim(nom)) between 1 and 120),
 unite text not null check(unite in ('kg','piece','portion','litre')),
 stock numeric(15,3) not null default 0 check(stock between 0 and 1000000000),
 cout numeric(18,4) not null default 0 check(cout between 0 and 1000000000),
 seuil numeric(15,3) not null default 0 check(seuil between 0 and 1000000),
 unique(maquis_id,id), unique(maquis_id,nom)
);
create table mp_cuisine_private.plats (
 id uuid primary key default gen_random_uuid(),
 maquis_id uuid not null references public.mp_maquis(id) on delete cascade,
 nom text not null check(length(trim(nom)) between 1 and 120),
 prix integer not null check(prix between 1 and 1000000000),
 unique(maquis_id,id), unique(maquis_id,nom)
);
create table mp_cuisine_private.recettes (
 maquis_id uuid not null,
 plat_id uuid not null,
 ingredient_id uuid not null,
 quantite numeric(15,3) not null check(quantite>0 and quantite<=1000000),
 primary key(maquis_id,plat_id,ingredient_id),
 foreign key(maquis_id,plat_id) references mp_cuisine_private.plats(maquis_id,id) on delete cascade,
 foreign key(maquis_id,ingredient_id) references mp_cuisine_private.ingredients(maquis_id,id)
);
create table mp_cuisine_private.ventes (
 maquis_id uuid not null references public.mp_maquis(id) on delete cascade,
 operation_id uuid not null,
 plat_id uuid not null,
 nom text not null,
 portions integer not null check(portions between 1 and 1000),
 prix_unitaire integer not null,
 recette bigint not null check(recette>0),
 cout bigint not null check(cout>=0),
 paiement text not null check(paiement in ('especes','wave','orange_money','mtn_money')),
 auteur_uid uuid not null references auth.users(id),
 jour date not null,
 cree_le timestamptz not null default now(),
 primary key(maquis_id,operation_id),
 foreign key(maquis_id,plat_id) references mp_cuisine_private.plats(maquis_id,id)
);
create index mp_cuisine_ventes_jour on mp_cuisine_private.ventes(maquis_id,jour);
create table mp_cuisine_private.mouvements (
 id uuid primary key default gen_random_uuid(),
 maquis_id uuid not null,
 ingredient_id uuid not null,
 type text not null check(type in ('achat','vente','perte')),
 quantite numeric(15,3) not null check(quantite<>0),
 cout_unitaire numeric(18,4) not null,
 motif text,
 operation_id uuid,
 auteur_uid uuid not null references auth.users(id),
 cree_le timestamptz not null default now(),
 foreign key(maquis_id,ingredient_id) references mp_cuisine_private.ingredients(maquis_id,id)
);
create index mp_cuisine_mouvements_tenant on mp_cuisine_private.mouvements(maquis_id,cree_le desc);
create table mp_cuisine_private.inventaires (
 id uuid primary key default gen_random_uuid(),
 maquis_id uuid not null references public.mp_maquis(id) on delete cascade,
 periode text not null check(periode in ('jour','semaine','mois')),
 lignes jsonb not null,
 auteur_uid uuid not null references auth.users(id),
 cree_le timestamptz not null default now()
);
-- Tables non exposées, RLS de défense en profondeur et aucune permission directe.
alter table mp_cuisine_private.config enable row level security;
alter table mp_cuisine_private.ingredients enable row level security;
alter table mp_cuisine_private.plats enable row level security;
alter table mp_cuisine_private.recettes enable row level security;
alter table mp_cuisine_private.ventes enable row level security;
alter table mp_cuisine_private.mouvements enable row level security;
alter table mp_cuisine_private.inventaires enable row level security;
revoke all on all tables in schema mp_cuisine_private from public,anon,authenticated;

create function mp_cuisine_private.quantite(p text,zero_ok boolean default false)
returns numeric language plpgsql immutable set search_path='' as $$
declare q numeric;
begin
 if p is null or p !~ '^[0-9]{1,7}([.][0-9]{1,3})?$' then raise exception 'Quantité invalide (3 décimales maximum)'; end if;
 q:=p::numeric;
 if q>1000000 or q<0 or (q=0 and not zero_ok) then raise exception 'Quantité invalide'; end if;
 return q;
end $$;
create function mp_cuisine_private.entier(p text,mini integer,maxi integer)
returns integer language plpgsql immutable set search_path='' as $$
begin
 if p is null or p !~ '^[0-9]{1,10}$' then raise exception 'Nombre entier invalide'; end if;
 if p::numeric<mini or p::numeric>maxi then raise exception 'Nombre hors limites'; end if;
 return p::integer;
end $$;

-- Point privilégié dans un schéma NON exposé à PostgREST ; toutes les actions
-- vérifient un membre authentifié du maquis avant la moindre lecture/écriture.
create function mp_cuisine_private.executer(p_maquis uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r text; mode_c text; gestion boolean;
 jour_c date:=(now() at time zone 'Africa/Abidjan')::date;
 i mp_cuisine_private.ingredients%rowtype; plat mp_cuisine_private.plats%rowtype;
 vente mp_cuisine_private.ventes%rowtype; ligne record; ident uuid; operation uuid;
 q numeric; q2 numeric; cout_u integer; prix integer; portions integer; paiement text;
 total bigint; cout_total numeric:=0; lignes jsonb:='[]'::jsonb; modif integer;
 nom_c text; motif_c text; recette jsonb; n integer; res jsonb;
begin
 r:=public.mp_role(p_maquis);
 if u is null or r is null then raise exception 'Accès interdit'; end if;
 gestion:=r in ('proprietaire','gerant');
 if p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'Données invalides'; end if;
 -- Sérialise les écritures cuisine d’un même maquis, y compris les réessais.
 if p_action<>'lire' then
  perform pg_advisory_xact_lock(hashtextextended('mp-cuisine:'||p_maquis::text,0));
 end if;
 select coalesce((select c.mode from mp_cuisine_private.config c where c.maquis_id=p_maquis),'boissons') into mode_c;

 if p_action='lire' then
  -- Un serveur reçoit uniquement les noms, prix, portions disponibles et ses propres recettes.
  select jsonb_build_object(
   'mode',mode_c,
   'actif',public.mp_est_actif(p_maquis),
   'ventes_actives',exists(select 1 from public.mp_parametres_igc where cle='global' and ventes_actives),
   'ingredients',case when gestion then coalesce((select jsonb_agg(to_jsonb(x) order by x.nom) from mp_cuisine_private.ingredients x where x.maquis_id=p_maquis),'[]'::jsonb) else '[]'::jsonb end,
   'plats',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nom',p.nom,'prix',p.prix,
     'disponible',coalesce((select least(1000,min(floor(a.stock/rec.quantite))) from mp_cuisine_private.recettes rec join mp_cuisine_private.ingredients a on a.maquis_id=rec.maquis_id and a.id=rec.ingredient_id where rec.maquis_id=p.maquis_id and rec.plat_id=p.id having count(*)>0),0),
     'recette',case when gestion then (select coalesce(jsonb_object_agg(rec.ingredient_id::text,rec.quantite),'{}'::jsonb) from mp_cuisine_private.recettes rec where rec.maquis_id=p.maquis_id and rec.plat_id=p.id) else null end)
     order by p.nom) from mp_cuisine_private.plats p where p.maquis_id=p_maquis),'[]'::jsonb),
   'ventes',coalesce((select jsonb_agg(to_jsonb(v) order by v.cree_le desc) from
     (select v0.operation_id,v0.nom as nom_boisson,v0.recette as prix_vente,v0.cree_le,v0.portions from mp_cuisine_private.ventes v0
      where v0.maquis_id=p_maquis and (gestion or v0.auteur_uid=u) order by v0.cree_le desc limit 60) v),'[]'::jsonb),
   'stats',(select jsonb_build_object('nombreVentes',coalesce(sum(v.portions),0),'recettes',coalesce(sum(v.recette),0),
     'beneficeBrut',case when gestion then coalesce(sum(v.recette-v.cout),0) else 0 end,
     'pertes',case when gestion then (select coalesce(round(sum(-m.quantite*m.cout_unitaire)),0) from mp_cuisine_private.mouvements m where m.maquis_id=p_maquis and m.type='perte' and (m.cree_le at time zone 'Africa/Abidjan')::date=jour_c) else 0 end)
     from mp_cuisine_private.ventes v where v.maquis_id=p_maquis and v.jour=jour_c and (gestion or v.auteur_uid=u)),
   'mouvements',case when gestion then coalesce((select jsonb_agg(to_jsonb(m) order by m.cree_le desc) from
     (select a.nom,a.unite,m.type,m.quantite,m.cout_unitaire,m.motif,m.cree_le from mp_cuisine_private.mouvements m join mp_cuisine_private.ingredients a on a.maquis_id=m.maquis_id and a.id=m.ingredient_id where m.maquis_id=p_maquis order by m.cree_le desc limit 60) m),'[]'::jsonb) else '[]'::jsonb end,
   'inventaires',case when gestion then coalesce((select jsonb_agg(to_jsonb(inv) order by inv.cree_le desc) from
     (select iv.periode,iv.lignes,iv.cree_le from mp_cuisine_private.inventaires iv where iv.maquis_id=p_maquis order by iv.cree_le desc limit 30) inv),'[]'::jsonb) else '[]'::jsonb end
  ) into res;
  return res;
 end if;

 if not public.mp_est_actif(p_maquis) then raise exception 'Licence inactive'; end if;
 if p_action='configurer' then
  if r<>'proprietaire' then raise exception 'Réservé au propriétaire'; end if;
  mode_c:=p_data->>'mode';
  if mode_c is null or mode_c not in ('boissons','mixte','restauration') then raise exception 'Mode invalide';end if;
  insert into mp_cuisine_private.config values(p_maquis,mode_c) on conflict(maquis_id) do update set mode=excluded.mode;
  return jsonb_build_object('mode',mode_c);
 end if;
 if mode_c='boissons' then raise exception 'Cuisine non activée par le propriétaire'; end if;
 if p_action<>'vendre' and not gestion then raise exception 'Réservé aux responsables';end if;

 if p_action='ingredient' then
  nom_c:=trim(p_data->>'nom');
  if r<>'proprietaire' then raise exception 'Réservé au propriétaire';end if;
  if nom_c is null or length(nom_c) not between 1 and 120 then raise exception 'Nom invalide';end if;
  if coalesce(p_data->>'unite','') not in ('kg','piece','portion','litre') then raise exception 'Unité invalide';end if;
  q:=mp_cuisine_private.quantite(p_data->>'seuil',true);
  insert into mp_cuisine_private.ingredients(maquis_id,nom,unite,seuil) values(p_maquis,nom_c,p_data->>'unite',q) returning id into ident;
  return jsonb_build_object('id',ident);
 elsif p_action in ('achat','perte') then
  ident:=(p_data->>'id')::uuid; q:=mp_cuisine_private.quantite(p_data->>'quantite');
  select * into i from mp_cuisine_private.ingredients where id=ident and maquis_id=p_maquis for update;
  if not found then raise exception 'Ingrédient inconnu';end if;
  if i.unite in ('piece','portion') and q<>trunc(q) then raise exception 'Utiliser un nombre entier de pièces ou portions';end if;
  if p_action='achat' then
   cout_u:=mp_cuisine_private.entier(p_data->>'cout',0,1000000000);
   q2:=i.stock+q;
   update mp_cuisine_private.ingredients set stock=q2,cout=round((i.stock*i.cout+q*cout_u)/q2,4) where id=ident and maquis_id=p_maquis;
   insert into mp_cuisine_private.mouvements(maquis_id,ingredient_id,type,quantite,cout_unitaire,auteur_uid) values(p_maquis,ident,'achat',q,cout_u,u);
  else
   motif_c:=trim(p_data->>'motif');
   if motif_c is null or length(motif_c) not between 3 and 160 then raise exception 'Motif de perte requis';end if;
   if i.stock<q then raise exception 'Stock insuffisant';end if;
   q2:=i.stock-q;
   update mp_cuisine_private.ingredients set stock=q2 where id=ident and maquis_id=p_maquis;
   insert into mp_cuisine_private.mouvements(maquis_id,ingredient_id,type,quantite,cout_unitaire,motif,auteur_uid) values(p_maquis,ident,'perte',-q,i.cout,motif_c,u);
  end if;
  return jsonb_build_object('stock',q2);
 elsif p_action='plat' then
  if r<>'proprietaire' then raise exception 'Réservé au propriétaire';end if;
  nom_c:=trim(p_data->>'nom');prix:=mp_cuisine_private.entier(p_data->>'prix',1,1000000000);
  recette:=p_data->'recette';
  if nom_c is null or length(nom_c) not between 1 and 120 or recette is null or jsonb_typeof(recette)<>'object' then raise exception 'Plat invalide';end if;
  select count(*) into n from jsonb_object_keys(recette);
  if n not between 1 and 50 then raise exception 'Prévoir 1 à 50 ingrédients';end if;
  if nullif(p_data->>'id','') is null then
   insert into mp_cuisine_private.plats(maquis_id,nom,prix) values(p_maquis,nom_c,prix) returning id into ident;
  else
   ident:=(p_data->>'id')::uuid;
   update mp_cuisine_private.plats set nom=nom_c,prix=prix where id=ident and maquis_id=p_maquis;
   if not found then raise exception 'Plat inconnu';end if;
   delete from mp_cuisine_private.recettes where maquis_id=p_maquis and plat_id=ident;
  end if;
  for ligne in select key,value from jsonb_each_text(recette) loop
   q:=mp_cuisine_private.quantite(ligne.value);
   select * into i from mp_cuisine_private.ingredients where maquis_id=p_maquis and id=ligne.key::uuid;
   if not found then raise exception 'Ingrédient inconnu';end if;
   if i.unite in ('piece','portion') and q<>trunc(q) then raise exception 'Utiliser des portions entières ou une unité kg/litre';end if;
   insert into mp_cuisine_private.recettes values(p_maquis,ident,i.id,q);
  end loop;
  return jsonb_build_object('id',ident);
 elsif p_action='inventaire' then
  recette:=p_data->'comptages';nom_c:=p_data->>'periode';
  if nom_c is null or nom_c not in ('jour','semaine','mois') or recette is null or jsonb_typeof(recette)<>'object' then raise exception 'Inventaire invalide';end if;
  select count(*) into n from jsonb_object_keys(recette);
  if n not between 1 and 200 then raise exception 'Saisir 1 à 200 comptages';end if;
  for ligne in select key,value from jsonb_each_text(recette) loop
   q:=mp_cuisine_private.quantite(ligne.value,true);
   select * into i from mp_cuisine_private.ingredients where maquis_id=p_maquis and id=ligne.key::uuid;
   if not found then raise exception 'Ingrédient inconnu';end if;
   if i.unite in ('piece','portion') and q<>trunc(q) then raise exception 'Quantité entière requise';end if;
   lignes:=lignes||jsonb_build_array(jsonb_build_object('nom',i.nom,'unite',i.unite,'theorique',i.stock,'compte',q,'ecart',q-i.stock));
  end loop;
  insert into mp_cuisine_private.inventaires(maquis_id,periode,lignes,auteur_uid) values(p_maquis,nom_c,lignes,u) returning id into ident;
  return jsonb_build_object('id',ident);
 elsif p_action='vendre' then
  ident:=(p_data->>'id')::uuid;operation:=(p_data->>'operation')::uuid;
  portions:=mp_cuisine_private.entier(p_data->>'portions',1,1000);prix:=mp_cuisine_private.entier(p_data->>'prix',1,1000000000);paiement:=p_data->>'paiement';
  if operation is null or paiement is null or paiement not in ('especes','wave','orange_money','mtn_money') then raise exception 'Opération ou paiement invalide';end if;
  select * into vente from mp_cuisine_private.ventes where maquis_id=p_maquis and operation_id=operation;
  if found then
   if vente.auteur_uid<>u or vente.plat_id<>ident or vente.portions<>portions or vente.prix_unitaire<>prix or vente.paiement<>paiement then raise exception 'Opération déjà utilisée';end if;
   return jsonb_build_object('nom',vente.nom,'total',vente.recette,'duplicata',true);
  end if;
  if not exists(select 1 from public.mp_parametres_igc where cle='global' and ventes_actives) then raise exception 'Ventes non activées par IGC';end if;
  select * into plat from mp_cuisine_private.plats where id=ident and maquis_id=p_maquis;
  if not found then raise exception 'Plat inconnu';end if;
  if plat.prix<>prix then raise exception 'Le prix a changé : actualise le menu';end if;
  n:=0;
  for ligne in select rec.ingredient_id,rec.quantite from mp_cuisine_private.recettes rec where rec.maquis_id=p_maquis and rec.plat_id=ident order by rec.ingredient_id loop
   select * into i from mp_cuisine_private.ingredients where maquis_id=p_maquis and id=ligne.ingredient_id for update;
   q:=ligne.quantite*portions;
   if i.stock<q then raise exception 'Stock insuffisant : %',i.nom;end if;
   cout_total:=cout_total+q*i.cout;n:=n+1;
   update mp_cuisine_private.ingredients set stock=stock-q where id=i.id and maquis_id=p_maquis;
   insert into mp_cuisine_private.mouvements(maquis_id,ingredient_id,type,quantite,cout_unitaire,operation_id,auteur_uid) values(p_maquis,i.id,'vente',-q,i.cout,operation,u);
  end loop;
  if n=0 then raise exception 'Recette vide';end if;
  total:=plat.prix::bigint*portions;
  insert into mp_cuisine_private.ventes(maquis_id,operation_id,plat_id,nom,portions,prix_unitaire,recette,cout,paiement,auteur_uid,jour)
   values(p_maquis,operation,ident,plat.nom,portions,plat.prix,total,round(cout_total)::bigint,paiement,u,jour_c);
  insert into public.mp_caisse(maquis_id,jour,recettes_declarees,especes_declarees,mobile_non_verifie)
   values(p_maquis,jour_c,total,case when paiement='especes' then total else 0 end,case when paiement<>'especes' then total else 0 end)
   on conflict(maquis_id,jour) do update set
    recettes_declarees=public.mp_caisse.recettes_declarees+excluded.recettes_declarees,
    especes_declarees=public.mp_caisse.especes_declarees+excluded.especes_declarees,
    mobile_non_verifie=public.mp_caisse.mobile_non_verifie+excluded.mobile_non_verifie,mise_a_jour=now()
   where public.mp_caisse.statut='ouverte';
  get diagnostics modif=row_count;
  if modif<>1 then raise exception 'Caisse clôturée';end if;
  return jsonb_build_object('nom',plat.nom,'total',total,'duplicata',false);
 else raise exception 'Action cuisine inconnue';
 end if;
end $$;

-- Une configuration restauration seule bloque les nouvelles ventes de boissons,
-- mais ne supprime ni leurs références, ni les anciens mouvements, ni leurs ventes.
create function mp_cuisine_private.verifier_vente_boisson()
returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from mp_cuisine_private.config where maquis_id=new.maquis_id and mode='restauration') then
  raise exception 'Établissement configuré en restauration uniquement';
 end if;
 return new;
end $$;
create trigger mp_cuisine_mode_boisson before insert on public.mp_ventes
 for each row execute function mp_cuisine_private.verifier_vente_boisson();

revoke all on all functions in schema mp_cuisine_private from public,anon,authenticated;
grant execute on function mp_cuisine_private.executer(uuid,text,jsonb) to authenticated;
create function public.mp_cuisine(p_maquis uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select mp_cuisine_private.executer(p_maquis,p_action,p_data);
$$;
revoke all on function public.mp_cuisine(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.mp_cuisine(uuid,text,jsonb) to authenticated;
commit;
