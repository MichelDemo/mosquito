export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import Piqure from '@/components/piqure/Piqure'
import { chargerDonneesQuiz, chargerTextes, situationJouable } from '@/lib/piqure/donnees'
import { type EtatPiqure, vue } from '@/lib/piqure/parcours'
import { isUuid } from '@/lib/uuid'

// Aperçu « tester comme un participant » : la vraie piqûre, dans un cadre de téléphone, sans
// rien enregistrer. Les réglages (sens, activation, mise en situation) sont dans l'adresse.
export default async function ApercuPage({
  params,
  searchParams,
}: {
  params: { topicId: string }
  searchParams: { sens?: string; activation?: string; situation?: string; essai?: string }
}) {
  const { topicId } = params
  if (!isUuid(topicId)) notFound()

  const quiz = await chargerDonneesQuiz(topicId, `apercu:${topicId}`, { leurresEnBrouillon: true })
  if (!quiz) notFound()
  const textes = await chargerTextes(null)

  const sens = searchParams.sens === 'b' && quiz.pictos.length > 1 ? 'b' : 'a'
  const activation = searchParams.activation === 'defi' ? 'defi' : 'plan'
  const situation = searchParams.situation === '1' && situationJouable(quiz)
  const essai = Number(searchParams.essai) || 0
  const etat: EtatPiqure = {
    sens,
    aide: false,
    resultat: null,
    nbEssais: 0,
    activation,
    avecSituation: situation,
    situationOk: null,
    terminee: false,
    engagement: null,
  }

  const lien = (modifs: Record<string, string>) =>
    `?${new URLSearchParams({ sens, activation, situation: situation ? '1' : '0', ...modifs })}`
  const choix = (actif: boolean) =>
    `flex-1 text-center px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
      actif ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-blue-400'
    }`

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link href={`/bibliotheque/${topicId}`} className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft className="h-4 w-4" />
          Retour à la fiche du concept
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">Tester comme un participant</h1>
        <p className="mt-1 text-sm text-gray-500">
          {quiz.concept.titre} — rien n&apos;est enregistré. Les leurres viennent de la même collection, brouillons compris.
        </p>

        <div className="mt-6 grid md:grid-cols-[1fr_392px] gap-8 items-start">
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5 space-y-4">
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Sens du quiz</p>
              <div className="flex gap-2">
                <Link href={lien({ sens: 'a' })} className={choix(sens === 'a')}>Dessin → concept</Link>
                <Link href={lien({ sens: 'b' })} className={choix(sens === 'b')}>Concept → dessin</Link>
              </div>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Activation</p>
              <div className="flex gap-2">
                <Link href={lien({ activation: 'plan' })} className={choix(activation === 'plan')}>Plan « si… alors… »</Link>
                <Link href={lien({ activation: 'defi' })} className={choix(activation === 'defi')}>Défi de la semaine</Link>
              </div>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Mise en situation avant l&apos;activation</p>
              <div className="flex gap-2">
                <Link href={lien({ situation: '0' })} className={choix(!situation)}>Sans</Link>
                <Link href={lien({ situation: '1' })} className={choix(situation)}>Avec</Link>
              </div>
            </div>
            <Link href={lien({ essai: String(essai + 1) })} className="inline-flex items-center gap-2 text-sm text-blue-700 hover:underline">
              <RotateCcw className="h-4 w-4" />
              Recommencer
            </Link>
          </div>

          {/* Cadre de téléphone : 360 px de large, comme la page d'un participant. */}
          <div className="mx-auto w-[392px] max-w-full rounded-[2rem] border-8 border-gray-800 bg-gray-50 p-2 shadow-xl">
            <div className="rounded-2xl border border-gray-200 bg-white p-4">
              <Piqure
                key={`${sens}:${activation}:${situation}:${essai}`}
                base={`/api/apercu/${topicId}`}
                vueInitiale={vue(etat, quiz)}
                textes={textes}
                etatApercu={etat}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
