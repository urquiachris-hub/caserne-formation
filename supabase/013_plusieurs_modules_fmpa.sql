-- Migration 013 — une manœuvre peut valider plusieurs modules FMPA (quel que soit le nombre d'ateliers)
alter table sessions_formation add column if not exists modules_fmpa uuid[] not null default '{}';
update sessions_formation set modules_fmpa = array[fmpa_module_id]
 where fmpa_module_id is not null and modules_fmpa = '{}';
create index if not exists sessions_formation_modules_fmpa_idx on sessions_formation using gin (modules_fmpa);

-- Garde fmpa_module_id (premier module, utilisé par le planning) et modules_fmpa cohérents
create or replace function sync_modules_fmpa() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.modules_fmpa = old.modules_fmpa and new.fmpa_module_id is distinct from old.fmpa_module_id then
    -- modification par l'ancien formulaire (un seul module)
    new.modules_fmpa := array_remove(array[new.fmpa_module_id], null);
  elsif coalesce(cardinality(new.modules_fmpa), 0) = 0 and new.fmpa_module_id is not null then
    new.modules_fmpa := array[new.fmpa_module_id];
  end if;
  new.modules_fmpa := coalesce(new.modules_fmpa, '{}');
  new.fmpa_module_id := new.modules_fmpa[1];
  return new;
end;
$$;
drop trigger if exists sync_modules_fmpa on sessions_formation;
create trigger sync_modules_fmpa before insert or update of modules_fmpa, fmpa_module_id on sessions_formation
  for each row execute function sync_modules_fmpa();

-- Appel : « Présent » valide tous les modules de la manœuvre
create or replace function sync_fmpa_validation() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_modules uuid[];
  v_date    date;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.statut = 'PRESENT' then
    select modules_fmpa, date_debut::date into v_modules, v_date
      from sessions_formation where id = new.session_id;
    insert into fmpa_validations (personnel_id, module_id, date_validation, session_id, source)
    select new.personnel_id, m, v_date, new.session_id, 'appel' from unnest(coalesce(v_modules, '{}')) as m
    on conflict (personnel_id, module_id) do nothing;
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.statut = 'PRESENT' and new.statut <> 'PRESENT') then
    delete from fmpa_validations where personnel_id = old.personnel_id and session_id = old.session_id;
  end if;
  return coalesce(new, old);
end;
$$;

-- Modules changés après l'appel : les présents suivent (ajout ou retrait)
create or replace function maj_validations_session() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from fmpa_validations
   where session_id = new.id and source = 'appel' and not (module_id = any(new.modules_fmpa));
  insert into fmpa_validations (personnel_id, module_id, date_validation, session_id, source)
  select p.personnel_id, m, new.date_debut::date, new.id, 'appel'
    from participations p, unnest(new.modules_fmpa) as m
   where p.session_id = new.id and p.statut = 'PRESENT'
  on conflict (personnel_id, module_id) do nothing;
  return new;
end;
$$;
drop trigger if exists maj_validations_session on sessions_formation;
create trigger maj_validations_session after update of modules_fmpa on sessions_formation
  for each row when (old.modules_fmpa is distinct from new.modules_fmpa)
  execute function maj_validations_session();
