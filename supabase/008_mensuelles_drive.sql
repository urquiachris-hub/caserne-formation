-- =====================================================================
-- Migration 008 — Manœuvres mensuelles : plusieurs formateurs,
-- programmation depuis le Drive, accès réservé aux SPV et formateurs
-- =====================================================================
alter table sessions_formation add column if not exists formateurs uuid[] not null default '{}';
alter table sessions_formation add column if not exists drive_cle  text unique;
alter table sessions_formation add column if not exists source     text not null default 'app';

-- Noms des formateurs lisibles par tous les profils (les SPV ne lisent pas la table personnel)
create or replace view v_formateurs as
  select id, nom, prenom, grade, statut from personnel where formateur and actif and a_un_acces();
grant select on v_formateurs to authenticated;

-- Un formateur inscrit sur la session (formateur principal ou liste) fait l'appel
create or replace function est_formateur_de(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from sessions_formation
    where id = p_session and mon_personnel_id() is not null
      and (formateur_id = mon_personnel_id() or mon_personnel_id() = any(formateurs))
  );
$$;

-- Inscrits à la mensuelle : visibles par les formateurs / encadrement et par les SPV
drop policy if exists lecture on participations;
create policy lecture on participations for select using (
  peut_suivre() or personnel_id = mon_personnel_id() or est_formateur_de(session_id)
  or (est_mensuelle(session_id) and coalesce(mon_statut(), '') = 'SPV')
);
