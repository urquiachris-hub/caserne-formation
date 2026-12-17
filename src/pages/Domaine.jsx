import { NavLink, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { CATEGORIES_DOC } from '../lib'
import Documents from './Documents'
import { ListeManoeuvres } from './Manoeuvres'
import { FmpaAgent } from './MesFMPA'
import { MatriceFmpa } from './SuiviFMPA'

const ONGLETS = { referentiels: 'Référentiels', manoeuvres: 'Manœuvres de la garde', fmpa: 'FMPA' }

// Page d'un domaine : SAP / DTO (incendie + TOP)
export default function Domaine() {
  const { dom, onglet } = useParams()
  const { d, personnelId } = useAuth()
  if (dom === 'INC') return <Navigate to={`/d/TOP/${onglet ?? 'referentiels'}`} replace />
  if (!CATEGORIES_DOC[dom]) return <Navigate to="/d/SUAP/referentiels" replace />
  if (!ONGLETS[onglet]) return <Navigate to={`/d/${dom}/referentiels`} replace />

  return (
    <>
      <div className="page-head"><h1>{CATEGORIES_DOC[dom]}</h1></div>
      <div className="tabs big">
        {Object.entries(CATEGORIES_DOC).map(([k, v]) => <NavLink key={k} to={`/d/${k}/${onglet}`} className="tab">{v}</NavLink>)}
      </div>
      <nav className="subtabs">
        {Object.entries(ONGLETS).map(([k, v]) => <NavLink key={k} to={`/d/${dom}/${k}`}>{v}</NavLink>)}
      </nav>

      {onglet === 'referentiels' && <Documents cat={dom} rubrique="referentiel" />}

      {onglet === 'manoeuvres' && (
        <>
          <section className="card">
            <h2>Manœuvres programmées</h2>
            <ListeManoeuvres categorie="garde" domaine={dom} />
          </section>
          <h2>Fiches de manœuvre</h2>
          <Documents cat={dom} rubrique="manoeuvre" />
        </>
      )}

      {onglet === 'fmpa' && (
        <>
          {personnelId && <section className="card"><FmpaAgent personnelId={personnelId} monEspace domaine={dom} embarque /></section>}
          {d.suivre && <section className="card"><MatriceFmpa domaine={dom} /></section>}
          {!personnelId && !d.suivre && <p className="muted">Aucune fiche agent n'est liée à votre adresse email.</p>}
        </>
      )}
    </>
  )
}
