import { reponseReconnue } from './reconnaissance'
import type { Activation, Sens } from './tirage'

// Déroulé d'une piqûre à pictogramme : quiz, révélation, activation, fin.
// Tout est pur : `jouer` fait avancer l'état, `vue` dit ce que le navigateur peut afficher.
// La vraie page (/p/[token]) et l'aperçu du back-office passent par les mêmes fonctions.
//
// Règle de confidentialité : `vue` est le SEUL endroit qui fabrique ce qui part au navigateur.
// Tant que le quiz n'est pas tranché, elle ne contient ni le titre (sens A), ni l'indication
// du bon choix, ni les réponses acceptées.

export type Resultat = 'trouve_seul' | 'trouve_aide' | 'rate'

export type Engagement =
  | { type: 'plan'; declencheur: string; action: string }
  | { type: 'defi'; action: string; accepte: boolean }

export type EtatPiqure = {
  sens: Sens
  /** Le participant a demandé les quatre titres. */
  aide: boolean
  resultat: Resultat | null
  nbEssais: number
  activation: Activation
  /** Une mise en situation précède le plan ou le défi (option de la formation). */
  avecSituation: boolean
  situationOk: boolean | null
  terminee: boolean
  engagement: Engagement | null
}

/** Données du quiz, côté serveur uniquement. */
export type DonneesQuiz = {
  concept: {
    id: string
    titre: string
    definition: string
    situation: string
    explication: string
    defi: string
    pictoId: string
  }
  /** Titre et réponses acceptées du concept et de ses concepts apparentés. */
  references: string[]
  /** Les quatre titres proposés en aide, bon titre compris, dans leur ordre d'affichage. */
  titres: { id: string; titre: string }[]
  /** Les quatre dessins du sens B (id de pictogramme), bon dessin compris. */
  pictos: string[]
  /** Les trois réactions de la mise en situation, dans leur ordre d'affichage. */
  reactions: { cle: string; texte: string; bonne: boolean }[]
}

type Revelation = { titre: string; definition: string; picto: string }

export type Vue =
  | { etape: 'quiz'; sens: 'a'; picto: string; titres: { id: string; titre: string }[] | null }
  | { etape: 'quiz'; sens: 'b'; titre: string; pictos: { id: string; url: string }[] }
  | {
      etape: 'situation'
      resultat: Resultat
      revelation: Revelation
      scene: string
      reactions: { cle: string; texte: string }[]
    }
  | { etape: 'plan'; resultat: Resultat; revelation: Revelation }
  | { etape: 'defi'; resultat: Resultat; revelation: Revelation; defi: string }
  | { etape: 'fin'; resultat: Resultat; revelation: Revelation; engagement: Engagement | null }

export function urlPicto(pictoId: string): string {
  return `/api/pictos/${pictoId}`
}

export function vue(etat: EtatPiqure, quiz: DonneesQuiz): Vue {
  const { concept } = quiz
  if (!etat.resultat) {
    if (etat.sens === 'a') {
      return { etape: 'quiz', sens: 'a', picto: urlPicto(concept.pictoId), titres: etat.aide ? quiz.titres : null }
    }
    return {
      etape: 'quiz',
      sens: 'b',
      titre: concept.titre,
      pictos: quiz.pictos.map((id) => ({ id, url: urlPicto(id) })),
    }
  }

  const base = {
    resultat: etat.resultat,
    revelation: { titre: concept.titre, definition: concept.definition, picto: urlPicto(concept.pictoId) },
  }
  if (etat.terminee) return { etape: 'fin', ...base, engagement: etat.engagement }
  if (etat.avecSituation && etat.situationOk === null) {
    return {
      etape: 'situation',
      ...base,
      scene: concept.situation,
      reactions: quiz.reactions.map(({ cle, texte }) => ({ cle, texte })),
    }
  }
  if (etat.activation === 'plan') return { etape: 'plan', ...base }
  return { etape: 'defi', ...base, defi: concept.defi }
}

export type Action =
  | { type: 'aide' }
  | { type: 'texte'; texte: string }
  | { type: 'choix'; id: string }
  | { type: 'situation'; cle: string }
  | { type: 'plan'; declencheur: string; action: string }
  | { type: 'plan_passe' }
  | { type: 'defi'; accepte: boolean }

/** Retour immédiat sur l'action, affiché avant de passer à la vue suivante. */
export type Retour =
  | { type: 'aide' }
  | { type: 'texte'; reconnu: boolean }
  | { type: 'choix'; correct: boolean; bonChoix: string }
  | { type: 'situation'; correct: boolean; bonneCle: string; explication: string }
  | { type: 'engagement' }

export type Issue =
  | { ok: true; etat: EtatPiqure; retour: Retour; nonReconnue?: string }
  // 400 : saisie à corriger (le message s'affiche sous le champ). 409 : l'action ne correspond
  // plus à l'étape en cours (page restée ouverte, double envoi) : la page se resynchronise.
  | { ok: false; statut: 400 | 409; erreur: string }

export const LONGUEUR_MAX = 300

const HORS_ETAPE: Issue = { ok: false, statut: 409, erreur: 'Cette étape est déjà passée.' }

export function jouer(etat: EtatPiqure, action: Action, quiz: DonneesQuiz): Issue {
  const { concept } = quiz
  const quizEnCours = etat.resultat === null
  const activationEnCours =
    !quizEnCours && !etat.terminee && !(etat.avecSituation && etat.situationOk === null)

  switch (action.type) {
    case 'aide':
      if (!quizEnCours || etat.sens !== 'a') return HORS_ETAPE
      return { ok: true, etat: { ...etat, aide: true }, retour: { type: 'aide' } }

    case 'texte': {
      if (!quizEnCours || etat.sens !== 'a') return HORS_ETAPE
      const texte = action.texte.trim().slice(0, LONGUEUR_MAX)
      if (!texte) {
        return { ok: false, statut: 400, erreur: 'Écrivez d’abord une réponse, même approximative.' }
      }
      const nbEssais = etat.nbEssais + 1
      if (!reponseReconnue(texte, quiz.references)) {
        return { ok: true, etat: { ...etat, nbEssais }, retour: { type: 'texte', reconnu: false }, nonReconnue: texte }
      }
      return {
        ok: true,
        // Avoir vu les quatre titres avant de répondre, c'est avoir été aidé.
        etat: { ...etat, nbEssais, resultat: etat.aide ? 'trouve_aide' : 'trouve_seul' },
        retour: { type: 'texte', reconnu: true },
      }
    }

    case 'choix': {
      if (!quizEnCours) return HORS_ETAPE
      if (etat.sens === 'a') {
        if (!etat.aide || !quiz.titres.some((t) => t.id === action.id)) return HORS_ETAPE
        const correct = action.id === concept.id
        return {
          ok: true,
          etat: { ...etat, resultat: correct ? 'trouve_aide' : 'rate' },
          retour: { type: 'choix', correct, bonChoix: concept.id },
        }
      }
      if (!quiz.pictos.includes(action.id)) return HORS_ETAPE
      const correct = action.id === concept.pictoId
      return {
        ok: true,
        etat: { ...etat, resultat: correct ? 'trouve_seul' : 'rate' },
        retour: { type: 'choix', correct, bonChoix: concept.pictoId },
      }
    }

    case 'situation': {
      if (quizEnCours || etat.terminee || !etat.avecSituation || etat.situationOk !== null) return HORS_ETAPE
      const choisie = quiz.reactions.find((r) => r.cle === action.cle)
      const bonne = quiz.reactions.find((r) => r.bonne)
      if (!choisie || !bonne) return HORS_ETAPE
      return {
        ok: true,
        etat: { ...etat, situationOk: choisie.bonne },
        retour: { type: 'situation', correct: choisie.bonne, bonneCle: bonne.cle, explication: concept.explication },
      }
    }

    case 'plan': {
      if (!activationEnCours || etat.activation !== 'plan') return HORS_ETAPE
      const declencheur = action.declencheur.trim().slice(0, LONGUEUR_MAX)
      const geste = action.action.trim().slice(0, LONGUEUR_MAX)
      if (!declencheur || !geste) {
        return { ok: false, statut: 400, erreur: 'Complétez les deux parties de la phrase, ou choisissez Passer.' }
      }
      return {
        ok: true,
        etat: { ...etat, terminee: true, engagement: { type: 'plan', declencheur, action: geste } },
        retour: { type: 'engagement' },
      }
    }

    case 'plan_passe':
      if (!activationEnCours || etat.activation !== 'plan') return HORS_ETAPE
      return { ok: true, etat: { ...etat, terminee: true }, retour: { type: 'engagement' } }

    case 'defi':
      if (!activationEnCours || etat.activation !== 'defi') return HORS_ETAPE
      return {
        ok: true,
        etat: {
          ...etat,
          terminee: true,
          engagement: { type: 'defi', action: concept.defi, accepte: action.accepte },
        },
        retour: { type: 'engagement' },
      }
  }
}

/** Lit une action dans le corps d'une requête. `segment` est la fin de la route : reponse, aide ou activation. */
export function lireAction(segment: string, corps: unknown): Action | null {
  const c = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
  if (segment === 'aide') return { type: 'aide' }
  if (segment === 'reponse') {
    if (typeof c.choix === 'string') return { type: 'choix', id: c.choix }
    if (typeof c.texte === 'string') return { type: 'texte', texte: c.texte }
    return null
  }
  if (segment === 'activation') {
    if (c.etape === 'situation' && typeof c.choix === 'string') return { type: 'situation', cle: c.choix }
    if (c.etape === 'plan' && c.passer === true) return { type: 'plan_passe' }
    if (c.etape === 'plan' && typeof c.declencheur === 'string' && typeof c.action === 'string') {
      return { type: 'plan', declencheur: c.declencheur, action: c.action }
    }
    if (c.etape === 'defi' && typeof c.accepte === 'boolean') return { type: 'defi', accepte: c.accepte }
  }
  return null
}
