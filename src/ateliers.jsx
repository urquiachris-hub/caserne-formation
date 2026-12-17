// Ateliers d'une manœuvre mensuelle : un thème par domaine (INC / TOP / SAP)
export const ORDRE_ATELIERS = ['INC', 'TOP', 'SUAP']
export const LIB_ATELIER = { INC: 'Incendie', TOP: 'TOP', SUAP: 'SAP' }

export function ateliersDe(s) {
  const t = s?.themes && typeof s.themes === 'object' ? s.themes : null
  if (t) return ORDRE_ATELIERS.filter((k) => t[k]).map((k) => [k, t[k]])
  return s?.theme && s?.domaine ? [[s.domaine, s.theme]] : []
}

// Titre court : le thème s'il n'y en a qu'un, sinon « Manœuvre mensuelle · n ateliers »
export function titreManoeuvre(s) {
  const a = ateliersDe(s)
  if (a.length > 1) return `Manœuvre mensuelle · ${a.length} ateliers`
  return a.length === 1 ? a[0][1] : s?.theme || s?.titre
}

export default function Ateliers({ s, compact = false }) {
  const a = ateliersDe(s)
  if (!a.length) return null
  return (
    <ul className={`ateliers${compact ? ' compact' : ''}`}>
      {a.map(([k, v]) => (
        <li key={k} className={`atelier at-${k.toLowerCase()}`}>
          <span className="at-pastille">{LIB_ATELIER[k] ?? k}</span>
          <span className="at-theme">{v}</span>
        </li>
      ))}
    </ul>
  )
}
