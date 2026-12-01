import type { TextesConcept } from '@/db/schema'

// Lecture d'une photo de flipchart par un modèle de vision (cortecs.ai, API compatible OpenAI),
// en deux passes menées de front :
//  - les textes : titre de chaque concept et brouillon de ses textes, sur la photo telle quelle ;
//  - les cadres : position de chaque dessin, sur la photo recouverte d'une grille graduée. Sans
//    grille, le modèle situe mal les dessins d'une feuille chargée ; avec, il les lit sur les axes.
// Rien n'est enregistré ici : le formateur relit tout.

/** Cadre d'un dessin dans la photo, en fractions de la largeur et de la hauteur (0 à 1). */
export type Cadre = { x: number; y: number; l: number; h: number }
export type ConceptLu = TextesConcept & { cadre: Cadre | null }
export type Analyse = { theme: string; concepts: ConceptLu[] }

const MAX_CONCEPTS = 30
const CLES = ['t', 'k', 'd', 's', 'ok', 'ko1', 'ko2', 'w', 'c'] as const
/** En dessous de cette taille, le cadre n'est pas un dessin exploitable. */
const COTE_MIN = 0.03

const CONSIGNE_TEXTES = `Tu aides un formateur à transformer une feuille de flipchart en « piqûres de rappel » : après la formation, chaque participant revoit un dessin et doit retrouver le concept qu'il représente.

La photo montre une feuille de flipchart dessinée à la main pendant une formation. Elle présente plusieurs concepts ; chacun est un petit dessin accompagné d'un titre manuscrit.

Pour CHAQUE concept visible, dans l'ordre de lecture (de haut en bas, de gauche à droite) :
1. Lis le titre tel qu'il est écrit. Corrige seulement une faute d'orthographe évidente. N'invente aucun concept qui n'est pas sur la feuille.
2. Rédige en français, en vouvoyant, des textes courts et concrets, liés au thème de la feuille :
   - "k" : 4 à 8 mots ou expressions qu'un participant pourrait taper pour nommer ce concept (mots du titre, synonymes, verbes proches), en minuscules, sans accents, séparés par des virgules.
   - "d" : la définition du concept en une phrase.
   - "s" : une situation professionnelle précise, en une ou deux phrases, où ce concept est utile.
   - "ok" : la réaction qui applique bien le concept dans cette situation (une phrase qui commence par « Vous »).
   - "ko1" et "ko2" : deux autres réactions plausibles mais moins bonnes, de même longueur et de même ton que "ok".
   - "w" : en une phrase, pourquoi la bonne réaction fonctionne.
   - "c" : un défi à réaliser dans la semaine, en une phrase à l'infinitif, observable et faisable en quelques minutes.

Donne aussi "theme" : le thème de la feuille en 2 à 4 mots (son titre s'il y en a un).

Réponds uniquement en JSON, sans markdown :
{"theme": "...", "concepts": [{"t": "...", "k": "...", "d": "...", "s": "...", "ok": "...", "ko1": "...", "ko2": "...", "w": "...", "c": "..."}]}
Si la photo ne montre aucun concept lisible : {"theme": "", "concepts": []}`

const CONSIGNE_CADRES = `La photo montre une feuille de flipchart : plusieurs concepts, chacun fait d'un petit dessin et d'un titre manuscrit. Une grille bleue graduée de 0 à 1000 est superposée à la photo : les graduations sont écrites sur les bords (x en haut et en bas, y à gauche et à droite).

Pour CHAQUE concept, dans l'ordre de lecture (de haut en bas, de gauche à droite), donne son titre et le cadre de son DESSIN SEUL, sans le titre : [x1, y1, x2, y2] en coordonnées de la grille. Procède rangée par rangée : repère d'abord entre quelles graduations y se trouve la rangée, puis pour chaque dessin entre quelles graduations x il commence et finit. Les cadres de deux dessins voisins ne se chevauchent pas.

Le participant devra deviner le titre à partir du dessin : AUCUNE lettre d'un titre ne doit se trouver dans un cadre, ni celui du concept, ni celui de la rangée du dessus. Le haut du cadre commence sous les titres de la rangée précédente ; le bas s'arrête nettement au-dessus de la première ligne du titre. En cas de doute, rogne plutôt un peu le dessin. Des mots qui font partie du dessin lui-même peuvent rester.

Si un concept n'a pas de dessin, "cadre": null.

Réponds uniquement en JSON, sans markdown : {"concepts": [{"t": "...", "cadre": [x1, y1, x2, y2]}]}`

/**
 * Lit le JSON du modèle. Une feuille chargée donne une longue réponse, qui peut être coupée
 * avant la fin : on garde alors tous les concepts complets plutôt que de tout perdre.
 */
export function extraireJson(brut: string): unknown {
  const propre = brut.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')
  try {
    return JSON.parse(propre)
  } catch {
    const debut = propre.indexOf('{')
    const fin = propre.lastIndexOf('}')
    if (debut < 0 || fin <= debut) throw new Error('illisible')
    try {
      return JSON.parse(propre.slice(debut, fin + 1))
    } catch {
      // Réponse coupée : on referme la liste après le dernier concept entier.
      for (let i = fin; i > debut; i = propre.lastIndexOf('}', i - 1)) {
        try {
          return JSON.parse(`${propre.slice(debut, i + 1)}]}`)
        } catch {
          // ce « } » fermait autre chose : on essaie le précédent
        }
      }
      throw new Error('illisible')
    }
  }
}

const borner = (n: number) => Math.min(1, Math.max(0, n))

/** Cadre annoncé par le modèle ([x1, y1, x2, y2] en millièmes) → fractions bornées. */
export function lireCadre(brut: unknown): Cadre | null {
  if (!Array.isArray(brut) || brut.length !== 4 || !brut.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return null
  }
  const [a, b, c, d] = (brut as number[]).map((n) => n / 1000)
  // Aucune marge n'est ajoutée : le titre est écrit juste sous le dessin, et la moindre lettre
  // visible dans le cadre donnerait la réponse au participant.
  const x1 = borner(Math.min(a, c))
  const y1 = borner(Math.min(b, d))
  const x2 = borner(Math.max(a, c))
  const y2 = borner(Math.max(b, d))
  if (x2 - x1 < COTE_MIN || y2 - y1 < COTE_MIN) return null
  return { x: x1, y: y1, l: x2 - x1, h: y2 - y1 }
}

/** Réponse du modèle → concepts exploitables. Ce qui n'a pas de titre est écarté. */
export function lireAnalyse(json: unknown): Analyse {
  const racine = (json && typeof json === 'object' ? json : {}) as { theme?: unknown; concepts?: unknown }
  const concepts: ConceptLu[] = []
  for (const brut of Array.isArray(racine.concepts) ? racine.concepts : []) {
    const c = (brut && typeof brut === 'object' ? brut : {}) as Record<string, unknown>
    const textes = Object.fromEntries(
      CLES.map((cle) => [cle, typeof c[cle] === 'string' ? (c[cle] as string).replace(/\s+/g, ' ').trim() : ''])
    ) as TextesConcept
    if (!textes.t) continue
    concepts.push({ ...textes, cadre: lireCadre(c.cadre) })
    if (concepts.length === MAX_CONCEPTS) break
  }
  return { theme: typeof racine.theme === 'string' ? racine.theme.replace(/\s+/g, ' ').trim().slice(0, 80) : '', concepts }
}

const cleDeTitre = (titre: string) =>
  titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Donne à chaque concept de la passe « textes » le cadre trouvé par la passe « cadres ».
 * Les deux passes lisent la même feuille dans le même ordre : même titre d'abord, sinon même
 * rang quand les deux listes ont la même longueur. Un concept sans correspondance reste sans
 * dessin : le formateur trace son cadre.
 */
export function associerCadres(concepts: ConceptLu[], reperes: { t: string; cadre: Cadre | null }[]): ConceptLu[] {
  const libres = reperes.map((r) => ({ ...r, cle: cleDeTitre(r.t), pris: false }))
  const memeLongueur = libres.length === concepts.length
  const trouves = concepts.map((concept) => {
    const repere = libres.find((r) => !r.pris && r.cle === cleDeTitre(concept.t))
    if (repere) repere.pris = true
    return repere
  })
  return concepts.map((concept, i) => {
    const repere = trouves[i] ?? (memeLongueur && !libres[i].pris ? libres[i] : undefined)
    if (repere) repere.pris = true
    return { ...concept, cadre: repere?.cadre ?? null }
  })
}

export class ErreurAnalyse extends Error {}

export async function interroger(
  consigne: string,
  image: string,
  reglages: { max_tokens: number; reasoning_effort: string },
  message = 'Voici la photo de la feuille.'
): Promise<unknown> {
  const cle = process.env.CORTECS_API_KEY
  if (!cle) throw new ErreurAnalyse('La lecture des photos n’est pas configurée (clé CORTECS_API_KEY absente).')

  let reponse: Response
  try {
    reponse = await fetch('https://api.cortecs.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.FLIPCHART_MODEL || 'claude-sonnet-5.5',
        ...reglages,
        messages: [
          { role: 'system', content: consigne },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: image } },
              { type: 'text', text: message },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(240_000),
    })
  } catch (err) {
    console.error('Flipchart : service de lecture injoignable', err)
    throw new ErreurAnalyse('Le service de lecture n’a pas répondu. Réessayez dans un instant.')
  }
  if (!reponse.ok) {
    console.error('Flipchart : réponse', reponse.status, (await reponse.text()).slice(0, 500))
    throw new ErreurAnalyse('Le service de lecture a refusé la photo. Réessayez, ou prenez une photo plus nette.')
  }
  const corps = (await reponse.json()) as { choices?: { message?: { content?: unknown } }[] }
  const contenu = corps.choices?.[0]?.message?.content
  try {
    return extraireJson(typeof contenu === 'string' ? contenu : '')
  } catch {
    console.error('Flipchart : réponse illisible', String(contenu).slice(0, 500))
    throw new ErreurAnalyse('La lecture de la photo a échoué. Réessayez.')
  }
}

/**
 * `image` : data URL JPEG de la photo ; `grille` : la même, recouverte de la grille graduée.
 * Si le repérage des dessins échoue, les textes sont rendus quand même, sans cadres.
 */
export async function analyserFlipchart(image: string, grille: string): Promise<Analyse> {
  const [textes, reperes] = await Promise.all([
    // Une feuille de vingt concepts demande environ 7 000 jetons de texte : on laisse de la marge,
    // et on limite la réflexion du modèle, qui allonge l'attente sans améliorer les textes.
    interroger(CONSIGNE_TEXTES, image, { max_tokens: 32000, reasoning_effort: 'low' }),
    interroger(CONSIGNE_CADRES, grille, { max_tokens: 16000, reasoning_effort: 'medium' }).catch(() => null),
  ])
  const analyse = lireAnalyse(textes)
  return { ...analyse, concepts: associerCadres(analyse.concepts, lireAnalyse(reperes).concepts) }
}
