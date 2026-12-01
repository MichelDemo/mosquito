// Rendu « sketchnote » d'un dessin : traits de feutre noirs, aplats de couleur légèrement
// décalés, cadre rouge tracé à la main, petites étoiles, et un ruban pour le titre.
// Le dessin arrive sous forme de « croquis » : une liste de formes simples sur une grille de
// 100 × 100, décrite par le modèle de vision à partir du dessin du flipchart. Le rendu est
// déterministe (même croquis, même image) : fonction pure, utilisable partout.

export const COULEURS = {
  noir: '#1b1b1b',
  rouge: '#E5352B',
  orange: '#F59A23',
  jaune: '#FFC93C',
  vert: '#27A871',
  bleu: '#3B8FE0',
  gris: '#8E8A82',
  blanc: '#FBF7EE',
} as const
export type Couleur = keyof typeof COULEURS

/** Teinte claire d'un aplat : comme un feutre passé en couleur sous le trait. */
const APLATS: Record<Couleur, string> = {
  noir: '#3b3b3b',
  rouge: '#F7BFB8',
  orange: '#FFD596',
  jaune: '#FFC93C',
  vert: '#C4EAD6',
  bleu: '#C2DFF7',
  gris: '#D8D4CB',
  blanc: '#FBF7EE',
}

const EPAISSEURS = { fin: 2.2, moyen: 4, gros: 6 } as const
export type Epaisseur = keyof typeof EPAISSEURS

type Point = [number, number]
export type Forme =
  | { type: 'ligne'; points: Point[]; ferme: boolean; lisse: boolean; trait: Couleur | null; epaisseur: Epaisseur; fond: Couleur | null }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number; trait: Couleur | null; epaisseur: Epaisseur; fond: Couleur | null }
  | { type: 'texte'; texte: string; x: number; y: number; taille: number; couleur: Couleur }
export type Croquis = { formes: Forme[] }

const MAX_FORMES = 60
const MAX_POINTS = 60

const nombre = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null
const couleur = (v: unknown): Couleur | null => (typeof v === 'string' && v in COULEURS ? (v as Couleur) : null)
const epaisseur = (v: unknown): Epaisseur => (typeof v === 'string' && v in EPAISSEURS ? (v as Epaisseur) : 'moyen')

/** Réponse du modèle → croquis sûr : formes connues, coordonnées bornées, couleurs de la palette. */
export function lireCroquis(json: unknown): Croquis | null {
  const brut = (json && typeof json === 'object' ? (json as { formes?: unknown }).formes : null) ?? null
  if (!Array.isArray(brut)) return null
  const formes: Forme[] = []
  for (const f of brut) {
    if (!f || typeof f !== 'object' || formes.length >= MAX_FORMES) continue
    const o = f as Record<string, unknown>
    if (o.type === 'ligne' && Array.isArray(o.points)) {
      const points: Point[] = []
      for (const p of o.points.slice(0, MAX_POINTS)) {
        const x = Array.isArray(p) ? nombre(p[0], 0, 100) : null
        const y = Array.isArray(p) ? nombre(p[1], 0, 100) : null
        if (x !== null && y !== null) points.push([x, y])
      }
      const trait = couleur(o.trait)
      const fond = couleur(o.fond)
      if (points.length >= 2 && (trait || fond)) {
        formes.push({ type: 'ligne', points, ferme: o.ferme === true, lisse: o.lisse !== false, trait, epaisseur: epaisseur(o.epaisseur), fond })
      }
    } else if (o.type === 'ellipse') {
      const [cx, cy, rx, ry] = [nombre(o.cx, 0, 100), nombre(o.cy, 0, 100), nombre(o.rx, 0.5, 60), nombre(o.ry, 0.5, 60)]
      const trait = couleur(o.trait)
      const fond = couleur(o.fond)
      if (cx !== null && cy !== null && rx !== null && ry !== null && (trait || fond)) {
        formes.push({ type: 'ellipse', cx, cy, rx, ry, trait, epaisseur: epaisseur(o.epaisseur), fond })
      }
    } else if (o.type === 'texte' && typeof o.texte === 'string') {
      const texte = o.texte.replace(/\s+/g, ' ').trim().slice(0, 14)
      const [x, y, taille] = [nombre(o.x, 0, 100), nombre(o.y, 0, 100), nombre(o.taille, 4, 40)]
      if (texte && x !== null && y !== null) formes.push({ type: 'texte', texte, x, y, taille: taille ?? 12, couleur: couleur(o.couleur) ?? 'noir' })
    }
  }
  return formes.length > 0 ? { formes } : null
}

// --- Rendu -----------------------------------------------------------------------------------

/** Générateur pseudo-aléatoire à graine : le tremblé du trait est le même à chaque rendu. */
function hasard(graine: string): () => number {
  let h = 2166136261
  for (let i = 0; i < graine.length; i++) h = Math.imul(h ^ graine.charCodeAt(i), 16777619)
  return () => {
    h += 0x6d2b79f5
    let t = h
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const n = (v: number) => String(Math.round(v * 10) / 10)
const echapper = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Tracé passant par les points : droit, ou courbe lisse (Catmull-Rom converti en Bézier). */
function trace(points: Point[], ferme: boolean, lisse: boolean): string {
  if (!lisse || points.length < 3) {
    return `M${points.map((p) => `${n(p[0])} ${n(p[1])}`).join(' L')}${ferme ? ' Z' : ''}`
  }
  const k = points.length
  const a = (i: number) => (ferme ? points[((i % k) + k) % k] : points[Math.min(k - 1, Math.max(0, i))])
  let d = `M${n(points[0][0])} ${n(points[0][1])}`
  for (let i = 0; i < (ferme ? k : k - 1); i++) {
    const [p0, p1, p2, p3] = [a(i - 1), a(i), a(i + 1), a(i + 2)]
    d += ` C${n(p1[0] + (p2[0] - p0[0]) / 6)} ${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)} ${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])} ${n(p2[1])}`
  }
  return ferme ? `${d} Z` : d
}

function ellipseEnPoints(cx: number, cy: number, rx: number, ry: number): Point[] {
  return Array.from({ length: 10 }, (_, i) => {
    const t = (i / 10) * Math.PI * 2
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as Point
  })
}

/** Étoile à quatre branches, comme un éclat au feutre. */
function etoile(x: number, y: number, r: number, teinte: string): string {
  const c = r * 0.22
  return `<path d="M${n(x)} ${n(y - r)} L${n(x + c)} ${n(y - c)} L${n(x + r)} ${n(y)} L${n(x + c)} ${n(y + c)} L${n(x)} ${n(y + r)} L${n(x - c)} ${n(y + c)} L${n(x - r)} ${n(y)} L${n(x - c)} ${n(y - c)} Z" fill="${teinte}"/>`
}

const COTE = 348
const POLICE = "'Marker Felt','Chalkboard SE','Comic Sans MS','Segoe Print',cursive"

/**
 * Dessine le pictogramme. Avec un `titre`, un ruban le porte en bas : c'est la version « avec
 * libellé », montrée une fois le quiz joué. Sans titre, rien ne nomme le dessin.
 */
export function rendreSketchnote(croquis: Croquis, options: { graine: string; titre?: string }): string {
  const alea = hasard(options.graine)
  const tremble = (ampleur: number) => (alea() - 0.5) * 2 * ampleur
  const titre = options.titre?.trim()

  // Zone du dessin : un carré centré, plus petit et remonté quand le ruban prend le bas.
  const taille = titre ? 226 : 268
  const gauche = (COTE - taille) / 2
  const haut = titre ? 30 : 40
  const e = taille / 100
  const versZone = (p: Point): Point => [gauche + p[0] * e, haut + p[1] * e]

  const aplats: string[] = []
  const traits: string[] = []
  const textes: string[] = []
  for (const forme of croquis.formes) {
    if (forme.type === 'texte') {
      const [x, y] = versZone([forme.x, forme.y])
      // Un mot trop grand pour sa place est réduit : il ne doit pas sortir du cadre.
      const largeur = forme.texte.length * forme.taille * 0.66
      const place = 2 * Math.min(forme.x, 100 - forme.x) + 4
      const corps = forme.taille * Math.min(1, place / largeur)
      textes.push(
        `<text x="${n(x)}" y="${n(y)}" font-family="${POLICE}" font-weight="bold" font-size="${n(corps * e)}" text-anchor="middle" dominant-baseline="central" fill="${COULEURS[forme.couleur]}">${echapper(forme.texte)}</text>`
      )
      continue
    }
    const ferme = forme.type === 'ellipse' ? true : forme.ferme
    const lisse = forme.type === 'ellipse' ? true : forme.lisse
    const bruts = forme.type === 'ellipse' ? ellipseEnPoints(forme.cx, forme.cy, forme.rx, forme.ry) : forme.points
    // Le tremblé de la main : chaque point bouge un peu, l'aplat et le trait chacun à leur façon.
    const points = bruts.map(versZone)
    if (forme.fond) {
      const decales = points.map((p) => [p[0] + 2.5 + tremble(1.2), p[1] + 2.5 + tremble(1.2)] as Point)
      aplats.push(`<path d="${trace(decales, true, lisse)}" fill="${APLATS[forme.fond]}"/>`)
    }
    if (forme.trait) {
      const mains = points.map((p) => [p[0] + tremble(1.1), p[1] + tremble(1.1)] as Point)
      traits.push(
        `<path d="${trace(mains, ferme, lisse)}" stroke="${COULEURS[forme.trait]}" stroke-width="${n(EPAISSEURS[forme.epaisseur] * (e / 2.2) * (0.92 + alea() * 0.16))}"/>`
      )
    }
  }

  // Cadre : quatre traits rouges qui dépassent aux coins, et leur ombre grise à droite et en bas.
  const bord = (x1: number, y1: number, x2: number, y2: number, teinte: string, largeur: number, extra = '') => {
    const mx = (x1 + x2) / 2 + tremble(2.2)
    const my = (y1 + y2) / 2 + tremble(2.2)
    return `<path d="M${n(x1 + tremble(1.5))} ${n(y1 + tremble(1.5))} Q${n(mx)} ${n(my)} ${n(x2 + tremble(1.5))} ${n(y2 + tremble(1.5))}" stroke="${teinte}" stroke-width="${largeur}"${extra}/>`
  }
  const cadre = [
    bord(337, 24, 337, 338, '#9A9A9A', 4.5, ' opacity="0.6"'),
    bord(24, 338, 338, 338, '#9A9A9A', 4.5, ' opacity="0.6"'),
    bord(6, 13, 334, 13, COULEURS.rouge, 6),
    bord(329, 6, 329, 334, COULEURS.rouge, 6),
    bord(334, 330, 6, 330, COULEURS.rouge, 6),
    bord(12, 334, 12, 6, COULEURS.rouge, 6),
  ]

  const eclats = [
    etoile(298 + tremble(6), 46 + tremble(6), 13, '#F2A51A'),
    etoile(44 + tremble(6), 58 + tremble(8), 9, COULEURS.noir),
    etoile(300 + tremble(6), (titre ? 236 : 292) + tremble(6), 8, '#F2A51A'),
  ]

  let ruban = ''
  if (titre) {
    const y = 270
    const h = 46
    const texte = titre.toUpperCase()
    const corps = Math.min(26, Math.max(13, 380 / Math.max(8, texte.length)))
    ruban =
      // Les deux pans repliés, puis la bande, puis le titre.
      `<path d="M30 ${y + 14} L62 ${y + 14} L62 ${y + h + 12} L30 ${y + h + 12} L44 ${y + h / 2 + 13} Z" fill="#D8D4CB" stroke="${COULEURS.noir}" stroke-width="3.5"/>` +
      `<path d="M318 ${y + 14} L286 ${y + 14} L286 ${y + h + 12} L318 ${y + h + 12} L304 ${y + h / 2 + 13} Z" fill="#D8D4CB" stroke="${COULEURS.noir}" stroke-width="3.5"/>` +
      `<path d="M${n(50 + tremble(1.5))} ${n(y + tremble(1.5))} L${n(298 + tremble(1.5))} ${n(y + 2 + tremble(1.5))} L${n(297 + tremble(1.5))} ${n(y + h + tremble(1.5))} L${n(51 + tremble(1.5))} ${n(y + h - 2 + tremble(1.5))} Z" fill="#EFE2BA" stroke="${COULEURS.noir}" stroke-width="4"/>` +
      `<text x="174" y="${y + h / 2 + 1}" font-family="${POLICE}" font-weight="bold" font-size="${n(corps)}" text-anchor="middle" dominant-baseline="central" fill="${COULEURS.noir}"${texte.length > 16 ? ' textLength="228" lengthAdjust="spacingAndGlyphs"' : ''}>${echapper(texte)}</text>`
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COTE} ${COTE}" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="4" y="4" width="340" height="340" rx="10" fill="#FBF7EE"/>` +
    cadre.join('') +
    eclats.join('') +
    aplats.join('') +
    traits.join('') +
    textes.join('') +
    ruban +
    `</svg>`
  )
}
