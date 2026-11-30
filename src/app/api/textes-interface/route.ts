import { NextRequest, NextResponse } from 'next/server'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '@/db'
import { textes_interface } from '@/db/schema'
import { formationAppartientA } from '@/db/ownership'
import { getUser } from '@/lib/auth/session'
import { textesEnregistres } from '@/lib/piqure/donnees'
import { CLES_TEXTES, fusionnerTextes, TEXTES_PAR_DEFAUT } from '@/lib/piqure/textes'
import { isUuid } from '@/lib/uuid'

// PUT /api/textes-interface  { formation_id?, textes: { cle: valeur } }
// Sans formation_id : valeurs globales. Avec : surcharge pour cette formation.
// Un texte vide, ou identique à celui dont il hérite, n'est pas enregistré : il suit l'héritage.
export async function PUT(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Non autorisé.' }, { status: 401 })

  const corps = await request.json().catch(() => null)
  const formationId: string | null = corps?.formation_id ?? null
  if (!corps?.textes || typeof corps.textes !== 'object') {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 })
  }
  if (formationId !== null && (!isUuid(formationId) || !(await formationAppartientA(formationId, user.id)))) {
    return NextResponse.json({ error: 'Formation introuvable.' }, { status: 404 })
  }

  // Ce dont un texte hérite : le défaut pour une valeur globale, la valeur globale pour une formation.
  const herite = formationId === null ? TEXTES_PAR_DEFAUT : fusionnerTextes(await textesEnregistres(null))
  const cible = formationId === null ? isNull(textes_interface.formation_id) : eq(textes_interface.formation_id, formationId)

  await db.transaction(async (tx) => {
    for (const cle of CLES_TEXTES) {
      const brut = (corps.textes as Record<string, unknown>)[cle]
      if (typeof brut !== 'string') continue
      const valeur = brut.trim().slice(0, 500)
      await tx.delete(textes_interface).where(and(cible, eq(textes_interface.cle, cle)))
      if (valeur && valeur !== herite[cle]) {
        await tx.insert(textes_interface).values({ formation_id: formationId, cle, valeur })
      }
    }
  })
  return NextResponse.json({ ok: true })
}
