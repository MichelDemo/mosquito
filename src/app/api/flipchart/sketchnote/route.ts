import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth/session'
import { ErreurAnalyse } from '@/lib/flipchart/analyse'
import { redessiner } from '@/lib/flipchart/croquis'

const TAILLE_MAX = 3 * 1024 * 1024

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Vous devez être connecté.' }, { status: 401 })

  const corps = (await request.json().catch(() => null)) as { dessin?: unknown; titre?: unknown; voisins?: unknown } | null
  const dessin = typeof corps?.dessin === 'string' ? corps.dessin : ''
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dessin) || dessin.length > TAILLE_MAX) {
    return NextResponse.json({ error: 'Dessin illisible.' }, { status: 400 })
  }
  try {
    // Le titre et ceux des concepts voisins aident le modèle à comprendre le dessin.
    const court = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '')
    const voisins = (Array.isArray(corps?.voisins) ? corps.voisins : []).map(court).filter(Boolean).slice(0, 50)
    return NextResponse.json({ croquis: await redessiner(dessin, { titre: court(corps?.titre), voisins }) })
  } catch (err) {
    if (err instanceof ErreurAnalyse) return NextResponse.json({ error: err.message }, { status: 502 })
    console.error('Erreur inattendue redessin flipchart:', err)
    return NextResponse.json({ error: 'Une erreur inattendue est survenue.' }, { status: 500 })
  }
}
