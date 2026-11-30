import { createHash } from 'node:crypto'

// Tirage des leurres d'un quiz. Il est « au hasard » mais déterministe pour une graine donnée
// (l'envoi) : recharger la page redonne les mêmes choix dans le même ordre. Sinon, comparer
// deux tirages suffirait à trouver la bonne réponse, seule à revenir à chaque fois.

function rang(graine: string, id: string): string {
  return createHash('sha256').update(`${graine}:${id}`).digest('hex')
}

/** Mélange stable : même graine, même ordre. */
export function melanger<T>(elements: T[], graine: string, cle: (element: T) => string): T[] {
  return [...elements].sort((a, b) => rang(graine, cle(a)).localeCompare(rang(graine, cle(b))))
}

/** `nombre` leurres tirés parmi les candidats, toujours les mêmes pour une graine donnée. */
export function tirerLeurres<T>(candidats: T[], nombre: number, graine: string, cle: (element: T) => string): T[] {
  return melanger(candidats, `${graine}:leurres`, cle).slice(0, nombre)
}

export type Sens = 'a' | 'b'
export type Activation = 'plan' | 'defi'

/** Le sens alterne pour un même concept : A (dessin vers concept) la première fois, B ensuite, etc. */
export function sensDeLaPiqure(piquresDejaFaitesSurCeConcept: number): Sens {
  return piquresDejaFaitesSurCeConcept % 2 === 0 ? 'a' : 'b'
}

/** Plan et défi alternent strictement d'une piqûre à l'autre pour un même participant. */
export function activationDeLaPiqure(piquresDejaFaitesParLeParticipant: number): Activation {
  return piquresDejaFaitesParLeParticipant % 2 === 0 ? 'plan' : 'defi'
}

/** Identifiant opaque d'un choix : il ne dit rien du choix lui-même, mais se recalcule côté serveur. */
export function cleOpaque(graine: string, nom: string): string {
  return rang(graine, `cle:${nom}`).slice(0, 12)
}
