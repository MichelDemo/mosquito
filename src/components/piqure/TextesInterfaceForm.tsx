'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, RotateCcw, Save } from 'lucide-react'
import { CHAMPS_TEXTES, type CleTexte, type TextesInterface } from '@/lib/piqure/textes'

// Éditeur des seize textes de l'interface d'une piqûre. Sert deux fois : pour les valeurs
// globales (sans formationId) et pour la surcharge d'une formation. Un texte laissé identique
// à celui dont il hérite n'est pas enregistré : il continuera de suivre l'héritage.

interface Props {
  formationId?: string
  /** Valeurs affichées : ce que voient aujourd'hui les participants. */
  valeurs: TextesInterface
  /** Ce dont chaque texte hérite : le texte par défaut, ou la valeur globale pour une formation. */
  herite: TextesInterface
}

export default function TextesInterfaceForm({ formationId, valeurs, herite }: Props) {
  const router = useRouter()
  const [textes, setTextes] = useState<TextesInterface>(valeurs)
  const [envoi, setEnvoi] = useState(false)
  const origine = formationId ? 'la valeur globale' : 'le texte d’origine'

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault()
    const vide = CHAMPS_TEXTES.find(([cle]) => !textes[cle].trim())
    if (vide) {
      toast.error(`Le champ « ${vide[1]} » est vide. Complétez-le ou rétablissez ${origine}.`)
      document.getElementById(`texte-${vide[0]}`)?.focus()
      return
    }
    setEnvoi(true)
    try {
      const res = await fetch('/api/textes-interface', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formation_id: formationId ?? null, textes }),
      })
      const donnees = await res.json()
      if (!res.ok) {
        toast.error(donnees.error ?? 'L’enregistrement a échoué.')
        return
      }
      toast.success('Textes enregistrés : ils s’appliquent dès la prochaine piqûre ouverte.')
      router.refresh()
    } catch {
      toast.error('Erreur réseau. Vos modifications ne sont pas enregistrées.')
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form onSubmit={enregistrer} className="space-y-4">
      {CHAMPS_TEXTES.map(([cle, libelle, lignes]) => {
        const modifie = textes[cle].trim() !== herite[cle]
        return (
          <div key={cle}>
            <div className="flex items-center justify-between gap-3 mb-1">
              <label htmlFor={`texte-${cle}`} className="block text-sm font-medium text-gray-700">
                {libelle}
                {modifie && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">modifié</span>}
              </label>
              {modifie && (
                <button
                  type="button"
                  onClick={() => setTextes({ ...textes, [cle as CleTexte]: herite[cle] })}
                  className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-900"
                >
                  <RotateCcw className="h-3 w-3" />
                  Rétablir {origine}
                </button>
              )}
            </div>
            <textarea
              id={`texte-${cle}`}
              rows={lignes}
              value={textes[cle]}
              onChange={(e) => setTextes({ ...textes, [cle as CleTexte]: e.target.value })}
              maxLength={500}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )
      })}
      <button type="submit" disabled={envoi} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
        {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Enregistrer
      </button>
    </form>
  )
}
