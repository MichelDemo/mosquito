'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Link2, Unlink } from 'lucide-react'
import VideoPreviewButton from '@/components/VideoPreviewButton'

// Vidéo associée à un concept, choisie parmi toutes les vidéos de la bibliothèque : une vidéo
// existante se réutilise sans être importée une seconde fois.

export interface VideoDeLaBibliotheque {
  id: string
  titre: string
  sujet: string
  duree_secondes: number | null
  created_at: string
  statut: string
  previewUrl: string | null
}

export default function VideoAssociee({ topicId, associee, videos }: { topicId: string; associee: string | null; videos: VideoDeLaBibliotheque[] }) {
  const router = useRouter()
  const [envoi, setEnvoi] = useState(false)

  async function associer(videoId: string | null) {
    if (videoId === null && !confirm('Dissocier la vidéo ? Dans toutes les formations, ce sujet repassera en « Pictogramme ».')) return
    setEnvoi(true)
    try {
      const res = await fetch(`/api/topics/${topicId}/video`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: videoId }),
      })
      const donnees = await res.json()
      if (!res.ok) {
        toast.error(donnees.error ?? 'Une erreur est survenue.')
        return
      }
      toast.success(videoId ? 'Vidéo associée : les supports avec vidéo sont disponibles pour ce sujet.' : 'Vidéo dissociée.')
      router.refresh()
    } catch {
      toast.error('Erreur réseau.')
    } finally {
      setEnvoi(false)
    }
  }

  if (videos.length === 0) {
    return <p className="px-6 py-8 text-sm text-gray-500 text-center">Aucune vidéo dans la bibliothèque. Importez-en une dans la section « Vidéos » ci-dessous.</p>
  }
  return (
    <ul className="divide-y divide-gray-50">
      {videos.map((v) => (
        <li key={v.id} className={`flex items-center gap-4 px-6 py-3 ${v.id === associee ? 'bg-blue-50/60' : ''}`}>
          {v.previewUrl ? <VideoPreviewButton url={v.previewUrl} titre={v.titre} /> : <div className="flex-shrink-0 w-28 h-16 rounded-lg bg-gray-100" />}
          <div className="flex-1 min-w-0">
            <p className="font-medium text-gray-900 truncate">{v.titre}</p>
            <p className="text-xs text-gray-500">
              Sujet « {v.sujet} »
              {v.duree_secondes ? ` · ${Math.floor(v.duree_secondes / 60)} min ${v.duree_secondes % 60} s` : ''} · ajoutée le{' '}
              {new Date(v.created_at).toLocaleDateString('fr-FR')}
              {v.statut !== 'prete' && <span className="ml-1 text-amber-700">· {v.statut === 'archivee' ? 'archivée' : 'en traitement'}</span>}
            </p>
          </div>
          {v.id === associee ? (
            <button type="button" onClick={() => associer(null)} disabled={envoi} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
              <Unlink className="h-4 w-4" />
              Dissocier
            </button>
          ) : (
            <button type="button" onClick={() => associer(v.id)} disabled={envoi} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 disabled:opacity-50">
              <Link2 className="h-4 w-4" />
              Associer
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
