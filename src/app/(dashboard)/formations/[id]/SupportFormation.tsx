'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { LIBELLES_SUPPORT, SUPPORTS, type Support } from '@/lib/piqure/support'

/** Change le support de tous les sujets de la formation en une action. */
export default function SupportFormation({ formationId }: { formationId: string }) {
  const router = useRouter()
  const [envoi, setEnvoi] = useState(false)

  async function appliquer(support: Support) {
    if (!confirm(`Passer tous les sujets de cette formation en « ${LIBELLES_SUPPORT[support]} » ? Les sujets pour lesquels ce support n'est pas possible gardent le leur.`)) return
    setEnvoi(true)
    try {
      const res = await fetch(`/api/formations/${formationId}/supports`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ support }),
      })
      const donnees = await res.json()
      if (!res.ok) {
        toast.error(donnees.error ?? 'Une erreur est survenue.')
        return
      }
      const ignores: { titre: string }[] = donnees.ignores ?? []
      toast.success(
        `${donnees.modifies} sujet(s) en « ${LIBELLES_SUPPORT[support]} ».` +
          (ignores.length ? ` Inchangés : ${ignores.map((i) => i.titre).join(', ')}.` : '')
      )
      router.refresh()
    } catch {
      toast.error('Erreur réseau.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <label className="inline-flex items-center gap-2 text-sm text-gray-600">
      <span className="sr-only">Support de toute la formation</span>
      <select
        value=""
        disabled={envoi}
        onChange={(e) => e.target.value && appliquer(e.target.value as Support)}
        className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
      >
        <option value="">Support de toute la formation…</option>
        {SUPPORTS.map((s) => (
          <option key={s} value={s}>
            Tout passer en « {LIBELLES_SUPPORT[s]} »
          </option>
        ))}
      </select>
    </label>
  )
}
