import { NextRequest, NextResponse } from 'next/server'
import { lireAction, vue } from '@/lib/piqure/parcours'
import { chargerPiqure, executer } from '@/lib/piqure/session'
import { isUuid } from '@/lib/uuid'

// POST /api/piqure/[token]/reponse     vérifie une saisie libre ou un choix
// POST /api/piqure/[token]/aide        donne les quatre titres
// POST /api/piqure/[token]/activation  enregistre la mise en situation, le plan ou le défi
//
// Le participant est reconnu par le jeton de son envoi. La réponse porte la vue suivante,
// fabriquée côté serveur : la bonne réponse n'y figure qu'une fois le quiz tranché.
export async function POST(request: NextRequest, { params }: { params: { token: string; action: string } }) {
  if (!isUuid(params.token)) return NextResponse.json({ erreur: 'Lien invalide.' }, { status: 404 })

  const action = lireAction(params.action, await request.json().catch(() => null))
  if (!action) return NextResponse.json({ erreur: 'Requête invalide.' }, { status: 400 })

  try {
    const chargement = await chargerPiqure(params.token)
    if (chargement.type !== 'piqure') return NextResponse.json({ erreur: 'Lien invalide.' }, { status: 404 })

    const issue = await executer(chargement.piqure, action)
    if (!issue.ok) {
      // 409 : la page n'est plus à jour ; on lui renvoie l'étape où en est vraiment la piqûre.
      const corps = issue.statut === 409 ? { erreur: issue.erreur, vue: await vueActuelle(params.token) } : { erreur: issue.erreur }
      return NextResponse.json(corps, { status: issue.statut })
    }
    return NextResponse.json({ vue: vue(issue.etat, chargement.piqure.quiz), retour: issue.retour })
  } catch (err) {
    console.error('Erreur piqure:', err)
    return NextResponse.json({ erreur: 'Une erreur est survenue. Réessayez dans un instant.' }, { status: 500 })
  }
}

async function vueActuelle(token: string) {
  const chargement = await chargerPiqure(token)
  return chargement.type === 'piqure' ? vue(chargement.piqure.etat, chargement.piqure.quiz) : null
}
