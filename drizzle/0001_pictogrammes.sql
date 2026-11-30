CREATE TABLE "engagements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reponse_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"type" text NOT NULL,
	"declencheur" text,
	"action" text NOT NULL,
	"accepte" boolean NOT NULL,
	"suivi" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "engagements_reponse_id_unique" UNIQUE("reponse_id"),
	CONSTRAINT "engagements_type_check" CHECK ("engagements"."type" in ('plan', 'defi')),
	CONSTRAINT "engagements_suivi_check" CHECK ("engagements"."suivi" in ('applique', 'pas_encore'))
);
--> statement-breakpoint
CREATE TABLE "journal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"formation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"detail" text NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_type_message_id_key" UNIQUE("type","message_id"),
	CONSTRAINT "journal_type_check" CHECK ("journal"."type" in ('repli_picto', 'envoi_bloque'))
);
--> statement-breakpoint
CREATE TABLE "pictos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"sans_libelle" "bytea" NOT NULL,
	"format" text NOT NULL,
	"avec_libelle" "bytea",
	"format_avec" text,
	"origine" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pictos_topic_id_unique" UNIQUE("topic_id"),
	CONSTRAINT "pictos_format_check" CHECK ("pictos"."format" in ('svg', 'png')),
	CONSTRAINT "pictos_format_avec_check" CHECK ("pictos"."format_avec" in ('svg', 'png'))
);
--> statement-breakpoint
CREATE TABLE "piqures_reponses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"envoi_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"sens" text NOT NULL,
	"aide" boolean DEFAULT false NOT NULL,
	"resultat" text,
	"nb_essais" integer DEFAULT 0 NOT NULL,
	"activation" text NOT NULL,
	"situation_ok" boolean,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"terminee_le" timestamp with time zone,
	CONSTRAINT "piqures_reponses_envoi_id_unique" UNIQUE("envoi_id"),
	CONSTRAINT "piqures_reponses_sens_check" CHECK ("piqures_reponses"."sens" in ('a', 'b')),
	CONSTRAINT "piqures_reponses_resultat_check" CHECK ("piqures_reponses"."resultat" in ('trouve_seul', 'trouve_aide', 'rate')),
	CONSTRAINT "piqures_reponses_activation_check" CHECK ("piqures_reponses"."activation" in ('plan', 'defi'))
);
--> statement-breakpoint
CREATE TABLE "reponses_non_reconnues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"texte" text NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "textes_interface" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"formation_id" uuid,
	"cle" text NOT NULL,
	"valeur" text NOT NULL,
	CONSTRAINT "textes_interface_formation_id_cle_key" UNIQUE("formation_id","cle")
);
--> statement-breakpoint
CREATE TABLE "topics_apparentes" (
	"topic_a_id" uuid NOT NULL,
	"topic_b_id" uuid NOT NULL,
	CONSTRAINT "topics_apparentes_topic_a_id_topic_b_id_pk" PRIMARY KEY("topic_a_id","topic_b_id"),
	CONSTRAINT "topics_apparentes_ordre_check" CHECK ("topics_apparentes"."topic_a_id" < "topics_apparentes"."topic_b_id")
);
--> statement-breakpoint
CREATE TABLE "topics_historique" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"auteur_id" uuid,
	"champ" text NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "messages_planifies" DROP CONSTRAINT "messages_planifies_video_id_videos_id_fk";
--> statement-breakpoint
ALTER TABLE "envois_participants" ADD COLUMN "support" text;--> statement-breakpoint
ALTER TABLE "formation_topics" ADD COLUMN "support" text DEFAULT 'picto' NOT NULL;--> statement-breakpoint
ALTER TABLE "formations" ADD COLUMN "mise_en_situation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "messages_planifies" ADD COLUMN "support_force" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "collection" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "ordre" integer;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "reponses_acceptees" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "definition" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "situation" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "reaction_ok" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "reaction_ko1" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "reaction_ko2" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "explication" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "defi" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "etat_textes" text DEFAULT 'brouillon' NOT NULL;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "textes_origine" jsonb;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "video_id" uuid;--> statement-breakpoint
ALTER TABLE "videos" ADD COLUMN "statut" text DEFAULT 'prete' NOT NULL;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_reponse_id_piqures_reponses_id_fk" FOREIGN KEY ("reponse_id") REFERENCES "public"."piqures_reponses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagements" ADD CONSTRAINT "engagements_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_formation_id_formations_id_fk" FOREIGN KEY ("formation_id") REFERENCES "public"."formations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_message_id_messages_planifies_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages_planifies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pictos" ADD CONSTRAINT "pictos_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piqures_reponses" ADD CONSTRAINT "piqures_reponses_envoi_id_envois_participants_id_fk" FOREIGN KEY ("envoi_id") REFERENCES "public"."envois_participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piqures_reponses" ADD CONSTRAINT "piqures_reponses_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piqures_reponses" ADD CONSTRAINT "piqures_reponses_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reponses_non_reconnues" ADD CONSTRAINT "reponses_non_reconnues_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "textes_interface" ADD CONSTRAINT "textes_interface_formation_id_formations_id_fk" FOREIGN KEY ("formation_id") REFERENCES "public"."formations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics_apparentes" ADD CONSTRAINT "topics_apparentes_topic_a_id_topics_id_fk" FOREIGN KEY ("topic_a_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics_apparentes" ADD CONSTRAINT "topics_apparentes_topic_b_id_topics_id_fk" FOREIGN KEY ("topic_b_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics_historique" ADD CONSTRAINT "topics_historique_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics_historique" ADD CONSTRAINT "topics_historique_auteur_id_users_id_fk" FOREIGN KEY ("auteur_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "engagements_participant_id_idx" ON "engagements" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "piqures_reponses_participant_id_idx" ON "piqures_reponses" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "reponses_non_reconnues_topic_id_idx" ON "reponses_non_reconnues" USING btree ("topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "textes_interface_global_cle_key" ON "textes_interface" USING btree ("cle") WHERE "textes_interface"."formation_id" is null;--> statement-breakpoint
CREATE INDEX "topics_historique_topic_id_idx" ON "topics_historique" USING btree ("topic_id");--> statement-breakpoint
ALTER TABLE "messages_planifies" ADD CONSTRAINT "messages_planifies_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_collection_ordre_key" UNIQUE("collection","ordre");--> statement-breakpoint
ALTER TABLE "envois_participants" ADD CONSTRAINT "envois_participants_support_check" CHECK ("envois_participants"."support" in ('picto', 'video'));--> statement-breakpoint
ALTER TABLE "formation_topics" ADD CONSTRAINT "formation_topics_support_check" CHECK ("formation_topics"."support" in ('picto', 'video', 'video_puis_picto'));--> statement-breakpoint
ALTER TABLE "messages_planifies" ADD CONSTRAINT "messages_planifies_support_force_check" CHECK ("messages_planifies"."support_force" in ('picto', 'video'));--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_etat_textes_check" CHECK ("topics"."etat_textes" in ('brouillon', 'valide'));--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_statut_check" CHECK ("videos"."statut" in ('prete', 'en_traitement', 'archivee'));--> statement-breakpoint
-- Reprise de l'existant. Tout ce qui existe avant cette migration est une piqûre vidéo :
-- les sujets déjà rattachés à une formation restent en vidéo (le défaut « picto » ne vaut
-- que pour les formations créées ensuite)…
UPDATE "formation_topics" SET "support" = 'video';
--> statement-breakpoint
-- …et la première vidéo de chaque sujet devient sa vidéo associée.
UPDATE "topics" SET "video_id" = (
	SELECT "videos"."id" FROM "videos" WHERE "videos"."topic_id" = "topics"."id" ORDER BY "videos"."ordre" LIMIT 1
);
