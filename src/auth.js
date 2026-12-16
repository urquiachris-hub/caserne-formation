import { createContext, useContext } from 'react'

export const ROLES = {
  admin: 'Administrateur',
  encadrement: 'Encadrement',
  resp_formation: 'Responsable formation',
  formateur: 'Formateur',
  agent: 'Agent',
}

// fiche = fiche Personnel de l'utilisateur connecté (formateur, statut…)
export function droits(role, fiche = null) {
  const lireTout = ['admin', 'encadrement', 'resp_formation'].includes(role)
  const gererFormation = ['admin', 'resp_formation'].includes(role)
  const formateur = role === 'formateur' || !!fiche?.formateur
  return {
    admin: role === 'admin',
    lireTout,
    gererFormation,
    formateur,
    suivre: lireTout || formateur,                 // voir le suivi FMPA de tous
    manoeuvres: gererFormation || formateur,       // créer les manœuvres, faire l'appel
    spv: fiche?.statut === 'SPV',
    // manœuvre mensuelle : réservée aux SPV, aux formateurs et à l'encadrement
    mensuelle: fiche?.statut === 'SPV' || gererFormation || formateur || lireTout,
  }
}

export const AuthCtx = createContext({ role: null, personnelId: null, d: droits(null) })
export const useAuth = () => useContext(AuthCtx)
