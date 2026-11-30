// Les seize textes de l'interface d'une piqûre à pictogramme. Les valeurs par défaut sont
// celles du prototype, au caractère près : importer son export ne « modifie » donc rien.
// Le back-office peut les remplacer pour tout le monde (valeur globale) ou pour une
// formation (surcharge).

export const TEXTES_PAR_DEFAUT = {
  qA: 'Quelle technique ce dessin représente-t-il ?',
  chatBtn: 'Je donne ma langue au chat',
  qChat: 'Lequel de ces titres correspond au dessin ?',
  qB: 'Quel dessin correspond à {titre} ?',
  okLibre: "Oui, c'est bien ça.",
  okAide: "Oui, avec l'aide des quatre titres.",
  ko: "Ce n'était pas la bonne réponse.",
  retry:
    "Ce n'est pas la réponse attendue. Réessayez avec d'autres mots, ou donnez votre langue au chat.",
  qSitu: 'Comment appliquez-vous {titre} ici ?',
  okSitu: 'Exactement.',
  koSitu: 'La bonne réponse est en vert.',
  qPlan: 'Quand allez-vous utiliser {titre} ?',
  planSi: 'La prochaine fois que…',
  planAlors: '…alors je…',
  defiOui: 'Je relève le défi',
  defiNon: 'Pas cette semaine',
} as const

export type CleTexte = keyof typeof TEXTES_PAR_DEFAUT
export type TextesInterface = Record<CleTexte, string>

export const CLES_TEXTES = Object.keys(TEXTES_PAR_DEFAUT) as CleTexte[]

/** Libellé de chaque texte dans le back-office, et hauteur conseillée du champ (en lignes). */
export const CHAMPS_TEXTES: readonly (readonly [CleTexte, string, number])[] = [
  ['qA', 'Question, sens dessin → concept', 2],
  ['chatBtn', 'Bouton d’aide', 1],
  ['qChat', 'Question après le bouton d’aide', 2],
  ['qB', 'Question, sens concept → dessin ({titre} = titre du concept)', 2],
  ['okLibre', 'Retour : bonne réponse', 1],
  ['okAide', 'Retour : bonne réponse avec aide', 1],
  ['ko', 'Retour : mauvaise réponse', 1],
  ['retry', 'Message après une saisie libre non reconnue', 3],
  ['qSitu', 'Question de la mise en situation ({titre} = titre du concept)', 2],
  ['okSitu', 'Mise en situation : retour positif', 1],
  ['koSitu', 'Mise en situation : retour négatif', 1],
  ['qPlan', 'Question du plan ({titre} = titre du concept)', 2],
  ['planSi', 'Plan : début de phrase 1', 1],
  ['planAlors', 'Plan : début de phrase 2', 1],
  ['defiOui', 'Défi : bouton d’acceptation', 1],
  ['defiNon', 'Défi : bouton de refus', 1],
]

export function estCleTexte(cle: unknown): cle is CleTexte {
  return typeof cle === 'string' && cle in TEXTES_PAR_DEFAUT
}

/** Textes effectifs : la surcharge de la formation, sinon la valeur globale, sinon le défaut. */
export function fusionnerTextes(
  globaux: Partial<Record<string, string>>,
  formation: Partial<Record<string, string>> = {}
): TextesInterface {
  const textes = { ...TEXTES_PAR_DEFAUT } as TextesInterface
  for (const cle of CLES_TEXTES) {
    const valeur = formation[cle]?.trim() || globaux[cle]?.trim()
    if (valeur) textes[cle] = valeur
  }
  return textes
}

/** Phrase du plan telle qu'elle est relue au participant : « La prochaine fois que X, alors je Y. » */
export function phraseDuPlan(textes: Pick<TextesInterface, 'planSi' | 'planAlors'>, declencheur: string, action: string): string {
  const debut = textes.planSi.replace(/…$/, '').trim()
  const suite = textes.planAlors.replace(/^…/, '').replace(/…$/, '').trim()
  return `${debut} ${declencheur}, ${suite} ${action}.`
}
