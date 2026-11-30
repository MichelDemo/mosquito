export const dynamic = 'force-dynamic'

import { sujetsDeLaBibliotheque } from '@/db/queries'
import Link from 'next/link'
import { Camera, ClipboardList, Type } from 'lucide-react'
import TopicForm from './TopicForm'
import ImportBibliotheque from './ImportBibliotheque'
import ListeSujets from './ListeSujets'

export default async function BibliotequePage() {
  const sujets = await sujetsDeLaBibliotheque()
  const collections = Array.from(new Set(sujets.map((s) => s.collection).filter((c): c is string => c !== null)))

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Bibliothèque de contenus</h1>
            <p className="mt-1 text-sm text-gray-500">Gérez vos concepts, leurs pictogrammes et vos vidéos de rappel</p>
          </div>
          <div className="flex items-center gap-2">
            <ImportBibliotheque collections={collections} />
            <TopicForm />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 mb-8">
          <Link
            href="/flipchart"
            className="flex items-center gap-4 bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:shadow-md transition-shadow"
          >
            <div className="flex-shrink-0 w-10 h-10 bg-green-50 rounded-lg flex items-center justify-center">
              <Camera className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">Importer un flipchart</p>
              <p className="text-xs text-gray-500">Photographiez une feuille : ses dessins deviennent des concepts</p>
            </div>
          </Link>
          <Link
            href="/bibliotheque/textes"
            className="flex items-center gap-4 bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:shadow-md transition-shadow"
          >
            <div className="flex-shrink-0 w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center">
              <Type className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">Textes des piqûres</p>
              <p className="text-xs text-gray-500">Questions, retours et boutons affichés aux participants</p>
            </div>
          </Link>
          <Link
            href="/bibliotheque/auto-evaluation"
            className="flex items-center gap-4 bg-white rounded-xl border border-gray-200 shadow-sm p-5 hover:shadow-md transition-shadow"
          >
            <div className="flex-shrink-0 w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center">
              <ClipboardList className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">Auto-évaluation</p>
              <p className="text-xs text-gray-500">Gérez les critères et envoyez les évaluations à vos participants</p>
            </div>
          </Link>
        </div>

        <ListeSujets sujets={sujets} />
      </div>
    </div>
  )
}
