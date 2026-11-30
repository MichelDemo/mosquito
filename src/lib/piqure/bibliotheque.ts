import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm'
import { db } from '@/db'
import { pictos, type TextesConcept, textes_interface, topics, topics_apparentes, topics_historique } from '@/db/schema'
import { textesEnregistres } from './donnees'
import type { FichierPicto } from './svg'
import { CLES_TEXTES, fusionnerTextes, TEXTES_PAR_DEFAUT } from './textes'

// Import et export d'une bibliothèque de concepts au format JSON du prototype
// « Test des piqûres de rappel » (bouton « Copier tous les textes ») :
//   { concepts: [{ t, k, d, s, ok, ko1, ko2, w, c }], interface: { qA, … } }
// plus, en option, `apparentes` : des paires de rangs (à partir de 0) de concepts proches.

export type FichierBibliotheque = {
  concepts: TextesConcept[]
  interface?: Record<string, string>
  apparentes?: [number, number][]
}

const CLES_CONCEPT = ['t', 'k', 'd', 's', 'ok', 'ko1', 'ko2', 'w', 'c'] as const
const MAX_CONCEPTS = 200

/** Colonnes d'un sujet à partir des textes d'un concept. */
export function colonnesDuConcept(c: TextesConcept) {
  return {
    titre: c.t,
    reponses_acceptees: c.k,
    definition: c.d,
    situation: c.s,
    reaction_ok: c.ok,
    reaction_ko1: c.ko1,
    reaction_ko2: c.ko2,
    explication: c.w,
    defi: c.c,
  }
}

export function lireBibliotheque(json: unknown): { ok: true; bibliotheque: FichierBibliotheque } | { ok: false; erreur: string } {
  const racine = json as { concepts?: unknown; interface?: unknown; apparentes?: unknown } | null
  if (!racine || typeof racine !== 'object' || !Array.isArray(racine.concepts) || racine.concepts.length === 0) {
    return { ok: false, erreur: 'Le fichier ne contient pas de liste « concepts ».' }
  }
  if (racine.concepts.length > MAX_CONCEPTS) {
    return { ok: false, erreur: `Une bibliothèque contient au plus ${MAX_CONCEPTS} concepts.` }
  }

  const concepts: TextesConcept[] = []
  for (let i = 0; i < racine.concepts.length; i++) {
    const brut: unknown = racine.concepts[i]
    const c = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
    const concept = Object.fromEntries(
      CLES_CONCEPT.map((cle) => [cle, typeof c[cle] === 'string' ? (c[cle] as string).trim() : ''])
    ) as TextesConcept
    if (!concept.t) return { ok: false, erreur: `Le concept n° ${i + 1} n’a pas de titre (champ « t »).` }
    concepts.push(concept)
  }

  const interfaceLue: Record<string, string> = {}
  if (racine.interface && typeof racine.interface === 'object') {
    for (const cle of CLES_TEXTES) {
      const valeur = (racine.interface as Record<string, unknown>)[cle]
      if (typeof valeur === 'string' && valeur.trim()) interfaceLue[cle] = valeur.trim()
    }
  }

  const apparentes: [number, number][] = []
  if (Array.isArray(racine.apparentes)) {
    for (const paire of racine.apparentes) {
      const [a, b] = Array.isArray(paire) ? paire : []
      const valide = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < concepts.length
      if (!valide(a) || !valide(b) || a === b) {
        return { ok: false, erreur: 'Une paire de concepts apparentés désigne un rang qui n’existe pas.' }
      }
      apparentes.push([a, b])
    }
  }
  return { ok: true, bibliotheque: { concepts, interface: interfaceLue, apparentes } }
}

/** Range une paire dans le sens attendu par la table (plus petit id d'abord). */
export function paire(a: string, b: string) {
  return a < b ? { topic_a_id: a, topic_b_id: b } : { topic_a_id: b, topic_b_id: a }
}

export type BilanImport = { crees: number; remplaces: number; apparentes: number; textes: number }

/**
 * Importe une bibliothèque dans une collection. Tous les concepts arrivent en « brouillon » :
 * rien ne part aux participants tant qu'ils n'ont pas été validés un par un.
 * Si la collection existe déjà, l'import est refusé, sauf `remplacer` : les concepts de même
 * rang reçoivent alors les nouveaux textes et repassent en brouillon.
 */
export async function importerBibliotheque(
  collection: string,
  bibliotheque: FichierBibliotheque,
  options: { remplacer: boolean; avecInterface: boolean; auteurId: string }
): Promise<{ ok: true; bilan: BilanImport } | { ok: false; erreur: string }> {
  return db.transaction(async (tx) => {
    const existants = await tx
      .select({ id: topics.id, ordre: topics.ordre })
      .from(topics)
      .where(eq(topics.collection, collection))
    if (existants.length > 0 && !options.remplacer) {
      return {
        ok: false as const,
        erreur: `La collection « ${collection} » contient déjà ${existants.length} concept(s). Cochez « Remplacer les textes » pour les mettre à jour.`,
      }
    }
    const parOrdre = new Map(existants.map((e) => [e.ordre, e.id]))

    const ids: string[] = []
    let crees = 0
    for (let i = 0; i < bibliotheque.concepts.length; i++) {
      const concept = bibliotheque.concepts[i]
      const valeurs = { ...colonnesDuConcept(concept), etat_textes: 'brouillon', textes_origine: concept }
      const existant = parOrdre.get(i + 1)
      if (existant) {
        await tx.update(topics).set({ ...valeurs, updated_at: new Date().toISOString() }).where(eq(topics.id, existant))
        ids.push(existant)
      } else {
        const [cree] = await tx
          .insert(topics)
          .values({ ...valeurs, collection, ordre: i + 1 })
          .returning({ id: topics.id })
        ids.push(cree.id)
        crees++
      }
    }
    await tx
      .insert(topics_historique)
      .values(ids.map((id) => ({ topic_id: id, auteur_id: options.auteurId, champ: 'Import de la bibliothèque' })))

    const paires = (bibliotheque.apparentes ?? []).map(([a, b]) => paire(ids[a], ids[b]))
    if (paires.length > 0) {
      await tx
        .delete(topics_apparentes)
        .where(or(inArray(topics_apparentes.topic_a_id, ids), inArray(topics_apparentes.topic_b_id, ids)))
      await tx.insert(topics_apparentes).values(paires).onConflictDoNothing()
    }

    // Textes de l'interface : valeurs globales. Un texte identique au défaut n'est pas enregistré.
    let textes = 0
    if (options.avecInterface) {
      for (const [cle, valeur] of Object.entries(bibliotheque.interface ?? {})) {
        await tx.delete(textes_interface).where(and(isNull(textes_interface.formation_id), eq(textes_interface.cle, cle)))
        if (valeur !== TEXTES_PAR_DEFAUT[cle as keyof typeof TEXTES_PAR_DEFAUT]) {
          await tx.insert(textes_interface).values({ cle, valeur })
          textes++
        }
      }
    }
    return {
      ok: true as const,
      bilan: { crees, remplaces: ids.length - crees, apparentes: paires.length, textes },
    }
  })
}

/** Exporte une collection au même format : l'export d'une instance s'importe dans une autre. */
export async function exporterBibliotheque(collection: string): Promise<FichierBibliotheque | null> {
  const concepts = await db
    .select()
    .from(topics)
    .where(eq(topics.collection, collection))
    .orderBy(asc(topics.ordre), asc(topics.titre))
  if (concepts.length === 0) return null

  const ids = concepts.map((c) => c.id)
  const rang = new Map(ids.map((id, i) => [id, i]))
  const paires = await db
    .select()
    .from(topics_apparentes)
    .where(and(inArray(topics_apparentes.topic_a_id, ids), inArray(topics_apparentes.topic_b_id, ids)))

  return {
    concepts: concepts.map((c) => ({
      t: c.titre,
      k: c.reponses_acceptees ?? '',
      d: c.definition ?? '',
      s: c.situation ?? '',
      ok: c.reaction_ok ?? '',
      ko1: c.reaction_ko1 ?? '',
      ko2: c.reaction_ko2 ?? '',
      w: c.explication ?? '',
      c: c.defi ?? '',
    })),
    interface: fusionnerTextes(await textesEnregistres(null)),
    apparentes: paires
      .map((p) => [rang.get(p.topic_a_id)!, rang.get(p.topic_b_id)!].sort((a, b) => a - b) as [number, number])
      .sort((x, y) => x[0] - y[0] || x[1] - y[1]),
  }
}

/**
 * Enregistre le dessin d'un concept. Une nouvelle version « sans libellé » crée une nouvelle
 * ligne (donc une nouvelle adresse, les navigateurs gardant l'ancienne en cache) et garde la
 * version « avec libellé » déjà en place.
 */
export async function enregistrerPicto(
  topicId: string,
  fichiers: { sans?: FichierPicto; avec?: FichierPicto; origine?: string }
): Promise<{ ok: true } | { ok: false; erreur: string }> {
  return db.transaction(async (tx) => {
    const [existant] = await tx.select().from(pictos).where(eq(pictos.topic_id, topicId)).limit(1)
    if (!fichiers.sans && !existant) {
      return { ok: false as const, erreur: 'Importez d’abord la version sans libellé.' }
    }
    if (fichiers.sans) {
      if (existant) await tx.delete(pictos).where(eq(pictos.id, existant.id))
      await tx.insert(pictos).values({
        topic_id: topicId,
        sans_libelle: fichiers.sans.contenu,
        format: fichiers.sans.format,
        avec_libelle: fichiers.avec?.contenu ?? existant?.avec_libelle ?? null,
        format_avec: fichiers.avec?.format ?? existant?.format_avec ?? null,
        origine: fichiers.origine ?? existant?.origine ?? null,
      })
    } else if (fichiers.avec && existant) {
      await tx
        .update(pictos)
        .set({ avec_libelle: fichiers.avec.contenu, format_avec: fichiers.avec.format })
        .where(eq(pictos.id, existant.id))
    }
    return { ok: true as const }
  })
}
