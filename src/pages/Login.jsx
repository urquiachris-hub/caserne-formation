import { useState } from 'react'
import { supabase } from '../supabase'
import { LOGO } from '../logo'

// Connexion sans mot de passe : le mail ne contient qu'un code à 6 chiffres.
// (Un lien ne marchait que dans le navigateur qui l'avait demandé, et cliquer dessus ailleurs
// grillait aussi le code. Le code, lui, se tape dans n'importe quel navigateur.)
export default function Login() {
  const lienEchoue = /[?&]code=/.test(window.location.search) || /error_description=/.test(window.location.hash + window.location.search)
  const [email, setEmail] = useState(() => { try { return localStorage.getItem('dernier_email') || '' } catch { return '' } })
  const [etape, setEtape] = useState('email') // 'email' | 'code'
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState(lienEchoue
    ? { type: 'ko', text: "Le lien s'est ouvert dans un autre navigateur que celui de la demande. Redemandez un mail et tapez le code qu'il contient : ça marche partout." }
    : null)
  const [busy, setBusy] = useState(false)

  async function envoyer(e) {
    e?.preventDefault()
    setBusy(true); setMsg(null)
    const adresse = email.trim().toLowerCase()
    const { error } = await supabase.auth.signInWithOtp({
      email: adresse,
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    })
    if (error) {
      // L'adresse hors liste blanche est refusée par la base (erreur 500 / P0001)
      const refus = error.status >= 500 || /non autoris|database error|not allowed|signups not allowed|^\{\}$/i.test(error.message || '')
      const tropDeDemandes = error.status === 429
      setMsg({
        type: 'ko',
        text: refus ? "Cette adresse n'est pas autorisée. Contactez l'administrateur."
          : tropDeDemandes ? 'Trop de demandes. Patientez une minute avant de redemander un mail.'
          : error.message,
      })
    } else {
      try { localStorage.setItem('dernier_email', adresse) } catch { /* rien */ }
      setEtape('code'); setCode('')
      setMsg({ type: 'ok', text: `Mail envoyé à ${adresse}. Tapez ici le code à 6 chiffres qu'il contient. Gardez cette page ouverte.` })
    }
    setBusy(false)
  }

  async function verifier(e) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.replace(/\s/g, ''), type: 'email' })
    if (error) setMsg({ type: 'ko', text: /expired|invalid/i.test(error.message) ? 'Code incorrect ou expiré. Vérifiez le dernier mail reçu ou redemandez un code.' : error.message })
    // en cas de succès, l'application s'ouvre d'elle-même (changement de session)
    setBusy(false)
  }

  return (
    <div className="center login-page">
      <img src={LOGO} alt="Écusson Ornano" className="login-logo" />
      {etape === 'email' ? (
        <form className="card login" onSubmit={envoyer}>
          <h1>Suivi formation</h1>
          <p className="muted">Saisissez votre adresse email : vous recevrez un code de connexion (pas de mot de passe).</p>
          <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" /></label>
          {msg && <div className={`alert ${msg.type}`}>{msg.text}</div>}
          <button disabled={busy}>{busy ? 'Envoi…' : 'Recevoir mon code'}</button>
          <button type="button" className="link" onClick={() => { setEtape('code'); setMsg(null) }} disabled={!email}>J'ai déjà un code</button>
        </form>
      ) : (
        <form className="card login" onSubmit={verifier}>
          <h1>Code de connexion</h1>
          {msg && <div className={`alert ${msg.type}`}>{msg.text}</div>}
          <label>Code reçu par mail
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6,10}" maxLength={10} placeholder="123456" required autoFocus style={{ fontSize: '1.4rem', letterSpacing: '.3em', textAlign: 'center' }} />
          </label>
          <button disabled={busy || code.length < 6}>{busy ? 'Vérification…' : 'Se connecter'}</button>
          <small className="muted">Adresse : {email} · <button type="button" className="link" onClick={() => { setEtape('email'); setMsg(null) }}>changer</button> · <button type="button" className="link" onClick={envoyer} disabled={busy}>renvoyer un code</button></small>
        </form>
      )}
    </div>
  )
}
