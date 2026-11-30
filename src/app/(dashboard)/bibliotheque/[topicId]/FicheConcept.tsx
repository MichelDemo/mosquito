'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle, Loader2, RotateCcw, Save, Undo2, Upload, X } from 'lucide-react'
import type { TextesConcept } from '@/db/schema'

// Fiche d'un concept à pictogramme : le dessin, les neuf textes, les concepts apparentés.
// Tout texte est modifiable ; un concept ne part en piqûre qu'une fois « validé ».

const CHAMPS = [
  ['titre', 't', 'Titre', 1],
  ['reponses_acceptees', 'k', 'Réponses acceptées en saisie libre, séparées par des virgules', 2],
  ['definition', 'd', 'Définition en une phrase', 2],
  ['situation', 's', 'Mise en situation : la scène de conflit', 3],
  ['reaction_ok', 'ok', 'Mise en situation : la bonne réaction', 3],
  ['reaction_ko1', 'ko1', 'Mise en situation : autre réaction 1', 2],
  ['reaction_ko2', 'ko2', 'Mise en situation : autre réaction 2', 2],
  ['explication', 'w', 'Mise en situation : explication affichée après la réponse', 2],
  ['defi', 'c', 'Défi de la semaine', 3],
] as const

type Cle = (typeof CHAMPS)[number][0]
type Textes = Record<Cle, string>

interface Props {
  sujet: { id: string; collection: string | null; etat_textes: string; textes_origine: TextesConcept | null } & Record<Cle, string | null>
  picto: { id: string; avecLibelle: boolean } | null
  /** Autres concepts de la même collection, proposés comme concepts apparentés. */
  autres: { id: string; titre: string }[]
  apparentes: string[]
}

export default function FicheConcept({ sujet, picto, autres, apparentes: apparentesInitiaux }: Props) {
  const router = useRouter()
  const initial = Object.fromEntries(CHAMPS.map(([cle]) => [cle, sujet[cle] ?? ''])) as Textes
  const [textes, setTextes] = useState<Textes>(initial)
  const [collection, setCollection] = useState(sujet.collection ?? '')
  const [apparentes, setApparentes] = useState<string[]>(apparentesInitiaux)
  const [envoi, setEnvoi] = useState<null | 'enregistrer' | 'etat' | 'picto'>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [sans, setSans] = useState<File | null>(null)
  const [avec, setAvec] = useState<File | null>(null)

  const valide = sujet.etat_textes === 'valide'
  const manquants = CHAMPS.filter(([cle]) => !textes[cle].trim()).map(([, , libelle]) => libelle.split(' : ').pop()!)

  async function enregistrer(etat?: 'valide' | 'brouillon') {
    setErreur(null)
    setEnvoi(etat ? 'etat' : 'enregistrer')
    try {
      const res = await fetch(`/api/topics/${sujet.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...textes, collection, apparentes, ...(etat ? { etat_textes: etat } : {}) }),
      })
      const donnees = await res.json()
      if (!res.ok) {
        setErreur(donnees.error ?? 'L’enregistrement a échoué.')
        return
      }
      toast.success(etat === 'valide' ? 'Concept validé : il peut partir en piqûre.' : etat === 'brouillon' ? 'Concept repassé en brouillon.' : 'Concept enregistré.')
      router.refresh()
    } catch {
      setErreur('Erreur réseau. Vos modifications ne sont pas enregistrées.')
    } finally {
      setEnvoi(null)
    }
  }

  function retablir() {
    const o = sujet.textes_origine
    if (!o) return
    setTextes(Object.fromEntries(CHAMPS.map(([cle, court]) => [cle, o[court] ?? ''])) as Textes)
    toast.info('Texte d’origine rétabli dans le formulaire. Enregistrez pour confirmer.')
  }

  async function importerPicto() {
    if (!sans && !avec) return
    setErreur(null)
    setEnvoi('picto')
    try {
      const formulaire = new FormData()
      if (sans) formulaire.set('sans', sans)
      if (avec) formulaire.set('avec', avec)
      const res = await fetch(`/api/topics/${sujet.id}/picto`, { method: 'PUT', body: formulaire })
      const donnees = await res.json()
      if (!res.ok) {
        setErreur(donnees.error ?? 'L’import du pictogramme a échoué.')
        return
      }
      toast.success('Pictogramme enregistré.')
      setSans(null)
      setAvec(null)
      router.refresh()
    } catch {
      setErreur('Erreur réseau.')
    } finally {
      setEnvoi(null)
    }
  }

  const champ = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
  const fichier = 'block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200'
  const titres = new Map(autres.map((a) => [a.id, a.titre]))

  return (
    <div className="grid lg:grid-cols-[260px_1fr] gap-8 p-6">
      {/* Pictogramme */}
      <div>
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Pictogramme</h3>
        {picto ? (
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/pictos/${picto.id}`} alt="Pictogramme sans libellé" className="w-full rounded-lg border border-gray-200" />
              <figcaption className="mt-1 text-xs text-gray-500">Sans libellé (montré pendant le quiz)</figcaption>
            </figure>
            {picto.avecLibelle && (
              <figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/pictos/${picto.id}?version=avec`} alt="Pictogramme avec libellé" className="w-full rounded-lg border border-gray-200" />
                <figcaption className="mt-1 text-xs text-gray-500">Avec libellé</figcaption>
              </figure>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-500 bg-gray-50 border border-dashed border-gray-300 rounded-lg px-3 py-6 text-center">
            Aucun pictogramme. Sans dessin, ce sujet ne peut pas partir en piqûre à pictogramme.
          </p>
        )}
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="picto-sans" className="block text-xs font-medium text-gray-700 mb-1">
              {picto ? 'Remplacer la version sans libellé' : 'Version sans libellé (SVG ou PNG)'}
            </label>
            <input id="picto-sans" type="file" accept=".svg,.png,image/svg+xml,image/png" onChange={(e) => setSans(e.target.files?.[0] ?? null)} className={fichier} />
          </div>
          <div>
            <label htmlFor="picto-avec" className="block text-xs font-medium text-gray-700 mb-1">
              Version avec libellé (optionnel)
            </label>
            <input id="picto-avec" type="file" accept=".svg,.png,image/svg+xml,image/png" onChange={(e) => setAvec(e.target.files?.[0] ?? null)} className={fichier} />
          </div>
          <button
            type="button"
            onClick={importerPicto}
            disabled={envoi !== null || (!sans && !avec)}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            {envoi === 'picto' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Importer le dessin
          </button>
        </div>
      </div>

      {/* Textes */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          enregistrer()
        }}
        className="space-y-4 min-w-0"
      >
        {CHAMPS.map(([cle, , libelle, lignes]) => (
          <div key={cle}>
            <label htmlFor={`champ-${cle}`} className="block text-sm font-medium text-gray-700 mb-1">
              {libelle}
            </label>
            <textarea
              id={`champ-${cle}`}
              rows={lignes}
              value={textes[cle]}
              onChange={(e) => setTextes({ ...textes, [cle]: e.target.value })}
              maxLength={cle === 'titre' ? 200 : 2000}
              className={`${champ} resize-y`}
            />
          </div>
        ))}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="champ-collection" className="block text-sm font-medium text-gray-700 mb-1">
              Collection
            </label>
            <input id="champ-collection" value={collection} onChange={(e) => setCollection(e.target.value)} maxLength={100} className={champ} />
            <p className="mt-1 text-xs text-gray-500">Les leurres d&apos;un quiz sont tirés dans la même collection.</p>
          </div>
          <div>
            <label htmlFor="champ-apparentes" className="block text-sm font-medium text-gray-700 mb-1">
              Concepts apparentés
            </label>
            <select
              id="champ-apparentes"
              value=""
              onChange={(e) => e.target.value && setApparentes([...apparentes, e.target.value])}
              className={champ}
            >
              <option value="">— Ajouter un concept proche —</option>
              {autres
                .filter((a) => !apparentes.includes(a.id))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.titre}
                  </option>
                ))}
            </select>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {apparentes.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 pl-2.5 pr-1 py-0.5 text-xs text-blue-800">
                  {titres.get(id) ?? 'Concept d’une autre collection'}
                  <button
                    type="button"
                    onClick={() => setApparentes(apparentes.filter((a) => a !== id))}
                    className="rounded-full p-0.5 hover:bg-blue-100"
                    aria-label={`Retirer ${titres.get(id) ?? 'ce concept'}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">Leurs réponses sont acceptées pour ce concept, et ils ne lui servent jamais de leurres.</p>
          </div>
        </div>

        {!valide && (manquants.length > 0 || !picto) && (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
            Pour valider ce concept, il manque : {[...(picto ? [] : ['le pictogramme']), ...manquants.map((m) => m.toLowerCase())].join(', ')}.
          </p>
        )}
        {erreur && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{erreur}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="submit" disabled={envoi !== null} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {envoi === 'enregistrer' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Enregistrer
          </button>
          {valide ? (
            <button type="button" onClick={() => enregistrer('brouillon')} disabled={envoi !== null} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50">
              <Undo2 className="h-4 w-4" />
              Repasser en brouillon
            </button>
          ) : (
            <button type="button" onClick={() => enregistrer('valide')} disabled={envoi !== null} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50">
              {envoi === 'etat' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
              Enregistrer et valider
            </button>
          )}
          {sujet.textes_origine && (
            <button type="button" onClick={retablir} disabled={envoi !== null} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 disabled:opacity-50">
              <RotateCcw className="h-4 w-4" />
              Rétablir le texte d&apos;origine
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
