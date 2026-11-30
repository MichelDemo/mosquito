import { NextResponse } from 'next/server'
import { asc, sql } from 'drizzle-orm'
import { db } from '@/db'
import { topics } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { possiblesDesSujets } from '@/lib/piqure/envoi'

// Lit la base à chaque appel : jamais de mise en cache statique de la réponse.
export const dynamic = 'force-dynamic'

// GET — bibliothèque de topics avec leurs vidéos (assistant de création de formation)
export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  try {
    const sujets = await db.query.topics.findMany({
      columns: { id: true, titre: true, collection: true },
      with: { videos: { columns: { id: true, titre: true, ordre: true } } },
      orderBy: [sql`${topics.collection} nulls last`, asc(topics.ordre), asc(topics.titre)],
    })
    // Ce que chaque sujet permet : pictogramme validé, vidéo associée prête.
    const possibles = await possiblesDesSujets(sujets.map((s) => s.id))
    const data = sujets.map((s) => ({
      ...s,
      picto_pret: possibles.get(s.id)?.picto ?? false,
      video_prete: possibles.get(s.id)?.video ?? false,
    }))
    return NextResponse.json({ data })
  } catch (err) {
    console.error('Erreur lecture topics:', err)
    return NextResponse.json({ error: 'Erreur lors de la récupération des topics' }, { status: 500 })
  }
}
