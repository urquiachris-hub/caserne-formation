export const DOMAINES = { SAP: 'Secours à personne', INC: 'Incendie', SPE: 'Spécialités', AUTRE: 'Autre' }
export const TYPES_SESSION = { FMPA: 'FMPA', FI: 'Formation initiale', RECYCLAGE: 'Recyclage', MANOEUVRE: 'Manœuvre', AUTRE: 'Autre' }
export const STATUTS_PART = { INSCRIT: 'Inscrit', PRESENT: 'Présent', ABSENT: 'Absent', EXCUSE: 'Excusé' }
export const ETATS = {
  VALIDE: { label: 'À jour', cls: 'ok' },
  A_RECYCLER: { label: 'À recycler (< 60 j)', cls: 'warn' },
  EXPIRE: { label: 'Expiré', cls: 'ko' },
  SUSPENDU: { label: 'Suspendu', cls: 'muted' },
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '—')
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'
export const nomComplet = (p) => (p ? `${p.grade ? p.grade + ' ' : ''}${p.nom?.toUpperCase()} ${p.prenom}` : '')

// Convertit une date ISO en valeur pour <input type="datetime-local">
export const toLocalInput = (d) => {
  if (!d) return ''
  const x = new Date(d)
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset())
  return x.toISOString().slice(0, 16)
}

export function exportCSV(filename, rows) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
}

// Onglets de l'appli : SAP et DTO (DTO regroupe l'incendie et les techniques opérationnelles)
export const CATEGORIES_DOC = { SUAP: 'SAP', TOP: 'DTO' }
export const LIB_CATEGORIE = { SUAP: 'SAP', INC: 'Incendie', TOP: 'DTO' }
export const groupeDomaine = (dom) => (dom === 'INC' || dom === 'TOP' ? ['TOP', 'INC'] : [dom])
export const ongletDomaine = (dom) => (dom === 'INC' ? 'TOP' : dom)
export const DOMAINES_FMPA = { SUAP: 'SAP', TOP: 'DTO', INC: 'Incendie', AUTRE: 'Autre' }
export const CATEGORIES_SESSION = { session: 'Session', garde: 'Manœuvre de la garde', mensuelle: 'Manœuvre mensuelle' }
export const fmtDuree = (min) => (min == null ? '' : `${Math.floor(min / 60) ? Math.floor(min / 60) + ' h ' : ''}${String(min % 60).padStart(2, '0')} min`)
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
