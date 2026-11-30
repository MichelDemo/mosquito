// Choix du support d'une piqûre : pictogramme (page /p/[token]) ou vidéo (page /v/[token]).
// Fonctions pures, partagées par l'envoi quotidien, l'envoi manuel et le back-office.

export const SUPPORTS = ['picto', 'video', 'video_puis_picto'] as const
export type Support = (typeof SUPPORTS)[number]
export type SupportEnvoye = 'picto' | 'video'

export const LIBELLES_SUPPORT: Record<Support, string> = {
  picto: 'Pictogramme',
  video: 'Vidéo',
  video_puis_picto: 'Vidéo, puis pictogramme',
}

export function estSupport(valeur: unknown): valeur is Support {
  return typeof valeur === 'string' && (SUPPORTS as readonly string[]).includes(valeur)
}

type ChampsConcept = {
  titre: string | null
  reponses_acceptees: string | null
  definition: string | null
  situation: string | null
  reaction_ok: string | null
  reaction_ko1: string | null
  reaction_ko2: string | null
  explication: string | null
  defi: string | null
}

export const CHAMPS_CONCEPT = [
  ['titre', 'Titre'],
  ['reponses_acceptees', 'Réponses acceptées'],
  ['definition', 'Définition'],
  ['situation', 'Scène de conflit'],
  ['reaction_ok', 'Bonne réaction'],
  ['reaction_ko1', 'Autre réaction 1'],
  ['reaction_ko2', 'Autre réaction 2'],
  ['explication', 'Explication'],
  ['defi', 'Défi de la semaine'],
] as const satisfies readonly (readonly [keyof ChampsConcept, string])[]

/** Libellés des champs encore vides : les neuf textes sont obligatoires pour valider un concept. */
export function champsManquants(concept: ChampsConcept): string[] {
  return CHAMPS_CONCEPT.filter(([cle]) => !concept[cle]?.trim()).map(([, libelle]) => libelle)
}

/** Un concept part en piqûre à pictogramme s'il est validé et s'il a un dessin. */
export function pictoPret(concept: { etat_textes: string; a_un_picto: boolean }): boolean {
  return concept.etat_textes === 'valide' && concept.a_un_picto
}

/** Une vidéo est utilisable si elle est « prête » et qu'elle a un fichier ou un identifiant Vimeo. */
export function videoUtilisable(
  video: { statut: string; storage_path: string | null; vimeo_id: string | null } | null | undefined
): boolean {
  return Boolean(video && video.statut === 'prete' && (video.storage_path || video.vimeo_id))
}

/** Support par défaut d'un sujet : le pictogramme, sauf si seule la vidéo est possible. */
export function supportParDefaut(possibles: { picto: boolean; video: boolean }): Support {
  return !possibles.picto && possibles.video ? 'video' : 'picto'
}

export type Resolution =
  | { support: SupportEnvoye; repli: false }
  // La vidéo voulue n'est plus disponible : la piqûre part en pictogramme.
  | { support: 'picto'; repli: true }
  | { support: null; raison: string }

/**
 * Support réellement envoyé pour un message.
 * - `force` (support forcé sur le message) l'emporte sur le support du sujet dans la formation.
 * - « Vidéo, puis pictogramme » : vidéo pour la première piqûre du sujet, pictogramme ensuite.
 * - Vidéo indisponible : repli sur le pictogramme. Sans pictogramme validé non plus, rien ne part.
 * - Un concept en brouillon ne part jamais en pictogramme.
 */
export function resoudreSupport(entree: {
  force: string | null
  supportSujet: string | null
  premierePiqureDuSujet: boolean
  possibles: { picto: boolean; video: boolean }
}): Resolution {
  const { force, supportSujet, premierePiqureDuSujet, possibles } = entree
  const voulu: Support =
    force === 'picto' || force === 'video'
      ? force
      : estSupport(supportSujet)
        ? supportSujet
        : supportParDefaut(possibles)
  const cible: SupportEnvoye =
    voulu === 'video_puis_picto' ? (premierePiqureDuSujet ? 'video' : 'picto') : voulu

  if (cible === 'video') {
    if (possibles.video) return { support: 'video', repli: false }
    if (possibles.picto) return { support: 'picto', repli: true }
    return { support: null, raison: 'La vidéo n’est plus disponible et le concept n’a pas de pictogramme validé.' }
  }
  if (possibles.picto) return { support: 'picto', repli: false }
  return { support: null, raison: 'Le concept n’est pas validé ou n’a pas de pictogramme.' }
}
