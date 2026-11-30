import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { topics } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { enregistrerPicto } from '@/lib/piqure/bibliotheque'
import { preparerPicto } from '@/lib/piqure/svg'

// POST /api/bibliotheque/pictos  (multipart : collection, version = sans | avec, fichiers[])
// Rattache chaque dessin au concept de même rang : « 07-citer-l-objectif.svg » va au concept n° 7.
export async function POST(request: NextRequest) {
  if (!(await getUser())) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const formulaire = await request.formData().catch(() => null)
  const collection = String(formulaire?.get('collection') ?? '').trim()
  const version = formulaire?.get('version') === 'avec' ? 'avec' : 'sans'
  const fichiers = (formulaire?.getAll('fichiers') ?? []).filter((f): f is File => f instanceof File)
  if (!collection || fichiers.length === 0) {
    return NextResponse.json({ error: 'Choisissez une collection et au moins un fichier.' }, { status: 400 })
  }

  const concepts = await db.select({ id: topics.id, ordre: topics.ordre }).from(topics).where(eq(topics.collection, collection))
  if (concepts.length === 0) return NextResponse.json({ error: 'Collection introuvable.' }, { status: 404 })
  const parOrdre = new Map(concepts.map((c) => [c.ordre, c.id]))

  let importes = 0
  const ignores: { fichier: string; raison: string }[] = []
  for (const fichier of fichiers) {
    const rang = fichier.name.match(/^(\d{1,3})(?!\d)/)
    const topicId = rang ? parOrdre.get(parseInt(rang[1], 10)) : undefined
    if (!topicId) {
      ignores.push({ fichier: fichier.name, raison: 'Aucun concept de ce rang : le nom doit commencer par son numéro (01, 02…).' })
      continue
    }
    const picto = preparerPicto(Buffer.from(await fichier.arrayBuffer()), { sansLibelle: version === 'sans' })
    if ('erreur' in picto) {
      ignores.push({ fichier: fichier.name, raison: picto.erreur })
      continue
    }
    const resultat = await enregistrerPicto(topicId, { [version]: picto, origine: fichier.name })
    if (resultat.ok) importes++
    else ignores.push({ fichier: fichier.name, raison: resultat.erreur })
  }
  return NextResponse.json({ importes, ignores })
}
