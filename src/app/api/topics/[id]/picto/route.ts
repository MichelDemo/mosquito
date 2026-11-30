import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { topics, topics_historique } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { enregistrerPicto } from '@/lib/piqure/bibliotheque'
import { type FichierPicto, preparerPicto } from '@/lib/piqure/svg'
import { isUuid } from '@/lib/uuid'

// PUT /api/topics/[id]/picto  (multipart : sans et/ou avec)  importe le dessin d'un concept
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const [topic] = isUuid(params.id) ? await db.select({ id: topics.id }).from(topics).where(eq(topics.id, params.id)).limit(1) : []
  if (!topic) return NextResponse.json({ error: 'Concept introuvable.' }, { status: 404 })

  const formulaire = await request.formData().catch(() => null)
  const fichiers: { sans?: FichierPicto; avec?: FichierPicto; origine?: string } = {}
  for (const version of ['sans', 'avec'] as const) {
    const fichier = formulaire?.get(version)
    if (!(fichier instanceof File) || fichier.size === 0) continue
    const picto = preparerPicto(Buffer.from(await fichier.arrayBuffer()), { sansLibelle: version === 'sans' })
    if ('erreur' in picto) return NextResponse.json({ error: picto.erreur }, { status: 400 })
    fichiers[version] = picto
    if (version === 'sans') fichiers.origine = fichier.name
  }
  if (!fichiers.sans && !fichiers.avec) return NextResponse.json({ error: 'Choisissez un fichier SVG ou PNG.' }, { status: 400 })

  const resultat = await enregistrerPicto(topic.id, fichiers)
  if (!resultat.ok) return NextResponse.json({ error: resultat.erreur }, { status: 400 })
  await db.insert(topics_historique).values({ topic_id: topic.id, auteur_id: user.id, champ: 'Pictogramme' })
  return NextResponse.json({ ok: true })
}
