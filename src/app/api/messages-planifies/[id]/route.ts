import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { messages_planifies } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { raisonNonSelectionnable, resoudreMessages } from '@/lib/piqure/envoi'
import { isUuid } from '@/lib/uuid'

interface RouteParams {
  params: { id: string }
}

// PATCH /api/messages-planifies/:id  { support_force }  force le support de ce message
// (« picto » ou « video »), ou le rend au support du sujet (null).
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Vous devez être connecté.' }, { status: 401 })

  const corps = await request.json().catch(() => null)
  const force: unknown = corps?.support_force ?? null
  if (force !== null && force !== 'picto' && force !== 'video') {
    return NextResponse.json({ error: 'Support invalide.' }, { status: 400 })
  }

  const message = isUuid(params.id)
    ? await db.query.messages_planifies.findFirst({
        columns: { id: true },
        with: { formations: { columns: { formateur_id: true } } },
        where: eq(messages_planifies.id, params.id),
      })
    : undefined
  if (!message) return NextResponse.json({ error: 'Message introuvable.' }, { status: 404 })
  if (message.formations?.formateur_id !== user.id) return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })

  if (force !== null) {
    const resolu = (await resoudreMessages([message.id])).get(message.id)
    const raison = resolu ? raisonNonSelectionnable(force, resolu.possibles) : 'Message introuvable.'
    if (raison) return NextResponse.json({ error: raison }, { status: 400 })
  }
  await db.update(messages_planifies).set({ support_force: force }).where(eq(messages_planifies.id, message.id))
  return NextResponse.json({ ok: true })
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const user = await getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Vous devez être connecté.' },
        { status: 401 }
      )
    }

    // Verify ownership via formation
    const message = isUuid(params.id)
      ? await db.query.messages_planifies.findFirst({
          columns: { id: true, formation_id: true },
          with: { formations: { columns: { formateur_id: true } } },
          where: eq(messages_planifies.id, params.id),
        })
      : undefined

    if (!message) {
      return NextResponse.json({ error: 'Message introuvable.' }, { status: 404 })
    }

    if (!message.formations || message.formations.formateur_id !== user.id) {
      return NextResponse.json({ error: 'Accès refusé.' }, { status: 403 })
    }

    try {
      // Les envois associés suivent (ON DELETE CASCADE).
      await db.delete(messages_planifies).where(eq(messages_planifies.id, params.id))
    } catch (error) {
      console.error('Erreur suppression message planifié:', error)
      return NextResponse.json(
        { error: 'Erreur lors de la suppression du message.' },
        { status: 500 }
      )
    }

    return NextResponse.json({ message: 'Message supprimé avec succès.' })
  } catch (err) {
    console.error('Erreur inattendue DELETE message planifié:', err)
    return NextResponse.json({ error: 'Une erreur inattendue est survenue.' }, { status: 500 })
  }
}
