import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { DOMAINES_FMPA, groupeDomaine, pct, exportCSV } from '../lib'
import { Progression, useAnnees } from './MesFMPA'

export default function SuiviFMPA() {
  const annees = useAnnees()
  const [annee, setAnnee] = useState(new Date().getFullYear())
  const [domaine, setDomaine] = useState('')
  const [q, setQ] = useState('')
  const [lignes, setLignes] = useState(null)

  useEffect(() => {
    setLignes(null)
    supabase.from('v_fmpa_suivi').select('*').eq('annee', annee).then(({ data }) => setLignes(data || []))
  }, [annee])

  if (!lignes) return <p>Chargement…</p>
  const l = lignes.filter((x) => !domaine || groupeDomaine(domaine).includes(x.domaine))
  const agents = {}
  for (const x of l) {
    const a = (agents[x.personnel_id] ||= { id: x.personnel_id, nom: x.nom, prenom: x.prenom, grade: x.grade, total: 0, fait: 0, restants: [] })
    a.total++
    if (x.valide) a.fait++; else a.restants.push(x.code)
  }
  const liste = Object.values(agents)
    .filter((a) => `${a.nom} ${a.prenom} ${a.grade ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => pct(a.fait, a.total) - pct(b.fait, b.total) || a.nom.localeCompare(b.nom))
  const totalModules = l.length
  const totalFait = l.filter((x) => x.valide).length
  const aJour = Object.values(agents).filter((a) => a.fait === a.total).length

  return (
    <>
      <div className="page-head">
        <h1>Suivi des FMPA</h1>
        <div className="actions">
          <select value={annee} onChange={(e) => setAnnee(Number(e.target.value))} style={{ width: 'auto' }}>
            {annees.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={domaine} onChange={(e) => setDomaine(e.target.value)} style={{ width: 'auto' }}>
            <option value="">Tous domaines</option>
            {Object.entries(DOMAINES_FMPA).filter(([k]) => k !== 'INC').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="ghost" onClick={() => exportCSV(`suivi-fmpa-${annee}.csv`, liste.map((a) => ({
            Nom: a.nom, Prénom: a.prenom, Grade: a.grade ?? '', Validés: a.fait, Attendus: a.total, '%': pct(a.fait, a.total), 'Restant à valider': a.restants.join(', '),
          })))}>Exporter</button>
        </div>
      </div>

      <div className="kpis">
        <div className="card kpi"><div className="kpi-value">{pct(totalFait, totalModules)} %</div><div className="kpi-label">avancement global ({totalFait} / {totalModules})</div><Progression fait={totalFait} total={totalModules} /></div>
        <div className="card kpi ok"><div className="kpi-value">{aJour}</div><div className="kpi-label">agent(s) à jour</div></div>
        <div className={`card kpi ${Object.keys(agents).length - aJour ? 'warn' : 'ok'}`}><div className="kpi-value">{Object.keys(agents).length - aJour}</div><div className="kpi-label">agent(s) avec des modules restants</div></div>
      </div>

      <div className="filters"><input placeholder="Rechercher un agent…" value={q} onChange={(e) => setQ(e.target.value)} /></div>

      <div className="card">
        {liste.length === 0 ? <p className="muted">Aucun module FMPA attendu pour {annee}. Créez le catalogue dans « Modules FMPA ».</p> : (
          <table>
            <thead><tr><th>Agent</th><th>Validés</th><th style={{ width: '25%' }}>Avancement</th><th>Restant à valider</th></tr></thead>
            <tbody>
              {liste.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/suivi/${a.id}`}>{a.grade} {a.nom.toUpperCase()} {a.prenom}</Link></td>
                  <td className="nowrap">{a.fait} / {a.total}</td>
                  <td><Progression fait={a.fait} total={a.total} /></td>
                  <td>{a.restants.length ? a.restants.map((c) => <span key={c} className="badge warn" style={{ marginRight: 4 }}>{c}</span>) : <span className="badge ok">À jour</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}

// Tableau agents × modules d'un domaine (formateurs, encadrement, responsable formation)
export function MatriceFmpa({ domaine }) {
  const annees = useAnnees()
  const [annee, setAnnee] = useState(new Date().getFullYear())
  const [q, setQ] = useState('')
  const [lignes, setLignes] = useState(null)

  useEffect(() => {
    setLignes(null)
    supabase.from('v_fmpa_suivi').select('personnel_id, nom, prenom, grade, module_id, code, libelle, valide, date_validation, source_validation')
      .eq('annee', annee).in('domaine', groupeDomaine(domaine)).then(({ data }) => setLignes(data || []))
  }, [annee, domaine])

  if (!lignes) return <p>Chargement…</p>
  const modules = [...new Map(lignes.map((x) => [x.module_id, { id: x.module_id, code: x.code, libelle: x.libelle }])).values()]
    .sort((a, b) => a.code.localeCompare(b.code, 'fr', { numeric: true }))
  // regroupement des colonnes par famille (« DTO CA », « SSUAP EQ_CA »…)
  const famille = (code) => code.replace(/\s+S\d+$/, '')
  const familles = []
  for (const m of modules) {
    const f = famille(m.code)
    if (familles.at(-1)?.nom === f) familles.at(-1).n++
    else familles.push({ nom: f, n: 1 })
  }
  const agents = {}
  for (const x of lignes) {
    const a = (agents[x.personnel_id] ||= { id: x.personnel_id, nom: x.nom, prenom: x.prenom, grade: x.grade, cases: {}, fait: 0, total: 0 })
    a.cases[x.module_id] = x
    a.total++
    if (x.valide) a.fait++
  }
  const liste = Object.values(agents)
    .filter((a) => `${a.nom} ${a.prenom}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.nom.localeCompare(b.nom))
  const tFait = lignes.filter((x) => x.valide).length

  return (
    <>
      <div className="page-head">
        <h2>Suivi des FMPA {DOMAINES_FMPA[domaine]} — tous les agents</h2>
        <div className="actions">
          <select value={annee} onChange={(e) => setAnnee(Number(e.target.value))} style={{ width: 'auto' }}>
            {annees.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="ghost" onClick={() => exportCSV(`fmpa-${DOMAINES_FMPA[domaine]}-${annee}.csv`, liste.map((a) => ({
            Nom: a.nom, Prénom: a.prenom, Grade: a.grade ?? '',
            ...Object.fromEntries(modules.map((m) => [m.code, a.cases[m.id] ? (a.cases[m.id].valide ? 'Validé' : 'À faire') : ''])),
            Validés: a.fait, Attendus: a.total,
          })))}>Exporter</button>
        </div>
      </div>
      {modules.length === 0 ? <p className="muted">Aucun module FMPA {DOMAINES_FMPA[domaine]} pour {annee}.</p> : (
        <>
          <div className="kpis">
            <div className="card kpi"><div className="kpi-value">{pct(tFait, lignes.length)} %</div><div className="kpi-label">réalisé ({tFait} / {lignes.length})</div><Progression fait={tFait} total={lignes.length} /></div>
            <div className="card kpi ok"><div className="kpi-value">{Object.values(agents).filter((a) => a.fait === a.total).length}</div><div className="kpi-label">agent(s) à jour</div></div>
          </div>
          <div className="filters"><input placeholder="Rechercher un agent…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <p className="muted small-print"><span className="cell ok">✓</span> validé · <span className="cell ko">✗</span> à faire · case vide : non concerné</p>
          <div className="card scroll-x">
            <table className="matrice">
              <thead>
                <tr><th rowSpan="2">Agent</th>{familles.map((f) => <th key={f.nom} colSpan={f.n} className="center">{f.nom}</th>)}<th rowSpan="2">Total</th></tr>
                <tr>{modules.map((m) => <th key={m.id} title={m.libelle} className="center">{m.code.match(/S\d+$/)?.[0] ?? m.code}</th>)}</tr>
              </thead>
              <tbody>
                {liste.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap"><Link to={`/suivi/${a.id}`}>{a.nom.toUpperCase()} {a.prenom}</Link></td>
                    {modules.map((m) => {
                      const c = a.cases[m.id]
                      return <td key={m.id} className="center">{c ? <span className={`cell ${c.valide ? 'ok' : 'ko'}`} title={`${m.libelle} — ${c.valide ? 'validé' : 'à faire'}`}>{c.valide ? '✓' : '✗'}</span> : ''}</td>
                    })}
                    <td className="nowrap">{a.fait} / {a.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
