'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'

const ICONES = { supprimer: Trash2, archiver: Archive, reactiver: ArchiveRestore }

/** Petit bouton d'action sur une ligne (vidéo, question) : appelle une route, puis rafraîchit la page. */
export default function BoutonAction({
  action,
  url,
  methode,
  corps,
  titre,
  confirmation,
}: {
  action: keyof typeof ICONES
  url: string
  methode: 'DELETE' | 'PATCH'
  corps?: object
  titre: string
  confirmation?: string
}) {
  const router = useRouter()
  const [envoi, setEnvoi] = useState(false)
  const Icone = ICONES[action]

  async function executer() {
    if (confirmation && !confirm(confirmation)) return
    setEnvoi(true)
    try {
      const res = await fetch(url, {
        method: methode,
        headers: corps ? { 'Content-Type': 'application/json' } : undefined,
        body: corps ? JSON.stringify(corps) : undefined,
      })
      if (!res.ok) {
        const donnees = await res.json().catch(() => ({}))
        toast.error(donnees.error ?? 'Une erreur est survenue.')
        return
      }
      router.refresh()
    } catch {
      toast.error('Erreur réseau.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <button
      type="button"
      onClick={executer}
      disabled={envoi}
      title={titre}
      aria-label={titre}
      className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${action === 'supprimer' ? 'text-red-500 hover:bg-red-50' : 'text-gray-500 hover:bg-gray-50'}`}
    >
      <Icone className="h-4 w-4" />
    </button>
  )
}
