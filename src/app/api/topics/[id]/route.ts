import { NextRequest, NextResponse } from 'next/server'
import { and, eq, inArray, ne, or } from 'drizzle-orm'
import { db } from '@/db'
import { pictos, topics, topics_apparentes, topics_historique } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { paire } from '@/lib/piqure/bibliotheque'
import { CHAMPS_CONCEPT, champsManquants } from '@/lib/piqure/support'
import { isUuid } from '@/lib/uuid'

type RouteParams = { params: { id: string } }

const LONGUEUR_MAX_TEXTE = 2000

// PATCH /api/topics/:id — fiche d'un concept : textes, état, collection, concepts apparentés.
// Seuls les champs présents dans la requête sont modifiés. Un concept ne peut être « valide »
// que si ses neuf textes sont remplis et qu'il a un pictogramme.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const user = await getUser()
  if (!user) {
    return NextResponse.json({ error: 'Vous devez être connecté pour effectuer cette action' }, { status: 401 })
  }
  const corps = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!corps || !isUuid(params.id)) return NextResponse.json({ error: 'Requête invalide' }, { status: 400 })

  const [actuel] = await db.select().from(topics).where(eq(topics.id, params.id)).limit(1)
  if (!actuel) return NextResponse.json({ error: 'Topic introuvable' }, { status: 404 })

  const modifications: Partial<typeof topics.$inferInsert> = {}
  const champsModifies: string[] = []
  for (const [cle, libelle] of CHAMPS_CONCEPT) {
    const brut = corps[cle]
    if (typeof brut !== 'string') continue
    const valeur = brut.trim().slice(0, cle === 'titre' ? 200 : LONGUEUR_MAX_TEXTE)
    if (valeur === (actuel[cle] ?? '')) continue
    if (cle === 'titre') {
      if (!valeur) return NextResponse.json({ error: 'Le titre est obligatoire' }, { status: 400 })
      modifications.titre = valeur
    } else {
      modifications[cle] = valeur || null
    }
    champsModifies.push(libelle)
  }

  if (typeof corps.collection === 'string') {
    const collection = corps.collection.trim().slice(0, 100) || null
    if (collection !== actuel.collection) {
      // Le rang n'a de sens que dans la collection d'origine.
      modifications.collection = collection
      modifications.ordre = null
      champsModifies.push('Collection')
    }
  }

  const etat = corps.etat_textes === 'valide' || corps.etat_textes === 'brouillon' ? corps.etat_textes : actuel.etat_textes
  const resultat = { ...actuel, ...modifications }
  if (etat === 'valide') {
    const manquants = champsManquants(resultat)
    if (manquants.length > 0) {
      return NextResponse.json(
        { error: `Un concept validé doit avoir tous ses textes. Il manque : ${manquants.join(', ')}.` },
        { status: 400 }
      )
    }
    const [picto] = await db.select({ id: pictos.id }).from(pictos).where(eq(pictos.topic_id, actuel.id)).limit(1)
    if (!picto) {
      return NextResponse.json({ error: 'Ajoutez un pictogramme avant de valider ce concept.' }, { status: 400 })
    }
  }
  if (etat !== actuel.etat_textes) {
    modifications.etat_textes = etat
    champsModifies.push(etat === 'valide' ? 'État : validé' : 'État : brouillon')
  }

  let apparentes: string[] | null = null
  if (Array.isArray(corps.apparentes)) {
    const demandes = Array.from(new Set(corps.apparentes.filter((id): id is string => isUuid(id) && id !== actuel.id)))
    const existants = demandes.length
      ? await db.select({ id: topics.id }).from(topics).where(and(inArray(topics.id, demandes), ne(topics.id, actuel.id)))
      : []
    apparentes = existants.map((t) => t.id)
  }

  try {
    const topic = await db.transaction(async (tx) => {
      if (apparentes !== null) {
        const avant = await tx
          .select()
          .from(topics_apparentes)
          .where(or(eq(topics_apparentes.topic_a_id, actuel.id), eq(topics_apparentes.topic_b_id, actuel.id)))
        const idsAvant = avant.map((p) => (p.topic_a_id === actuel.id ? p.topic_b_id : p.topic_a_id)).sort()
        if (idsAvant.join() !== [...apparentes].sort().join()) {
          await tx
            .delete(topics_apparentes)
            .where(or(eq(topics_apparentes.topic_a_id, actuel.id), eq(topics_apparentes.topic_b_id, actuel.id)))
          if (apparentes.length > 0) {
            await tx.insert(topics_apparentes).values(apparentes.map((id) => paire(actuel.id, id)))
          }
          champsModifies.push('Concepts apparentés')
        }
      }
      if (champsModifies.length > 0) {
        await tx
          .insert(topics_historique)
          .values(champsModifies.map((champ) => ({ topic_id: actuel.id, auteur_id: user.id, champ })))
      }
      if (Object.keys(modifications).length === 0) return actuel
      const [modifie] = await tx
        .update(topics)
        .set({ ...modifications, updated_at: new Date().toISOString() })
        .where(eq(topics.id, actuel.id))
        .returning()
      return modifie
    })
    return NextResponse.json({ data: topic, modifies: champsModifies })
  } catch (err) {
    console.error('Erreur mise à jour concept:', err)
    return NextResponse.json({ error: 'Erreur lors de la mise à jour du concept' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await getUser()
    if (!user) {
      return NextResponse.json(
        { error: 'Vous devez être connecté pour effectuer cette action' },
        { status: 401 }
      )
    }

    const { id } = params
    if (!id) {
      return NextResponse.json({ error: 'Identifiant manquant' }, { status: 400 })
    }

    const body = await request.json()
    const { titre, description } = body

    if (!titre || typeof titre !== 'string' || titre.trim().length === 0) {
      return NextResponse.json(
        { error: 'Le titre est obligatoire' },
        { status: 400 }
      )
    }

    if (titre.trim().length > 200) {
      return NextResponse.json(
        { error: 'Le titre ne peut pas dépasser 200 caractères' },
        { status: 400 }
      )
    }

    let topic
    try {
      ;[topic] = isUuid(id)
        ? await db
            .update(topics)
            .set({
              titre: titre.trim(),
              description: description?.trim() || null,
            })
            .where(eq(topics.id, id))
            .returning()
        : []
    } catch {
      return NextResponse.json(
        { error: 'Erreur lors de la mise à jour du topic' },
        { status: 500 }
      )
    }

    if (!topic) {
      return NextResponse.json(
        { error: 'Topic introuvable' },
        { status: 404 }
      )
    }

    return NextResponse.json({ data: topic })
  } catch {
    return NextResponse.json(
      { error: 'Une erreur interne est survenue' },
      { status: 500 }
    )
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const user = await getUser()
    if (!user) {
      return NextResponse.json(
        { error: 'Vous devez être connecté pour effectuer cette action' },
        { status: 401 }
      )
    }

    const { id } = params
    if (!id) {
      return NextResponse.json({ error: 'Identifiant manquant' }, { status: 400 })
    }

    try {
      // Vidéos et questions du topic suivent (ON DELETE CASCADE).
      if (isUuid(id)) await db.delete(topics).where(eq(topics.id, id))
    } catch {
      return NextResponse.json(
        { error: 'Erreur lors de la suppression du topic' },
        { status: 500 }
      )
    }

    return NextResponse.json({ message: 'Topic supprimé avec succès' })
  } catch {
    return NextResponse.json(
      { error: 'Une erreur interne est survenue' },
      { status: 500 }
    )
  }
}
