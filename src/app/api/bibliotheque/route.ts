import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth/session'
import { exporterBibliotheque, importerBibliotheque, lireBibliotheque } from '@/lib/piqure/bibliotheque'

// Lit la base à chaque appel : jamais de mise en cache statique de la réponse.
export const dynamic = 'force-dynamic'

// GET /api/bibliotheque?collection=…  exporte une collection au format JSON du prototype
export async function GET(request: NextRequest) {
  if (!(await getUser())) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const collection = new URL(request.url).searchParams.get('collection')?.trim()
  const bibliotheque = collection ? await exporterBibliotheque(collection) : null
  if (!bibliotheque) return NextResponse.json({ error: 'Collection introuvable.' }, { status: 404 })

  const nomFichier = collection!.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return new NextResponse(JSON.stringify(bibliotheque, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="bibliotheque-${nomFichier || 'concepts'}.json"`,
    },
  })
}

// POST /api/bibliotheque  importe une bibliothèque : tous les concepts arrivent en brouillon
export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const corps = await request.json().catch(() => null)
  const collection = typeof corps?.collection === 'string' ? corps.collection.trim() : ''
  if (!collection || collection.length > 100) {
    return NextResponse.json({ error: 'Donnez un nom à la collection (100 caractères au plus).' }, { status: 400 })
  }

  const lecture = lireBibliotheque(corps.bibliotheque)
  if (!lecture.ok) return NextResponse.json({ error: lecture.erreur }, { status: 400 })

  try {
    const resultat = await importerBibliotheque(collection, lecture.bibliotheque, {
      remplacer: corps.remplacer === true,
      avecInterface: corps.avecInterface === true,
      auteurId: user.id,
    })
    if (!resultat.ok) return NextResponse.json({ error: resultat.erreur }, { status: 409 })
    return NextResponse.json(resultat.bilan, { status: 201 })
  } catch (err) {
    console.error('Erreur import bibliothèque:', err)
    return NextResponse.json({ error: 'L’import a échoué : rien n’a été enregistré.' }, { status: 500 })
  }
}
