export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { and, eq } from 'drizzle-orm'
import { ArrowLeft, Type } from 'lucide-react'
import TextesInterfaceForm from '@/components/piqure/TextesInterfaceForm'
import { db } from '@/db'
import { formations } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { chargerTextes } from '@/lib/piqure/donnees'
import { isUuid } from '@/lib/uuid'

export default async function TextesDeLaFormationPage({ params }: { params: { id: string } }) {
  const user = await getUser()
  if (!user) redirect('/connexion')
  if (!isUuid(params.id)) notFound()

  const [formation] = await db
    .select({ id: formations.id, nom: formations.nom })
    .from(formations)
    .where(and(eq(formations.id, params.id), eq(formations.formateur_id, user.id)))
    .limit(1)
  if (!formation) notFound()

  const [valeurs, globaux] = await Promise.all([chargerTextes(formation.id), chargerTextes(null)])
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link href={`/formations/${formation.id}`} className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft className="h-4 w-4" />
          Retour à la formation
        </Link>
        <div className="flex items-center gap-3 mb-6">
          <Type className="h-7 w-7 text-amber-600" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Textes des piqûres — {formation.nom}</h1>
            <p className="text-sm text-gray-500">
              Les textes modifiés ici ne valent que pour cette formation. Les autres suivent les{' '}
              <Link href="/bibliotheque/textes" className="text-blue-700 hover:underline">textes globaux</Link>.
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
          <TextesInterfaceForm key={JSON.stringify(valeurs)} formationId={formation.id} valeurs={valeurs} herite={globaux} />
        </div>
      </div>
    </div>
  )
}
