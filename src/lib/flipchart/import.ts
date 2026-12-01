import { and, eq, max } from 'drizzle-orm'
import { db } from '@/db'
import {
  envois_participants,
  formation_topics,
  formations,
  messages_planifies,
  participants,
  pictos,
  type TextesConcept,
  topics,
  topics_historique,
} from '@/db/schema'
import { colonnesDuConcept } from '@/lib/piqure/bibliotheque'
import { champsManquants } from '@/lib/piqure/support'
import { preparerPicto } from '@/lib/piqure/svg'
import { isUuid } from '@/lib/uuid'

// Import des concepts relus depuis une photo de flipchart : ils entrent dans une collection de
// la bibliothèque, avec leur dessin, et peuvent être planifiés dans une formation.

export const MAX_CONCEPTS_PAR_IMPORT = 30
export const MAX_SUJETS_PAR_FORMATION = 15
export const MAX_MESSAGES_PAR_FORMATION = 45
const RELANCES = 3
const CLES = ['t', 'k', 'd', 's', 'ok', 'ko1', 'ko2', 'w', 'c'] as const

export type Destination =
  | { type: 'bibliotheque' }
  | { type: 'formation'; id: string }
  | { type: 'nouvelle'; nom: string; date: string | null }

import type { FichierPicto } from '@/lib/piqure/svg'

/** `dessin` : montré pendant le quiz, sans rien qui le nomme. `dessinTitre` : le même, avec son titre. */
export type ConceptAImporter = TextesConcept & { dessin: FichierPicto | null; dessinTitre: FichierPicto | null }

export type DemandeImport = {
  collection: string
  valider: boolean
  destination: Destination
  /** Première piqûre du premier concept, en jours après la formation. */
  premierJour: number
  /** Jours entre les premières piqûres de deux concepts successifs. */
  ecart: number
  concepts: ConceptAImporter[]
}

const entier = (v: unknown, defaut: number, min: number, maxi: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= maxi ? v : defaut

/**
 * Dessin envoyé par l'écran : un PNG (data URL) découpé dans la photo, ou le SVG du redessin
 * « sketchnote ». Le SVG est reconstruit par la liste blanche des pictogrammes, comme tout SVG importé.
 */
function lireDessin(valeur: unknown, sansLibelle: boolean): FichierPicto | null | 'illisible' {
  if (typeof valeur !== 'string' || !valeur) return null
  const png = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(valeur)
  const octets = png ? Buffer.from(png[1], 'base64') : valeur.startsWith('<svg') ? Buffer.from(valeur, 'utf8') : null
  const fichier = octets ? preparerPicto(octets, { sansLibelle }) : null
  if (!fichier || 'erreur' in fichier || (png && fichier.format !== 'png')) return 'illisible'
  return fichier
}

/** Corps de la requête → demande d'import, ou le message d'erreur à montrer au formateur. */
export function lireDemande(json: unknown): { ok: true; demande: DemandeImport } | { ok: false; erreur: string } {
  const corps = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  const collection = typeof corps.collection === 'string' ? corps.collection.replace(/\s+/g, ' ').trim() : ''
  if (!collection) return { ok: false, erreur: 'Donnez un nom à la collection.' }
  if (collection.length > 80) return { ok: false, erreur: 'Le nom de la collection dépasse 80 caractères.' }

  if (!Array.isArray(corps.concepts) || corps.concepts.length === 0) {
    return { ok: false, erreur: 'Aucun concept à importer.' }
  }
  if (corps.concepts.length > MAX_CONCEPTS_PAR_IMPORT) {
    return { ok: false, erreur: `Un import contient au plus ${MAX_CONCEPTS_PAR_IMPORT} concepts.` }
  }

  const concepts: ConceptAImporter[] = []
  for (let i = 0; i < corps.concepts.length; i++) {
    const brut: unknown = corps.concepts[i]
    const c = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
    const textes = Object.fromEntries(
      CLES.map((cle) => [cle, typeof c[cle] === 'string' ? (c[cle] as string).trim() : ''])
    ) as TextesConcept
    if (!textes.t) return { ok: false, erreur: `Le concept n° ${i + 1} n’a pas de titre.` }

    const dessin = lireDessin(c.dessin, true)
    const dessinTitre = lireDessin(c.dessin_titre, false)
    if (dessin === 'illisible' || dessinTitre === 'illisible') {
      return { ok: false, erreur: `Le dessin de « ${textes.t} » est illisible ou trop lourd. Réduisez son cadre.` }
    }
    concepts.push({ ...textes, dessin, dessinTitre: dessin ? dessinTitre : null })
  }
  const titres = concepts.map((c) => c.t.toLowerCase())
  const doublon = titres.find((t, i) => titres.indexOf(t) !== i)
  if (doublon) return { ok: false, erreur: `Deux concepts portent le même titre (« ${doublon} »).` }

  const d = (corps.destination && typeof corps.destination === 'object' ? corps.destination : {}) as Record<string, unknown>
  let destination: Destination
  if (d.type === 'formation') {
    if (!isUuid(d.id)) return { ok: false, erreur: 'Choisissez une formation.' }
    destination = { type: 'formation', id: d.id as string }
  } else if (d.type === 'nouvelle') {
    const nom = typeof d.nom === 'string' ? d.nom.trim() : ''
    if (!nom) return { ok: false, erreur: 'Donnez un nom à la nouvelle formation.' }
    const date = typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : null
    destination = { type: 'nouvelle', nom, date }
  } else {
    destination = { type: 'bibliotheque' }
  }
  if (destination.type !== 'bibliotheque' && concepts.length > MAX_SUJETS_PAR_FORMATION) {
    return { ok: false, erreur: `Une formation contient au plus ${MAX_SUJETS_PAR_FORMATION} sujets.` }
  }

  return {
    ok: true,
    demande: {
      collection,
      valider: corps.valider === true,
      destination,
      premierJour: entier(corps.premier_jour, 2, 1, 365),
      ecart: entier(corps.ecart, 7, 0, 90),
      concepts,
    },
  }
}

/** Un concept est validé à l'import si le formateur l'a demandé et que rien ne lui manque. */
export function etatALImport(concept: ConceptAImporter, valider: boolean): 'valide' | 'brouillon' {
  return valider && concept.dessin && champsManquants(colonnesDuConcept(concept)).length === 0 ? 'valide' : 'brouillon'
}

/** Jours après la formation des trois piqûres d'un concept : J, puis un et trois mois plus tard. */
export function joursDesRelances(base: number, hasard: () => number = Math.random): number[] {
  const entre = (min: number, maxi: number) => Math.floor(hasard() * (maxi - min + 1)) + min
  return [base, base + entre(30, 45), base + entre(90, 120)]
}

export type BilanFlipchart = {
  concepts: number
  valides: number
  sansDessin: number
  formationId: string | null
  messages: number
}

class Refus extends Error {}

export async function importerFlipchart(
  demande: DemandeImport,
  auteurId: string
): Promise<{ ok: true; bilan: BilanFlipchart } | { ok: false; erreur: string }> {
  try {
    const bilan = await db.transaction(async (tx) => {
      // 1. Les concepts, à la suite de ceux que la collection contient déjà.
      const existants = await tx
        .select({ titre: topics.titre, ordre: topics.ordre })
        .from(topics)
        .where(eq(topics.collection, demande.collection))
      const pris = new Set(existants.map((e) => e.titre.toLowerCase()))
      const dejaLa = demande.concepts.find((c) => pris.has(c.t.toLowerCase()))
      if (dejaLa) {
        throw new Refus(`La collection « ${demande.collection} » contient déjà un concept « ${dejaLa.t} ». Renommez-le ou retirez-le.`)
      }
      let ordre = existants.reduce((m, e) => Math.max(m, e.ordre ?? 0), 0)

      const ids: string[] = []
      let valides = 0
      for (const concept of demande.concepts) {
        const { dessin, dessinTitre, ...textes } = concept
        const etat = etatALImport(concept, demande.valider)
        if (etat === 'valide') valides++
        const [cree] = await tx
          .insert(topics)
          .values({
            ...colonnesDuConcept(textes),
            collection: demande.collection,
            ordre: ++ordre,
            etat_textes: etat,
            textes_origine: textes,
          })
          .returning({ id: topics.id })
        ids.push(cree.id)
        if (dessin) {
          await tx.insert(pictos).values({
            topic_id: cree.id,
            sans_libelle: dessin.contenu,
            format: dessin.format,
            avec_libelle: dessinTitre?.contenu ?? null,
            format_avec: dessinTitre?.format ?? null,
            origine: dessin.format === 'svg' ? 'Flipchart redessiné' : 'Photo de flipchart',
          })
        }
      }
      await tx
        .insert(topics_historique)
        .values(ids.map((id) => ({ topic_id: id, auteur_id: auteurId, champ: 'Import depuis un flipchart' })))

      const base = { concepts: ids.length, valides, sansDessin: demande.concepts.filter((c) => !c.dessin).length }
      if (demande.destination.type === 'bibliotheque') return { ...base, formationId: null, messages: 0 }

      // 2. La formation : une nouvelle, en brouillon, ou une formation du formateur.
      let formation: { id: string; statut: string }
      if (demande.destination.type === 'nouvelle') {
        ;[formation] = await tx
          .insert(formations)
          .values({ nom: demande.destination.nom, date_formation: demande.destination.date, formateur_id: auteurId, statut: 'brouillon' })
          .returning({ id: formations.id, statut: formations.statut })
      } else {
        ;[formation] = await tx
          .select({ id: formations.id, statut: formations.statut })
          .from(formations)
          .where(and(eq(formations.id, demande.destination.id), eq(formations.formateur_id, auteurId)))
          .limit(1)
        if (!formation) throw new Refus('Formation introuvable.')
        if (formation.statut === 'terminee') throw new Refus('Cette formation est terminée : choisissez-en une autre.')
      }

      const [sujets] = await tx
        .select({ nombre: max(formation_topics.ordre) })
        .from(formation_topics)
        .where(eq(formation_topics.formation_id, formation.id))
      const nbSujets = await tx.$count(formation_topics, eq(formation_topics.formation_id, formation.id))
      if (nbSujets + ids.length > MAX_SUJETS_PAR_FORMATION) {
        throw new Refus(
          `Cette formation a déjà ${nbSujets} sujet(s) : elle ne peut en recevoir que ${MAX_SUJETS_PAR_FORMATION - nbSujets} de plus (maximum ${MAX_SUJETS_PAR_FORMATION}).`
        )
      }
      const nbMessages = await tx.$count(messages_planifies, eq(messages_planifies.formation_id, formation.id))
      if (nbMessages + ids.length * RELANCES > MAX_MESSAGES_PAR_FORMATION) {
        throw new Refus(
          `Cette formation a déjà ${nbMessages} message(s) planifié(s) : il n’y a plus la place pour ${ids.length * RELANCES} de plus (maximum ${MAX_MESSAGES_PAR_FORMATION}).`
        )
      }

      await tx.insert(formation_topics).values(
        ids.map((id, i) => ({ formation_id: formation.id, topic_id: id, ordre: (sujets?.nombre ?? 0) + i + 1, support: 'picto' }))
      )

      // 3. Trois piqûres par concept, comme à la création d'une formation.
      const [dernier] = await tx
        .select({ numero: max(messages_planifies.numero_ordre) })
        .from(messages_planifies)
        .where(eq(messages_planifies.formation_id, formation.id))
      let numero = dernier?.numero ?? 0
      const messages = ids.flatMap((id, i) =>
        joursDesRelances(demande.premierJour + i * demande.ecart).map((jours, r) => ({
          formation_id: formation.id,
          topic_id: id,
          numero_ordre: ++numero,
          type_planification: 'delai_relatif',
          jours_apres_formation: jours,
          statut: 'en_attente',
          relance_numero: r + 1,
        }))
      )
      const crees = await tx.insert(messages_planifies).values(messages).returning({ id: messages_planifies.id })

      // Formation déjà active : ses participants attendent aussi ces nouvelles piqûres.
      if (formation.statut === 'active') {
        const inscrits = await tx.select({ id: participants.id }).from(participants).where(eq(participants.formation_id, formation.id))
        if (inscrits.length > 0) {
          await tx.insert(envois_participants).values(
            crees.flatMap((m) => inscrits.map((p) => ({ message_id: m.id, participant_id: p.id, statut: 'en_attente' })))
          )
        }
      }
      return { ...base, formationId: formation.id, messages: crees.length }
    })
    return { ok: true, bilan }
  } catch (err) {
    if (err instanceof Refus) return { ok: false, erreur: err.message }
    throw err
  }
}
