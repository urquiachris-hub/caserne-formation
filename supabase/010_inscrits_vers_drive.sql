-- =====================================================================
-- Migration 010 — Recopie des inscrits de la manœuvre mensuelle dans le Drive
-- À chaque inscription / désinscription / appel, la fonction sync-drive
-- (mode « inscrits ») réécrit les colonnes J-K de l'onglet « Manœuvres mensuelles ».
-- =====================================================================
create or replace function prive.notifier_inscrits() returns trigger
language plpgsql security definer set search_path = public, prive as $$
declare
  v_session uuid := coalesce(new.session_id, old.session_id);
begin
  if exists (select 1 from sessions_formation where id = v_session and categorie = 'mensuelle' and drive_cle is not null) then
    perform net.http_post(
      url := 'https://nguukssncxqibnibjqrh.supabase.co/functions/v1/sync-drive',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-sync-secret', (select valeur from prive.config where cle = 'sync_secret')),
      body := '{"mode":"inscrits"}'::jsonb,
      timeout_milliseconds := 30000
    );
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists notifier_inscrits on participations;
create trigger notifier_inscrits
  after insert or delete or update of statut on participations
  for each row execute function prive.notifier_inscrits();
