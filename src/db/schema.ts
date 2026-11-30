import { relations, sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

// Schéma repris à l'identique de l'ancienne base Supabase (contraintes mesurées sur la base
// de production : FK toutes en ON DELETE CASCADE, CHECK et UNIQUE ci-dessous). Les noms de
// propriétés gardent le snake_case des colonnes pour que le code lise les mêmes champs.

// timestamptz renvoyé en chaîne ISO (comme le faisait Supabase) plutôt qu'au format texte
// natif de Postgres, pour que le code existant reçoive exactement les mêmes valeurs.
const timestamptz = customType<{ data: string; driverData: string }>({
  dataType() {
    return 'timestamp with time zone'
  },
  fromDriver(value) {
    return new Date(value).toISOString()
  },
})

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea'
  },
})

const now = sql`now()`

/** Les neuf textes d'un concept à pictogramme (clés du prototype « Test des piqûres de rappel »). */
export type TextesConcept = {
  t: string
  k: string
  d: string
  s: string
  ok: string
  ko1: string
  ko2: string
  w: string
  c: string
}

/** Remplace auth.users de Supabase : mêmes id, pour que formations.formateur_id reste valide. */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  // NULL tant que le mot de passe n'a pas été défini (scripts/set-password.mjs).
  password_hash: text('password_hash'),
  created_at: timestamptz('created_at').notNull().default(now),
})

export const formations = pgTable(
  'formations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nom: text('nom').notNull(),
    description: text('description'),
    formateur_id: uuid('formateur_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    statut: text('statut').notNull().default('brouillon'),
    date_formation: date('date_formation', { mode: 'string' }),
    created_at: timestamptz('created_at').notNull().default(now),
    updated_at: timestamptz('updated_at').notNull().default(now),
    // Piqûres à pictogramme : une mise en situation précède le plan ou le défi.
    mise_en_situation: boolean('mise_en_situation').notNull().default(false),
  },
  (t) => [
    check('formations_statut_check', sql`${t.statut} in ('brouillon', 'active', 'terminee')`),
    index('formations_formateur_id_idx').on(t.formateur_id),
  ]
)

// Un sujet est aussi un « concept » dès qu'il porte un pictogramme et ses textes : il peut
// alors partir en piqûre à pictogramme (page /p/[token]) une fois validé.
export const topics = pgTable(
  'topics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    titre: text('titre').notNull(),
    description: text('description'),
    created_at: timestamptz('created_at').notNull().default(now),
    updated_at: timestamptz('updated_at').notNull().default(now),
    // Bibliothèque d'origine (ex. « Gestion de conflits ») et rang dans cette bibliothèque.
    // Les leurres d'un quiz sont tirés dans la même collection.
    collection: text('collection'),
    ordre: integer('ordre'),
    // Mots et expressions reconnus en saisie libre, séparés par des virgules.
    reponses_acceptees: text('reponses_acceptees'),
    definition: text('definition'),
    situation: text('situation'),
    reaction_ok: text('reaction_ok'),
    reaction_ko1: text('reaction_ko1'),
    reaction_ko2: text('reaction_ko2'),
    explication: text('explication'),
    defi: text('defi'),
    // Seuls les concepts « valide » partent en piqûre à pictogramme.
    etat_textes: text('etat_textes').notNull().default('brouillon'),
    // Textes tels qu'importés, pour « Rétablir le texte d'origine ».
    textes_origine: jsonb('textes_origine').$type<TextesConcept>(),
    // Vidéo associée au concept, choisie parmi toutes les vidéos de la bibliothèque.
    video_id: uuid('video_id').references((): AnyPgColumn => videos.id, { onDelete: 'set null' }),
  },
  (t) => [
    check('topics_etat_textes_check', sql`${t.etat_textes} in ('brouillon', 'valide')`),
    unique('topics_collection_ordre_key').on(t.collection, t.ordre),
  ]
)

export const videos = pgTable(
  'videos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    titre: text('titre').notNull(),
    vimeo_id: text('vimeo_id'),
    duree_secondes: integer('duree_secondes'),
    ordre: integer('ordre').notNull(),
    created_at: timestamptz('created_at').notNull().default(now),
    storage_path: text('storage_path'),
    // Seule une vidéo « prete » peut partir en piqûre ; « archivee » la retire sans la supprimer.
    statut: text('statut').notNull().default('prete'),
  },
  (t) => [
    check('videos_ordre_check', sql`${t.ordre} between 1 and 3`),
    check('videos_statut_check', sql`${t.statut} in ('prete', 'en_traitement', 'archivee')`),
    unique('videos_topic_id_ordre_key').on(t.topic_id, t.ordre),
  ]
)

export const participants = pgTable(
  'participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    formation_id: uuid('formation_id')
      .notNull()
      .references(() => formations.id, { onDelete: 'cascade' }),
    prenom: text('prenom').notNull(),
    nom: text('nom').notNull(),
    email: text('email').notNull(),
    telephone: text('telephone'),
    created_at: timestamptz('created_at').notNull().default(now),
    canal_email: boolean('canal_email').notNull().default(true),
    canal_whatsapp: boolean('canal_whatsapp').notNull().default(false),
  },
  (t) => [index('participants_formation_id_idx').on(t.formation_id)]
)

export const formation_topics = pgTable(
  'formation_topics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    formation_id: uuid('formation_id')
      .notNull()
      .references(() => formations.id, { onDelete: 'cascade' }),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    ordre: integer('ordre').notNull(),
    // Support des piqûres de ce sujet dans cette formation.
    support: text('support').notNull().default('picto'),
  },
  (t) => [
    unique('formation_topics_formation_id_topic_id_key').on(t.formation_id, t.topic_id),
    check('formation_topics_support_check', sql`${t.support} in ('picto', 'video', 'video_puis_picto')`),
  ]
)

export const messages_planifies = pgTable(
  'messages_planifies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    formation_id: uuid('formation_id')
      .notNull()
      .references(() => formations.id, { onDelete: 'cascade' }),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    // SET NULL : supprimer une vidéo ne supprime plus les messages qui l'utilisaient ;
    // ils se replient sur le pictogramme à l'envoi (voir src/lib/piqure/support.ts).
    video_id: uuid('video_id').references(() => videos.id, { onDelete: 'set null' }),
    numero_ordre: integer('numero_ordre').notNull(),
    type_planification: text('type_planification').notNull(),
    date_envoi: timestamptz('date_envoi'),
    jours_apres_formation: integer('jours_apres_formation'),
    statut: text('statut').notNull().default('en_attente'),
    created_at: timestamptz('created_at').notNull().default(now),
    relance_numero: integer('relance_numero').default(1),
    // Vide : le support est celui du sujet dans la formation (formation_topics.support).
    support_force: text('support_force'),
  },
  (t) => [
    check('messages_planifies_support_force_check', sql`${t.support_force} in ('picto', 'video')`),
    check('messages_planifies_numero_ordre_check', sql`${t.numero_ordre} > 0`),
    check(
      'messages_planifies_type_planification_check',
      sql`${t.type_planification} in ('date_fixe', 'delai_relatif')`
    ),
    check('messages_planifies_statut_check', sql`${t.statut} in ('en_attente', 'envoye', 'erreur')`),
    check('messages_planifies_relance_numero_check', sql`${t.relance_numero} between 1 and 3`),
    index('messages_planifies_formation_id_idx').on(t.formation_id),
  ]
)

export const envois_participants = pgTable(
  'envois_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    message_id: uuid('message_id')
      .notNull()
      .references(() => messages_planifies.id, { onDelete: 'cascade' }),
    participant_id: uuid('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    token: uuid('token').notNull().defaultRandom().unique(),
    envoye_le: timestamptz('envoye_le'),
    ouvert_le: timestamptz('ouvert_le'),
    quiz_complete: boolean('quiz_complete').notNull().default(false),
    statut: text('statut').notNull().default('en_attente'),
    created_at: timestamptz('created_at').notNull().default(now),
    desabonne: boolean('desabonne').default(false),
    // Si renseigné et dans le futur, le cron n'envoie pas cet envoi avant cette date.
    reporter_a: timestamptz('reporter_a'),
    // Support réellement envoyé, figé à l'envoi. Vide : envoi d'avant les pictogrammes (vidéo).
    support: text('support'),
  },
  (t) => [
    check('envois_participants_support_check', sql`${t.support} in ('picto', 'video')`),
    check('envois_participants_statut_check', sql`${t.statut} in ('en_attente', 'envoye', 'erreur')`),
    index('envois_participants_message_id_idx').on(t.message_id),
    index('envois_participants_participant_id_idx').on(t.participant_id),
  ]
)

export const quiz_questions = pgTable(
  'quiz_questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    options: jsonb('options').$type<string[]>().notNull(),
    bonne_reponse: integer('bonne_reponse').notNull(),
    explication: text('explication'),
    created_at: timestamptz('created_at').notNull().default(now),
    feedback_correct: text('feedback_correct'),
    feedback_incorrect: text('feedback_incorrect'),
  },
  (t) => [check('quiz_questions_bonne_reponse_check', sql`${t.bonne_reponse} between 0 and 3`)]
)

export const quiz_reponses = pgTable(
  'quiz_reponses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    envoi_id: uuid('envoi_id')
      .notNull()
      .references(() => envois_participants.id, { onDelete: 'cascade' }),
    question_id: uuid('question_id')
      .notNull()
      .references(() => quiz_questions.id, { onDelete: 'cascade' }),
    reponse_choisie: integer('reponse_choisie').notNull(),
    est_correcte: boolean('est_correcte').notNull(),
    repondu_le: timestamptz('repondu_le').notNull().default(now),
  },
  (t) => [unique('quiz_reponses_envoi_id_question_id_key').on(t.envoi_id, t.question_id)]
)

export const auto_eval_criteres = pgTable('auto_eval_criteres', {
  id: uuid('id').primaryKey().defaultRandom(),
  affirmation: text('affirmation').notNull(),
  ordre: integer('ordre').notNull().default(0),
  actif: boolean('actif').notNull().default(true),
  created_at: timestamptz('created_at').default(now),
  categorie: text('categorie'),
})

export const auto_evaluations = pgTable(
  'auto_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    participant_id: uuid('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    formation_id: uuid('formation_id')
      .notNull()
      .references(() => formations.id, { onDelete: 'cascade' }),
    token: uuid('token').notNull().defaultRandom().unique(),
    prochaine_eval_at: timestamptz('prochaine_eval_at'),
    completee_le: timestamptz('completee_le'),
    created_at: timestamptz('created_at').default(now),
  },
  (t) => [index('auto_evaluations_formation_id_idx').on(t.formation_id)]
)

export const auto_eval_reponses = pgTable(
  'auto_eval_reponses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    evaluation_id: uuid('evaluation_id')
      .notNull()
      .references(() => auto_evaluations.id, { onDelete: 'cascade' }),
    critere_id: uuid('critere_id')
      .notNull()
      .references(() => auto_eval_criteres.id, { onDelete: 'cascade' }),
    reponse: boolean('reponse').notNull(),
    created_at: timestamptz('created_at').default(now),
  },
  (t) => [
    unique('auto_eval_reponses_evaluation_id_critere_id_key').on(t.evaluation_id, t.critere_id),
  ]
)

// ---------------------------------------------------------------------------
// Piqûres à pictogramme
// ---------------------------------------------------------------------------

/** Pictogramme d'un concept. Remplacer un dessin crée une nouvelle ligne : l'id sert de clé de cache. */
export const pictos = pgTable(
  'pictos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic_id: uuid('topic_id')
      .notNull()
      .unique()
      .references(() => topics.id, { onDelete: 'cascade' }),
    // Version montrée pendant le quiz : elle ne doit porter aucun libellé.
    sans_libelle: bytea('sans_libelle').notNull(),
    format: text('format').notNull(),
    avec_libelle: bytea('avec_libelle'),
    format_avec: text('format_avec'),
    origine: text('origine'),
    cree_le: timestamptz('cree_le').notNull().default(now),
  },
  (t) => [
    check('pictos_format_check', sql`${t.format} in ('svg', 'png')`),
    check('pictos_format_avec_check', sql`${t.format_avec} in ('svg', 'png')`),
  ]
)

/** Paires de concepts proches : les réponses de l'un valent pour l'autre, et ils ne se servent pas de leurres. */
export const topics_apparentes = pgTable(
  'topics_apparentes',
  {
    topic_a_id: uuid('topic_a_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    topic_b_id: uuid('topic_b_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.topic_a_id, t.topic_b_id] }),
    // Une paire n'est rangée que dans un sens.
    check('topics_apparentes_ordre_check', sql`${t.topic_a_id} < ${t.topic_b_id}`),
  ]
)

/** Textes de l'interface des piqûres : valeur globale (formation_id vide) ou surcharge d'une formation. */
export const textes_interface = pgTable(
  'textes_interface',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    formation_id: uuid('formation_id').references(() => formations.id, { onDelete: 'cascade' }),
    cle: text('cle').notNull(),
    valeur: text('valeur').notNull(),
  },
  (t) => [
    unique('textes_interface_formation_id_cle_key').on(t.formation_id, t.cle),
    uniqueIndex('textes_interface_global_cle_key').on(t.cle).where(sql`${t.formation_id} is null`),
  ]
)

/** Une ligne par piqûre à pictogramme commencée par un participant. */
export const piqures_reponses = pgTable(
  'piqures_reponses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    envoi_id: uuid('envoi_id')
      .notNull()
      .unique()
      .references(() => envois_participants.id, { onDelete: 'cascade' }),
    participant_id: uuid('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    // a : dessin vers concept ; b : concept vers dessin.
    sens: text('sens').notNull(),
    // Le participant a demandé les quatre titres.
    aide: boolean('aide').notNull().default(false),
    // Vide tant que le quiz n'est pas tranché.
    resultat: text('resultat'),
    nb_essais: integer('nb_essais').notNull().default(0),
    // Étape d'activation de cette piqûre, en alternance stricte pour le participant.
    activation: text('activation').notNull(),
    // Mise en situation (option de la formation) : vide si elle n'a pas été jouée.
    situation_ok: boolean('situation_ok'),
    cree_le: timestamptz('cree_le').notNull().default(now),
    // Renseigné quand le participant atteint l'écran de fin.
    terminee_le: timestamptz('terminee_le'),
  },
  (t) => [
    check('piqures_reponses_sens_check', sql`${t.sens} in ('a', 'b')`),
    check('piqures_reponses_resultat_check', sql`${t.resultat} in ('trouve_seul', 'trouve_aide', 'rate')`),
    check('piqures_reponses_activation_check', sql`${t.activation} in ('plan', 'defi')`),
    index('piqures_reponses_participant_id_idx').on(t.participant_id),
  ]
)

/** Plan « si… alors… » ou défi de la semaine pris à la fin d'une piqûre. Donnée personnelle du participant. */
export const engagements = pgTable(
  'engagements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reponse_id: uuid('reponse_id')
      .notNull()
      .unique()
      .references(() => piqures_reponses.id, { onDelete: 'cascade' }),
    participant_id: uuid('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    // Plan : « La prochaine fois que… ». Vide pour un défi.
    declencheur: text('declencheur'),
    // Plan : « …alors je… ». Défi : le texte du défi tel qu'il a été proposé.
    action: text('action').notNull(),
    accepte: boolean('accepte').notNull(),
    suivi: text('suivi'),
    cree_le: timestamptz('cree_le').notNull().default(now),
  },
  (t) => [
    check('engagements_type_check', sql`${t.type} in ('plan', 'defi')`),
    check('engagements_suivi_check', sql`${t.suivi} in ('applique', 'pas_encore')`),
    index('engagements_participant_id_idx').on(t.participant_id),
  ]
)

/** Saisies libres refusées, par concept et sans lien avec le participant, pour enrichir les réponses acceptées. */
export const reponses_non_reconnues = pgTable(
  'reponses_non_reconnues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    texte: text('texte').notNull(),
    cree_le: timestamptz('cree_le').notNull().default(now),
  },
  (t) => [index('reponses_non_reconnues_topic_id_idx').on(t.topic_id)]
)

/** Historique des modifications d'un concept : qui a changé quel champ, et quand. */
export const topics_historique = pgTable(
  'topics_historique',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topic_id: uuid('topic_id')
      .notNull()
      .references(() => topics.id, { onDelete: 'cascade' }),
    auteur_id: uuid('auteur_id').references(() => users.id, { onDelete: 'set null' }),
    champ: text('champ').notNull(),
    cree_le: timestamptz('cree_le').notNull().default(now),
  },
  (t) => [index('topics_historique_topic_id_idx').on(t.topic_id)]
)

/** Incidents d'envoi : repli d'une vidéo sur le pictogramme, ou message bloqué. Un par message et par type. */
export const journal = pgTable(
  'journal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(),
    formation_id: uuid('formation_id')
      .notNull()
      .references(() => formations.id, { onDelete: 'cascade' }),
    message_id: uuid('message_id')
      .notNull()
      .references(() => messages_planifies.id, { onDelete: 'cascade' }),
    detail: text('detail').notNull(),
    cree_le: timestamptz('cree_le').notNull().default(now),
  },
  (t) => [
    check('journal_type_check', sql`${t.type} in ('repli_picto', 'envoi_bloque')`),
    unique('journal_type_message_id_key').on(t.type, t.message_id),
  ]
)

// Relations nommées comme les tables, pour que les jointures gardent la forme des
// « embedded selects » Supabase (ex. participant.formations.formateur_id).
export const formationsRelations = relations(formations, ({ one, many }) => ({
  users: one(users, { fields: [formations.formateur_id], references: [users.id] }),
  participants: many(participants),
  formation_topics: many(formation_topics),
  messages_planifies: many(messages_planifies),
  auto_evaluations: many(auto_evaluations),
}))

export const topicsRelations = relations(topics, ({ many }) => ({
  videos: many(videos),
  quiz_questions: many(quiz_questions),
  formation_topics: many(formation_topics),
  messages_planifies: many(messages_planifies),
}))

export const videosRelations = relations(videos, ({ one, many }) => ({
  topics: one(topics, { fields: [videos.topic_id], references: [topics.id] }),
  messages_planifies: many(messages_planifies),
}))

export const participantsRelations = relations(participants, ({ one, many }) => ({
  formations: one(formations, { fields: [participants.formation_id], references: [formations.id] }),
  envois_participants: many(envois_participants),
  auto_evaluations: many(auto_evaluations),
}))

export const formationTopicsRelations = relations(formation_topics, ({ one }) => ({
  formations: one(formations, { fields: [formation_topics.formation_id], references: [formations.id] }),
  topics: one(topics, { fields: [formation_topics.topic_id], references: [topics.id] }),
}))

export const messagesPlanifiesRelations = relations(messages_planifies, ({ one, many }) => ({
  formations: one(formations, { fields: [messages_planifies.formation_id], references: [formations.id] }),
  topics: one(topics, { fields: [messages_planifies.topic_id], references: [topics.id] }),
  videos: one(videos, { fields: [messages_planifies.video_id], references: [videos.id] }),
  envois_participants: many(envois_participants),
}))

export const envoisParticipantsRelations = relations(envois_participants, ({ one, many }) => ({
  messages_planifies: one(messages_planifies, {
    fields: [envois_participants.message_id],
    references: [messages_planifies.id],
  }),
  participants: one(participants, {
    fields: [envois_participants.participant_id],
    references: [participants.id],
  }),
  quiz_reponses: many(quiz_reponses),
}))

export const quizQuestionsRelations = relations(quiz_questions, ({ one, many }) => ({
  topics: one(topics, { fields: [quiz_questions.topic_id], references: [topics.id] }),
  quiz_reponses: many(quiz_reponses),
}))

export const quizReponsesRelations = relations(quiz_reponses, ({ one }) => ({
  envois_participants: one(envois_participants, {
    fields: [quiz_reponses.envoi_id],
    references: [envois_participants.id],
  }),
  quiz_questions: one(quiz_questions, { fields: [quiz_reponses.question_id], references: [quiz_questions.id] }),
}))

export const autoEvalCriteresRelations = relations(auto_eval_criteres, ({ many }) => ({
  auto_eval_reponses: many(auto_eval_reponses),
}))

export const autoEvaluationsRelations = relations(auto_evaluations, ({ one, many }) => ({
  participants: one(participants, {
    fields: [auto_evaluations.participant_id],
    references: [participants.id],
  }),
  formations: one(formations, { fields: [auto_evaluations.formation_id], references: [formations.id] }),
  auto_eval_reponses: many(auto_eval_reponses),
}))

export const autoEvalReponsesRelations = relations(auto_eval_reponses, ({ one }) => ({
  auto_evaluations: one(auto_evaluations, {
    fields: [auto_eval_reponses.evaluation_id],
    references: [auto_evaluations.id],
  }),
  auto_eval_criteres: one(auto_eval_criteres, {
    fields: [auto_eval_reponses.critere_id],
    references: [auto_eval_criteres.id],
  }),
}))
