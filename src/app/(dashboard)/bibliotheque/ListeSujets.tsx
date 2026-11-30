'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { BookOpen, Download, ImageOff, Video } from 'lucide-react'
import type { SujetDeLaBibliotheque } from '@/db/queries'
import TopicForm from './TopicForm'
import DeleteTopicButton from './DeleteTopicButton'

type FiltreEtat = 'tous' | 'valide' | 'brouillon' | 'sans_picto'
type FiltreVideo = 'toutes' | 'avec' | 'sans'

const SANS_COLLECTION = 'Sans collection'

function Etat({ sujet }: { sujet: SujetDeLaBibliotheque }) {
  if (!sujet.picto_id) {
    return <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">Sans pictogramme</span>
  }
  return sujet.etat_textes === 'valide' ? (
    <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">Validé</span>
  ) : (
    <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">Brouillon</span>
  )
}

export default function ListeSujets({ sujets }: { sujets: SujetDeLaBibliotheque[] }) {
  const [etat, setEtat] = useState<FiltreEtat>('tous')
  const [video, setVideo] = useState<FiltreVideo>('toutes')

  const groupes = useMemo(() => {
    const visibles = sujets.filter((s) => {
      if (etat === 'sans_picto' && s.picto_id) return false
      if ((etat === 'valide' || etat === 'brouillon') && (!s.picto_id || s.etat_textes !== etat)) return false
      if (video === 'avec' && !s.video_titre) return false
      if (video === 'sans' && s.video_titre) return false
      return true
    })
    const parCollection = new Map<string, SujetDeLaBibliotheque[]>()
    for (const s of visibles) {
      const cle = s.collection ?? SANS_COLLECTION
      parCollection.set(cle, [...(parCollection.get(cle) ?? []), s])
    }
    return Array.from(parCollection.entries())
  }, [sujets, etat, video])

  if (sujets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <BookOpen className="h-12 w-12 text-gray-300 mb-4" />
        <p className="text-gray-500 text-lg">Aucun topic. Créez votre premier topic ou importez une bibliothèque.</p>
      </div>
    )
  }

  const select = 'border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500'
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="flex items-center gap-2 text-sm text-gray-600">
          État
          <select value={etat} onChange={(e) => setEtat(e.target.value as FiltreEtat)} className={select}>
            <option value="tous">Tous</option>
            <option value="valide">Validés</option>
            <option value="brouillon">Brouillons</option>
            <option value="sans_picto">Sans pictogramme</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Vidéo
          <select value={video} onChange={(e) => setVideo(e.target.value as FiltreVideo)} className={select}>
            <option value="toutes">Toutes</option>
            <option value="avec">Avec vidéo associée</option>
            <option value="sans">Sans vidéo</option>
          </select>
        </label>
      </div>

      {groupes.length === 0 && <p className="py-12 text-center text-sm text-gray-500">Aucun concept ne correspond à ces filtres.</p>}

      <div className="space-y-6">
        {groupes.map(([collection, liste]) => (
          <section key={collection} className="bg-white rounded-xl shadow-sm border border-gray-200">
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-gray-100">
              <h2 className="text-base font-semibold text-gray-900">
                {collection}
                <span className="ml-2 text-sm font-normal text-gray-500">{liste.length} concept(s)</span>
              </h2>
              {collection !== SANS_COLLECTION && (
                <a
                  href={`/api/bibliotheque?collection=${encodeURIComponent(collection)}`}
                  className="inline-flex items-center gap-1.5 text-sm text-blue-700 hover:underline"
                >
                  <Download className="h-4 w-4" />
                  Exporter (JSON)
                </a>
              )}
            </div>
            <ul className="divide-y divide-gray-100">
              {liste.map((s) => (
                <li key={s.id} className="flex items-center gap-4 px-5 py-2.5">
                  {s.picto_id ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/pictos/${s.picto_id}`} alt="" width={44} height={44} loading="lazy" className="h-11 w-11 flex-none rounded" />
                  ) : (
                    <div className="h-11 w-11 flex-none rounded bg-gray-100 flex items-center justify-center">
                      <ImageOff className="h-4 w-4 text-gray-300" />
                    </div>
                  )}
                  <Link href={`/bibliotheque/${s.id}`} className="flex-1 min-w-0 font-medium text-gray-900 hover:text-blue-700 truncate">
                    {s.titre}
                  </Link>
                  <Etat sujet={s} />
                  <span className="hidden md:inline-flex items-center gap-1.5 w-56 text-xs text-gray-500 truncate" title="Vidéo associée">
                    <Video className="h-3.5 w-3.5 flex-none" />
                    {s.video_titre ? (
                      <span className="truncate">
                        {s.video_titre}
                        {s.video_statut === 'archivee' && ' (archivée)'}
                      </span>
                    ) : (
                      '—'
                    )}
                  </span>
                  <div className="flex items-center gap-1">
                    <TopicForm topic={s} mode="edit" />
                    <DeleteTopicButton topicId={s.id} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
