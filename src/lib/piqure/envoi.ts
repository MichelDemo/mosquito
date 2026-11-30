import { and, eq, inArray, lt, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '@/db'
import { formation_topics, journal, messages_planifies, pictos, topics, videos } from '@/db/schema'
import { pictoPret, type Resolution, resoudreSupport, type Support, videoUtilisable } from './support'

// Ce qu'un message planifié enverra : pictogramme, vidéo, ou rien tant qu'un contenu manque.
// Lu par l'envoi quotidien, l'envoi manuel et l'onglet Planning, pour qu'ils disent la même chose.

export type MessageResolu = {
  topicId: string
  topicTitre: string
  /** Support choisi pour ce sujet dans la formation (vide si le sujet n'y est pas rattaché). */
  supportSujet: string | null
  supportForce: string | null
  /** Ce que le sujet permet aujourd'hui : pictogramme validé, vidéo prête. */
  possibles: { picto: boolean; video: boolean }
  /** Vidéo qui partirait : celle du message, sinon celle qui est associée au sujet. */
  video: { id: string; titre: string } | null
  resolution: Resolution
}

export async function resoudreMessages(messageIds: string[]): Promise<Map<string, MessageResolu>> {
  if (messageIds.length === 0) return new Map()
  const precedents = alias(messages_planifies, 'precedents')

  const lignes = await db
    .select({
      id: messages_planifies.id,
      supportForce: messages_planifies.support_force,
      topicId: topics.id,
      topicTitre: topics.titre,
      etatTextes: topics.etat_textes,
      aUnPicto: sql<boolean>`exists (select 1 from ${pictos} where ${pictos.topic_id} = ${topics.id})`,
      supportSujet: formation_topics.support,
      videoId: videos.id,
      videoTitre: videos.titre,
      videoStatut: videos.statut,
      videoFichier: videos.storage_path,
      videoVimeo: videos.vimeo_id,
      // Première piqûre du sujet dans la formation : aucun message de rang inférieur.
      premiere: sql<boolean>`not exists (${db
        .select({ un: sql`1` })
        .from(precedents)
        .where(
          and(
            eq(precedents.formation_id, messages_planifies.formation_id),
            eq(precedents.topic_id, messages_planifies.topic_id),
            lt(precedents.numero_ordre, messages_planifies.numero_ordre)
          )
        )})`,
    })
    .from(messages_planifies)
    .innerJoin(topics, eq(topics.id, messages_planifies.topic_id))
    .leftJoin(
      formation_topics,
      and(
        eq(formation_topics.formation_id, messages_planifies.formation_id),
        eq(formation_topics.topic_id, messages_planifies.topic_id)
      )
    )
    .leftJoin(videos, eq(videos.id, sql`coalesce(${messages_planifies.video_id}, ${topics.video_id})`))
    .where(inArray(messages_planifies.id, messageIds))

  return new Map(
    lignes.map((l) => {
      const possibles = {
        picto: pictoPret({ etat_textes: l.etatTextes, a_un_picto: l.aUnPicto }),
        video: videoUtilisable(
          l.videoId ? { statut: l.videoStatut!, storage_path: l.videoFichier, vimeo_id: l.videoVimeo } : null
        ),
      }
      return [
        l.id,
        {
          topicId: l.topicId,
          topicTitre: l.topicTitre,
          supportSujet: l.supportSujet,
          supportForce: l.supportForce,
          possibles,
          video: l.videoId ? { id: l.videoId, titre: l.videoTitre! } : null,
          resolution: resoudreSupport({
            force: l.supportForce,
            supportSujet: l.supportSujet,
            premierePiqureDuSujet: l.premiere,
            possibles,
          }),
        },
      ]
    })
  )
}

/**
 * Note un incident d'envoi au journal, une seule fois par message et par type : l'envoi
 * quotidien repasse chaque jour sur un message bloqué sans rallonger le journal.
 */
export async function journaliser(
  type: 'repli_picto' | 'envoi_bloque',
  message: { id: string; formation_id: string },
  detail: string
) {
  await db
    .insert(journal)
    .values({ type, formation_id: message.formation_id, message_id: message.id, detail })
    .onConflictDoNothing()
}

/** Incident à noter pour un message résolu, s'il y en a un. */
export async function journaliserResolution(message: { id: string; formation_id: string }, resolu: MessageResolu) {
  const { resolution } = resolu
  if (resolution.support === null) {
    await journaliser('envoi_bloque', message, `« ${resolu.topicTitre} » : ${resolution.raison}`)
  } else if (resolution.repli) {
    await journaliser(
      'repli_picto',
      message,
      `« ${resolu.topicTitre} » : la vidéo n’est plus disponible, la piqûre est partie en pictogramme.`
    )
  }
}

/** Ce que chaque sujet permet aujourd'hui : pictogramme validé, vidéo associée prête. */
export async function possiblesDesSujets(topicIds: string[]): Promise<Map<string, { titre: string; picto: boolean; video: boolean }>> {
  if (topicIds.length === 0) return new Map()
  const lignes = await db
    .select({
      id: topics.id,
      titre: topics.titre,
      etatTextes: topics.etat_textes,
      aUnPicto: sql<boolean>`exists (select 1 from ${pictos} where ${pictos.topic_id} = ${topics.id})`,
      videoStatut: videos.statut,
      videoFichier: videos.storage_path,
      videoVimeo: videos.vimeo_id,
    })
    .from(topics)
    .leftJoin(videos, eq(videos.id, topics.video_id))
    .where(inArray(topics.id, topicIds))
  return new Map(
    lignes.map((l) => [
      l.id,
      {
        titre: l.titre,
        picto: pictoPret({ etat_textes: l.etatTextes, a_un_picto: l.aUnPicto }),
        video: videoUtilisable(
          l.videoStatut ? { statut: l.videoStatut, storage_path: l.videoFichier, vimeo_id: l.videoVimeo } : null
        ),
      },
    ])
  )
}

/** Pourquoi un support n'est pas sélectionnable pour un sujet, ou null s'il l'est. */
export function raisonNonSelectionnable(support: Support, possibles: { picto: boolean; video: boolean }): string | null {
  if (support !== 'video' && !possibles.picto) return 'Le concept n’est pas validé ou n’a pas de pictogramme.'
  if (support !== 'picto' && !possibles.video) return 'Aucune vidéo pour ce sujet.'
  return null
}
