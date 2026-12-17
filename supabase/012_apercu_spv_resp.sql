-- Migration 012 — aperçu SPV ouvert au responsable formation (test d'inscription compris)
create or replace function inscription_mensuelle(p_session uuid, p_inscrire boolean default true)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_pid    uuid := mon_personnel_id();
  v_s      sessions_formation%rowtype;
  v_nb     int;
begin
  if v_pid is null then raise exception 'Fiche agent introuvable pour votre adresse email.'; end if;
  if coalesce(mon_statut(), '') <> 'SPV' and not is_admin() and not peut_gerer_formation() then raise exception 'Inscription réservée aux sapeurs-pompiers volontaires.'; end if;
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
grant execute on function inscription_mensuelle(uuid, boolean) to authenticated;
