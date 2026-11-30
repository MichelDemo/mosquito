export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { ArrowLeft, Type } from 'lucide-react'
import TextesInterfaceForm from '@/components/piqure/TextesInterfaceForm'
import { chargerTextes } from '@/lib/piqure/donnees'
import { TEXTES_PAR_DEFAUT } from '@/lib/piqure/textes'

export default async function TextesPiquresPage() {
  const valeurs = await chargerTextes(null)
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link href="/bibliotheque" className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4">
          <ArrowLeft className="h-4 w-4" />
          Retour à la bibliothèque
        </Link>
        <div className="flex items-center gap-3 mb-6">
          <Type className="h-7 w-7 text-amber-600" />
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Textes des piqûres</h1>
            <p className="text-sm text-gray-500">
              Questions, retours et boutons des piqûres à pictogramme, pour toutes les formations. Une formation peut avoir ses propres textes, depuis son onglet Planning.
            </p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
          <TextesInterfaceForm key={JSON.stringify(valeurs)} valeurs={valeurs} herite={{ ...TEXTES_PAR_DEFAUT }} />
        </div>
      </div>
    </div>
  )
}
