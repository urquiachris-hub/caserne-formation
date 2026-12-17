import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'
import * as XLSX from 'npm:xlsx@0.18.5'
const SHEET_ID = Deno.env.get('GOOGLE_SHEET_ID') ?? '1RIbzQUzgtz4LlM9XlBKml7fpR2FB2xWCeBntRZ3tfHQ'
const FOLDER_ID = Deno.env.get('GOOGLE_FOLDER_ID') ?? '1F9kO4nrQLRfaaif0_5THPoVpEPf_aGKX'
const MAX_PDF_PAR_PASSAGE = 25
const BUDGET_MS = 110_000
const CORS = {
'Access-Control-Allow-Origin': '*',
'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret',
}
const json = (body: unknown, status = 200) =>
new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
export const RE_EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/
export const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
export const oui = (v: unknown) => /^(oui|o|yes|true|vrai|x)$/i.test(txt(v))
export const estExemple = (email: string) => email.endsWith('@exemple.fr')
export function dateIso(v: unknown): string | null {
const s = txt(v)
if (!s) return null
let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
if (m) return `${m[1]}-${m[2]}-${m[3]}`
if (/^\d+(\.\d+)?$/.test(s)) {
const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000)
return d.toISOString().slice(0, 10)
}
return null
}
export function heureTxt(v: unknown): string | null {
if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 24) return `${String(v).padStart(2, '0')}:00`
if (typeof v === 'string' && /^\d{1,2}$/.test(v.trim()) && Number(v) < 24) return `${v.trim().padStart(2, '0')}:00`
if (typeof v === 'number') { const m = Math.round((v % 1) * 1440); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const x = txt(v).match(/^(\d{1,2})[:hH](\d{2})?/)
return x ? `${x[1].padStart(2, '0')}:${x[2] ?? '00'}` : null
}
export function parisIso(date: string, heure: string): string {
const base = new Date(`${date}T${heure}:00Z`)
const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).formatToParts(base)
const o = (f.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+1').match(/GMT([+-]\d+)?/)
const h = o && o[1] ? Number(o[1]) : 0
return new Date(base.getTime() - h * 3600000).toISOString()
}
export const norm = (s: string) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const mots = (s: string) => norm(s).split(/[^a-z0-9]+/).filter(Boolean)
export function categorieDossier(nom: string): string | null {
const n = norm(nom), m = mots(nom)
if (n.includes('archive')) return null
if (n.includes('secour') || m.includes('suap') || m.includes('sap') || m.includes('ssuap')) return 'SUAP'
if (n.includes('incendie') || m.includes('inc')) return 'INC'
if (m.includes('top') || n.includes('technique') || n.includes('formation')) return 'TOP'
return null
}
export const estDossierManoeuvre = (nom: string) => norm(nom).includes('manoeuvre')
export function visibiliteDossier(nom: string): string | null {
const n = norm(nom)
if (n.includes('formateur')) return 'formateurs'
if (n.includes('chef')) return 'chefs'
if (n.includes('tous')) return 'tous'
return null
}
export function analyserNom(nomFichier: string) {
const base = nomFichier.replace(/\.pdf$/i, '').trim()
const parts = base.split(/\s+[-–]\s+/).map((p) => p.trim()).filter(Boolean)
let version: string | null = null
if (parts.length >= 2 && /^\d{4}$/.test(parts[parts.length - 1])) version = parts.pop()!
if (parts.length >= 2) return { theme: parts[0], titre: parts.slice(1).join(' - '), version }
return { theme: null, titre: parts[0] ?? base, version }
}
export function analyserColonneFmpa(entete: string) {
const e = txt(entete).replace(/\s+/g, ' ')
const m = e.match(/^FMPA\s+(.+?)\s*[-–]\s*(\d{2,4})\s*[_ ]?\s*S\s*(\d+)\s*$/i)
if (!m) return null
const famille = m[1].trim().toUpperCase()
const annee = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2])
const num = Number(m[3])
const f = mots(famille)
const domaine = f[0] === 'ssuap' || f[0] === 'suap' || f[0] === 'sap' ? 'SUAP'
: f[0] === 'dto' || f[0] === 'top' ? 'TOP'
: f[0] === 'inc' || f[0] === 'incendie' ? 'INC' : 'AUTRE'
return { annee, code: `${famille} S${String(num).padStart(2, '0')}`, libelle: e, domaine, ordre: num }
}
export function minutesCellule(v: unknown): number | null {
if (v === null || v === undefined) return null
if (typeof v === 'number') return Math.round(v * 1440)
if (v instanceof Date) return v.getUTCHours() * 60 + v.getUTCMinutes()
const s = txt(v)
if (!s) return null
const m = s.match(/^(\d{1,3}):(\d{2})(?::\d{2})?$/)
if (m) return Number(m[1]) * 60 + Number(m[2])
if (/^\d+([.,]\d+)?$/.test(s)) return Math.round(Number(s.replace(',', '.')) * 1440)
return null
}
export function lireExtraction(lignes: unknown[][]) {
const iEntete = lignes.findIndex((r) => r.some((c) => norm(txt(c)) === 'matricule'))
if (iEntete < 0) return null
const entete = lignes[iEntete].map((c) => txt(c))
const iMat = entete.findIndex((c) => norm(c) === 'matricule')
const colonnes = entete.map((c, i) => ({ i, mod: analyserColonneFmpa(c) })).filter((c) => c.mod)
if (!colonnes.length) return null
const agents = lignes.slice(iEntete + 1)
.map((r) => ({
matricule: txt(r[iMat]).toUpperCase(),
cases: colonnes.map((c) => ({ cle: `${c.mod!.annee}|${c.mod!.code}`, minutes: minutesCellule(r[c.i]) })),
}))
.filter((a) => a.matricule)
return { modules: colonnes.map((c) => c.mod!), agents }
}
const b64url = (data: ArrayBuffer | string) => {
const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
let s = ''
for (const b of bytes) s += String.fromCharCode(b)
return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function jetonGoogle(): Promise<string> {
const brut = Deno.env.get('GOOGLE_SA_KEY')
if (!brut) throw new Error("Secret GOOGLE_SA_KEY absent : collez la clé JSON du compte de service dans Supabase > Edge Functions > Secrets.")
const cle = JSON.parse(brut)
const maintenant = Math.floor(Date.now() / 1000)
const entete = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
const contenu = b64url(JSON.stringify({
iss: cle.client_email,
scope: 'https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/spreadsheets',
aud: 'https://oauth2.googleapis.com/token',
iat: maintenant,
exp: maintenant + 3600,
}))
const pem = cle.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0))
const k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, new TextEncoder().encode(`${entete}.${contenu}`))
const r = await fetch('https://oauth2.googleapis.com/token', {
method: 'POST',
headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
body: new URLSearchParams({
grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
assertion: `${entete}.${contenu}.${b64url(signature)}`,
}),
})
const j = await r.json()
if (!r.ok) throw new Error(`Connexion Google refusée : ${j.error_description ?? j.error ?? r.status}`)
return j.access_token
}
async function google(jeton: string, url: string) {
const r = await fetch(url, { headers: { Authorization: `Bearer ${jeton}` } })
if (!r.ok) throw new Error(`Google ${r.status} : ${(await r.text()).slice(0, 200)}`)
return r
}
async function lireMensuelles(jeton: string): Promise<unknown[][]> {
const r = await google(jeton, `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent("'Manœuvres mensuelles'!A2:K")}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`)
return (await r.json()).values ?? []
}
// Onglet « Manœuvres mensuelles » : A Date | B Heure | C Durée | D Thème INC | E Thème TOP | F Thème SAP | G Modules FMPA | H Places | I Formateurs | J Lieu | K Déroulé | L-M inscrits (auto)
export function themesMensuelle(r: unknown[]): Record<string, string> | null {
const t: Record<string, string> = {}
if (txt(r[3])) t.INC = txt(r[3])
if (txt(r[4])) t.TOP = txt(r[4])
if (txt(r[5])) t.SUAP = txt(r[5])
const v = Object.values(t)
if (!v.length || v.some((x) => x.toUpperCase().startsWith('EXEMPLE'))) return null
return t
}
export function cleMensuelle(r: unknown[]): string | null {
if (!themesMensuelle(r)) return null
const date = dateIso(r[0])
return date ? `mensuelle|${date}|${heureTxt(r[1]) ?? '19:00'}` : null
}
const LIB_DOM: Record<string, string> = { INC: 'INC', TOP: 'TOP', SUAP: 'SAP' }
// Recopie dans le Drive (colonnes L-M) le nombre et la liste des inscrits de chaque manœuvre
async function ecrireInscrits(db: SupabaseClient, jeton: string, lignes: unknown[][]): Promise<number> {
if (!lignes.length) return 0
const cles = lignes.map((r) => cleMensuelle(r))
const { data } = await db.from('sessions_formation').select('drive_cle, participations(statut, personnel(nom, prenom))').in('drive_cle', cles.filter((c): c is string => !!c))
const parCle = new Map((data ?? []).map((x) => [x.drive_cle, x]))
const valeurs = cles.map((c) => {
const s = c ? parCle.get(c) : null
if (!s) return ['', '']
const l = ((s.participations ?? []) as unknown as { statut: string; personnel: { nom: string; prenom: string } | null }[]).filter((p) => p.statut !== 'EXCUSE')
return [l.length, l.map((p) => (p.personnel ? `${p.personnel.nom} ${p.personnel.prenom}` : '?')).sort().join(', ')]
})
const nb = valeurs.filter((v) => v[0] !== '').length
while (valeurs.length < 199) valeurs.push(['', ''])
const plage = encodeURIComponent("'Manœuvres mensuelles'!L2:M200")
const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${plage}?valueInputOption=RAW`, {
method: 'PUT', headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: valeurs }),
})
if (!r.ok) throw new Error(`Écriture des inscrits dans le Drive refusée (${r.status}) : ${(await r.text()).slice(0, 150)}`)
return nb
}
// Onglet « Liste modules FMPA » : référence des codes à saisir dans la colonne G des manœuvres mensuelles
const LIB_DOMAINE: Record<string, string> = { SUAP: 'SAP', INC: 'Incendie', TOP: 'TOP', AUTRE: 'Autre' }
async function ecrireListeModules(jeton: string, modules: { annee: number; code: string; libelle: string; domaine: string }[]): Promise<number> {
const an = new Date().getFullYear()
const l = modules.filter((m) => m.annee >= an - 1).sort((a, b) => b.annee - a.annee || a.domaine.localeCompare(b.domaine) || a.code.localeCompare(b.code))
const valeurs: (string | number)[][] = l.map((m) => [m.code, LIB_DOMAINE[m.domaine] ?? m.domaine, m.annee, m.libelle])
while (valeurs.length < 499) valeurs.push(['', '', '', ''])
const plage = encodeURIComponent("'Liste modules FMPA'!A2:D500")
const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${plage}?valueInputOption=RAW`, {
method: 'PUT', headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values: valeurs.slice(0, 499) }),
})
if (!r.ok) throw new Error(`Écriture de la liste des modules FMPA refusée (${r.status}) : ${(await r.text()).slice(0, 150)}`)
return l.length
}
async function lireTableau(jeton: string) {
const onglets = ['Agents!A2:J', 'Emplois!A2:E', "'Compétences'!A2:D", 'FMPA!A2:G', "'Manœuvres mensuelles'!A2:K"]
const q = onglets.map((o) => `ranges=${encodeURIComponent(o)}`).join('&')
const r = await google(jeton,
`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`)
const j = await r.json()
const [agents, emplois, competences, fmpa, mensuelles]: unknown[][][] = j.valueRanges.map((v: { values?: unknown[][] }) => v.values ?? [])
return { agents, emplois, competences, fmpa, mensuelles }
}
type FichierDrive = { id: string; name: string; mimeType: string; modifiedTime: string }
async function listerDossier(jeton: string, parent: string): Promise<FichierDrive[]> {
const out: FichierDrive[] = []
let page = ''
do {
const q = encodeURIComponent(`'${parent}' in parents and trashed = false`)
const r = await google(jeton,
`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,mimeType,modifiedTime)&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? `&pageToken=${page}` : ''}`)
const j = await r.json()
out.push(...j.files)
page = j.nextPageToken ?? ''
} while (page)
return out
}
const DOSSIER = 'application/vnd.google-apps.folder'
const TABLEURS = [
'application/vnd.oasis.opendocument.spreadsheet',
'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
'application/vnd.ms-excel',
'application/vnd.google-apps.spreadsheet',
]
type Pdf = FichierDrive & { categorie: string; visibilite: string; rubrique: string; themeDossier: string | null }
export function classerChemin(chemin: string[]) {
const categorie = chemin.length ? categorieDossier(chemin[0]) : null
if (!categorie) return null
if (chemin.some((c) => norm(c).includes('archive'))) return null
let visibilite: string | null = null, rubrique = 'referentiel', theme: string | null = null
for (const c of chemin.slice(1)) {
const v = visibiliteDossier(c)
if (v && !visibilite) { visibilite = v; continue }
if (estDossierManoeuvre(c)) { rubrique = 'manoeuvre'; continue }
if (!theme) theme = c
}
return { categorie, visibilite: visibilite ?? 'tous', rubrique, themeDossier: theme }
}
async function inventaireDrive(jeton: string) {
const pdfs: Pdf[] = []
const tableurs: FichierDrive[] = []
const pile: { id: string; chemin: string[] }[] = [{ id: FOLDER_ID, chemin: [] }]
while (pile.length) {
const { id, chemin } = pile.pop()!
for (const f of await listerDossier(jeton, id)) {
if (f.mimeType === DOSSIER) {
if (!norm(f.name).includes('archive')) pile.push({ id: f.id, chemin: [...chemin, f.name] })
} else if (f.mimeType === 'application/pdf') {
const c = classerChemin(chemin)
if (c) pdfs.push({ ...f, ...c })
} else if (TABLEURS.includes(f.mimeType) && f.id !== SHEET_ID) {
tableurs.push(f)
}
}
}
return { pdfs, tableurs }
}
async function lireTableur(jeton: string, f: FichierDrive): Promise<unknown[][][]> {
const url = f.mimeType === 'application/vnd.google-apps.spreadsheet'
? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`
: `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`
const contenu = new Uint8Array(await (await google(jeton, url)).arrayBuffer())
const wb = XLSX.read(contenu, { type: 'array' })
return wb.SheetNames.map((n: string) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }) as unknown[][])
}
async function importerExtractions(db: SupabaseClient, jeton: string, tableurs: FichierDrive[], erreurs: string[], resume: Record<string, number | string>) {
let nbFichiers = 0, nbModules = 0, nbAttendus = 0, nbValides = 0, nbAnnules = 0
const inconnus = new Set<string>()
const { data: pers } = await db.from('personnel').select('id, matricule')
const idMat = new Map((pers ?? []).filter((p) => p.matricule).map((p) => [p.matricule.toUpperCase(), p.id]))
for (const f of tableurs) {
let feuilles: unknown[][][]
try { feuilles = await lireTableur(jeton, f) } catch (e) { erreurs.push(`Extraction « ${f.name} » : ${(e as Error).message}`); continue }
for (const lignes of feuilles) {
const ex = lireExtraction(lignes)
if (!ex) continue
nbFichiers++
const dateFichier = f.modifiedTime.slice(0, 10)
const idMod = new Map<string, string>()
for (const m of ex.modules) {
const minutes = ex.agents.map((a) => a.cases.find((c) => c.cle === `${m.annee}|${m.code}`)?.minutes ?? 0)
const duree = Math.max(0, ...minutes.map((x) => x ?? 0))
const { data, error } = await db.from('fmpa_modules').upsert({
annee: m.annee, code: m.code, libelle: m.libelle, domaine: m.domaine, ordre: m.ordre,
duree_heures: duree ? Math.round((duree / 60) * 100) / 100 : null, source: 'extraction', actif: true,
}, { onConflict: 'annee,code' }).select('id').single()
if (error) { erreurs.push(`Extraction ${m.code} : ${error.message}`); continue }
idMod.set(`${m.annee}|${m.code}`, data.id); nbModules++
}
const mods = [...idMod.values()]
const attendus: { personnel_id: string; module_id: string; source: string }[] = []
const valides: Record<string, unknown>[] = []
const aFaire: { pid: string; mid: string }[] = []
const pids: string[] = []
for (const a of ex.agents) {
const pid = idMat.get(a.matricule)
if (!pid) { inconnus.add(a.matricule); continue }
pids.push(pid)
for (const c of a.cases) {
const mid = idMod.get(c.cle)
if (!mid || c.minutes === null) continue
attendus.push({ personnel_id: pid, module_id: mid, source: 'extraction' })
if (c.minutes > 0) valides.push({ personnel_id: pid, module_id: mid, date_validation: dateFichier, source: 'extraction', duree_minutes: c.minutes, commentaire: `Extraction « ${f.name} »` })
else aFaire.push({ pid, mid })
}
}
if (pids.length && mods.length) {
await db.from('fmpa_attendus').delete().eq('source', 'extraction').in('personnel_id', pids).in('module_id', mods)
for (let i = 0; i < attendus.length; i += 500) {
const { error } = await db.from('fmpa_attendus').insert(attendus.slice(i, i + 500))
if (error) erreurs.push(`Extraction « ${f.name} » (attendus) : ${error.message}`)
}
nbAttendus += attendus.length
for (let i = 0; i < valides.length; i += 500) {
const { error } = await db.from('fmpa_validations').upsert(valides.slice(i, i + 500), { onConflict: 'personnel_id,module_id', ignoreDuplicates: true })
if (error) erreurs.push(`Extraction « ${f.name} » (validations) : ${error.message}`)
}
nbValides += valides.length
const { data: anciennes } = await db.from('fmpa_validations').select('id, personnel_id, module_id').eq('source', 'extraction').in('personnel_id', pids).in('module_id', mods)
const cles = new Set(aFaire.map((x) => `${x.pid}|${x.mid}`))
const aRetirer = (anciennes ?? []).filter((v) => cles.has(`${v.personnel_id}|${v.module_id}`)).map((v) => v.id)
if (aRetirer.length) await db.from('fmpa_validations').delete().in('id', aRetirer)
nbAnnules += aRetirer.length
}
}
}
if (inconnus.size) erreurs.push(`Extraction FMPA : matricule(s) absent(s) de l'onglet Agents : ${[...inconnus].join(', ')}`)
resume.extractions = nbFichiers; resume.extraction_modules = nbModules; resume.extraction_attendus = nbAttendus
resume.extraction_valides = nbValides; resume.extraction_annules = nbAnnules
}
async function synchroniser(db: SupabaseClient, origine: string) {
const t0 = Date.now()
const erreurs: string[] = []
const resume: Record<string, number | string> = {}
const { data: journal } = await db.from('synchro_journal').insert({ origine }).select('id').single()
try {
const jeton = await jetonGoogle()
const t = await lireTableau(jeton)
const emplois = t.emplois
.map((r) => ({ code: txt(r[0]).toUpperCase(), libelle: txt(r[1]), domaine: txt(r[2]).toUpperCase(), periodicite_mois: txt(r[3]) ? Number(r[3]) : null, heures_fc_annuelles: txt(r[4]) ? Number(r[4]) : null }))
.filter((e) => e.code && e.libelle)
.map((e) => ({ ...e, domaine: ['SAP', 'INC', 'SPE', 'AUTRE'].includes(e.domaine) ? e.domaine : 'AUTRE', actif: true }))
if (emplois.length) {
const { error } = await db.from('referentiels').upsert(emplois, { onConflict: 'code' })
if (error) erreurs.push(`Emplois : ${error.message}`)
}
resume.emplois = emplois.length
const { data: existants } = await db.from('personnel').select('id, email, matricule, source')
const parEmail = new Map((existants ?? []).filter((p) => p.email).map((p) => [p.email.toLowerCase(), p]))
const parMatricule = new Map((existants ?? []).filter((p) => p.matricule).map((p) => [p.matricule.toUpperCase(), p]))
const vusEmail = new Set<string>(), vusMat = new Set<string>(), vusId = new Set<string>()
let crees = 0, maj = 0, sansEmail = 0
const actifsDrive: { email: string; profil: string }[] = []
for (const [i, r] of t.agents.entries()) {
const email = txt(r[5]).toLowerCase()
const matricule = txt(r[4]).toUpperCase() || null
if (!email && !txt(r[0])) continue
if (estExemple(email)) continue
if (email && !RE_EMAIL.test(email)) { erreurs.push(`Agents ligne ${i + 2} : email invalide « ${txt(r[5])} »`); continue }
if (!email && !matricule) { erreurs.push(`Agents ligne ${i + 2} : ni email ni matricule`); continue }
if ((email && vusEmail.has(email)) || (matricule && vusMat.has(matricule))) { erreurs.push(`Agents ligne ${i + 2} : doublon ${email || matricule}`); continue }
if (email) vusEmail.add(email)
if (matricule) vusMat.add(matricule)
const statut = txt(r[3]).toUpperCase()
const fiche: Record<string, unknown> = {
nom: txt(r[0]).toUpperCase(), prenom: txt(r[1]), grade: txt(r[2]) || null,
statut: ['SPV', 'SPP', 'PATS', 'JSP'].includes(statut) ? statut : 'SPV',
email: email || null, chef_agres: oui(r[7]), formateur: oui(r[8]), actif: txt(r[9]) === '' ? true : oui(r[9]), source: 'drive',
}
if (matricule) fiche.matricule = matricule
if (!fiche.nom || !fiche.prenom) { erreurs.push(`Agents ligne ${i + 2} : nom ou prénom manquant`); continue }
const ex = (email && parEmail.get(email)) || (matricule && parMatricule.get(matricule)) || null
const { data: ecrit, error } = ex
? await db.from('personnel').update(fiche).eq('id', ex.id).select('id').single()
: await db.from('personnel').insert(fiche).select('id').single()
if (error) { erreurs.push(`Agents ligne ${i + 2} : ${error.message}`); continue }
vusId.add(ecrit.id)
ex ? maj++ : crees++
if (!email) sansEmail++
else if (fiche.actif) actifsDrive.push({ email, profil: txt(r[6]).toLowerCase() || 'agent' })
}
const retires = (existants ?? []).filter((p) => p.source === 'drive' && !vusId.has(p.id))
if (retires.length && t.agents.length) await db.from('personnel').update({ actif: false }).in('id', retires.map((p) => p.id))
resume.agents_crees = crees; resume.agents_maj = maj; resume.agents_sans_email = sansEmail; resume.agents_desactives = retires.length
const { data: acces } = await db.from('acces_autorises').select('email, role, source')
const accesParEmail = new Map((acces ?? []).map((a) => [a.email, a]))
const PROFILS = ['agent', 'formateur', 'resp_formation', 'encadrement']
const aGarder = new Set<string>()
for (const a of actifsDrive) {
aGarder.add(a.email)
if (accesParEmail.get(a.email)?.role === 'admin') continue
const role = PROFILS.includes(a.profil) ? a.profil : 'agent'
const { error } = await db.from('acces_autorises').upsert({ email: a.email, role, source: 'drive' }, { onConflict: 'email' })
if (error) erreurs.push(`Accès ${a.email} : ${error.message}`)
}
const accesRetires = (acces ?? []).filter((a) => a.source === 'drive' && a.role !== 'admin' && !aGarder.has(a.email))
if (accesRetires.length && t.agents.length) await db.from('acces_autorises').delete().in('email', accesRetires.map((a) => a.email))
resume.acces_actifs = aGarder.size; resume.acces_retires = accesRetires.length
const [{ data: pers }, { data: refs }, { data: quals }] = await Promise.all([
db.from('personnel').select('id, email, source'),
db.from('referentiels').select('id, code'),
db.from('qualifications').select('id, personnel_id, referentiel_id, date_dernier_recyclage'),
])
const idAgent = new Map((pers ?? []).filter((p) => p.email).map((p) => [p.email.toLowerCase(), p.id]))
const idEmploi = new Map((refs ?? []).map((r) => [r.code.toUpperCase(), r.id]))
const qualExist = new Map((quals ?? []).map((q) => [`${q.personnel_id}|${q.referentiel_id}`, q]))
const qualVues = new Set<string>()
let nbQual = 0
for (const [i, r] of t.competences.entries()) {
const email = txt(r[0]).toLowerCase()
if (!email || estExemple(email)) continue
const pid = idAgent.get(email), rid = idEmploi.get(txt(r[1]).toUpperCase())
if (!pid) { erreurs.push(`Compétences ligne ${i + 2} : agent inconnu ${email}`); continue }
if (!rid) { erreurs.push(`Compétences ligne ${i + 2} : emploi inconnu « ${txt(r[1])} »`); continue }
const obtention = dateIso(r[2])
if (!obtention) { erreurs.push(`Compétences ligne ${i + 2} : date d'obtention manquante ou invalide`); continue }
const cle = `${pid}|${rid}`
qualVues.add(cle)
let recyclage = dateIso(r[3])
const ex = qualExist.get(cle)
if (ex?.date_dernier_recyclage && (!recyclage || ex.date_dernier_recyclage > recyclage)) recyclage = ex.date_dernier_recyclage
const { error } = await db.from('qualifications').upsert(
{ personnel_id: pid, referentiel_id: rid, date_obtention: obtention, date_dernier_recyclage: recyclage },
{ onConflict: 'personnel_id,referentiel_id' })
if (error) erreurs.push(`Compétences ligne ${i + 2} : ${error.message}`); else nbQual++
}
const agentsDrive = new Set((pers ?? []).filter((p) => p.source === 'drive').map((p) => p.id))
const qualRetirees = (quals ?? []).filter((q) => agentsDrive.has(q.personnel_id) && !qualVues.has(`${q.personnel_id}|${q.referentiel_id}`))
if (qualRetirees.length && t.competences.length) await db.from('qualifications').delete().in('id', qualRetirees.map((q) => q.id))
resume.competences = nbQual; resume.competences_retirees = qualRetirees.length
let nbMod = 0
for (const [i, r] of t.fmpa.entries()) {
const annee = Number(txt(r[0])), code = txt(r[1]).toUpperCase()
if (!annee || !code || code.startsWith('EXEMPLE')) continue
const domaine = txt(r[3]).toUpperCase()
const obligatoire = txt(r[5])
const mod = {
annee, code, libelle: txt(r[2]) || code,
domaine: ['SUAP', 'INC', 'TOP', 'AUTRE'].includes(domaine) ? domaine : 'AUTRE',
duree_heures: txt(r[4]) ? Number(r[4]) : null,
tous_agents: /^tous$/i.test(obligatoire),
actif: txt(r[6]) === '' ? true : oui(r[6]),
}
const { data: m, error } = await db.from('fmpa_modules').upsert(mod, { onConflict: 'annee,code' }).select('id').single()
if (error) { erreurs.push(`FMPA ligne ${i + 2} : ${error.message}`); continue }
await db.from('fmpa_module_emplois').delete().eq('module_id', m.id)
if (!mod.tous_agents) {
const codes = obligatoire.split(/[,;]/).map((c) => c.trim().toUpperCase()).filter(Boolean)
const inconnus = codes.filter((c) => !idEmploi.has(c))
if (inconnus.length) erreurs.push(`FMPA ${code} : emploi(s) inconnu(s) ${inconnus.join(', ')}`)
const liens = codes.filter((c) => idEmploi.has(c)).map((c) => ({ module_id: m.id, referentiel_id: idEmploi.get(c) }))
if (liens.length) await db.from('fmpa_module_emplois').insert(liens)
}
nbMod++
}
resume.modules_fmpa = nbMod
const { data: tousAgents } = await db.from('personnel').select('id, nom, prenom, matricule')
const trouverAgent = (x: string) => {
const n = norm(x).replace(/\s+/g, ' ').trim()
if (!n) return null
const parMat = (tousAgents ?? []).find((p) => p.matricule && norm(p.matricule) === n)
if (parMat) return parMat.id
const complets = (tousAgents ?? []).filter((p) => [`${norm(p.nom)} ${norm(p.prenom)}`, `${norm(p.prenom)} ${norm(p.nom)}`].includes(n))
if (complets.length === 1) return complets[0].id
const noms = (tousAgents ?? []).filter((p) => norm(p.nom) === n)
return noms.length === 1 ? noms[0].id : null
}
const { data: tousModules } = await db.from('fmpa_modules').select('id, annee, code, libelle, domaine').eq('actif', true)
const cleCode = (c: string) => norm(c).replace(/[^a-z0-9]+/g, '')
const trouverModules = (cellule: string, annee: number, ligne: number) => {
const out: string[] = []
for (const x of cellule.split(/[;\n]/).map((y) => y.trim()).filter(Boolean)) {
const c = cleCode(x.split(/\s+[—–-]\s+/)[0])
const l = (tousModules ?? []).filter((m) => cleCode(m.code) === c)
const m = l.find((y) => y.annee === annee) ?? l.sort((u, v) => v.annee - u.annee)[0]
if (m) { if (!out.includes(m.id)) out.push(m.id) } else erreurs.push(`Manœuvres mensuelles ligne ${ligne} : module FMPA inconnu « ${x} » (voir l'onglet « Liste modules FMPA »)`)
}
return out
}
const clesVues = new Set<string>()
let nbMens = 0
for (const [i, r] of t.mensuelles.entries()) {
// une ligne ne devient une manœuvre qu'avec une date et au moins un thème
const themes = themesMensuelle(r), cle = cleMensuelle(r)
if (!themes || !cle) continue
const date = dateIso(r[0])!, heure = heureTxt(r[1]) ?? '19:00'
const ids: string[] = []
for (const x of txt(r[8]).split(/[;,\n]/).map((y) => y.trim()).filter(Boolean)) {
const id = trouverAgent(x)
if (id) ids.push(id); else erreurs.push(`Manœuvres mensuelles ligne ${i + 2} : formateur introuvable « ${x} »`)
}
clesVues.add(cle)
const mods = trouverModules(txt(r[6]), Number(date.slice(0, 4)), i + 2)
const doms = Object.keys(themes)
const theme = doms.length === 1 ? themes[doms[0]] : doms.map((k) => `${LIB_DOM[k]} : ${themes[k]}`).join(' / ')
const fiche = {
categorie: 'mensuelle', type: 'MANOEUVRE', source: 'drive', drive_cle: cle,
titre: `Manœuvre mensuelle — ${theme}`, theme, themes, domaine: doms.length === 1 ? doms[0] : null,
date_debut: parisIso(date, heure), duree_heures: txt(r[2]) ? Number(String(r[2]).replace(',', '.')) || 3 : 3,
places_max: txt(r[7]) ? Number(r[7]) || null : null, formateurs: ids, formateur_id: ids[0] ?? null,
modules_fmpa: mods, fmpa_module_id: mods[0] ?? null, lieu: txt(r[9]) || null, description: txt(r[10]) || null,
}
const { error } = await db.from('sessions_formation').upsert(fiche, { onConflict: 'drive_cle' })
if (error) erreurs.push(`Manœuvres mensuelles ligne ${i + 2} : ${error.message}`); else nbMens++
}
const { data: mensDrive } = await db.from('sessions_formation').select('id, drive_cle, theme, participations(personnel_id)').eq('source', 'drive').eq('categorie', 'mensuelle').gte('date_debut', new Date().toISOString())
for (const m of (mensDrive ?? []).filter((x) => !clesVues.has(x.drive_cle))) {
if (m.participations?.length) erreurs.push(`Manœuvre « ${m.theme} » retirée du Drive mais ${m.participations.length} inscrit(s) : conservée, à supprimer dans l'appli si besoin`)
else await db.from('sessions_formation').delete().eq('id', m.id)
}
resume.mensuelles = nbMens
try { resume.liste_modules = await ecrireListeModules(jeton, tousModules ?? []) } catch (e) { erreurs.push((e as Error).message) }
try { resume.inscrits_drive = await ecrireInscrits(db, jeton, t.mensuelles) } catch (e) { erreurs.push((e as Error).message) }
const { pdfs, tableurs } = await inventaireDrive(jeton)
await importerExtractions(db, jeton, tableurs, erreurs, resume)
const { data: docs } = await db.from('documents').select('id, drive_file_id, drive_modified, fichier_path').not('drive_file_id', 'is', null)
const docParFichier = new Map((docs ?? []).map((d) => [d.drive_file_id, d]))
let copies = 0, inchanges = 0, restants = 0
for (const f of pdfs) {
const ex = docParFichier.get(f.id)
const nom = analyserNom(f.name)
const fiche = {
categorie: f.categorie, visibilite: f.visibilite, rubrique: f.rubrique,
theme: f.themeDossier ?? nom.theme, titre: nom.titre, version: nom.version,
fichier_nom: f.name, drive_file_id: f.id, drive_modified: f.modifiedTime, actif: true,
}
const aJour = ex && ex.drive_modified && new Date(ex.drive_modified).getTime() === new Date(f.modifiedTime).getTime()
if (aJour) {
await db.from('documents').update(fiche).eq('id', ex.id)
inchanges++
continue
}
if (copies >= MAX_PDF_PAR_PASSAGE || Date.now() - t0 > BUDGET_MS) { restants++; continue }
try {
const contenu = await (await google(jeton, `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`)).arrayBuffer()
const chemin = `drive/${f.id}.pdf`
const { error: e1 } = await db.storage.from('referentiels').upload(chemin, contenu, { contentType: 'application/pdf', upsert: true })
if (e1) throw e1
const { error: e2 } = ex
? await db.from('documents').update({ ...fiche, fichier_path: chemin }).eq('id', ex.id)
: await db.from('documents').insert({ ...fiche, fichier_path: chemin })
if (e2) throw e2
copies++
} catch (e) {
erreurs.push(`PDF « ${f.name} » : ${(e as Error).message}`)
}
}
const presents = new Set(pdfs.map((f) => f.id))
const disparus = (docs ?? []).filter((d) => !presents.has(d.drive_file_id))
if (disparus.length) {
await db.storage.from('referentiels').remove(disparus.map((d) => d.fichier_path).filter(Boolean))
await db.from('documents').delete().in('id', disparus.map((d) => d.id))
}
resume.pdf_copies = copies; resume.pdf_inchanges = inchanges; resume.pdf_retires = disparus.length; resume.pdf_restants = restants
} catch (e) {
erreurs.unshift((e as Error).message)
resume.echec = 'oui'
}
const statut = resume.echec ? 'erreur' : (erreurs.length || Number(resume.pdf_restants) > 0) ? 'partiel' : 'ok'
if (journal) await db.from('synchro_journal').update({ fin: new Date().toISOString(), statut, resume, erreurs }).eq('id', journal.id)
return { statut, resume, erreurs }
}
if (!Deno.env.get('SYNC_TEST')) Deno.serve(async (req) => {
if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
let origine = ''
const secret = req.headers.get('x-sync-secret')
const corps = await req.json().catch(() => ({})) as { mode?: string }
if (secret) {
const { data } = await db.rpc('sync_secret_valide', { p: secret })
if (data === true) origine = 'nuit'
if (data === true && corps.mode === 'inscrits') {
try {
const jeton = await jetonGoogle()
return json({ statut: 'ok', inscrits_drive: await ecrireInscrits(db, jeton, await lireMensuelles(jeton)) })
} catch (e) { return json({ statut: 'erreur', erreur: (e as Error).message }, 500) }
}
} else {
const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
const { data } = await db.auth.getUser(jwt)
const email = data?.user?.email?.toLowerCase()
if (email) {
const { data: a } = await db.from('acces_autorises').select('role').eq('email', email).maybeSingle()
if (a && ['admin', 'resp_formation'].includes(a.role)) origine = `manuel (${email})`
}
}
if (!origine) return json({ erreur: 'Non autorisé' }, 401)
const r = await synchroniser(db, origine)
return json(r)
})
