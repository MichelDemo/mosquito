'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Upload, X } from 'lucide-react'

// Import d'une bibliothèque de concepts : le fichier JSON exporté du prototype (ou d'une autre
// instance), puis les dessins, rattachés à chaque concept par le numéro en tête de leur nom.
// Tout arrive en brouillon ; rien ne part aux participants avant validation.

type Ignore = { fichier: string; raison: string }

export default function ImportBibliotheque({ collections }: { collections: string[] }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [collection, setCollection] = useState('')
  const [json, setJson] = useState<File | null>(null)
  const [sans, setSans] = useState<File[]>([])
  const [avec, setAvec] = useState<File[]>([])
  const [remplacer, setRemplacer] = useState(false)
  const [avecInterface, setAvecInterface] = useState(true)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [bilan, setBilan] = useState<{ lignes: string[]; ignores: Ignore[] } | null>(null)

  function fermer() {
    setOuvert(false)
    setErreur(null)
    setBilan(null)
    setJson(null)
    setSans([])
    setAvec([])
  }

  async function envoyerPictos(fichiers: File[], version: 'sans' | 'avec') {
    const formulaire = new FormData()
    formulaire.set('collection', collection.trim())
    formulaire.set('version', version)
    fichiers.forEach((f) => formulaire.append('fichiers', f))
    const res = await fetch('/api/bibliotheque/pictos', { method: 'POST', body: formulaire })
    const donnees = await res.json()
    if (!res.ok) throw new Error(donnees.error ?? 'L’import des pictogrammes a échoué.')
    return donnees as { importes: number; ignores: Ignore[] }
  }

  async function importer(e: React.FormEvent) {
    e.preventDefault()
    setErreur(null)
    setBilan(null)
    if (!collection.trim()) return setErreur('Donnez un nom à la collection.')
    if (!json && sans.length === 0 && avec.length === 0) return setErreur('Choisissez un fichier JSON ou des pictogrammes.')

    setEnvoi(true)
    const lignes: string[] = []
    const ignores: Ignore[] = []
    try {
      if (json) {
        let bibliotheque: unknown
        try {
          bibliotheque = JSON.parse(await json.text())
        } catch {
          throw new Error('Le fichier choisi n’est pas un JSON valide.')
        }
        const res = await fetch('/api/bibliotheque', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ collection: collection.trim(), bibliotheque, remplacer, avecInterface }),
        })
        const donnees = await res.json()
        if (!res.ok) throw new Error(donnees.error ?? 'L’import a échoué.')
        lignes.push(
          `${donnees.crees} concept(s) créé(s), ${donnees.remplaces} mis à jour, tous en brouillon.`,
          `${donnees.apparentes} paire(s) de concepts apparentés, ${donnees.textes} texte(s) d’interface modifié(s).`
        )
      }
      if (sans.length > 0) {
        const r = await envoyerPictos(sans, 'sans')
        lignes.push(`${r.importes} pictogramme(s) sans libellé importé(s).`)
        ignores.push(...r.ignores)
      }
      if (avec.length > 0) {
        const r = await envoyerPictos(avec, 'avec')
        lignes.push(`${r.importes} pictogramme(s) avec libellé importé(s).`)
        ignores.push(...r.ignores)
      }
      setBilan({ lignes, ignores })
      router.refresh()
    } catch (err) {
      // Ce qui a réussi avant l'erreur est déjà enregistré : on le dit aussi.
      if (lignes.length > 0) setBilan({ lignes, ignores })
      setErreur(err instanceof Error ? err.message : 'L’import a échoué.')
      router.refresh()
    } finally {
      setEnvoi(false)
    }
  }

  const champ = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
  const fichier = 'block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200'
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
      >
        <Upload className="h-4 w-4" />
        Importer une bibliothèque
      </button>

      {ouvert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900">Importer une bibliothèque</h2>
              <button type="button" onClick={fermer} className="p-1.5 text-gray-400 hover:text-gray-600" aria-label="Fermer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={importer} className="px-6 py-5 space-y-4">
              <div>
                <label htmlFor="import-collection" className="block text-sm font-medium text-gray-700 mb-1">
                  Collection <span className="text-red-500">*</span>
                </label>
                <input
                  id="import-collection"
                  list="collections-existantes"
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                  placeholder="Ex : Gestion de conflits"
                  className={champ}
                />
                <datalist id="collections-existantes">
                  {collections.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="import-json" className="block text-sm font-medium text-gray-700 mb-1">
                  Concepts et textes (fichier JSON)
                </label>
                <input id="import-json" type="file" accept=".json,application/json" onChange={(e) => setJson(e.target.files?.[0] ?? null)} className={fichier} />
                <p className="mt-1 text-xs text-gray-500">L&apos;export « Copier tous les textes » du prototype, ou l&apos;export d&apos;une collection.</p>
                <label className="mt-2 flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={avecInterface} onChange={(e) => setAvecInterface(e.target.checked)} className="mt-0.5" />
                  Importer aussi les textes de l&apos;interface (valeurs globales)
                </label>
                <label className="mt-1 flex items-start gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={remplacer} onChange={(e) => setRemplacer(e.target.checked)} className="mt-0.5" />
                  Remplacer les textes si la collection existe déjà (ses concepts repassent en brouillon)
                </label>
              </div>

              <div>
                <label htmlFor="import-sans" className="block text-sm font-medium text-gray-700 mb-1">
                  Pictogrammes sans libellé (SVG ou PNG)
                </label>
                <input id="import-sans" type="file" multiple accept=".svg,.png,image/svg+xml,image/png" onChange={(e) => setSans(Array.from(e.target.files ?? []))} className={fichier} />
              </div>
              <div>
                <label htmlFor="import-avec" className="block text-sm font-medium text-gray-700 mb-1">
                  Pictogrammes avec libellé <span className="text-gray-400 font-normal">(optionnel)</span>
                </label>
                <input id="import-avec" type="file" multiple accept=".svg,.png,image/svg+xml,image/png" onChange={(e) => setAvec(Array.from(e.target.files ?? []))} className={fichier} />
                <p className="mt-1 text-xs text-gray-500">
                  Chaque dessin va au concept dont il porte le numéro : « 07-citer-l-objectif.svg » va au concept n° 7.
                </p>
              </div>

              {bilan && (
                <div className="text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg px-4 py-3 space-y-1">
                  {bilan.lignes.map((l) => (
                    <p key={l}>{l}</p>
                  ))}
                  {bilan.ignores.length > 0 && (
                    <div className="pt-1 text-amber-800">
                      <p className="font-medium">{bilan.ignores.length} fichier(s) ignoré(s) :</p>
                      <ul className="list-disc pl-5">
                        {bilan.ignores.map((i) => (
                          <li key={i.fichier}>
                            {i.fichier} — {i.raison}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {erreur && <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">{erreur}</div>}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={fermer} className="px-4 py-2 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50">
                  {bilan ? 'Fermer' : 'Annuler'}
                </button>
                <button type="submit" disabled={envoi} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
                  {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {envoi ? 'Import…' : 'Importer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
