import { NextRequest, NextResponse } from 'next/server'
import { and, eq, ne } from 'drizzle-orm'
import { db } from '@/db'
import { formation_topics, topics, topics_historique, videos } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { isUuid } from '@/lib/uuid'

// PUT /api/topics/[id]/video  { video_id }  associe une vidéo existante au concept ;
// { video_id: null } la dissocie et remet le support du sujet sur « pictogramme » partout.
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const corps = await request.json().catch(() => null)
  const videoId: unknown = corps?.video_id ?? null
  if (!isUuid(params.id) || (videoId !== null && !isUuid(videoId))) {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  const trouve = await db.transaction(async (tx) => {
    if (videoId !== null) {
      const [video] = await tx.select({ id: videos.id }).from(videos).where(eq(videos.id, videoId)).limit(1)
      if (!video) return false
    }
    const [topic] = await tx
      .update(topics)
      .set({ video_id: videoId, updated_at: new Date().toISOString() })
      .where(eq(topics.id, params.id))
      .returning({ id: topics.id })
    if (!topic) return false
    if (videoId === null) {
      await tx
        .update(formation_topics)
        .set({ support: 'picto' })
        .where(and(eq(formation_topics.topic_id, topic.id), ne(formation_topics.support, 'picto')))
    }
    await tx.insert(topics_historique).values({
      topic_id: topic.id,
      auteur_id: user.id,
      champ: videoId === null ? 'Vidéo dissociée' : 'Vidéo associée',
    })
    return true
  })
  if (!trouve) return NextResponse.json({ error: 'Concept ou vidéo introuvable.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
