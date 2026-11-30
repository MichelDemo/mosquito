import { NextRequest, NextResponse } from 'next/server'
import { getUser } from '@/lib/auth/session'
import { importerFlipchart, lireDemande } from '@/lib/flipchart/import'

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Vous devez être connecté.' }, { status: 401 })

  const lecture = lireDemande(await request.json().catch(() => null))
  if (!lecture.ok) return NextResponse.json({ error: lecture.erreur }, { status: 400 })

  try {
    const resultat = await importerFlipchart(lecture.demande, user.id)
    if (!resultat.ok) return NextResponse.json({ error: resultat.erreur }, { status: 409 })
    return NextResponse.json(resultat.bilan, { status: 201 })
  } catch (err) {
    console.error('Erreur import flipchart:', err)
    return NextResponse.json({ error: 'L’import a échoué. Rien n’a été enregistré.' }, { status: 500 })
  }
}
