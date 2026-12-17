import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { CATEGORIES_DOC, LIB_CATEGORIE, CATEGORIES_SESSION, groupeDomaine, fmtDateTime } from '../lib'
import Icon from '../icons'
import Ateliers, { ORDRE_ATELIERS, LIB_ATELIER, titreManoeuvre } from '../ateliers'

export async function ouvrirDocument(doc, setMsg) {
  const { data, error } = await supabase.storage.from('referentiels').createSignedUrl(doc.fichier_path, 3600)
  if (error) return setMsg?.({ type: 'ko', text: "Impossible d'ouvrir le fichier : " + error.message })
  window.open(data.signedUrl, '_blank', 'noopener')
}

const toLocal = (d) => {
  if (!d) return ''
  const x = new Date(d)
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 16)
}

// ---------------------------------------------------------------------
// Formulaire : manœuvre de la garde ou manœuvre mensuelle
// ---------------------------------------------------------------------
export function ManoeuvreForm({ initial = {}, categorie, domaine, onSaved, onCancel }) {
  const { personnelId } = useAuth()
  const [f, setF] = useState({
    theme: '', titre: '', description: '', lieu: 'CIS Ornano', duree_heures: categorie === 'mensuelle' ? 3 : 1,
    places_max: '', fmpa_module_id: '', documents: [],
    domaine: domaine ?? 'TOP', ...initial, date_debut: toLocal(initial.date_debut),
    formateurs: initial.formateurs?.length ? initial.formateurs : initial.formateur_id ? [initial.formateur_id] : [],
    ateliers: initial.themes || (initial.theme && initial.domaine ? { [initial.domaine]: initial.theme } : {}),
    modules_fmpa: initial.modules_fmpa?.length ? initial.modules_fmpa : initial.fmpa_module_id ? [initial.fmpa_module_id] : [],
  })
  const mensuelle = categorie === 'mensuelle'
  const [modules, setModules] = useState([])
  const [docs, setDocs] = useState([])
  const [formateurs, setFormateurs] = useState([])
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  // Domaines concernés : ceux dont un thème est rempli (mensuelle), sinon le domaine de la garde
  const doms = mensuelle ? ORDRE_ATELIERS.filter((k) => (f.ateliers[k] || '').trim()) : groupeDomaine(f.domaine)
  const clesDoms = doms.join(',')
  useEffect(() => {
    if (!doms.length) { setModules([]); setDocs([]); return }
    const an = new Date().getFullYear()
    supabase.from('fmpa_modules').select('id, annee, code, libelle, domaine').eq('actif', true).in('domaine', doms).in('annee', [an, an + 1])
      .order('domaine').order('code').then(({ data }) => setModules(data || []))
    supabase.from('documents').select('id, titre, theme, rubrique, categorie').in('categorie', doms).eq('actif', true)
      .order('categorie').order('rubrique', { ascending: false }).order('titre').then(({ data }) => setDocs(data || []))
  }, [clesDoms])
  useEffect(() => {
    supabase.from('v_formateurs').select('id, nom, prenom, grade').order('nom')
      .then(({ data }) => {
        setFormateurs(data || [])
        // à la création, le formateur connecté est proposé d'office
        if (!f.id && personnelId && (data || []).some((x) => x.id === personnelId)) setF((g) => (g.formateurs?.length ? g : { ...g, formateurs: [personnelId] }))
      })
  }, [])

  const basculer = (id) => setF({ ...f, documents: f.documents.includes(id) ? f.documents.filter((x) => x !== id) : [...f.documents, id] })
  const basculerModule = (id) => {
    const l = f.modules_fmpa || []
    setF({ ...f, modules_fmpa: l.includes(id) ? l.filter((x) => x !== id) : [...l, id] })
  }
  const basculerFormateur = (id) => {
    const l = f.formateurs || []
    setF({ ...f, formateurs: l.includes(id) ? l.filter((x) => x !== id) : [...l, id] })
  }

  async function save(e) {
    e.preventDefault()
    setErr(null)
    let theme = f.theme.trim(), themes = null
    if (mensuelle) {
      themes = Object.fromEntries(ORDRE_ATELIERS.map((k) => [k, (f.ateliers[k] || '').trim()]).filter(([, v]) => v))
      const k = Object.keys(themes)
      if (!k.length) return setErr('Renseignez au moins un thème (INC, TOP ou SAP).')
      theme = k.length === 1 ? themes[k[0]] : k.map((x) => `${LIB_ATELIER[x] === 'Incendie' ? 'INC' : LIB_ATELIER[x]} : ${themes[x]}`).join(' / ')
    }
    const p = {
      categorie, type: 'MANOEUVRE', domaine: mensuelle ? (doms.length === 1 ? doms[0] : null) : f.domaine, themes,
      theme, titre: `${CATEGORIES_SESSION[categorie]} — ${theme}`,
      description: f.description || null, lieu: f.lieu || null,
      date_debut: new Date(f.date_debut).toISOString(), duree_heures: Number(f.duree_heures) || 0,
      places_max: f.places_max ? Number(f.places_max) : null,
      modules_fmpa: (f.modules_fmpa || []).filter((x) => modules.some((m) => m.id === x)),
      fmpa_module_id: (f.modules_fmpa || []).find((x) => modules.some((m) => m.id === x)) ?? null,
      documents: f.documents.filter((x) => docs.some((y) => y.id === x)),
      formateurs: f.formateurs || [], formateur_id: (f.formateurs || [])[0] ?? null,
    }
    if (!f.id) p.cree_par = personnelId ?? null
    const { data, error } = f.id
      ? await supabase.from('sessions_formation').update(p).eq('id', f.id).select().single()
      : await supabase.from('sessions_formation').insert(p).select().single()
    if (error) return setErr(error.message)
    onSaved(data)
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>{f.id ? 'Modifier' : 'Nouvelle'} {CATEGORIES_SESSION[categorie].toLowerCase()}</h2>
      {mensuelle ? (
        <>
          <div className="themes-mensuelle">
            {ORDRE_ATELIERS.map((k) => (
              <label key={k}>Thème {LIB_ATELIER[k] === 'Incendie' ? 'INC' : LIB_ATELIER[k]}
                <input value={f.ateliers[k] || ''} onChange={(e) => setF({ ...f, ateliers: { ...f.ateliers, [k]: e.target.value } })} placeholder="laisser vide si pas d'atelier" />
              </label>
            ))}
          </div>
          <p className="muted small-print">Remplissez un, deux ou trois thèmes : chaque thème rempli devient un atelier de la même manœuvre. Les documents et modules FMPA proposés ci-dessous suivent les ateliers remplis.</p>
        </>
      ) : (
        <div className="row">
          <label style={{ flex: 2 }}>Thème de la manœuvre<input value={f.theme} onChange={set('theme')} required placeholder="ex. Établissement LDV sur colonne sèche" /></label>
        </div>
      )}
      <div className="row">
        <label>Date et heure<input type="datetime-local" value={f.date_debut} onChange={set('date_debut')} required /></label>
        <label>Durée (h)<input type="number" step="0.25" min="0" value={f.duree_heures} onChange={set('duree_heures')} /></label>
        {categorie === 'mensuelle' && <label>Places<input type="number" min="1" value={f.places_max ?? ''} onChange={set('places_max')} placeholder="illimité" /></label>}
        <label>Lieu<input value={f.lieu ?? ''} onChange={set('lieu')} /></label>
      </div>
      <fieldset className="docs-choix">
        <legend>Formateurs présents ({(f.formateurs || []).length})</legend>
        <div className="choix-grille">
          {formateurs.map((a) => (
            <label key={a.id} className="check">
              <input type="checkbox" checked={(f.formateurs || []).includes(a.id)} onChange={() => basculerFormateur(a.id)} />
              {a.nom.toUpperCase()} {a.prenom}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="docs-choix">
        <legend>Modules FMPA validés par la présence ({(f.modules_fmpa || []).filter((x) => modules.some((m) => m.id === x)).length}) — optionnel, autant que nécessaire</legend>
        {modules.length === 0 ? <span className="muted small-print">{mensuelle && !doms.length ? 'Remplissez au moins un thème pour voir les modules.' : 'Aucun module FMPA actif pour ce domaine.'}</span> : (
          <div className="choix-grille">
            {modules.map((m) => (
              <label key={m.id} className="check">
                <input type="checkbox" checked={(f.modules_fmpa || []).includes(m.id)} onChange={() => basculerModule(m.id)} />
                {mensuelle && doms.length > 1 && <span className={`badge at-${m.domaine.toLowerCase()}`} style={{ marginRight: 6 }}>{LIB_CATEGORIE[m.domaine]}</span>}{m.code}<small className="muted"> · {m.annee}</small>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <label>Déroulé / objectifs<textarea rows="3" value={f.description ?? ''} onChange={set('description')} /></label>
      {docs.length > 0 && (
        <fieldset className="docs-choix">
          <legend>Documents à consulter avant la manœuvre</legend>
          {docs.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={f.documents.includes(d.id)} onChange={() => basculer(d.id)} />
              {doms.length > 1 && <span className={`badge at-${d.categorie.toLowerCase()}`} style={{ marginRight: 6 }}>{LIB_CATEGORIE[d.categorie]}</span>}{d.rubrique === 'manoeuvre' ? '🧯 ' : '📄 '}{d.titre}{d.theme ? <small className="muted"> · {d.theme}</small> : null}
            </label>
          ))}
        </fieldset>
      )}
      {err && <div className="alert ko">{err}</div>}
      <div className="actions"><button>Enregistrer</button><button type="button" className="ghost" onClick={onCancel}>Annuler</button></div>
    </form>
  )
}

// ---------------------------------------------------------------------
// Liste des manœuvres (garde d'un domaine, ou mensuelles)
// ---------------------------------------------------------------------
export function ListeManoeuvres({ categorie, domaine = null }) {
  const { d, personnelId } = useAuth()
  const [periode, setPeriode] = useState('avenir')
  const [liste, setListe] = useState(null)
  const [docs, setDocs] = useState({})
  const [noms, setNoms] = useState({})
  const [codes, setCodes] = useState({})
  const [ajout, setAjout] = useState(false)
  const [msg, setMsg] = useState(null)

  async function load() {
    const now = new Date().toISOString()
    let req = supabase.from('sessions_formation')
      .select('*, fmpa_modules!sessions_formation_fmpa_module_id_fkey(code), participations(personnel_id, statut, personnel(nom, prenom, grade, statut))')
      .eq('categorie', categorie)
    if (domaine) req = req.in('domaine', groupeDomaine(domaine))
    req = periode === 'avenir' ? req.gte('date_debut', now).order('date_debut') : req.lt('date_debut', now).order('date_debut', { ascending: false }).limit(30)
    const { data, error } = await req
    if (error) return setMsg({ type: 'ko', text: error.message })
    setListe(data || [])
    const ids = [...new Set((data || []).flatMap((s) => s.documents || []))]
    if (ids.length) {
      const { data: dd } = await supabase.from('documents').select('id, titre, fichier_path').in('id', ids)
      setDocs(Object.fromEntries((dd || []).map((x) => [x.id, x])))
    }
    const mids = [...new Set((data || []).flatMap((s) => s.modules_fmpa || []))]
    if (mids.length) {
      const { data: mm } = await supabase.from('fmpa_modules').select('id, code').in('id', mids)
      setCodes(Object.fromEntries((mm || []).map((x) => [x.id, x.code])))
    }
  }
  useEffect(() => { load() }, [categorie, domaine, periode])
  useEffect(() => {
    supabase.from('v_formateurs').select('id, nom, prenom, grade').then(({ data }) => setNoms(Object.fromEntries((data || []).map((x) => [x.id, x]))))
  }, [])
  const voirInscrits = d.manoeuvres || d.lireTout

  async function inscription(s, inscrire) {
    setMsg(null)
    const { error } = await supabase.rpc('inscription_mensuelle', { p_session: s.id, p_inscrire: inscrire })
    if (error) setMsg({ type: 'ko', text: error.message })
    else setMsg({ type: 'ok', text: inscrire ? `Inscription enregistrée : ${titreManoeuvre(s)}.` : 'Désinscription enregistrée.' })
    load()
  }

  return (
    <>
      <div className="page-head">
        <div className="tabs">
          <button className={periode === 'avenir' ? '' : 'ghost'} onClick={() => setPeriode('avenir')}>À venir</button>
          <button className={periode === 'passe' ? '' : 'ghost'} onClick={() => setPeriode('passe')}>Passées</button>
        </div>
        {d.manoeuvres && !ajout && <button onClick={() => setAjout(true)}>+ {categorie === 'mensuelle' ? 'Nouvelle manœuvre mensuelle' : 'Nouvelle manœuvre'}</button>}
      </div>
      {ajout && <ManoeuvreForm categorie={categorie} domaine={domaine} onSaved={() => { setAjout(false); load() }} onCancel={() => setAjout(false)} />}
      {msg && <div className={`alert ${msg.type}`}>{msg.text}</div>}
      {!liste ? <p>Chargement…</p> : liste.length === 0 ? (
        <p className="muted">Aucune manœuvre {periode === 'avenir' ? 'prévue' : 'passée'}.</p>
      ) : (
        <div className="man-list">
          {liste.map((s) => {
            const actifs = s.participations.filter((p) => p.statut !== 'EXCUSE')
            const moi = s.participations.find((p) => p.personnel_id === personnelId)
            const complet = s.places_max && actifs.length >= s.places_max
            const avenir = new Date(s.date_debut) > new Date()
            return (
              <div className="man" key={s.id}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="date">{fmtDateTime(s.date_debut)} · {s.duree_heures} h{s.lieu ? ` · ${s.lieu}` : ''}
                    {(s.modules_fmpa || []).filter((x) => codes[x]).map((x) => <span key={x} className="badge ok" style={{ marginLeft: 6 }}>FMPA {codes[x]}</span>)}
                  </div>
                  <h3>{categorie === 'mensuelle' ? titreManoeuvre(s) : s.theme || s.titre}</h3>
                  {categorie === 'mensuelle' && <Ateliers s={s} />}
                  {s.description && <p style={{ margin: '4px 0', whiteSpace: 'pre-line' }}>{s.description}</p>}
                  {(s.documents || []).filter((id) => docs[id]).length > 0 && (
                    <div className="small-print">À consulter : {(s.documents || []).filter((id) => docs[id]).map((id) => (
                      <button key={id} className="link" onClick={() => ouvrirDocument(docs[id], setMsg)}>📄 {docs[id].titre}</button>
                    ))}</div>
                  )}
                  {(() => {
                    const ids = s.formateurs?.length ? s.formateurs : s.formateur_id ? [s.formateur_id] : []
                    const l = ids.map((id) => noms[id]).filter(Boolean)
                    return l.length > 0 && <div className="formateurs-liste"><Icon name="personnel" size={16} /> <span>Formateur{l.length > 1 ? 's' : ''} : {l.map((x) => `${x.prenom} ${x.nom.toUpperCase()}`).join(', ')}</span></div>
                  })()}
                  {voirInscrits && actifs.length > 0 && (
                    <details className="inscrits">
                      <summary>Voir les {actifs.length} inscrit{actifs.length > 1 ? 's' : ''}</summary>
                      <div className="chips">{actifs.map((p) => <span key={p.personnel_id} className="chip">{p.personnel ? `${p.personnel.nom.toUpperCase()} ${p.personnel.prenom}` : '—'}{p.personnel?.statut ? <small> {p.personnel.statut}</small> : null}</span>)}</div>
                    </details>
                  )}
                </div>
                <div className="actions" style={{ flexDirection: 'column', alignItems: 'flex-end' }}>
                  <span className={`places ${complet ? 'complet' : ''}`}>
                    {actifs.length} inscrit{actifs.length > 1 ? 's' : ''}{s.places_max ? ` / ${s.places_max} places` : ''}{complet ? ' — complet' : ''}
                  </span>
                  {categorie === 'mensuelle' && d.spv && avenir && (
                    moi ? (moi.statut === 'INSCRIT'
                      ? <><span className="badge ok">Vous êtes inscrit</span><button className="link danger" onClick={() => inscription(s, false)}>Se désinscrire</button></>
                      : <span className="badge">{moi.statut === 'EXCUSE' ? 'Excusé' : moi.statut}</span>)
                      : <button disabled={!!complet} onClick={() => inscription(s, true)}>S'inscrire</button>
                  )}
                  {(d.manoeuvres || d.lireTout) && <Link to={`/planning/${s.id}`}>{d.manoeuvres ? 'Participants & appel →' : 'Détail →'}</Link>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

// ---------------------------------------------------------------------
// Page « Manœuvre mensuelle »
// ---------------------------------------------------------------------
export function Mensuelles() {
  const { d } = useAuth()
  return (
    <>
      <div className="page-head"><h1>Manœuvre mensuelle</h1></div>
      <p className="muted">
        {d.spv ? 'Inscrivez-vous directement aux manœuvres mensuelles (dans la limite des places). Le thème, les formateurs présents et les documents à consulter sont indiqués pour chaque manœuvre.'
          : d.manoeuvres ? 'Les manœuvres mensuelles se programment dans le Drive (onglet « Manœuvres mensuelles ») ou ici. Les SPV s\'inscrivent eux-mêmes ; vous voyez la liste des inscrits et faites l\'appel depuis « Participants & appel ».'
            : 'Programme des manœuvres mensuelles. L\'inscription en ligne est réservée aux SPV.'}
      </p>
      <ListeManoeuvres categorie="mensuelle" />
    </>
  )
}
