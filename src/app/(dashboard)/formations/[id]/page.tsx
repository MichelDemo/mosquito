import { notFound, redirect } from 'next/navigation'
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm'
import { db } from '@/db'
import {
  auto_eval_criteres,
  auto_evaluations,
  envois_participants,
  formations,
  messages_planifies,
  participants as participantsTable,
} from '@/db/schema'
import { getUser } from '@/lib/auth/session'
import { possiblesDesSujets, resoudreMessages } from '@/lib/piqure/envoi'
import { estSupport, type Support, supportParDefaut } from '@/lib/piqure/support'
import { isUuid } from '@/lib/uuid'
import Link from 'next/link'
import {
  AlertTriangle,
  Users,
  Calendar,
  BarChart3,
  Type,
} from 'lucide-react'
import { Tabs } from './Tabs'
import EditFormationModal from './EditFormationModal'
import AddParticipantModal from './AddParticipantModal'
import AddMessageModal from './AddMessageModal'
import DeleteParticipantButton from './DeleteParticipantButton'
import EditParticipantModal from './EditParticipantModal'
import TerminerButton from './TerminerButton'
import ActivateButton from './ActivateButton'
import PlanningTopicGroup, { type RelancePlanning } from './PlanningTopicGroup'
import SupportFormation from './SupportFormation'
import AutoEvalFormation from './AutoEvalFormation'

type FormationStatut = 'brouillon' | 'active' | 'terminee'

const statutConfig: Record<FormationStatut, { label: string; classes: string }> = {
  brouillon: { label: 'Brouillon', classes: 'bg-gray-100 text-gray-700' },
  active: { label: 'Active', classes: 'bg-green-100 text-green-700' },
  terminee: { label: 'Terminée', classes: 'bg-blue-100 text-blue-700' },
}

function StatutBadge({ statut }: { statut: FormationStatut }) {
  const config = statutConfig[statut]
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${config.classes}`}>
      {config.label}
    </span>
  )
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—'
  return new Date(dateStr).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}


export default async function FormationDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const user = await getUser()

  if (!user) redirect('/connexion')
  if (!isUuid(params.id)) notFound()

  // Fetch formation
  const [formation] = await db
    .select()
    .from(formations)
    .where(and(eq(formations.id, params.id), eq(formations.formateur_id, user.id)))
    .limit(1)

  if (!formation) notFound()

  // Fetch participants
  const participants = await db
    .select()
    .from(participantsTable)
    .where(eq(participantsTable.formation_id, params.id))
    .orderBy(asc(participantsTable.created_at))

  // Fetch messages planifiés with topic + video info
  const messages = await db.query.messages_planifies.findMany({
    columns: {
      id: true,
      numero_ordre: true,
      statut: true,
      type_planification: true,
      date_envoi: true,
      jours_apres_formation: true,
      topic_id: true,
      relance_numero: true,
    },
    with: {
      topics: { columns: { titre: true } },
      videos: { columns: { titre: true } },
    },
    where: eq(messages_planifies.formation_id, params.id),
    orderBy: asc(messages_planifies.numero_ordre),
  })

  // Support de chaque message (pictogramme, vidéo, ou bloqué) et ce que chaque sujet permet.
  const [resolus, sujetsPossibles] = await Promise.all([
    resoudreMessages(messages.map((m) => m.id)),
    possiblesDesSujets(Array.from(new Set(messages.map((m) => m.topic_id)))),
  ])

  // Fetch auto-eval data
  const [totalCriteres, evalCompletes] = await Promise.all([
    db.$count(auto_eval_criteres, eq(auto_eval_criteres.actif, true)),
    db.query.auto_evaluations.findMany({
      columns: { id: true, completee_le: true, participant_id: true },
      with: { auto_eval_reponses: { columns: { critere_id: true, reponse: true } } },
      where: and(eq(auto_evaluations.formation_id, params.id), isNotNull(auto_evaluations.completee_le)),
      orderBy: desc(auto_evaluations.completee_le),
    }),
  ])
  const evalParticipantIds = Array.from(new Set(evalCompletes.map((e) => e.participant_id)))
  const evalParticipants = evalParticipantIds.length
    ? await db
        .select({ id: participantsTable.id, prenom: participantsTable.prenom, nom: participantsTable.nom })
        .from(participantsTable)
        .where(inArray(participantsTable.id, evalParticipantIds))
    : []
  const evaluationsAvecParticipants = evalCompletes.map((e) => ({
    id: e.id,
    completee_le: e.completee_le as string,
    participant: evalParticipants.find((p) => p.id === e.participant_id) ?? null,
    reponses: e.auto_eval_reponses,
  }))

  // Fetch stats
  const messageIds = messages.map((m) => m.id)
  const envois = messageIds.length
    ? await db
        .select({
          statut: envois_participants.statut,
          ouvert_le: envois_participants.ouvert_le,
          quiz_complete: envois_participants.quiz_complete,
        })
        .from(envois_participants)
        .where(inArray(envois_participants.message_id, messageIds))
    : []

  const totalEnvoyes = envois?.filter((e) => e.statut === 'envoye').length ?? 0
  const totalOuverts = envois?.filter((e) => e.ouvert_le !== null).length ?? 0
  const totalQuiz = envois?.filter((e) => e.quiz_complete).length ?? 0

  const tauxOuverture =
    totalEnvoyes > 0 ? Math.round((totalOuverts / totalEnvoyes) * 100) : 0

  // Per-participant stats
  const participantStats = (participants ?? []).map((p) => ({
    id: p.id,
    prenom: p.prenom,
    nom: p.nom,
    email: p.email,
    status: 'En cours',
  }))

  const messageCount = (messages ?? []).length

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900">{formation.nom}</h1>
            <StatutBadge statut={formation.statut as FormationStatut} />
            <EditFormationModal formation={formation} />
          </div>
          {formation.date_formation && (
            <p className="mt-1 text-sm text-gray-500">
              Formation du {formatDate(formation.date_formation)}
            </p>
          )}
          {formation.description && (
            <p className="mt-1 text-sm text-gray-600 max-w-xl">{formation.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {formation.statut === 'brouillon' && (
            <ActivateButton formationId={params.id} />
          )}
          {formation.statut === 'active' && (
            <TerminerButton formationId={params.id} />
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          {
            id: 'participants',
            label: 'Participants',
            icon: 'Users',
            content: (
              <ParticipantsTab
                formationId={params.id}
                participants={participants ?? []}
              />
            ),
          },
          {
            id: 'planning',
            label: 'Planning',
            icon: 'Calendar',
            content: (
              <PlanningTab
                formationId={params.id}
                messageCount={messageCount}
                groupes={grouperParSujet(messages, resolus, sujetsPossibles)}
              />
            ),
          },
          {
            id: 'statistiques',
            label: 'Statistiques',
            icon: 'BarChart3',
            content: (
              <StatistiquesTab
                totalEnvoyes={totalEnvoyes}
                tauxOuverture={tauxOuverture}
                totalQuiz={totalQuiz}
                participants={participantStats}
              />
            ),
          },
          {
            id: 'auto-eval',
            label: 'Auto-évaluation',
            icon: 'ClipboardList',
            content: (
              <AutoEvalFormation
                formationId={params.id}
                evaluations={evaluationsAvecParticipants}
                totalCriteres={totalCriteres ?? 0}
                totalParticipants={(participants ?? []).length}
              />
            ),
          },
        ]}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Participants tab
// ---------------------------------------------------------------------------

function ParticipantsTab({
  formationId,
  participants,
}: {
  formationId: string
  participants: {
    id: string
    prenom: string
    nom: string
    email: string
    telephone: string | null
    canal_email: boolean
    canal_whatsapp: boolean
    created_at: string
  }[]
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">{participants.length} participant(s)</p>
        <AddParticipantModal formationId={formationId} />
      </div>

      {participants.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
          <p className="text-sm">Aucun participant pour l'instant.</p>
        </div>
      ) : (
        <div className="overflow-hidden border border-gray-100 rounded-lg">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Prénom</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nom</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Téléphone</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Canaux</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date ajout</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {participants.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-sm text-gray-900">{p.prenom}</td>
                  <td className="px-4 py-3 text-sm text-gray-900">{p.nom}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{p.email}</td>
                  <td className="px-4 py-3 text-sm text-gray-600">{p.telephone ?? '—'}</td>
                  <td className="px-4 py-3 text-sm">
                    <div className="flex items-center gap-1.5">
                      {p.canal_email && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700" title="Email">
                          ✉
                        </span>
                      )}
                      {p.canal_whatsapp && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-green-50 text-green-700" title="WhatsApp">
                          💬
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-500">
                    {new Date(p.created_at).toLocaleDateString('fr-FR')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <EditParticipantModal participant={p} />
                      <DeleteParticipantButton participantId={p.id} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Planning tab
// ---------------------------------------------------------------------------

interface GroupeSujet {
  topic_id: string
  topic_titre: string
  /** Support du sujet dans la formation. */
  support: Support
  /** Ce que le sujet permet : pictogramme validé, vidéo associée prête. */
  possibles: { picto: boolean; video: boolean }
  relances: RelancePlanning[]
}

/** Regroupe les messages par sujet, dans l'ordre du planning, avec ce que chacun enverra. */
function grouperParSujet(
  messages: {
    id: string
    statut: string
    jours_apres_formation: number | null
    topic_id: string
    relance_numero: number | null
    topics: { titre: string } | null
  }[],
  resolus: Awaited<ReturnType<typeof resoudreMessages>>,
  sujetsPossibles: Awaited<ReturnType<typeof possiblesDesSujets>>
): GroupeSujet[] {
  const groupes = new Map<string, GroupeSujet>()
  for (const msg of messages) {
    const resolu = resolus.get(msg.id)
    if (!resolu) continue
    if (!groupes.has(msg.topic_id)) {
      const possibles = sujetsPossibles.get(msg.topic_id) ?? { picto: false, video: false }
      groupes.set(msg.topic_id, {
        topic_id: msg.topic_id,
        topic_titre: msg.topics?.titre ?? '—',
        support: estSupport(resolu.supportSujet) ? resolu.supportSujet : supportParDefaut(possibles),
        possibles: { picto: possibles.picto, video: possibles.video },
        relances: [],
      })
    }
    const { resolution } = resolu
    groupes.get(msg.topic_id)!.relances.push({
      id: msg.id,
      relance_numero: msg.relance_numero ?? 1,
      statut: msg.statut as RelancePlanning['statut'],
      jours_apres_formation: msg.jours_apres_formation,
      video_titre: resolu.video?.titre ?? null,
      support_force: resolu.supportForce === 'picto' || resolu.supportForce === 'video' ? resolu.supportForce : null,
      possibles: resolu.possibles,
      envoi:
        resolution.support === null
          ? { support: null, raison: resolution.raison }
          : { support: resolution.support, repli: resolution.repli },
    })
  }
  return Array.from(groupes.values())
}

function PlanningTab({
  formationId,
  messageCount,
  groupes,
}: {
  formationId: string
  messageCount: number
  groupes: GroupeSujet[]
}) {
  const bloques = groupes.flatMap((g) => g.relances).filter((r) => r.statut === 'en_attente' && r.envoi.support === null).length

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-gray-500">
          {groupes.length} topic(s) — {messageCount} relance(s) planifiée(s)
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/formations/${formationId}/textes`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            <Type className="h-4 w-4" />
            Textes des piqûres
          </Link>
          {groupes.length > 0 && <SupportFormation formationId={formationId} />}
          <AddMessageModal formationId={formationId} messageCount={messageCount} />
        </div>
      </div>

      {bloques > 0 && (
        <div role="alert" className="mb-4 flex items-start gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertTriangle className="h-4 w-4 mt-0.5 flex-none" />
          <p>
            {bloques} relance(s) ne partiront pas : le concept n&apos;est pas validé et aucune vidéo n&apos;est prête. Validez le concept dans la
            bibliothèque, ou changez de support ci-dessous.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {groupes.length === 0 && (
          <div className="text-center py-12 text-gray-400">
            <Calendar className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm">Aucun message planifié.</p>
          </div>
        )}
        {groupes.map((groupe) => (
          <PlanningTopicGroup
            key={groupe.topic_id}
            formationId={formationId}
            topicId={groupe.topic_id}
            topicTitre={groupe.topic_titre}
            support={groupe.support}
            possibles={groupe.possibles}
            relances={groupe.relances}
          />
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Statistiques tab
// ---------------------------------------------------------------------------

function StatistiquesTab({
  totalEnvoyes,
  tauxOuverture,
  totalQuiz,
  participants,
}: {
  totalEnvoyes: number
  tauxOuverture: number
  totalQuiz: number
  participants: { id: string; prenom: string; nom: string; email: string; status: string }[]
}) {
  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
          <p className="text-xs font-medium text-blue-600 uppercase tracking-wide mb-1">
            Messages envoyés
          </p>
          <p className="text-3xl font-bold text-blue-700">{totalEnvoyes}</p>
        </div>
        <div className="bg-green-50 border border-green-100 rounded-xl p-4">
          <p className="text-xs font-medium text-green-600 uppercase tracking-wide mb-1">
            Taux d'ouverture
          </p>
          <p className="text-3xl font-bold text-green-700">{tauxOuverture}%</p>
        </div>
        <div className="bg-purple-50 border border-purple-100 rounded-xl p-4">
          <p className="text-xs font-medium text-purple-600 uppercase tracking-wide mb-1">
            Quiz complétés
          </p>
          <p className="text-3xl font-bold text-purple-700">{totalQuiz}</p>
        </div>
      </div>

      {/* Participants table */}
      {participants.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-700 mb-3">Suivi par participant</h3>
          <div className="overflow-hidden border border-gray-100 rounded-lg">
            <table className="min-w-full divide-y divide-gray-100">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Participant
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Email
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Statut
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-100">
                {participants.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">
                      {p.prenom} {p.nom}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600">{p.email}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-yellow-100 text-yellow-700">
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Action buttons (server-friendly form buttons)
// ---------------------------------------------------------------------------


