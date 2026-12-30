-- Nouveau tarif mensuel validé : 5 000 F CFA par maquis.
-- Ne change ni les dates de licence, ni les encaissements, ni les tarifs installation/annuel.
BEGIN;
ALTER TABLE public.mp_maquis DROP CONSTRAINT mp_maquis_mensualite_fcfa_check;
ALTER TABLE public.mp_maquis ALTER COLUMN mensualite_fcfa SET DEFAULT 5000;
UPDATE public.mp_maquis SET mensualite_fcfa=5000;
ALTER TABLE public.mp_maquis ADD CONSTRAINT mp_maquis_mensualite_fcfa_check CHECK(mensualite_fcfa=5000);
COMMIT;
