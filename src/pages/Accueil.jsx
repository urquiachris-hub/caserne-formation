import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth, ROLES } from '../auth'
import { CATEGORIES_DOC, fmtDateTime, pct } from '../lib'
import Icon from '../icons'
import Ateliers, { titreManoeuvre } from '../ateliers'

const DOMAINES = [
  { code: 'SUAP', icone: 'sap', classe: 'dom-sap', texte: 'Secours à personne' },
  { code: 'INC', icone: 'incendie', classe: 'dom-inc', texte: 'Lutte contre l\'incendie' },
  { code: 'TOP', icone: 'top', classe: 'dom-top', texte: 'Techniques opérationnelles' },
]

function Anneau({ valeur, total }) {
  const p = pct(valeur, total)
  const r = 42, c = 2 * Math.PI * r
  return (
    <div className="anneau">
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="anneau-fond" />
        <circle cx="50" cy="50" r={r} className="anneau-val" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} />
      </svg>
      <div className="anneau-txt"><b>{p} %</b><small>{valeur} / {total}</small></div>
    </div>
  )
}

function Tuile({ to, icone, titre, texte, info }) {
  return (
    <Link to={to} className="tuile">
      <span className="tuile-ico"><Icon name={icone} /></span>
      <span className="tuile-txt"><b>{titre}</b><small>{texte}</small></span>
      {info != null && <span className="tuile-info">{info}</span>}
      <Icon name="fleche" size={18} className="tuile-fleche" />
    </Link>
  )
}

export default function Accueil() {
  const { d, role, personnelId, fiche } = useAuth()
  const [mes, setMes] = useState(null)          // { fait, total, parDomaine }
  const [centre, setCentre] = useState(null)    // { fait, total }
  const [mensuelle, setMensuelle] = useState(undefined)
  const [gardes, setGardes] = useState(0)
  const annee = new Date().getFullYear()

  useEffect(() => {
    const now = new Date().toISOString()
    if (personnelId) {
      supabase.from('v_fmpa_suivi').select('domaine, valide').eq('personnel_id', personnelId).eq('annee', annee)
        .then(({ data }) => {
          const l = data || [], parDomaine = {}
          for (const x of l) { const k = (parDomaine[x.domaine] ||= { fait: 0, total: 0 }); k.total++; if (x.valide) k.fait++ }
          setMes({ fait: l.filter((x) => x.valide).length, total: l.length, parDomaine })
        })
    }
    if (d.suivre) {
      supabase.from('v_fmpa_suivi').select('valide').eq('annee', annee)
        .then(({ data }) => setCentre({ fait: (data || []).filter((x) => x.valide).length, total: (data || []).length }))
    }
    if (d.mensuelle) supabase.from('sessions_formation').select('id, theme, themes, titre, date_debut, places_max, domaine, participations(personnel_id, statut)')
      .eq('categorie', 'mensuelle').gte('date_debut', now).order('date_debut').limit(1)
      .then(({ data }) => setMensuelle(data?.[0] ?? null))
    supabase.from('sessions_formation').select('id', { count: 'exact', head: true })
      .eq('categorie', 'garde').gte('date_debut', now)
      .then(({ count }) => setGardes(count || 0))
  }, [personnelId, d.suivre])

  const heure = new Date().getHours()
  const salut = heure < 5 || heure >= 18 ? 'Bonsoir' : 'Bonjour'
  const jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const inscrits = mensuelle ? mensuelle.participations.filter((p) => p.statut !== 'EXCUSE').length : 0
  const moiInscrit = mensuelle && mensuelle.participations.some((p) => p.personnel_id === personnelId)

  return (
    <div className="accueil">
      {/* ---------- Bandeau d'accueil ---------- */}
      <section className="hero">
        <div className="hero-txt">
          <span className="hero-jour">{jour}</span>
          <h1>{salut}{fiche ? ` ${fiche.prenom}` : ''}</h1>
          <p>Bienvenue sur l'espace formation du centre Ornano : référentiels, manœuvres, FMPA et planning, au même endroit.</p>
          <div className="hero-tags">
            {fiche?.grade && <span>{fiche.grade}</span>}
            {fiche?.statut && <span>{fiche.statut}</span>}
            <span>{ROLES[role]}</span>
            {d.formateur && role !== 'formateur' && <span>Formateur</span>}
          </div>
        </div>
        {mes && mes.total > 0 && (
          <Link to="/mes-fmpa" className="hero-anneau" title="Voir mes FMPA">
            <Anneau valeur={mes.fait} total={mes.total} />
            <span>Mes FMPA {annee}</span>
          </Link>
        )}
      </section>

      {/* ---------- En un coup d'œil ---------- */}
      <section className="apercu">
        {d.mensuelle && <Link to="/mensuelle" className="apercu-carte">
          <span className="apercu-ico or"><Icon name="mensuelle" /></span>
          <span>
            <small>Prochaine manœuvre mensuelle</small>
            {mensuelle === undefined ? <b>…</b> : mensuelle ? <>
              <b>{titreManoeuvre(mensuelle)}</b>
              <Ateliers s={mensuelle} compact />
              <em>{fmtDateTime(mensuelle.date_debut)} · {inscrits}{mensuelle.places_max ? ` / ${mensuelle.places_max}` : ''} inscrit{inscrits > 1 ? 's' : ''}
                {d.spv && (moiInscrit ? ' · vous êtes inscrit' : ' · inscrivez-vous')}</em>
            </> : <><b>Aucune programmée</b><em>{d.manoeuvres ? 'Créez la prochaine' : 'À venir'}</em></>}
          </span>
        </Link>}
        {mes && (
          <Link to="/mes-fmpa" className="apercu-carte">
            <span className="apercu-ico vert"><Icon name="fmpa" /></span>
            <span>
              <small>Mes FMPA à valider</small>
              <b>{mes.total - mes.fait} restante{mes.total - mes.fait > 1 ? 's' : ''}</b>
              <em>{Object.entries(mes.parDomaine).map(([k, v]) => `${CATEGORIES_DOC[k] ?? k} ${v.fait}/${v.total}`).join(' · ') || 'Aucune FMPA attendue'}</em>
            </span>
          </Link>
        )}
        {centre && (
          <Link to="/suivi" className="apercu-carte">
            <span className="apercu-ico bleu"><Icon name="suivi" /></span>
            <span>
              <small>FMPA du centre</small>
              <b>{pct(centre.fait, centre.total)} % réalisées</b>
              <em>{centre.fait} sur {centre.total} séances attendues</em>
            </span>
          </Link>
        )}
        <Link to="/planning" className="apercu-carte">
          <span className="apercu-ico rouge"><Icon name="planning" /></span>
          <span>
            <small>Manœuvres de la garde</small>
            <b>{gardes} à venir</b>
            <em>Voir le planning</em>
          </span>
        </Link>
      </section>

      {/* ---------- Domaines ---------- */}
      <h2 className="titre-section">Référentiels & manœuvres</h2>
      <section className="domaines">
        {DOMAINES.map((x) => (
          <div key={x.code} className={`domaine ${x.classe}`}>
            <Link to={`/d/${x.code}/referentiels`} className="domaine-tete">
              <span className="domaine-ico"><Icon name={x.icone} size={30} /></span>
              <span><b>{CATEGORIES_DOC[x.code]}</b><small>{x.texte}</small></span>
            </Link>
            <div className="domaine-liens">
              <Link to={`/d/${x.code}/referentiels`}><Icon name="livre" size={16} /> Référentiels</Link>
              <Link to={`/d/${x.code}/manoeuvres`}><Icon name="planning" size={16} /> Manœuvres</Link>
              <Link to={`/d/${x.code}/fmpa`}><Icon name="fmpa" size={16} /> FMPA{mes?.parDomaine[x.code] ? ` ${mes.parDomaine[x.code].fait}/${mes.parDomaine[x.code].total}` : ''}</Link>
            </div>
          </div>
        ))}
      </section>

      {/* ---------- Ma formation ---------- */}
      <h2 className="titre-section">Ma formation</h2>
      <section className="tuiles">
        {personnelId && <Tuile to="/mes-fmpa" icone="fmpa" titre="Mes FMPA" texte="Ce qui est validé et ce qu'il me reste à faire" />}
        <Tuile to="/planning" icone="planning" titre="Planning" texte="Sessions, formations et manœuvres à venir" />
        {d.mensuelle && <Tuile to="/mensuelle" icone="mensuelle" titre="Manœuvre mensuelle" texte={d.spv ? 'Thèmes, formateurs et inscription en ligne' : 'Thèmes, formateurs et inscrits'} />}
        {personnelId && <Tuile to="/mon-dossier" icone="dossier" titre="Mon dossier" texte="Mes qualifications et mon historique" />}
      </section>

      {/* ---------- Suivi de la formation ---------- */}
      {d.suivre && <>
        <h2 className="titre-section">Suivi de la formation</h2>
        <section className="tuiles">
          <Tuile to="/suivi" icone="suivi" titre="Suivi des FMPA" texte="Avancement de chaque agent" info={centre ? `${pct(centre.fait, centre.total)} %` : null} />
          {d.lireTout && <Tuile to="/matrice" icone="matrice" titre="Matrice des emplois" texte="Qualifications et échéances de recyclage" />}
          {d.lireTout && <Tuile to="/personnel" icone="personnel" titre="Personnel" texte="Fiches des agents du centre" />}
        </section>
      </>}

      {/* ---------- Paramétrage ---------- */}
      {d.gererFormation && <>
        <h2 className="titre-section">Paramétrage</h2>
        <section className="tuiles">
          <Tuile to="/modules-fmpa" icone="modules" titre="Modules FMPA" texte="Catalogue annuel des modules" />
          <Tuile to="/emplois" icone="emplois" titre="Emplois & qualifications" texte="Emplois, validité, heures de FC" />
          <Tuile to="/synchro" icone="synchro" titre="Synchronisation Drive" texte="Agents, PDF et extractions FMPA" />
        </section>
      </>}
    </div>
  )
}
