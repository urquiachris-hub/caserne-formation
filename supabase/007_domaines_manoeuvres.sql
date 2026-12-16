-- =====================================================================
-- Migration 007 — Onglets SAP / Incendie / TOP, extractions FMPA,
-- manœuvres (garde et mensuelle), droits des formateurs, inscription SPV
-- À exécuter APRÈS 006_synchro_nocturne.sql
-- =====================================================================

-- ---------- 1. Documents : référentiel ou fiche de manœuvre ----------
alter table documents add column if not exists rubrique text not null default 'referentiel';
do $$ begin
  alter table documents add constraint documents_rubrique_check check (rubrique in ('referentiel', 'manoeuvre'));
exception when duplicate_object then null; end $$;
-- « Formation du centre » disparaît : ses documents passent en SAP
update documents set categorie = 'SUAP' where categorie = 'FDC';

-- ---------- 2. FMPA issues des extractions (fichier SDIS) ----------
alter table fmpa_modules     add column if not exists source text not null default 'tableau'; -- 'tableau' | 'extraction' | 'app'
alter table fmpa_validations add column if not exists source text not null default 'app';     -- 'app' | 'appel' | 'extraction'
alter table fmpa_validations add column if not exists duree_minutes int;

-- Module attendu pour un agent (case renseignée dans l'extraction, même à 00:00)
create table if not exists fmpa_attendus (
  personnel_id uuid not null references personnel(id) on delete cascade,
  module_id    uuid not null references fmpa_modules(id) on delete cascade,
  source       text not null default 'extraction',
  primary key (personnel_id, module_id)
);
alter table fmpa_attendus enable row level security;

-- ---------- 3. Droits des formateurs ----------
-- Un formateur voit le suivi de tous les agents
create or replace function peut_suivre() returns boolean
language sql stable as $$ select peut_tout_lire() or je_suis_formateur(); $$;

create or replace function mon_statut() returns text
language sql stable security definer set search_path = public as $$
  select statut from personnel where id = mon_personnel_id();
$$;

drop policy if exists lecture on personnel;
create policy lecture on personnel for select using (peut_suivre() or id = mon_personnel_id() or est_mon_stagiaire(id));

drop policy if exists lecture on qualifications;
create policy lecture on qualifications for select using (peut_suivre() or personnel_id = mon_personnel_id());

drop policy if exists lecture on fmpa_validations;
create policy lecture on fmpa_validations for select using (peut_suivre() or personnel_id = mon_personnel_id());

drop policy if exists lecture on fmpa_attendus;
drop policy if exists gestion on fmpa_attendus;
create policy lecture on fmpa_attendus for select using (peut_suivre() or personnel_id = mon_personnel_id());
create policy gestion on fmpa_attendus for all using (peut_gerer_formation()) with check (peut_gerer_formation());

-- ---------- 4. Manœuvres (on réutilise les sessions : appel + validation FMPA) ----------
alter table sessions_formation add column if not exists categorie text not null default 'session';
alter table sessions_formation add column if not exists domaine   text;
alter table sessions_formation add column if not exists theme     text;
alter table sessions_formation add column if not exists documents uuid[] not null default '{}';
alter table sessions_formation add column if not exists cree_par  uuid references personnel(id) on delete set null;
do $$ begin
  alter table sessions_formation add constraint sessions_categorie_check check (categorie in ('session', 'garde', 'mensuelle'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table sessions_formation add constraint sessions_domaine_check check (domaine is null or domaine in ('SUAP', 'INC', 'TOP'));
exception when duplicate_object then null; end $$;

create or replace function est_manoeuvre(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sessions_formation where id = p_session and categorie in ('garde', 'mensuelle'));
$$;

create or replace function est_mensuelle(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from sessions_formation where id = p_session and categorie = 'mensuelle');
$$;

-- Les formateurs créent, modifient et suppriment les manœuvres
drop policy if exists formateur_manoeuvres on sessions_formation;
create policy formateur_manoeuvres on sessions_formation for all
  using (je_suis_formateur() and categorie in ('garde', 'mensuelle'))
  with check (je_suis_formateur() and categorie in ('garde', 'mensuelle'));

-- … et gèrent les participants / l'appel de toutes les manœuvres
drop policy if exists formateur_manoeuvres on participations;
create policy formateur_manoeuvres on participations for all
  using (je_suis_formateur() and est_manoeuvre(session_id))
  with check (je_suis_formateur() and est_manoeuvre(session_id));

-- Liste des inscrits à la manœuvre mensuelle visible par tous (places restantes)
drop policy if exists lecture on participations;
create policy lecture on participations for select using (
  peut_suivre() or personnel_id = mon_personnel_id() or est_formateur_de(session_id)
  or (a_un_acces() and est_mensuelle(session_id))
);

-- ---------- 5. Inscription libre des SPV à la manœuvre mensuelle ----------
create or replace function inscription_mensuelle(p_session uuid, p_inscrire boolean default true)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_pid    uuid := mon_personnel_id();
  v_s      sessions_formation%rowtype;
  v_nb     int;
begin
  if v_pid is null then raise exception 'Fiche agent introuvable pour votre adresse email.'; end if;
  if coalesce(mon_statut(), '') <> 'SPV' then raise exception 'Inscription réservée aux sapeurs-pompiers volontaires.'; end if;
  select * into v_s from sessions_formation where id = p_session for update;
  if not found or v_s.categorie <> 'mensuelle' then raise exception 'Manœuvre mensuelle introuvable.'; end if;
  if v_s.date_debut <= now() then raise exception 'La manœuvre a déjà eu lieu.'; end if;

  if p_inscrire then
    if exists (select 1 from participations where session_id = p_session and personnel_id = v_pid) then
      return 'deja_inscrit';
    end if;
    select count(*) into v_nb from participations where session_id = p_session and statut <> 'EXCUSE';
    if v_s.places_max is not null and v_nb >= v_s.places_max then raise exception 'Manœuvre complète.'; end if;
    insert into participations (session_id, personnel_id, statut) values (p_session, v_pid, 'INSCRIT');
    return 'inscrit';
  else
    delete from participations where session_id = p_session and personnel_id = v_pid and statut = 'INSCRIT';
    return 'desinscrit';
  end if;
end;
$$;
revoke execute on function inscription_mensuelle(uuid, boolean) from public, anon;
grant execute on function inscription_mensuelle(uuid, boolean) to authenticated;

-- Validation issue de l'appel : marquée « appel »
create or replace function sync_fmpa_validation() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_module uuid;
  v_date   date;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.statut = 'PRESENT' then
    select fmpa_module_id, date_debut::date into v_module, v_date
      from sessions_formation where id = new.session_id;
    if v_module is not null then
      insert into fmpa_validations (personnel_id, module_id, date_validation, session_id, source)
      values (new.personnel_id, v_module, v_date, new.session_id, 'appel')
      on conflict (personnel_id, module_id) do nothing;
    end if;
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.statut = 'PRESENT' and new.statut <> 'PRESENT') then
    delete from fmpa_validations where personnel_id = old.personnel_id and session_id = old.session_id;
  end if;
  return coalesce(new, old);
end;
$$;

-- ---------- 6. Vue de suivi : modules attendus (emplois, tous, ou extraction) ----------
create or replace view v_fmpa_suivi with (security_invoker = true) as
select
  p.id  as personnel_id, p.nom, p.prenom, p.grade,
  m.id  as module_id, m.annee, m.code, m.libelle, m.domaine, m.duree_heures, m.ordre,
  v.id is not null as valide,
  v.date_validation, v.session_id, v.commentaire,
  p.statut, p.formateur, v.source as source_validation, v.duree_minutes
from personnel p
join fmpa_modules m on m.actif
left join fmpa_validations v on v.personnel_id = p.id and v.module_id = m.id
where p.actif
  and (
    m.tous_agents
    or exists (select 1 from fmpa_attendus fa where fa.module_id = m.id and fa.personnel_id = p.id)
    or exists (
      select 1
      from fmpa_module_emplois me
      join qualifications q on q.referentiel_id = me.referentiel_id
      where me.module_id = m.id and q.personnel_id = p.id and not q.suspendu
    )
  );
