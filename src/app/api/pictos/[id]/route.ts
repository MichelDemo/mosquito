import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { pictos } from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { TYPE_MIME } from '@/lib/piqure/svg'
import { isUuid } from '@/lib/uuid'

// Lit la base à chaque appel : jamais de mise en cache statique de la réponse.
export const dynamic = 'force-dynamic'

// GET /api/pictos/[id]             dessin sans libellé, public : c'est lui que voit le participant
// GET /api/pictos/[id]?version=avec  dessin avec libellé, réservé au back-office (il donne la réponse)
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isUuid(params.id)) return new NextResponse(null, { status: 404 })
  const avecLibelle = new URL(request.url).searchParams.get('version') === 'avec'
  if (avecLibelle && !(await getUser())) return new NextResponse(null, { status: 404 })

  const [picto] = await db
    .select(
      avecLibelle
        ? { contenu: pictos.avec_libelle, format: pictos.format_avec }
        : { contenu: pictos.sans_libelle, format: pictos.format }
    )
    .from(pictos)
    .where(eq(pictos.id, params.id))
    .limit(1)
  if (!picto?.contenu || !picto.format) return new NextResponse(null, { status: 404 })

  return new NextResponse(new Uint8Array(picto.contenu), {
    headers: {
      'Content-Type': TYPE_MIME[picto.format as keyof typeof TYPE_MIME],
      // Remplacer un dessin change son id : une adresse donnée sert toujours le même fichier.
      'Cache-Control': avecLibelle ? 'private, max-age=3600' : 'public, max-age=31536000, immutable',
      // Un SVG ouvert directement est un document : rien ne s'y exécute, rien n'en sort.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
