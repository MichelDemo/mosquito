export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from '@/db'
import { envois_participants, formations, journal, messages_planifies, participants, topics } from '@/db/schema'
import { formationsDuFormateur } from '@/db/ownership'
import { getUser } from '@/lib/auth/session'
import { resoudreMessages } from '@/lib/piqure/envoi'
import { formatDate, statutBadgeClass } from '@/lib/utils'
import Link from 'next/link'
import { AlertTriangle, BookOpen, GraduationCap, Send, Users } from 'lucide-react'

export default async function TableauDeBordPage() {
  const user = await getUser()
  if (!user) redirect('/connexion')

  // Chiffres du formateur connecté (le filtrage était fait par les politiques RLS de
  // Supabase) ; la bibliothèque de topics est commune à tous.
  const mesFormations = formationsDuFormateur(user.id)
  const [formationsCount, topicsCount, participantsCount, messagesCount, recentFormations] = await Promise.all([
    db.$count(formations, eq(formations.formateur_id, user.id)),
    db.$count(topics),
    db.$count(participants, inArray(participants.formation_id, mesFormations)),
    db.$count(
      envois_participants,
      and(
        eq(envois_participants.statut, 'envoye'),
        inArray(
          envois_participants.message_id,
          db
            .select({ id: messages_planifies.id })
            .from(messages_planifies)
            .where(inArray(messages_planifies.formation_id, mesFormations))
        )
      )
    ),
    db
      .select({
        id: formations.id,
        nom: formations.nom,
        statut: formations.statut,
        date_formation: formations.date_formation,
        created_at: formations.created_at,
      })
      .from(formations)
      .where(eq(formations.formateur_id, user.id))
      .orderBy(desc(formations.created_at))
      .limit(5),
  ])

  // Incidents d'envoi des formations du formateur : message bloqué (à corriger) ou piqûre
  // repliée sur le pictogramme. Un blocage est « à corriger » tant que le message n'est pas
  // parti ET que rien ne peut partir aujourd'hui ; une fois la cause levée, il attend l'envoi.
  const lignesJournal = await db
    .select({
      id: journal.id,
      type: journal.type,
      detail: journal.detail,
      cree_le: journal.cree_le,
      formation_id: formations.id,
      formation: formations.nom,
      message_id: journal.message_id,
      messageStatut: messages_planifies.statut,
    })
    .from(journal)
    .innerJoin(formations, eq(formations.id, journal.formation_id))
    .innerJoin(messages_planifies, eq(messages_planifies.id, journal.message_id))
    .where(eq(formations.formateur_id, user.id))
    .orderBy(desc(journal.cree_le))
    .limit(10)
  const enAttente = lignesJournal.filter((i) => i.type === 'envoi_bloque' && i.messageStatut === 'en_attente')
  const resolus = await resoudreMessages(enAttente.flatMap((i) => (i.message_id ? [i.message_id] : [])))
  const incidents = lignesJournal.map((i) => {
    const etat: 'repli' | 'bloque' | 'pret' | 'resolu' =
      i.type === 'repli_picto'
        ? 'repli'
        : i.messageStatut !== 'en_attente'
          ? 'resolu'
          : resolus.get(i.message_id ?? '')?.resolution.support === null
            ? 'bloque'
            : 'pret'
    return { ...i, etat }
  })
  const aCorriger = incidents.filter((i) => i.etat === 'bloque')

  const stats = [
    {
      label: 'Formations actives',
      value: formationsCount ?? 0,
      icon: GraduationCap,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
    },
    {
      label: 'Topics disponibles',
      value: topicsCount ?? 0,
      icon: BookOpen,
      color: 'text-purple-600',
      bg: 'bg-purple-50',
    },
    {
      label: 'Participants total',
      value: participantsCount ?? 0,
      icon: Users,
      color: 'text-green-600',
      bg: 'bg-green-50',
    },
    {
      label: 'Messages envoyés',
      value: messagesCount ?? 0,
      icon: Send,
      color: 'text-orange-600',
      bg: 'bg-orange-50',
    },
  ]

  const statutLabel: Record<string, string> = {
    brouillon: 'Brouillon',
    active: 'Active',
    terminee: 'Terminée',
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-8">Tableau de bord</h1>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-10">
        {stats.map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="bg-white rounded-xl shadow-sm p-6 flex items-center gap-4">
            <div className={`${bg} rounded-lg p-3`}>
              <Icon className={`h-6 w-6 ${color}`} />
            </div>
            <div>
              <p className="text-sm text-gray-500">{label}</p>
              <p className="text-2xl font-bold text-gray-900">{value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Incidents d'envoi */}
      {incidents.length > 0 && (
        <div className={`bg-white rounded-xl shadow-sm mb-10 ${aCorriger.length > 0 ? 'ring-1 ring-red-200' : ''}`}>
          <div className="flex items-center gap-2 px-6 py-4 border-b border-gray-100">
            <AlertTriangle className={`h-5 w-5 ${aCorriger.length > 0 ? 'text-red-600' : 'text-gray-400'}`} />
            <h2 className="text-base font-semibold text-gray-900">Journal des envois</h2>
            {aCorriger.length > 0 && (
              <span className="ml-auto inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                {aCorriger.length} à corriger
              </span>
            )}
          </div>
          <ul className="divide-y divide-gray-100">
            {incidents.map((i) => {
              const libelle = {
                repli: 'Repli sur le pictogramme',
                bloque: 'Message bloqué',
                pret: 'Corrigé, part au prochain envoi',
                resolu: 'Blocage résolu',
              }[i.etat]
              const couleur = {
                repli: 'bg-amber-100 text-amber-800',
                bloque: 'bg-red-100 text-red-800',
                pret: 'bg-green-100 text-green-800',
                resolu: 'bg-gray-100 text-gray-600',
              }[i.etat]
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3 text-sm">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${couleur}`}>
                    {libelle}
                  </span>
                  <span className="flex-1 min-w-0 text-gray-800">{i.detail}</span>
                  <Link href={`/formations/${i.formation_id}`} className="text-blue-700 hover:underline">
                    {i.formation}
                  </Link>
                  <span className="text-xs text-gray-400">{formatDate(i.cree_le)}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {/* Recent formations */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">Formations récentes</h2>
        </div>
        <div className="divide-y divide-gray-100">
          {recentFormations && recentFormations.length > 0 ? (
            recentFormations.map((f) => (
              <div key={f.id} className="flex items-center justify-between px-6 py-4">
                <div>
                  <p className="text-sm font-medium text-gray-900">{f.nom}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {f.date_formation
                      ? formatDate(f.date_formation)
                      : formatDate(f.created_at)}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statutBadgeClass(f.statut)}`}
                >
                  {statutLabel[f.statut] ?? f.statut}
                </span>
              </div>
            ))
          ) : (
            <p className="px-6 py-8 text-sm text-gray-400 text-center">
              Aucune formation pour le moment.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
