import { and, eq, isNull, ne } from 'drizzle-orm'
import { db } from '@/db'
import {
  engagements,
  envois_participants,
  formations,
  messages_planifies,
  participants,
  piqures_reponses,
  reponses_non_reconnues,
} from '@/db/schema'
import { chargerDonneesQuiz, chargerTextes, situationJouable } from './donnees'
import { type Action, type DonneesQuiz, type Engagement, type EtatPiqure, type Issue, jouer, type Resultat } from './parcours'
import type { TextesInterface } from './textes'
import { activationDeLaPiqure, sensDeLaPiqure } from './tirage'

// Piqûre d'un participant, retrouvée par le jeton de son envoi. L'état vit dans
// piqures_reponses (une ligne par envoi) et dans engagements.

type Ligne = typeof piqures_reponses.$inferSelect

export type Piqure = {
  envoiId: string
  prenom: string
  formation: string
  quiz: DonneesQuiz
  etat: EtatPiqure
  textes: TextesInterface
}

export type Chargement =
  | { type: 'introuvable' }
  // L'envoi n'est pas une piqûre à pictogramme : il se lit sur la page vidéo.
  | { type: 'video' }
  // Le concept n'a plus de pictogramme : rien à afficher.
  | { type: 'indisponible' }
  | { type: 'piqure'; piqure: Piqure }

async function chargerEnvoi(token: string) {
  const [envoi] = await db
    .select({
      id: envois_participants.id,
      support: envois_participants.support,
      participantId: envois_participants.participant_id,
      prenom: participants.prenom,
      topicId: messages_planifies.topic_id,
      formationId: formations.id,
      formation: formations.nom,
      miseEnSituation: formations.mise_en_situation,
    })
    .from(envois_participants)
    .innerJoin(participants, eq(participants.id, envois_participants.participant_id))
    .innerJoin(messages_planifies, eq(messages_planifies.id, envois_participants.message_id))
    .innerJoin(formations, eq(formations.id, messages_planifies.formation_id))
    .where(eq(envois_participants.token, token))
    .limit(1)
  return envoi
}

function versEtat(ligne: Ligne, avecSituation: boolean, engagement: Engagement | null): EtatPiqure {
  return {
    sens: ligne.sens as EtatPiqure['sens'],
    aide: ligne.aide,
    resultat: ligne.resultat as Resultat | null,
    nbEssais: ligne.nb_essais,
    activation: ligne.activation as EtatPiqure['activation'],
    avecSituation,
    situationOk: ligne.situation_ok,
    terminee: ligne.terminee_le !== null,
    engagement,
  }
}

async function chargerEngagement(reponseId: string): Promise<Engagement | null> {
  const [e] = await db.select().from(engagements).where(eq(engagements.reponse_id, reponseId)).limit(1)
  if (!e) return null
  return e.type === 'plan'
    ? { type: 'plan', declencheur: e.declencheur ?? '', action: e.action }
    : { type: 'defi', action: e.action, accepte: e.accepte }
}

/**
 * Charge la piqûre d'un jeton et, à la première visite, crée sa ligne : c'est là que se
 * décident le sens du quiz (il alterne pour un même concept) et l'étape d'activation (plan
 * et défi alternent d'une piqûre à l'autre pour le participant).
 */
export async function chargerPiqure(token: string): Promise<Chargement> {
  const envoi = await chargerEnvoi(token)
  if (!envoi) return { type: 'introuvable' }
  if (envoi.support !== 'picto') return { type: 'video' }

  const quiz = await chargerDonneesQuiz(envoi.topicId, envoi.id)
  if (!quiz) return { type: 'indisponible' }

  let [ligne] = await db.select().from(piqures_reponses).where(eq(piqures_reponses.envoi_id, envoi.id)).limit(1)
  if (!ligne) {
    const autres = and(eq(piqures_reponses.participant_id, envoi.participantId), ne(piqures_reponses.envoi_id, envoi.id))
    const [surCeConcept, toutes] = await Promise.all([
      db.$count(piqures_reponses, and(autres, eq(piqures_reponses.topic_id, envoi.topicId))),
      db.$count(piqures_reponses, autres),
    ])
    await db
      .insert(piqures_reponses)
      .values({
        envoi_id: envoi.id,
        participant_id: envoi.participantId,
        topic_id: envoi.topicId,
        // Le sens B demande au moins un autre dessin à proposer.
        sens: quiz.pictos.length > 1 ? sensDeLaPiqure(surCeConcept) : 'a',
        activation: activationDeLaPiqure(toutes),
      })
      .onConflictDoNothing()
    ;[ligne] = await db.select().from(piqures_reponses).where(eq(piqures_reponses.envoi_id, envoi.id)).limit(1)
  }

  const [textes, engagement] = await Promise.all([
    chargerTextes(envoi.formationId),
    ligne.terminee_le ? chargerEngagement(ligne.id) : null,
  ])
  return {
    type: 'piqure',
    piqure: {
      envoiId: envoi.id,
      prenom: envoi.prenom,
      formation: envoi.formation,
      quiz,
      etat: versEtat(ligne, envoi.miseEnSituation && situationJouable(quiz), engagement),
      textes,
    },
  }
}

/** Note la première ouverture de la piqûre, comme le fait la page vidéo. */
export async function marquerOuverte(envoiId: string) {
  await db
    .update(envois_participants)
    .set({ ouvert_le: new Date().toISOString() })
    .where(and(eq(envois_participants.id, envoiId), isNull(envois_participants.ouvert_le)))
}

/**
 * Joue une action du participant et enregistre ce qui en découle, dans une seule transaction.
 * La ligne est verrouillée le temps de l'action : deux envois simultanés (double clic, deux
 * onglets) passent l'un après l'autre, et le second est refusé comme « étape déjà passée ».
 */
export async function executer(piqure: Piqure, action: Action): Promise<Issue> {
  return db.transaction(async (tx) => {
    const [ligne] = await tx
      .select()
      .from(piqures_reponses)
      .where(eq(piqures_reponses.envoi_id, piqure.envoiId))
      .for('update')
    // L'engagement n'existe qu'une fois la piqûre terminée, et plus rien ne se joue ensuite.
    const etat = versEtat(ligne, piqure.etat.avecSituation, null)
    const issue = jouer(etat, action, piqure.quiz)
    if (!issue.ok) return issue

    const suivant = issue.etat
    await tx
      .update(piqures_reponses)
      .set({
        aide: suivant.aide,
        resultat: suivant.resultat,
        nb_essais: suivant.nbEssais,
        situation_ok: suivant.situationOk,
        terminee_le: suivant.terminee ? new Date().toISOString() : null,
      })
      .where(eq(piqures_reponses.id, ligne.id))

    if (issue.nonReconnue) {
      // Sans identifiant de participant : la saisie sert à enrichir les réponses acceptées.
      await tx.insert(reponses_non_reconnues).values({ topic_id: ligne.topic_id, texte: issue.nonReconnue })
    }
    if (suivant.resultat && !etat.resultat) {
      await tx.update(envois_participants).set({ quiz_complete: true }).where(eq(envois_participants.id, piqure.envoiId))
    }
    if (suivant.engagement) {
      const e = suivant.engagement
      await tx.insert(engagements).values({
        reponse_id: ligne.id,
        participant_id: ligne.participant_id,
        topic_id: ligne.topic_id,
        type: e.type,
        declencheur: e.type === 'plan' ? e.declencheur : null,
        action: e.action,
        accepte: e.type === 'plan' ? true : e.accepte,
      })
    }
    return issue
  })
}
