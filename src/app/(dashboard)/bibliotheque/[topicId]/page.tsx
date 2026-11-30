export const dynamic = 'force-dynamic'

import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm'
import { db } from '@/db'
import { pictos, quiz_questions, reponses_non_reconnues, topics, topics_historique, users, videos } from '@/db/schema'
import { idsApparentes } from '@/lib/piqure/donnees'
import { signedVideoUrl } from '@/lib/storage'
import { isUuid } from '@/lib/uuid'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Video, HelpCircle, CheckCircle, Eye, History, Link2, MessageCircleQuestion, Shapes } from 'lucide-react'
import VideoForm from './VideoForm'
import QuizForm from './QuizForm'
import FicheConcept from './FicheConcept'
import VideoAssociee from './VideoAssociee'
import BoutonAction from './BoutonAction'
import VideoPreviewButton from '@/components/VideoPreviewButton'

type VideoRow = { id: string; topic_id: string; titre: string; vimeo_id: string | null; storage_path: string | null; duree_secondes: number | null; ordre: number; created_at: string; statut: string }
type QuizRow = { id: string; topic_id: string; question: string; options: string[]; bonne_reponse: number; feedback_correct: string | null; feedback_incorrect: string | null; created_at: string }

type PageProps = {
  params: { topicId: string }
}

export default async function TopicDetailPage({ params }: PageProps) {
  const { topicId } = params
  if (!isUuid(topicId)) notFound()

  const [[topicRow], videoRows, questionRows] = await Promise.all([
    db.select().from(topics).where(eq(topics.id, topicId)).limit(1),
    db.select().from(videos).where(eq(videos.topic_id, topicId)).orderBy(asc(videos.ordre)),
    db.select().from(quiz_questions).where(eq(quiz_questions.topic_id, topicId)).orderBy(asc(quiz_questions.created_at)),
  ])

  if (!topicRow) {
    notFound()
  }

  const topic = topicRow

  const videoList: VideoRow[] = videoRows
  const questionList: QuizRow[] = questionRows
  const canAddVideo = videoList.length < 3

  // Génère des URLs signées (2h) pour les vidéos hébergées dans le bucket
  const videoListWithUrls = await Promise.all(
    videoList.map(async (video) => {
      if (video.storage_path) {
        const previewUrl = await signedVideoUrl(video.storage_path, 7200).catch(() => null)
        return { ...video, previewUrl }
      }
      return { ...video, previewUrl: null }
    })
  )

  // Fiche du concept : dessin, concepts de la même collection, vidéos de toute la bibliothèque,
  // saisies non reconnues et historique.
  const [[picto], autres, apparentes, toutesLesVideos, nonReconnues, historique] = await Promise.all([
    db
      .select({ id: pictos.id, avecLibelle: sql<boolean>`${pictos.avec_libelle} is not null` })
      .from(pictos)
      .where(eq(pictos.topic_id, topicId))
      .limit(1),
    db
      .select({ id: topics.id, titre: topics.titre })
      .from(topics)
      .where(and(ne(topics.id, topicId), topic.collection === null ? isNull(topics.collection) : eq(topics.collection, topic.collection)))
      .orderBy(asc(topics.titre)),
    idsApparentes(topicId),
    db
      .select({
        id: videos.id,
        titre: videos.titre,
        sujet: topics.titre,
        duree_secondes: videos.duree_secondes,
        created_at: videos.created_at,
        statut: videos.statut,
        storage_path: videos.storage_path,
      })
      .from(videos)
      .innerJoin(topics, eq(topics.id, videos.topic_id))
      .orderBy(asc(videos.titre)),
    db
      .select({ texte: sql<string>`lower(${reponses_non_reconnues.texte})`, nombre: sql<number>`count(*)::int` })
      .from(reponses_non_reconnues)
      .where(eq(reponses_non_reconnues.topic_id, topicId))
      .groupBy(sql`lower(${reponses_non_reconnues.texte})`)
      .orderBy(sql`count(*) desc`, sql`lower(${reponses_non_reconnues.texte})`)
      .limit(30),
    db
      .select({ champ: topics_historique.champ, cree_le: topics_historique.cree_le, auteur: users.email })
      .from(topics_historique)
      .leftJoin(users, eq(users.id, topics_historique.auteur_id))
      .where(eq(topics_historique.topic_id, topicId))
      .orderBy(desc(topics_historique.cree_le))
      .limit(20),
  ])
  const videosDeLaBibliotheque = await Promise.all(
    toutesLesVideos.map(async ({ storage_path, ...v }) => ({
      ...v,
      previewUrl: storage_path ? await signedVideoUrl(storage_path, 7200).catch(() => null) : null,
    }))
  )
  const estConcept = Boolean(picto)

  const optionLabels = ['A', 'B', 'C', 'D'] as const

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

        {/* Back button + Header */}
        <div>
          <Link
            href="/bibliotheque"
            className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 mb-4 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Retour à la bibliothèque
          </Link>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold text-gray-900">{topic.titre}</h1>
                {estConcept &&
                  (topic.etat_textes === 'valide' ? (
                    <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">Validé</span>
                  ) : (
                    <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">Brouillon</span>
                  ))}
              </div>
              {topic.collection && <p className="mt-1 text-sm text-gray-500">Collection « {topic.collection} »</p>}
              {topic.description && (
                <p className="mt-2 text-gray-500">{topic.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {estConcept && (
                <Link
                  href={`/bibliotheque/${topicId}/apercu`}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
                >
                  <Eye className="h-4 w-4" />
                  Tester comme un participant
                </Link>
              )}
              <VideoForm topicId={topicId} disabled={!canAddVideo} />
            </div>
          </div>
        </div>

        {/* Concept à pictogramme */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center gap-2 px-6 py-4 border-b border-gray-100">
            <Shapes className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-semibold text-gray-900">Concept à pictogramme</h2>
          </div>
          <FicheConcept
            key={`${topic.updated_at}:${picto?.id ?? ''}:${apparentes.join()}`}
            sujet={topic}
            picto={picto ?? null}
            autres={autres}
            apparentes={apparentes}
          />
        </section>

        {/* Vidéo associée */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="px-6 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-blue-600" />
              <h2 className="text-lg font-semibold text-gray-900">Vidéo associée</h2>
            </div>
            <p className="mt-1 text-sm text-gray-500">
              {!topic.video_id
                ? 'Aucune vidéo pour ce sujet : seul le support « Pictogramme » est disponible dans les formations.'
                : videosDeLaBibliotheque.find((v) => v.id === topic.video_id)?.statut === 'prete'
                  ? 'Les supports « Vidéo » et « Vidéo, puis pictogramme » sont disponibles pour ce sujet dans les formations.'
                  : 'La vidéo associée n’est pas prête : elle ne part pas en piqûre tant qu’elle est archivée ou en traitement.'}
            </p>
          </div>
          <VideoAssociee topicId={topicId} associee={topic.video_id} videos={videosDeLaBibliotheque} />
        </section>

        {/* Videos Section */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <Video className="h-5 w-5 text-blue-600" />
              <h2 className="text-lg font-semibold text-gray-900">Vidéos</h2>
              <span className="ml-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs font-medium">
                {videoList.length}/3
              </span>
            </div>
          </div>

          {videoList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-6">
              <Video className="h-10 w-10 text-gray-200 mb-3" />
              <p className="text-gray-400 text-sm">Aucune vidéo. Ajoutez jusqu&apos;à 3 vidéos de rappel.</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-50">
              {videoListWithUrls.map((video) => (
                <li key={video.id} className="flex items-center gap-4 px-6 py-4">
                  {/* Aperçu vidéo */}
                  {video.previewUrl ? (
                    <VideoPreviewButton url={video.previewUrl} titre={video.titre} />
                  ) : (
                    <div className="flex-shrink-0 w-28 h-16 rounded-lg bg-gray-100 flex items-center justify-center">
                      <Video className="h-6 w-6 text-gray-300" />
                    </div>
                  )}

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                        {video.ordre}
                      </span>
                      <span className="font-medium text-gray-900 truncate">{video.titre}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-gray-400">
                      {video.storage_path ? (
                        <span className="text-green-600">✓ Hébergée</span>
                      ) : video.vimeo_id ? (
                        <span>Vimeo: {video.vimeo_id}</span>
                      ) : null}
                      {video.duree_secondes && (
                        <span>{Math.floor(video.duree_secondes / 60)}min {video.duree_secondes % 60}s</span>
                      )}
                      {video.statut === 'archivee' && <span className="text-amber-700">Archivée : elle ne part plus en piqûre</span>}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1">
                    <VideoForm topicId={topicId} video={video} mode="edit" disabled={false} />
                    {video.statut === 'archivee' ? (
                      <BoutonAction action="reactiver" url={`/api/videos/${video.id}`} methode="PATCH" corps={{ statut: 'prete' }} titre="Réactiver la vidéo" />
                    ) : (
                      <BoutonAction action="archiver" url={`/api/videos/${video.id}`} methode="PATCH" corps={{ statut: 'archivee' }} titre="Archiver la vidéo (elle ne part plus en piqûre)" />
                    )}
                    <BoutonAction
                      action="supprimer"
                      url={`/api/videos/${video.id}`}
                      methode="DELETE"
                      titre="Supprimer la vidéo"
                      confirmation="Supprimer cette vidéo ? Les piqûres qui l'utilisaient partiront en pictogramme si le concept est validé ; sinon elles resteront en attente."
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quiz Section */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-purple-600" />
              <h2 className="text-lg font-semibold text-gray-900">Questions QCM (après la vidéo)</h2>
              <span className="ml-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-xs font-medium">
                {questionList.length}
              </span>
            </div>
            <QuizForm topicId={topicId} />
          </div>

          {questionList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center px-6">
              <HelpCircle className="h-10 w-10 text-gray-200 mb-3" />
              <p className="text-gray-400 text-sm">Aucune question. Ajoutez des questions pour tester les participants.</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-50">
              {questionList.map((q, idx) => {
                const options = Array.isArray(q.options) ? q.options as string[] : []
                return (
                  <li key={q.id} className="px-6 py-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <p className="font-medium text-gray-900">
                          <span className="text-gray-400 mr-2">Q{idx + 1}.</span>
                          {q.question}
                        </p>
                        <ul className="mt-3 space-y-1.5">
                          {options.map((opt, i) => (
                            <li
                              key={i}
                              className={`flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg ${
                                i === q.bonne_reponse
                                  ? 'bg-green-50 text-green-800'
                                  : 'text-gray-600'
                              }`}
                            >
                              {i === q.bonne_reponse && (
                                <CheckCircle className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
                              )}
                              {i !== q.bonne_reponse && (
                                <span className="w-3.5 h-3.5 flex-shrink-0" />
                              )}
                              <span className="font-medium">{optionLabels[i]}.</span>
                              {opt}
                            </li>
                          ))}
                        </ul>
                        {(q.feedback_correct || q.feedback_incorrect) && (
                          <div className="mt-2 space-y-0.5">
                            {q.feedback_correct && (
                              <p className="text-xs text-green-600 italic">✓ {q.feedback_correct}</p>
                            )}
                            {q.feedback_incorrect && (
                              <p className="text-xs text-orange-500 italic">✗ {q.feedback_incorrect}</p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <QuizForm topicId={topicId} question={q} mode="edit" />
                        <BoutonAction action="supprimer" url={`/api/quiz-questions/${q.id}`} methode="DELETE" titre="Supprimer la question" confirmation="Supprimer cette question ?" />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Saisies non reconnues */}
        {estConcept && (
          <section className="bg-white rounded-xl shadow-sm border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <MessageCircleQuestion className="h-5 w-5 text-gray-500" />
                <h2 className="text-lg font-semibold text-gray-900">Saisies non reconnues</h2>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                Ce que des participants ont répondu sans être reconnus, sans lien avec eux. Ajoutez aux réponses acceptées celles qui devraient l&apos;être.
              </p>
            </div>
            {nonReconnues.length === 0 ? (
              <p className="px-6 py-6 text-sm text-gray-500">Aucune pour l&apos;instant.</p>
            ) : (
              <ul className="flex flex-wrap gap-2 px-6 py-4">
                {nonReconnues.map((r) => (
                  <li key={r.texte} className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-800">
                    {r.texte}
                    {r.nombre > 1 && <span className="ml-1.5 text-xs text-gray-500">× {r.nombre}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Historique */}
        {historique.length > 0 && (
          <section className="bg-white rounded-xl shadow-sm border border-gray-200">
            <div className="flex items-center gap-2 px-6 py-4 border-b border-gray-100">
              <History className="h-5 w-5 text-gray-500" />
              <h2 className="text-lg font-semibold text-gray-900">Historique des modifications</h2>
            </div>
            <ul className="divide-y divide-gray-50 text-sm">
              {historique.map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-4 px-6 py-2">
                  <span className="w-36 text-gray-500 tabular-nums">
                    {new Date(h.cree_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span className="flex-1 text-gray-900">{h.champ}</span>
                  <span className="text-gray-500">{h.auteur ?? '—'}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
