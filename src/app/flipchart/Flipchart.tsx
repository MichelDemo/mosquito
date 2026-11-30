'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Camera, ChevronDown, Crop, ImagePlus, Loader2, Plus, Trash2 } from 'lucide-react'
import type { Analyse, Cadre } from '@/lib/flipchart/analyse'
import { decouper, type Feuille, preparerFeuille } from '@/lib/flipchart/image'
import Cadrage from './Cadrage'

// Du flipchart à la formation, en trois temps : photographier la feuille, relire les concepts
// que la lecture propose (titres, textes, cadre de chaque dessin), puis les importer.

const TEXTES = [
  ['k', 'Réponses acceptées, séparées par des virgules', 1],
  ['d', 'Définition en une phrase', 2],
  ['s', 'Mise en situation : la scène', 3],
  ['ok', 'Mise en situation : la bonne réaction', 2],
  ['ko1', 'Mise en situation : autre réaction 1', 2],
  ['ko2', 'Mise en situation : autre réaction 2', 2],
  ['w', 'Explication affichée après la réponse', 2],
  ['c', 'Défi de la semaine', 2],
] as const
type CleTexte = 't' | (typeof TEXTES)[number][0]

type Carte = Record<CleTexte, string> & {
  cle: number
  feuille: number
  cadre: Cadre | null
  /** Dessin découpé (PNG, data URL) : c'est lui qui sera enregistré. */
  dessin: string | null
  ouverte: boolean
}

type Bilan = { concepts: number; valides: number; sansDessin: number; formationId: string | null; messages: number }
type Props = { collections: string[]; formations: { id: string; nom: string; statut: string }[] }

const VIDE = { t: '', k: '', d: '', s: '', ok: '', ko1: '', ko2: '', w: '', c: '' }
const champ = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-base text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500'

function manques(carte: Carte): string[] {
  const liste: string[] = []
  if (!carte.dessin) liste.push('le dessin')
  if (!carte.t.trim()) liste.push('le titre')
  const vides = TEXTES.filter(([cle]) => !carte[cle].trim()).length
  if (vides > 0) liste.push(vides === 1 ? '1 texte' : `${vides} textes`)
  return liste
}

export default function Flipchart({ collections, formations }: Props) {
  const feuilles = useRef<Feuille[]>([])
  const prochaineCle = useRef(1)
  const [cartes, setCartes] = useState<Carte[]>([])
  const [lecture, setLecture] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [cadrage, setCadrage] = useState<number | null>(null)

  const [collection, setCollection] = useState('')
  const [destination, setDestination] = useState<'bibliotheque' | 'formation' | 'nouvelle'>(formations.length > 0 ? 'formation' : 'bibliotheque')
  const [formationId, setFormationId] = useState(formations[0]?.id ?? '')
  const [nomFormation, setNomFormation] = useState('')
  const [dateFormation, setDateFormation] = useState('')
  const [premierJour, setPremierJour] = useState(2)
  const [ecart, setEcart] = useState(7)
  const [valider, setValider] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [bilan, setBilan] = useState<Bilan | null>(null)

  async function lirePhoto(fichier: File | undefined) {
    if (!fichier) return
    setErreur(null)
    setBilan(null)
    try {
      setLecture('Préparation de la photo…')
      const feuille = await preparerFeuille(fichier)
      setLecture('Lecture de la feuille… Comptez une minute pour une feuille bien remplie.')
      const reponse = await fetch('/api/flipchart/analyser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: feuille.pourLecture, grille: feuille.pourReperage }),
      })
      const corps = await reponse.json().catch(() => null)
      if (!reponse.ok) throw new Error(corps?.error ?? 'La lecture de la photo a échoué.')
      const analyse = corps as Analyse
      if (analyse.concepts.length === 0) {
        throw new Error('Aucun concept lisible sur cette photo. Rapprochez-vous de la feuille, face à elle, sans reflet.')
      }
      feuilles.current.push(feuille)
      const rang = feuilles.current.length - 1
      setCartes((avant) => [
        ...avant,
        ...analyse.concepts.map(({ cadre, ...textes }) => ({
          ...textes,
          cle: prochaineCle.current++,
          feuille: rang,
          cadre,
          dessin: cadre ? decouper(feuille, cadre) : null,
          ouverte: false,
        })),
      ])
      setCollection((actuelle) => actuelle || analyse.theme)
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'La lecture de la photo a échoué.')
    } finally {
      setLecture(null)
    }
  }

  const modifier = (cle: number, changement: Partial<Carte>) =>
    setCartes((avant) => avant.map((c) => (c.cle === cle ? { ...c, ...changement } : c)))

  function ajouter() {
    setCartes((avant) => [
      ...avant,
      { ...VIDE, cle: prochaineCle.current++, feuille: feuilles.current.length - 1, cadre: null, dessin: null, ouverte: true },
    ])
  }

  async function importer() {
    setErreur(null)
    setEnvoi(true)
    try {
      const reponse = await fetch('/api/flipchart/importer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collection,
          valider,
          premier_jour: premierJour,
          ecart,
          destination:
            destination === 'formation'
              ? { type: 'formation', id: formationId }
              : destination === 'nouvelle'
                ? { type: 'nouvelle', nom: nomFormation, date: dateFormation || null }
                : { type: 'bibliotheque' },
          concepts: cartes.map((c) => ({ t: c.t, k: c.k, d: c.d, s: c.s, ok: c.ok, ko1: c.ko1, ko2: c.ko2, w: c.w, c: c.c, dessin: c.dessin })),
        }),
      })
      const corps = await reponse.json().catch(() => null)
      if (!reponse.ok) throw new Error(corps?.error ?? 'L’import a échoué. Rien n’a été enregistré.')
      setBilan(corps as Bilan)
      setCartes([])
      feuilles.current = []
      setCollection('')
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'L’import a échoué. Rien n’a été enregistré.')
    } finally {
      setEnvoi(false)
    }
  }

  const enCadrage = cartes.find((c) => c.cle === cadrage)
  const complets = cartes.filter((c) => manques(c).length === 0).length
  const versFormation = destination !== 'bibliotheque'

  const prise = (libelle: string, Icone: typeof Camera, appareil: boolean, principal: boolean) => (
    <label
      className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-semibold focus-within:ring-2 focus-within:ring-blue-500 ${
        principal ? 'bg-blue-600 text-white hover:bg-blue-700' : 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
      } ${lecture ? 'pointer-events-none opacity-50' : ''}`}
    >
      <Icone className="h-5 w-5" aria-hidden />
      {libelle}
      <input
        type="file"
        accept="image/*"
        {...(appareil ? { capture: 'environment' as const } : {})}
        disabled={lecture !== null}
        className="sr-only"
        onChange={(e) => {
          const fichier = e.target.files?.[0]
          e.target.value = ''
          void lirePhoto(fichier)
        }}
      />
    </label>
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="mx-auto max-w-2xl px-4 py-6">
        <Link href="/bibliotheque" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Bibliothèque
        </Link>
        <h1 className="mt-3 text-2xl font-bold text-gray-900">Importer un flipchart</h1>
        <p className="mt-1 text-sm text-gray-600">
          Photographiez la feuille : chaque dessin et son titre deviennent un concept, avec des textes proposés que vous
          retravaillez avant de les importer.
        </p>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          {prise(cartes.length > 0 ? 'Photographier une autre feuille' : 'Photographier la feuille', Camera, true, cartes.length === 0)}
          {prise('Choisir une image', ImagePlus, false, false)}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          La photo est envoyée à un service de lecture automatique, puis oubliée : seuls les dessins que vous importez sont conservés.
        </p>

        <div aria-live="polite">
          {lecture && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {lecture}
            </p>
          )}
        </div>
        {erreur && (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
            {erreur}
          </p>
        )}

        {bilan && (
          <div role="status" className="mt-4 rounded-xl border border-green-200 bg-green-50 px-4 py-4 text-sm text-green-900">
            <p className="font-semibold">
              {bilan.concepts} concept(s) importé(s), dont {bilan.valides} validé(s).
            </p>
            {bilan.concepts - bilan.valides > 0 && (
              <p className="mt-1">
                {bilan.concepts - bilan.valides} reste(nt) en brouillon{bilan.sansDessin > 0 ? ` (${bilan.sansDessin} sans dessin)` : ''} : un brouillon ne part pas
                en piqûre tant qu’il n’est pas validé dans sa fiche.
              </p>
            )}
            {bilan.formationId && <p className="mt-1">{bilan.messages} piqûre(s) planifiée(s) dans la formation.</p>}
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-medium">
              {bilan.formationId && (
                <Link href={`/formations/${bilan.formationId}`} className="underline">
                  Ouvrir la formation
                </Link>
              )}
              <Link href="/bibliotheque" className="underline">
                Voir la bibliothèque
              </Link>
            </p>
          </div>
        )}

        {cartes.length > 0 && (
          <>
            <h2 className="mt-8 text-lg font-semibold text-gray-900">
              {cartes.length} concept(s) à relire <span className="text-sm font-normal text-gray-500">· {complets} complet(s)</span>
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Vérifiez chaque dessin : s’il laisse voir une lettre du titre, touchez-le pour resserrer son cadre.
            </p>
            <ul className="mt-3 space-y-3">
              {cartes.map((carte, rang) => {
                const reste = manques(carte)
                return (
                  <li key={carte.cle} className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setCadrage(carte.cle)}
                        disabled={carte.feuille < 0}
                        aria-label={`Ajuster le cadre du dessin de ${carte.t || `concept ${rang + 1}`}`}
                        className="relative flex h-24 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white disabled:opacity-50"
                      >
                        {carte.dessin ? (
                          <img src={carte.dessin} alt="" className="h-full w-full object-contain" />
                        ) : (
                          <span className="px-1 text-center text-xs text-gray-500">Pas de dessin</span>
                        )}
                        <span className="absolute bottom-1 right-1 rounded-md bg-gray-900/75 p-1 text-white">
                          <Crop className="h-3.5 w-3.5" aria-hidden />
                        </span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <label className="block text-xs font-medium text-gray-600" htmlFor={`titre-${carte.cle}`}>
                          Titre du concept {rang + 1}
                        </label>
                        <input
                          id={`titre-${carte.cle}`}
                          value={carte.t}
                          onChange={(e) => modifier(carte.cle, { t: e.target.value })}
                          className={`${champ} mt-1 font-semibold`}
                        />
                        <p className={`mt-1 text-xs ${reste.length === 0 ? 'text-green-700' : 'text-amber-700'}`}>
                          {reste.length === 0 ? 'Complet' : `Il manque : ${reste.join(', ')}`}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        aria-expanded={carte.ouverte}
                        onClick={() => modifier(carte.cle, { ouverte: !carte.ouverte })}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
                      >
                        <ChevronDown className={`h-4 w-4 transition-transform ${carte.ouverte ? 'rotate-180' : ''}`} aria-hidden />
                        {carte.ouverte ? 'Replier les textes' : 'Retravailler les textes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCartes((avant) => avant.filter((c) => c.cle !== carte.cle))}
                        aria-label={`Retirer ${carte.t || `le concept ${rang + 1}`}`}
                        className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>

                    {carte.ouverte && (
                      <div className="mt-2 space-y-3 border-t border-gray-100 pt-3">
                        {TEXTES.map(([cle, libelle, lignes]) => (
                          <div key={cle}>
                            <label className="block text-xs font-medium text-gray-600" htmlFor={`${cle}-${carte.cle}`}>
                              {libelle}
                            </label>
                            <textarea
                              id={`${cle}-${carte.cle}`}
                              rows={lignes}
                              value={carte[cle]}
                              onChange={(e) => modifier(carte.cle, { [cle]: e.target.value })}
                              className={`${champ} mt-1`}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              onClick={ajouter}
              className="mt-3 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
            >
              <Plus className="h-4 w-4" aria-hidden /> Ajouter un concept que la lecture a manqué
            </button>

            <form
              className="mt-8 space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              onSubmit={(e) => {
                e.preventDefault()
                void importer()
              }}
            >
              <h2 className="text-lg font-semibold text-gray-900">Importer</h2>
              <div>
                <label className="block text-sm font-medium text-gray-700" htmlFor="collection">
                  Collection
                </label>
                <input
                  id="collection"
                  required
                  list="collections"
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                  className={`${champ} mt-1`}
                />
                <datalist id="collections">
                  {collections.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <p className="mt-1 text-xs text-gray-500">
                  Les faux choix d’un quiz viennent de la même collection : il lui faut au moins quatre concepts validés.
                </p>
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-gray-700">Destination</legend>
                <div className="mt-2 space-y-2 text-sm text-gray-800">
                  {(
                    [
                      ['formation', 'Une de mes formations', formations.length > 0],
                      ['nouvelle', 'Une nouvelle formation', true],
                      ['bibliotheque', 'La bibliothèque seulement', true],
                    ] as const
                  ).map(
                    ([valeur, libelle, possible]) =>
                      possible && (
                        <label key={valeur} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="destination"
                            checked={destination === valeur}
                            onChange={() => setDestination(valeur)}
                            className="h-4 w-4"
                          />
                          {libelle}
                        </label>
                      )
                  )}
                </div>
              </fieldset>

              {destination === 'formation' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700" htmlFor="formation">
                    Formation
                  </label>
                  <select id="formation" value={formationId} onChange={(e) => setFormationId(e.target.value)} className={`${champ} mt-1 bg-white`}>
                    {formations.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nom}
                        {f.statut === 'active' ? ' (active)' : ' (brouillon)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {destination === 'nouvelle' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-gray-700" htmlFor="nom-formation">
                      Nom de la formation
                    </label>
                    <input id="nom-formation" required value={nomFormation} onChange={(e) => setNomFormation(e.target.value)} className={`${champ} mt-1`} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700" htmlFor="date-formation">
                      Date de la formation
                    </label>
                    <input id="date-formation" type="date" value={dateFormation} onChange={(e) => setDateFormation(e.target.value)} className={`${champ} mt-1`} />
                  </div>
                  <p className="text-xs text-gray-500 sm:col-span-2">
                    Elle est créée en brouillon : ajoutez-y les participants, puis activez-la.
                  </p>
                </div>
              )}

              {versFormation && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gray-700" htmlFor="premier-jour">
                      Première piqûre, jours après la formation
                    </label>
                    <input
                      id="premier-jour"
                      type="number"
                      min={1}
                      max={365}
                      value={premierJour}
                      onChange={(e) => setPremierJour(Number(e.target.value))}
                      className={`${champ} mt-1`}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700" htmlFor="ecart">
                      Jours entre deux concepts
                    </label>
                    <input id="ecart" type="number" min={0} max={90} value={ecart} onChange={(e) => setEcart(Number(e.target.value))} className={`${champ} mt-1`} />
                  </div>
                  <p className="col-span-2 text-xs text-gray-500">
                    Chaque concept reçoit trois piqûres à pictogramme : la première au jour dit, puis environ un mois et trois mois plus tard. Tout se
                    modifie ensuite dans l’onglet Planning.
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input type="checkbox" checked={valider} onChange={(e) => setValider(e.target.checked)} className="mt-0.5 h-4 w-4" />
                <span>
                  J’ai relu les concepts complets : les valider à l’import ({complets} sur {cartes.length}).
                  <span className="block text-xs text-gray-500">Sinon tout arrive en brouillon, et rien ne part aux participants avant validation.</span>
                </span>
              </label>

              <button
                type="submit"
                disabled={envoi}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-base font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {envoi && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                Importer {cartes.length} concept(s)
              </button>
            </form>
          </>
        )}
      </div>

      {enCadrage && feuilles.current[enCadrage.feuille] && (
        <Cadrage
          titre={enCadrage.t}
          photo={feuilles.current[enCadrage.feuille].apercu}
          cadre={enCadrage.cadre}
          onFermer={() => setCadrage(null)}
          onValider={(cadre) => {
            modifier(enCadrage.cle, { cadre, dessin: cadre ? decouper(feuilles.current[enCadrage.feuille], cadre) : null })
            setCadrage(null)
          }}
        />
      )}
    </div>
  )
}
