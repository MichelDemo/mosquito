export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { and, desc, eq, isNotNull, ne } from 'drizzle-orm'
import { db } from '@/db'
import { formations, topics } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import Flipchart from './Flipchart'

// Hors du tableau de bord (et de sa barre latérale) : cet écran sert surtout sur un téléphone,
// devant le flipchart.
export default async function FlipchartPage() {
  const user = await getUser()
  if (!user) redirect('/connexion?redirection=%2Fflipchart')

  const [collections, mesFormations] = await Promise.all([
    db.selectDistinct({ nom: topics.collection }).from(topics).where(isNotNull(topics.collection)).orderBy(topics.collection),
    db
      .select({ id: formations.id, nom: formations.nom, statut: formations.statut })
      .from(formations)
      .where(and(eq(formations.formateur_id, user.id), ne(formations.statut, 'terminee')))
      .orderBy(desc(formations.created_at)),
  ])

  return (
    <Flipchart
      collections={collections.flatMap((c) => (c.nom ? [c.nom] : []))}
      formations={mesFormations}
    />
  )
}
