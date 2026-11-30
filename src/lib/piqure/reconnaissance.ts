// Reconnaissance tolérante d'une réponse libre : elle est acceptée dès qu'elle contient l'idée
// du concept, même mal orthographiée. Portage à l'identique de la règle du prototype
// « Test des piqûres de rappel ». Fonctions pures : la vérification se fait côté serveur,
// pour que la page ne contienne jamais la bonne réponse.

const MOTS_VIDES = new Set([
  'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'l', 'd', 'en', 'a', 'au', 'aux', 'et',
  'ses', 'son', 'sa', 'vos', 'votre', 'se', 's', 'je', 'il', 'on', 'c', 'est', 'ce', 'pour',
])

/** Minuscules, accents retirés, ponctuation remplacée par des espaces (le « + » est gardé). */
export function normaliser(texte: string): string {
  return texte
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9+]+/g, ' ')
    .trim()
}

/** Mots significatifs d'un texte : normalisés, sans les mots vides. */
export function mots(texte: string): string[] {
  return normaliser(texte)
    .split(' ')
    .filter((m) => m && !MOTS_VIDES.has(m))
}

function distance(a: string, b: string): number {
  const d: number[][] = []
  for (let i = 0; i <= a.length; i++) d[i] = [i]
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    }
  }
  return d[a.length][b.length]
}

/**
 * Deux mots sont équivalents s'ils sont identiques, s'ils commencent pareil (cinq premières
 * lettres, ou le mot entier s'il n'en a que quatre) ou s'ils sont à une faute près : distance
 * d'édition de 1 au plus pour 5 à 7 lettres, de 2 au plus à partir de 8 lettres.
 */
export function motsEquivalents(a: string, b: string): boolean {
  if (a === b) return true
  const court = Math.min(a.length, b.length)
  if (court >= 4) {
    const prefixe = Math.min(5, court)
    if (a.slice(0, prefixe) === b.slice(0, prefixe)) return true
  }
  const long = Math.max(a.length, b.length)
  if (long >= 8) return distance(a, b) <= 2
  if (long >= 5) return distance(a, b) <= 1
  return false
}

/** Références d'un concept : son titre et chacune de ses réponses acceptées (séparées par des virgules). */
export function referencesDuConcept(titre: string, reponsesAcceptees: string | null): string[] {
  return [titre, ...(reponsesAcceptees ?? '').split(',')].map((r) => r.trim()).filter(Boolean)
}

/**
 * La réponse est reconnue si, pour au moins une référence, chaque mot de la référence a un
 * équivalent dans la réponse. Les références de concepts apparentés se passent telles quelles.
 */
export function reponseReconnue(reponse: string, references: string[]): boolean {
  const motsReponse = mots(reponse)
  if (motsReponse.length === 0) return false
  return references.some((reference) => {
    const motsReference = mots(reference)
    return (
      motsReference.length > 0 &&
      motsReference.every((attendu) => motsReponse.some((donne) => motsEquivalents(attendu, donne)))
    )
  })
}
