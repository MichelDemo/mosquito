import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth/session'
import { chargerDonneesQuiz, situationJouable } from '@/lib/piqure/donnees'
import { type EtatPiqure, jouer, lireAction, vue } from '@/lib/piqure/parcours'
import { isUuid } from '@/lib/uuid'

// Aperçu « tester comme un participant » d'un concept, pour le back-office. Mêmes actions et
// mêmes règles que /api/piqure/[token]/…, mais rien n'est enregistré : l'état de la piqûre
// fait l'aller-retour dans la requête.
export async function POST(request: NextRequest, { params }: { params: { topicId: string; action: string } }) {
  if (!(await getUser())) return NextResponse.json({ erreur: 'Non autorisé.' }, { status: 401 })
  if (!isUuid(params.topicId)) return NextResponse.json({ erreur: 'Concept introuvable.' }, { status: 404 })

  const corps = await request.json().catch(() => null)
  const action = lireAction(params.action, corps)
  const etat = lireEtat(corps?.etat)
  if (!action || !etat) return NextResponse.json({ erreur: 'Requête invalide.' }, { status: 400 })

  const quiz = await chargerDonneesQuiz(params.topicId, `apercu:${params.topicId}`, { leurresEnBrouillon: true })
  if (!quiz) return NextResponse.json({ erreur: 'Ce concept n’a pas de pictogramme.' }, { status: 404 })

  etat.avecSituation = etat.avecSituation && situationJouable(quiz)
  const issue = jouer(etat, action, quiz)
  if (!issue.ok) return NextResponse.json({ erreur: issue.erreur, vue: vue(etat, quiz) }, { status: issue.statut })
  return NextResponse.json({ vue: vue(issue.etat, quiz), retour: issue.retour, etat: issue.etat })
}

function lireEtat(valeur: unknown): EtatPiqure | null {
  const e = valeur as Partial<EtatPiqure> | null
  if (!e || typeof e !== 'object') return null
  if ((e.sens !== 'a' && e.sens !== 'b') || (e.activation !== 'plan' && e.activation !== 'defi')) return null
  return {
    sens: e.sens,
    aide: e.aide === true,
    resultat: e.resultat === 'trouve_seul' || e.resultat === 'trouve_aide' || e.resultat === 'rate' ? e.resultat : null,
    nbEssais: typeof e.nbEssais === 'number' ? e.nbEssais : 0,
    activation: e.activation,
    avecSituation: e.avecSituation === true,
    situationOk: typeof e.situationOk === 'boolean' ? e.situationOk : null,
    terminee: e.terminee === true,
    engagement: e.engagement ?? null,
  }
}
