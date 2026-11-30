import { NextRequest, NextResponse } from 'next/server'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import { formation_topics, messages_planifies } from '@/db/schema'
import { formationAppartientA } from '@/db/ownership'
import { getUser } from '@/lib/auth/session'
import { possiblesDesSujets, raisonNonSelectionnable } from '@/lib/piqure/envoi'
import { estSupport } from '@/lib/piqure/support'
import { isUuid } from '@/lib/uuid'

// PATCH /api/formations/:id/supports  { support, topic_id? }
// Change le support des piqûres d'un sujet de la formation ou, sans topic_id, de tous ses
// sujets en une action. Un support n'est appliqué qu'aux sujets pour lesquels il est possible.
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Vous devez être connecté.' }, { status: 401 })
  if (!isUuid(params.id) || !(await formationAppartientA(params.id, user.id))) {
    return NextResponse.json({ error: 'Formation introuvable ou accès refusé.' }, { status: 404 })
  }

  const corps = await request.json().catch(() => null)
  const support: unknown = corps?.support
  const topicId: unknown = corps?.topic_id ?? null
  if (!estSupport(support) || (topicId !== null && !isUuid(topicId))) {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }

  // Sujets visés : celui qui est demandé, ou tous ceux qui ont des messages dans la formation.
  const sujets =
    topicId !== null
      ? [topicId]
      : (
          await db
            .selectDistinct({ id: messages_planifies.topic_id })
            .from(messages_planifies)
            .where(eq(messages_planifies.formation_id, params.id))
        ).map((m) => m.id)
  const possibles = await possiblesDesSujets(sujets)
  if (topicId !== null && !possibles.has(topicId)) {
    return NextResponse.json({ error: 'Sujet introuvable.' }, { status: 404 })
  }

  const modifies: string[] = []
  const ignores: { titre: string; raison: string }[] = []
  await db.transaction(async (tx) => {
    for (const id of sujets) {
      const sujet = possibles.get(id)
      if (!sujet) continue
      const raison = raisonNonSelectionnable(support, sujet)
      if (raison) {
        ignores.push({ titre: sujet.titre, raison })
        continue
      }
      // Un sujet ajouté par un message isolé n'a pas encore sa ligne dans la formation.
      await tx
        .insert(formation_topics)
        .values({
          formation_id: params.id,
          topic_id: id,
          support,
          ordre: sql`(select coalesce(max(${formation_topics.ordre}), 0) + 1 from ${formation_topics} where ${formation_topics.formation_id} = ${params.id})`,
        })
        .onConflictDoUpdate({ target: [formation_topics.formation_id, formation_topics.topic_id], set: { support } })
      modifies.push(sujet.titre)
    }
  })

  if (topicId !== null && ignores.length > 0) {
    return NextResponse.json({ error: ignores[0].raison }, { status: 400 })
  }
  return NextResponse.json({ modifies: modifies.length, ignores })
}
