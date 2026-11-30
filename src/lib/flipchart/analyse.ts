import type { TextesConcept } from '@/db/schema'

// Lecture d'une photo de flipchart par un modèle de vision (cortecs.ai, API compatible OpenAI).
// Le modèle repère chaque concept (un dessin et son titre manuscrit), situe le dessin dans la
// photo et propose un brouillon des textes. Rien n'est enregistré ici : le formateur relit tout.

/** Cadre d'un dessin dans la photo, en fractions de la largeur et de la hauteur (0 à 1). */
export type Cadre = { x: number; y: number; l: number; h: number }
export type ConceptLu = TextesConcept & { cadre: Cadre | null }
export type Analyse = { theme: string; concepts: ConceptLu[] }

const MAX_CONCEPTS = 30
const CLES = ['t', 'k', 'd', 's', 'ok', 'ko1', 'ko2', 'w', 'c'] as const
/** Marge ajoutée autour du cadre annoncé : un trait coupé gêne plus qu'un peu de papier blanc. */
const MARGE = 0.012
/** En dessous de cette taille, le cadre n'est pas un dessin exploitable. */
const COTE_MIN = 0.03

const CONSIGNE = `Tu aides un formateur à transformer une feuille de flipchart en « piqûres de rappel » : après la formation, chaque participant revoit un dessin et doit retrouver le concept qu'il représente.

La photo montre une feuille de flipchart dessinée à la main pendant une formation. Elle présente plusieurs concepts ; chacun est un petit dessin accompagné d'un titre manuscrit.

Pour CHAQUE concept visible, dans l'ordre de lecture (de haut en bas, de gauche à droite) :
1. Lis le titre tel qu'il est écrit. Corrige seulement une faute d'orthographe évidente. N'invente aucun concept qui n'est pas sur la feuille.
2. Situe le DESSIN SEUL, sans son titre : "cadre" = [x1, y1, x2, y2], entiers de 0 à 1000, en millièmes de la largeur (x) et de la hauteur (y) de la photo, origine en haut à gauche. Le cadre entoure tout le dessin au plus juste et laisse le titre dehors. Si le concept n'a pas de dessin, "cadre": null.
3. Rédige en français, en vouvoyant, des textes courts et concrets, liés au thème de la feuille :
   - "k" : 4 à 8 mots ou expressions qu'un participant pourrait taper pour nommer ce concept (mots du titre, synonymes, verbes proches), en minuscules, sans accents, séparés par des virgules.
   - "d" : la définition du concept en une phrase.
   - "s" : une situation professionnelle précise, en une ou deux phrases, où ce concept est utile.
   - "ok" : la réaction qui applique bien le concept dans cette situation (une phrase qui commence par « Vous »).
   - "ko1" et "ko2" : deux autres réactions plausibles mais moins bonnes, de même longueur et de même ton que "ok".
   - "w" : en une phrase, pourquoi la bonne réaction fonctionne.
   - "c" : un défi à réaliser dans la semaine, en une phrase à l'infinitif, observable et faisable en quelques minutes.

Donne aussi "theme" : le thème de la feuille en 2 à 4 mots (son titre s'il y en a un).

Réponds uniquement en JSON, sans markdown :
{"theme": "...", "concepts": [{"t": "...", "cadre": [x1, y1, x2, y2], "k": "...", "d": "...", "s": "...", "ok": "...", "ko1": "...", "ko2": "...", "w": "...", "c": "..."}]}
Si la photo ne montre aucun concept lisible : {"theme": "", "concepts": []}`

function extraireJson(brut: string): unknown {
  const propre = brut.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')
  try {
    return JSON.parse(propre)
  } catch {
    const debut = propre.indexOf('{')
    const fin = propre.lastIndexOf('}')
    if (debut >= 0 && fin > debut) return JSON.parse(propre.slice(debut, fin + 1))
    throw new Error('illisible')
  }
}

const borner = (n: number) => Math.min(1, Math.max(0, n))

/** Cadre annoncé par le modèle ([x1, y1, x2, y2] en millièmes) → fractions bornées, avec marge. */
export function lireCadre(brut: unknown): Cadre | null {
  if (!Array.isArray(brut) || brut.length !== 4 || !brut.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return null
  }
  const [a, b, c, d] = (brut as number[]).map((n) => n / 1000)
  const x1 = borner(Math.min(a, c) - MARGE)
  const y1 = borner(Math.min(b, d) - MARGE)
  const x2 = borner(Math.max(a, c) + MARGE)
  const y2 = borner(Math.max(b, d) + MARGE)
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

export class ErreurAnalyse extends Error {}

/** `image` : data URL JPEG de la photo. */
export async function analyserFlipchart(image: string): Promise<Analyse> {
  const cle = process.env.CORTECS_API_KEY
  if (!cle) throw new ErreurAnalyse('La lecture des photos n’est pas configurée (clé CORTECS_API_KEY absente).')

  let reponse: Response
  try {
    reponse = await fetch('https://api.cortecs.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.FLIPCHART_MODEL || 'claude-sonnet-5.5',
        max_tokens: 12000,
        messages: [
          { role: 'system', content: CONSIGNE },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: image } },
              { type: 'text', text: 'Voici la photo de la feuille.' },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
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
    return lireAnalyse(extraireJson(typeof contenu === 'string' ? contenu : ''))
  } catch {
    console.error('Flipchart : réponse illisible', String(contenu).slice(0, 500))
    throw new ErreurAnalyse('La lecture de la photo a échoué. Réessayez.')
  }
}
