// Nettoyage d'un pictogramme importé. Un SVG est un document : il peut embarquer du script ou
// aller chercher des ressources ailleurs. On ne retire pas ce qui est dangereux, on RECONSTRUIT
// le fichier à partir de ce qui est connu comme inoffensif : tout le reste disparaît.

const ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline',
  'polygon', 'text', 'tspan', 'clipPath', 'mask', 'linearGradient', 'radialGradient', 'stop',
  'pattern', 'title', 'desc',
])
// Éléments dont le texte est conservé.
const AVEC_TEXTE = new Set(['text', 'tspan', 'title', 'desc'])
// Ce qui décrit le dessin en mots : retiré de la version « sans libellé », montrée pendant le quiz.
const DESCRIPTIFS = new Set(['title', 'desc'])
const ATTRIBUTS_DESCRIPTIFS = new Set(['aria-label', 'aria-labelledby', 'aria-describedby'])

const TAILLE_MAX_SVG = 500 * 1024
const TAILLE_MAX_PNG = 2 * 1024 * 1024
const SIGNATURE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function echapper(texte: string): string {
  return texte.replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function attributSur(nom: string, valeur: string): boolean {
  const n = nom.toLowerCase()
  if (n.startsWith('on')) return false
  if (n === 'href' || n === 'xlink:href') return valeur.trim().startsWith('#')
  if (n === 'style') return false
  // url(#degrade) est une référence interne ; toute autre url() sort du fichier.
  if (/url\s*\(/i.test(valeur)) return /^\s*url\(\s*#[^)\s]+\s*\)\s*$/i.test(valeur)
  if (/^\s*(javascript|data|vbscript):/i.test(valeur)) return false
  return /^[a-zA-Z_][\w:.-]*$/.test(nom)
}

/**
 * Reconstruit un SVG en ne gardant que les éléments et attributs de dessin connus.
 * `sansLibelle` retire aussi <title>, <desc> et les attributs aria-* qui nommeraient le dessin.
 * Renvoie null si le fichier n'est pas un SVG exploitable.
 */
export function nettoyerSvg(source: string, options: { sansLibelle: boolean }): string | null {
  const jetons = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/?([a-zA-Z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+/g
  let sortie = ''
  const pile: { nom: string; garde: boolean }[] = []
  // Profondeur d'un élément écarté : tout son contenu l'est avec lui.
  let ecarte = 0
  let match: RegExpExecArray | null

  while ((match = jetons.exec(source))) {
    const [jeton, nom, attributs] = match
    if (!nom) {
      // Texte : gardé seulement dans un élément de texte, hors sous-arbre écarté.
      const parent = pile[pile.length - 1]
      if (!jeton.startsWith('<') && ecarte === 0 && parent?.garde && AVEC_TEXTE.has(parent.nom)) {
        sortie += echapper(jeton)
      }
      continue
    }

    if (jeton.startsWith('</')) {
      const ouvert = pile.pop()
      if (!ouvert) continue
      if (ouvert.garde) sortie += `</${ouvert.nom}>`
      else ecarte--
      continue
    }

    const autoFermant = /\/\s*>$/.test(jeton)
    const garde =
      ecarte === 0 && ELEMENTS.has(nom) && !(options.sansLibelle && DESCRIPTIFS.has(nom))
    if (!garde) {
      if (!autoFermant) {
        pile.push({ nom, garde: false })
        ecarte++
      }
      continue
    }

    let balise = `<${nom}`
    const lecteur = /([^\s"'=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let attribut: RegExpExecArray | null
    while ((attribut = lecteur.exec(attributs ?? ''))) {
      const cle = attribut[1]
      const valeur = attribut[2] ?? attribut[3] ?? ''
      if (options.sansLibelle && ATTRIBUTS_DESCRIPTIFS.has(cle.toLowerCase())) continue
      if (!attributSur(cle, valeur)) continue
      balise += ` ${cle}="${valeur.replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`
    }
    sortie += autoFermant ? `${balise}/>` : `${balise}>`
    if (!autoFermant) pile.push({ nom, garde: true })
  }

  // Les éléments restés ouverts sont refermés : le résultat est toujours bien formé.
  while (pile.length) {
    const ouvert = pile.pop()!
    if (ouvert.garde) sortie += `</${ouvert.nom}>`
  }
  return /^<svg[\s>]/.test(sortie) ? sortie : null
}

export type FichierPicto = { format: 'svg' | 'png'; contenu: Buffer }

/** Valide et nettoie un fichier de pictogramme. Renvoie un message d'erreur lisible sinon. */
export function preparerPicto(octets: Buffer, options: { sansLibelle: boolean }): FichierPicto | { erreur: string } {
  if (octets.subarray(0, 8).equals(SIGNATURE_PNG)) {
    if (octets.length > TAILLE_MAX_PNG) return { erreur: 'Le fichier dépasse 2 Mo.' }
    return { format: 'png', contenu: octets }
  }
  if (octets.length > TAILLE_MAX_SVG) return { erreur: 'Le fichier dépasse 500 Ko.' }
  const svg = nettoyerSvg(octets.toString('utf8'), options)
  if (!svg) return { erreur: 'Ce fichier n’est ni un SVG ni un PNG lisible.' }
  return { format: 'svg', contenu: Buffer.from(svg, 'utf8') }
}

export const TYPE_MIME = { svg: 'image/svg+xml; charset=utf-8', png: 'image/png' } as const
