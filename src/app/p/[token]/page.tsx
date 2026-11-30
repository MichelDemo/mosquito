export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import Piqure from '@/components/piqure/Piqure'
import { vue } from '@/lib/piqure/parcours'
import { chargerPiqure, marquerOuverte } from '@/lib/piqure/session'
import { isUuid } from '@/lib/uuid'

// Piqûre de rappel à pictogramme : quiz, révélation, activation, fin. Moins de deux minutes,
// pensée pour un téléphone. La page vidéo reste /v/[token].
export default async function PagePiqure({ params }: { params: { token: string } }) {
  const { token } = params
  if (!isUuid(token)) notFound()

  const chargement = await chargerPiqure(token)
  if (chargement.type === 'video') redirect(`/v/${token}`)
  if (chargement.type !== 'piqure') notFound()

  const { piqure } = chargement
  await marquerOuverte(piqure.envoiId)

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto max-w-xl px-4 py-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-blue-700">🦟 Mosquito</p>
          <h1 className="text-xl font-bold text-gray-900">Bonjour {piqure.prenom},</h1>
          <p className="text-gray-700">Voici votre piqûre de rappel.</p>
          <p className="mt-3">
            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800">{piqure.formation}</span>
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-6">
        <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
          <Piqure
            base={`/api/piqure/${token}`}
            vueInitiale={vue(piqure.etat, piqure.quiz)}
            textes={piqure.textes}
            pied={
              <p className="mt-5 border-t border-gray-200 pt-4 text-sm text-gray-700">
                <Link href={`/preferences/${token}`} className="inline-block py-2 text-blue-700 underline underline-offset-2">
                  Décaler mon prochain rappel ou me désabonner de ce sujet
                </Link>
              </p>
            }
          />
        </div>
        <p className="mt-6 text-center text-xs text-gray-600">
          Ce message vous a été envoyé dans le cadre de votre formation.
        </p>
      </main>
    </div>
  )
}
