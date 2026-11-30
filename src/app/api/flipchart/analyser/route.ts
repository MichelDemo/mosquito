import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth/session'
import { analyserFlipchart, ErreurAnalyse } from '@/lib/flipchart/analyse'

// La photo n'est pas conservée : elle est lue, puis oubliée. Seuls les dessins découpés par le
// formateur seront enregistrés, à l'import.
const TAILLE_MAX = 6 * 1024 * 1024

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Vous devez être connecté.' }, { status: 401 })

  const corps = (await request.json().catch(() => null)) as { image?: unknown; grille?: unknown } | null
  const image = typeof corps?.image === 'string' ? corps.image : ''
  const grille = typeof corps?.grille === 'string' ? corps.grille : ''
  const jpeg = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
  if (!jpeg.test(image) || !jpeg.test(grille)) {
    return NextResponse.json({ error: 'Photo illisible. Reprenez-la.' }, { status: 400 })
  }
  if (image.length > TAILLE_MAX || grille.length > TAILLE_MAX) {
    return NextResponse.json({ error: 'Photo trop lourde.' }, { status: 413 })
  }

  try {
    return NextResponse.json(await analyserFlipchart(image, grille))
  } catch (err) {
    if (err instanceof ErreurAnalyse) return NextResponse.json({ error: err.message }, { status: 502 })
    console.error('Erreur inattendue analyse flipchart:', err)
    return NextResponse.json({ error: 'Une erreur inattendue est survenue.' }, { status: 500 })
  }
}
