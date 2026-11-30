import { asc, desc, eq, getTableColumns, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '@/db'
import { pictos, topics, videos } from '@/db/schema'

/** Topics avec leur nombre de vidéos, au format `videos: [{ count }]` hérité de Supabase. */
export async function topicsAvecNombreDeVideos() {
  const rows = await db
    .select({ ...getTableColumns(topics), count: sql<number>`count(${videos.id})::int` })
    .from(topics)
    .leftJoin(videos, eq(videos.topic_id, topics.id))
    .groupBy(topics.id)
    .orderBy(desc(topics.created_at))
  return rows.map(({ count, ...topic }) => ({ ...topic, videos: [{ count }] }))
}

const associee = alias(videos, 'associee')

/**
 * La bibliothèque telle que le back-office la liste : chaque sujet avec son pictogramme, l'état
 * de ses textes et sa vidéo associée, rangé par collection puis par rang.
 */
export async function sujetsDeLaBibliotheque() {
  return db
    .select({
      id: topics.id,
      titre: topics.titre,
      description: topics.description,
      collection: topics.collection,
      ordre: topics.ordre,
      etat_textes: topics.etat_textes,
      picto_id: pictos.id,
      video_titre: associee.titre,
      video_statut: associee.statut,
    })
    .from(topics)
    .leftJoin(pictos, eq(pictos.topic_id, topics.id))
    .leftJoin(associee, eq(associee.id, topics.video_id))
    .orderBy(sql`${topics.collection} nulls last`, asc(topics.ordre), asc(topics.titre))
}

export type SujetDeLaBibliotheque = Awaited<ReturnType<typeof sujetsDeLaBibliotheque>>[number]
