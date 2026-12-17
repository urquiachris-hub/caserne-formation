import { useEffect, useState } from 'react'
import { Link, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { supabase, isConfigured } from './supabase'
import { AuthCtx, droits, ROLES } from './auth'
import { LOGO } from './logo'
import Icon from './icons'
import Accueil from './pages/Accueil'
import Login from './pages/Login'
import MesFMPA, { FmpaAgentRoute } from './pages/MesFMPA'
import SuiviFMPA from './pages/SuiviFMPA'
import ModulesFMPA from './pages/ModulesFMPA'
import Personnel from './pages/Personnel'
import AgentFiche from './pages/AgentFiche'
import Emplois from './pages/Emplois'
import Matrice from './pages/Matrice'
import Planning from './pages/Planning'
import SessionDetail from './pages/SessionDetail'
import Synchro from './pages/Synchro'
import Domaine from './pages/Domaine'
import { Mensuelles } from './pages/Manoeuvres'

export default function App() {
  const [session, setSession] = useState(undefined)
  const [acces, setAcces] = useState(null) // { role, personnelId }
  const loc = useLocation()
  // Aperçu « comme un SPV » (administrateur, responsable formation et encadrement, pour tester l'appli)
  const [apercu, setApercu] = useState(() => { try { return localStorage.getItem('apercu') === 'spv' } catch { return false } })
  const basculerApercu = (v) => { setApercu(v); try { v ? localStorage.setItem('apercu', 'spv') : localStorage.removeItem('apercu') } catch { /* rien */ } }

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Nettoie l'URL après retour du lien de connexion (?code=…)
  useEffect(() => {
    if (session && window.location.search.includes('code=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash)
    }
  }, [session])

  useEffect(() => {
    if (!session) { setAcces(null); return }
    const email = session.user.email.toLowerCase()
    Promise.all([
      supabase.from('acces_autorises').select('role').eq('email', email).maybeSingle(),
      supabase.from('personnel').select('id, nom, prenom, grade, formateur, chef_agres, statut').ilike('email', email).maybeSingle(),
    ]).then(([a, p]) => setAcces({ role: a.data?.role ?? null, personnelId: p.data?.id ?? null, fiche: p.data ?? null }))
  }, [session])

  if (!isConfigured) return <ConfigManquante />
  if (session === undefined) return <div className="center">Chargement…</div>
  if (!session) return <Login />
  if (acces === null) return <div className="center">Chargement…</div>
  if (!acces.role)
    return (
      <div className="center card" style={{ maxWidth: 480 }}>
        <h2>Accès non autorisé</h2>
        <p>L'adresse {session.user.email} n'a pas (ou plus) d'accès à l'application. Contactez l'administrateur.</p>
        <button onClick={() => supabase.auth.signOut()}>Se déconnecter</button>
      </div>
    )

  const peutApercu = ['admin', 'resp_formation', 'encadrement'].includes(acces.role) && !!acces.fiche
  const enApercu = apercu && peutApercu
  const vue = enApercu ? { ...acces, role: 'agent', fiche: { ...acces.fiche, statut: 'SPV', formateur: false, chef_agres: false } } : acces
  const d = droits(vue.role, vue.fiche)
  const ctx = { ...vue, d, apercu: enApercu }
  const accueil = loc.pathname === '/'
  const nomAffiche = acces.fiche ? `${acces.fiche.prenom} ${acces.fiche.nom?.toUpperCase()}` : session.user.email
  const initiales = acces.fiche ? `${acces.fiche.prenom?.[0] ?? ''}${acces.fiche.nom?.[0] ?? ''}`.toUpperCase() : session.user.email[0].toUpperCase()

  return (
    <AuthCtx.Provider value={ctx}>
      <div className="app">
        <header className="topbar">
          <Link to="/" className="topbar-marque" title="Accueil">
            <img src={LOGO} alt="Ornano" />
            <span><b>ORNANO</b><small>Formation</small></span>
          </Link>
          {!accueil && <Link to="/" className="topbar-retour"><Icon name="accueil" size={18} /> <span>Accueil</span></Link>}
          <div className="topbar-user">
            {peutApercu && !enApercu && <button className="topbar-apercu" onClick={() => basculerApercu(true)} title="Voir l'application comme un sapeur-pompier volontaire">Voir comme SPV</button>}
            <span className="avatar">{initiales}</span>
            <span className="topbar-nom"><b>{nomAffiche}</b><small>{enApercu ? 'Aperçu SPV' : ROLES[acces.role]}</small></span>
            <button className="topbar-sortie" onClick={() => supabase.auth.signOut()} title="Déconnexion" aria-label="Déconnexion"><Icon name="sortie" size={18} /></button>
          </div>
        </header>
        {enApercu && (
          <div className="bandeau-apercu">
            Aperçu : vous voyez l'application comme un <b>SPV</b> (agent). Les inscriptions faites ici sont réelles.
            <button onClick={() => basculerApercu(false)}>Revenir à mon profil</button>
          </div>
        )}
        <main className="content">
          <Routes>
            <Route path="/" element={<Accueil />} />
            <Route path="/d/:dom" element={<Domaine />} />
            <Route path="/d/:dom/:onglet" element={<Domaine />} />
            {d.mensuelle && <Route path="/mensuelle" element={<Mensuelles />} />}
            {acces.personnelId && <Route path="/mes-fmpa" element={<MesFMPA />} />}
            {acces.personnelId && <Route path="/mon-dossier" element={<AgentFiche id={acces.personnelId} monSuivi />} />}
            <Route path="/planning" element={<Planning />} />
            <Route path="/planning/:id" element={<SessionDetail />} />
            <Route path="/personnel/:id" element={<AgentFiche />} />
            {d.suivre && <Route path="/suivi" element={<SuiviFMPA />} />}
            {d.suivre && <Route path="/suivi/:id" element={<FmpaAgentRoute />} />}
            {d.lireTout && <Route path="/matrice" element={<Matrice />} />}
            {d.lireTout && <Route path="/personnel" element={<Personnel />} />}
            {d.gererFormation && <Route path="/modules-fmpa" element={<ModulesFMPA />} />}
            {d.gererFormation && <Route path="/emplois" element={<Emplois />} />}
            {d.gererFormation && <Route path="/synchro" element={<Synchro />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </AuthCtx.Provider>
  )
}

function ConfigManquante() {
  return (
    <div className="center card" style={{ maxWidth: 560 }}>
      <h2>Configuration Supabase manquante</h2>
      <p>Renseignez <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_ANON_KEY</code> :</p>
      <ul>
        <li>en local : dans un fichier <code>.env</code> (voir <code>.env.example</code>)</li>
        <li>en ligne : dans GitHub &gt; Settings &gt; Secrets and variables &gt; Actions</li>
      </ul>
    </div>
  )
}
