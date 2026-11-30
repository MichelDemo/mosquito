import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { db } from '@/db'
import { pictos, textes_interface, topics, topics_apparentes } from '@/db/schema'
import type { DonneesQuiz } from './parcours'
import { referencesDuConcept } from './reconnaissance'
import { fusionnerTextes, type TextesInterface } from './textes'
import { cleOpaque, melanger, tirerLeurres } from './tirage'

/** Concepts déclarés apparentés à celui-ci (la paire est rangée dans un seul sens). */
export async function idsApparentes(topicId: string): Promise<string[]> {
  const paires = await db
    .select()
    .from(topics_apparentes)
    .where(or(eq(topics_apparentes.topic_a_id, topicId), eq(topics_apparentes.topic_b_id, topicId)))
  return paires.map((p) => (p.topic_a_id === topicId ? p.topic_b_id : p.topic_a_id))
}

/**
 * Tout ce qu'il faut pour jouer le quiz d'un concept. `graine` fige le tirage des leurres et
 * l'ordre des choix (l'id de l'envoi pour un participant). Renvoie null si le concept n'a pas
 * de pictogramme.
 *
 * Les leurres sont d'autres concepts de la même collection, hors concepts apparentés. Seuls
 * les concepts validés servent de leurres aux participants ; l'aperçu du back-office accepte
 * aussi les brouillons, pour pouvoir tester une bibliothèque avant de la valider.
 */
export async function chargerDonneesQuiz(
  topicId: string,
  graine: string,
  options: { leurresEnBrouillon?: boolean } = {}
): Promise<DonneesQuiz | null> {
  const [concept] = await db
    .select({
      id: topics.id,
      titre: topics.titre,
      collection: topics.collection,
      reponses_acceptees: topics.reponses_acceptees,
      definition: topics.definition,
      situation: topics.situation,
      reaction_ok: topics.reaction_ok,
      reaction_ko1: topics.reaction_ko1,
      reaction_ko2: topics.reaction_ko2,
      explication: topics.explication,
      defi: topics.defi,
      pictoId: pictos.id,
    })
    .from(topics)
    .innerJoin(pictos, eq(pictos.topic_id, topics.id))
    .where(eq(topics.id, topicId))
    .limit(1)
  if (!concept) return null

  const apparentes = await idsApparentes(topicId)
  const [prochesTextes, candidats] = await Promise.all([
    apparentes.length
      ? db
          .select({ titre: topics.titre, reponses_acceptees: topics.reponses_acceptees })
          .from(topics)
          .where(inArray(topics.id, apparentes))
      : [],
    db
      .select({ id: topics.id, titre: topics.titre, pictoId: pictos.id })
      .from(topics)
      .innerJoin(pictos, eq(pictos.topic_id, topics.id))
      .where(
        and(
          ne(topics.id, topicId),
          concept.collection === null ? isNull(topics.collection) : eq(topics.collection, concept.collection),
          options.leurresEnBrouillon ? undefined : eq(topics.etat_textes, 'valide')
        )
      ),
  ])

  const leurres = tirerLeurres(
    candidats.filter((c) => !apparentes.includes(c.id)),
    3,
    graine,
    (c) => c.id
  )
  const choix = [{ id: concept.id, titre: concept.titre, pictoId: concept.pictoId }, ...leurres]

  return {
    concept: {
      id: concept.id,
      titre: concept.titre,
      definition: concept.definition ?? '',
      situation: concept.situation ?? '',
      explication: concept.explication ?? '',
      defi: concept.defi ?? '',
      pictoId: concept.pictoId,
    },
    references: [
      ...referencesDuConcept(concept.titre, concept.reponses_acceptees),
      ...prochesTextes.flatMap((p) => referencesDuConcept(p.titre, p.reponses_acceptees)),
    ],
    titres: melanger(choix, `${graine}:titres`, (c) => c.id).map(({ id, titre }) => ({ id, titre })),
    pictos: melanger(choix, `${graine}:pictos`, (c) => c.pictoId).map((c) => c.pictoId),
    reactions: melanger(
      [
        { nom: 'ok', texte: concept.reaction_ok ?? '', bonne: true },
        { nom: 'ko1', texte: concept.reaction_ko1 ?? '', bonne: false },
        { nom: 'ko2', texte: concept.reaction_ko2 ?? '', bonne: false },
      ],
      `${graine}:reactions`,
      (r) => r.nom
    ).map((r) => ({ cle: cleOpaque(graine, r.nom), texte: r.texte, bonne: r.bonne })),
  }
}

/** La mise en situation ne se joue que si ses cinq textes existent. */
export function situationJouable(quiz: DonneesQuiz): boolean {
  return Boolean(
    quiz.concept.situation.trim() &&
      quiz.concept.explication.trim() &&
      quiz.reactions.length === 3 &&
      quiz.reactions.every((r) => r.texte.trim())
  )
}

/** Valeurs enregistrées des textes de l'interface : globales (formationId null) ou d'une formation. */
export async function textesEnregistres(formationId: string | null): Promise<Record<string, string>> {
  const lignes = await db
    .select({ cle: textes_interface.cle, valeur: textes_interface.valeur })
    .from(textes_interface)
    .where(formationId === null ? isNull(textes_interface.formation_id) : eq(textes_interface.formation_id, formationId))
  return Object.fromEntries(lignes.map((l) => [l.cle, l.valeur]))
}

/** Textes de l'interface tels qu'un participant de cette formation les voit. */
export async function chargerTextes(formationId: string | null): Promise<TextesInterface> {
  const [globaux, surcharge] = await Promise.all([
    textesEnregistres(null),
    formationId ? textesEnregistres(formationId) : {},
  ])
  return fusionnerTextes(globaux, surcharge)
}

/** Sous-requête : le sujet a un pictogramme. */
export const aUnPicto = sql<boolean>`exists (select 1 from ${pictos} where ${pictos.topic_id} = ${topics.id})`
