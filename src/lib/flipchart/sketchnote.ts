import { CAPITALE, LETTRES } from './police'

// Rendu « sketchnote » d'un dessin, selon la charte des pictogrammes (numéros entre parenthèses).
// Le dessin arrive sous forme de « croquis » : une liste de formes sur une grille carrée de
// 170 unités (1), décrite par le modèle de vision à partir du dessin du flipchart. Le rendu est
// déterministe (13) : même croquis, même image. Fonction pure, utilisable partout.

/** Côté de la grille du dessin, en unités. */
export const GRILLE = 170
/** Largeur du pictogramme, en pixels ; il est carré sans ruban, plus haut avec (1). */
const LARGEUR = 348
const HAUTEUR_AVEC_RUBAN = 364
const ECHELLE = 1.95
const MARGE = 8

const ENCRE = '#1b1b1b'
const PAPIER = '#FBF7EE'
const ROUGE_CADRE = '#E5352B'
const GRIS = { clair: '#D8D4CB', fonce: '#8E8A82', ombre: '#9A9A9A' }
const JAUNE_FONCE = '#F2A51A'

/** Une couleur dominante par pictogramme, en deux tons : l'aplat et son ombre (21, 23). */
export const TONS = {
  jaune: { clair: '#FFC93C', fonce: JAUNE_FONCE },
  orange: { clair: '#FFD596', fonce: '#F59A23' },
  bleu: { clair: '#C2DFF7', fonce: '#3B8FE0' },
  vert: { clair: '#C4EAD6', fonce: '#27A871' },
  rouge: { clair: '#F7BFB8', fonce: '#E5352B' },
} as const
export type Dominante = keyof typeof TONS

/** Épaisseurs des traits, en unités de la grille (16 à 19). */
const NIVEAUX = {
  principal: [3.8, 4.2],
  secondaire: [2.6, 3.4],
  detail: [1.5, 2.4],
  accent: [4.5, 6.5],
} as const
export type Niveau = keyof typeof NIVEAUX
/** Encre d'un trait : noire pour les contours (20), ou la couleur du pictogramme, ou grise (24). */
export type Encre = 'noir' | 'couleur' | 'gris'
/** Remplissage : ton clair de la couleur, ton vif, gris clair, ou papier (pour masquer ce qui est derrière). */
export type Fond = 'couleur' | 'vif' | 'gris' | 'papier'

type Point = [number, number]
export type Forme =
  | { type: 'contour'; points: Point[]; lisse: boolean; niveau: Niveau; fond: Fond | null; volume: boolean }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number; niveau: Niveau; fond: Fond | null; volume: boolean }
  | { type: 'rectangle'; x: number; y: number; l: number; h: number; niveau: Niveau; fond: Fond | null; plat: boolean }
  | { type: 'bulle'; cx: number; cy: number; rx: number; ry: number; queue: Point; fond: Fond | null; volume: boolean }
  | { type: 'trait'; points: Point[]; lisse: boolean; niveau: Niveau; encre: Encre }
  | { type: 'fleche'; points: Point[]; lisse: boolean; encre: Encre }
  | { type: 'coche' | 'croix'; x: number; y: number; taille: number; encre: Encre }
  | { type: 'profil'; x: number; y: number; hauteur: number; regard: 'droite' | 'gauche' }
  | { type: 'personnage'; x: number; y: number; hauteur: number }
  | { type: 'texte'; texte: string; x: number; y: number; taille: number; encre: Encre }
export type Croquis = { couleur: Dominante; sol: boolean; formes: Forme[] }

const MAX_FORMES = 40
const MAX_POINTS = 40

// --- Lecture de la réponse du modèle -----------------------------------------------------------

const nombre = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null
const parmi = <T extends string>(v: unknown, valeurs: readonly T[], defaut: T): T =>
  typeof v === 'string' && (valeurs as readonly string[]).includes(v) ? (v as T) : defaut
const ENCRES = ['noir', 'couleur', 'gris'] as const
const FONDS = ['couleur', 'vif', 'gris', 'papier'] as const
const NOMS_NIVEAUX = ['principal', 'secondaire', 'detail', 'accent'] as const
const fond = (v: unknown): Fond | null => (typeof v === 'string' && (FONDS as readonly string[]).includes(v) ? (v as Fond) : null)

function points(v: unknown): Point[] {
  const liste: Point[] = []
  for (const p of Array.isArray(v) ? v.slice(0, MAX_POINTS) : []) {
    const x = Array.isArray(p) ? nombre(p[0], 0, GRILLE) : null
    const y = Array.isArray(p) ? nombre(p[1], 0, GRILLE) : null
    if (x !== null && y !== null) liste.push([x, y])
  }
  return liste
}

/** Réponse du modèle → croquis sûr : formes connues, coordonnées bornées, valeurs de la charte. */
export function lireCroquis(json: unknown): Croquis | null {
  const racine = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  if (!Array.isArray(racine.formes)) return null
  const formes: Forme[] = []
  for (const brut of racine.formes) {
    if (!brut || typeof brut !== 'object' || formes.length >= MAX_FORMES) continue
    const o = brut as Record<string, unknown>
    const x = nombre(o.x, 0, GRILLE)
    const y = nombre(o.y, 0, GRILLE)
    const niveau = (defaut: Niveau) => parmi(o.niveau, NOMS_NIVEAUX, defaut)
    switch (o.type) {
      case 'contour': {
        const p = points(o.points)
        if (p.length >= 3) formes.push({ type: 'contour', points: p, lisse: o.lisse !== false, niveau: niveau('principal'), fond: fond(o.fond), volume: o.volume === true })
        break
      }
      case 'ellipse':
      case 'bulle': {
        const [cx, cy, rx, ry] = [nombre(o.cx, 0, GRILLE), nombre(o.cy, 0, GRILLE), nombre(o.rx, 1, 90), nombre(o.ry, 1, 90)]
        if (cx === null || cy === null || rx === null || ry === null) break
        if (o.type === 'ellipse') {
          formes.push({ type: 'ellipse', cx, cy, rx, ry, niveau: niveau('principal'), fond: fond(o.fond), volume: o.volume === true })
        } else {
          const queue = points([o.queue])[0] ?? [cx - rx, cy + ry * 1.3]
          formes.push({ type: 'bulle', cx, cy, rx, ry, queue, fond: fond(o.fond), volume: o.volume === true })
        }
        break
      }
      case 'rectangle': {
        const [l, h] = [nombre(o.l, 2, GRILLE), nombre(o.h, 2, GRILLE)]
        if (x !== null && y !== null && l !== null && h !== null) {
          formes.push({ type: 'rectangle', x, y, l, h, niveau: niveau('principal'), fond: fond(o.fond), plat: o.plat === true })
        }
        break
      }
      case 'trait':
      case 'fleche': {
        const p = points(o.points)
        if (p.length < 2) break
        const encre = parmi(o.encre, ENCRES, 'noir')
        if (o.type === 'trait') formes.push({ type: 'trait', points: p, lisse: o.lisse !== false, niveau: niveau('secondaire'), encre })
        else formes.push({ type: 'fleche', points: p, lisse: o.lisse === true, encre })
        break
      }
      case 'coche':
      case 'croix': {
        const taille = nombre(o.taille, 4, 80)
        if (x !== null && y !== null) formes.push({ type: o.type, x, y, taille: taille ?? 16, encre: parmi(o.encre, ENCRES, 'couleur') })
        break
      }
      case 'profil': {
        const hauteur = nombre(o.hauteur, 15, 150)
        if (x !== null && y !== null) formes.push({ type: 'profil', x, y, hauteur: hauteur ?? 70, regard: parmi(o.regard, ['droite', 'gauche'] as const, 'droite') })
        break
      }
      case 'personnage': {
        const hauteur = nombre(o.hauteur, 15, 150)
        if (x !== null && y !== null) formes.push({ type: 'personnage', x, y, hauteur: hauteur ?? 80 })
        break
      }
      case 'texte': {
        const texte = typeof o.texte === 'string' ? o.texte.replace(/\s+/g, ' ').trim().slice(0, 16) : ''
        const taille = nombre(o.taille, 5, 60)
        if (texte && x !== null && y !== null) formes.push({ type: 'texte', texte, x, y, taille: taille ?? 16, encre: parmi(o.encre, ENCRES, 'noir') })
        break
      }
    }
  }
  if (formes.length === 0) return null
  return { couleur: parmi(racine.couleur, Object.keys(TONS) as Dominante[], 'jaune'), sol: racine.sol === true, formes }
}

// --- Outils de tracé ----------------------------------------------------------------------------

type Alea = () => number

/** Générateur pseudo-aléatoire à graine : le tremblé de la main est le même à chaque rendu (13). */
function hasard(graine: string): Alea {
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
const entre = (alea: Alea, min: number, max: number) => min + alea() * (max - min)
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const doux = (t: number) => t * t * (3 - 2 * t)

/** Chaque point est décalé au hasard d'environ une demi-unité (12). */
const trembler = (alea: Alea, pts: Point[], ampleur = 0.5): Point[] =>
  pts.map((p) => [p[0] + (alea() - 0.5) * 2 * ampleur, p[1] + (alea() - 0.5) * 2 * ampleur])

/** Ligne dense passant par les points : courbe lissée, ou segments droits aux angles nets (14). */
function densifier(pts: Point[], ferme: boolean, lisse: boolean, pas = 1.5): Point[] {
  const k = pts.length
  const a = (i: number) => (ferme ? pts[((i % k) + k) % k] : pts[Math.min(k - 1, Math.max(0, i))])
  const sortie: Point[] = []
  const segments = ferme ? k : k - 1
  for (let i = 0; i < segments; i++) {
    const [p0, p1, p2, p3] = [a(i - 1), a(i), a(i + 1), a(i + 2)]
    const morceaux = Math.max(1, Math.ceil(distance(p1, p2) / pas))
    for (let j = 0; j < morceaux; j++) {
      const t = j / morceaux
      if (!lisse || k < 3) {
        sortie.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t])
      } else {
        // Catmull-Rom : la courbe passe par les points donnés.
        const t2 = t * t
        const t3 = t2 * t
        const c = (v0: number, v1: number, v2: number, v3: number) =>
          0.5 * (2 * v1 + (v2 - v0) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (3 * v1 - v0 - 3 * v2 + v3) * t3)
        sortie.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])])
      }
    }
  }
  if (!ferme) sortie.push(pts[k - 1])
  return sortie
}

/**
 * Épaisseur le long d'un trait (8 à 10) : il s'affine aux deux bouts, sur le premier et le
 * dernier cinquième, et ondule légèrement. Un contour fermé ne s'affine pas mais ondule davantage.
 */
function epaisseur(alea: Alea, base: number, o: { ferme: boolean; lisse: boolean; debut?: number; fin?: number }): (t: number) => number {
  const ampleur = o.ferme ? 0.2 : o.lisse ? 0.13 : 0.06
  const [f1, f2] = o.ferme ? [2, 3] : [entre(alea, 0.8, 1.6), entre(alea, 2.2, 3.4)]
  const [p1, p2] = [alea() * Math.PI * 2, alea() * Math.PI * 2]
  const debut = o.debut ?? entre(alea, 0.35, 0.7)
  const fin = o.fin ?? entre(alea, 0.35, 0.7)
  return (t) => {
    const onde = 0.6 * Math.sin(Math.PI * 2 * f1 * t + p1) + 0.4 * Math.sin(Math.PI * 2 * f2 * t + p2)
    const effile = o.ferme ? 1 : t < 0.2 ? debut + (1 - debut) * doux(t / 0.2) : t > 0.8 ? fin + (1 - fin) * doux((1 - t) / 0.2) : 1
    return base * effile * (1 + ampleur * onde)
  }
}

/** Un trait est une forme pleine (8) : le contour de la ligne épaissie, aux bouts arrondis (11). */
function plein(ligne: Point[], largeur: (t: number) => number, ferme: boolean, attributs: string): string {
  const k = ligne.length
  if (k < 2) return ''
  const cumul = [0]
  for (let i = 1; i < k; i++) cumul.push(cumul[i - 1] + distance(ligne[i - 1], ligne[i]))
  const total = (ferme ? cumul[k - 1] + distance(ligne[k - 1], ligne[0]) : cumul[k - 1]) || 1
  const gauche: string[] = []
  const droite: string[] = []
  const rayons: number[] = []
  for (let i = 0; i < k; i++) {
    const avant = ferme ? ligne[(i - 1 + k) % k] : ligne[Math.max(0, i - 1)]
    const apres = ferme ? ligne[(i + 1) % k] : ligne[Math.min(k - 1, i + 1)]
    const normale = (a: Point, b: Point): Point => {
      const d = distance(a, b) || 1
      return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]
    }
    const n1 = normale(avant, ligne[i])
    const n2 = normale(ligne[i], apres)
    const premier = !ferme && i === 0
    const dernier = !ferme && i === k - 1
    let nx = premier ? n2[0] : dernier ? n1[0] : n1[0] + n2[0]
    let ny = premier ? n2[1] : dernier ? n1[1] : n1[1] + n2[1]
    const norme = Math.hypot(nx, ny) || 1
    nx /= norme
    ny /= norme
    // À un angle net, on rallonge la normale pour que le trait garde son épaisseur de part et d'autre.
    const onglet = premier || dernier ? 1 : 1 / Math.max(0.5, nx * n1[0] + ny * n1[1])
    const demi = (largeur(cumul[i] / total) / 2) * onglet
    rayons.push(demi / onglet)
    gauche.push(`${n(ligne[i][0] + nx * demi)} ${n(ligne[i][1] + ny * demi)}`)
    droite.push(`${n(ligne[i][0] - nx * demi)} ${n(ligne[i][1] - ny * demi)}`)
  }
  if (ferme) {
    return `<path d="M${gauche.join(' L')} Z M${droite.reverse().join(' L')} Z" fill-rule="evenodd" ${attributs}/>`
  }
  const bout = (p: Point, r: number) => `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(Math.max(0.3, r))}" ${attributs}/>`
  return `<path d="M${gauche.join(' L')} L${droite.reverse().join(' L')} Z" ${attributs}/>` + bout(ligne[0], rayons[0]) + bout(ligne[k - 1], rayons[k - 1])
}

const polygone = (pts: Point[], dx = 0, dy = 0) => `M${pts.map((p) => `${n(p[0] + dx)} ${n(p[1] + dy)}`).join(' L')} Z`

function ellipse(cx: number, cy: number, rx: number, ry: number, nombreDePoints = 14): Point[] {
  return Array.from({ length: nombreDePoints }, (_, i) => {
    const t = (i / nombreDePoints) * Math.PI * 2 - Math.PI / 2
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as Point
  })
}

/** Plus longue suite de points d'un contour fermé dont la normale extérieure regarde dans une direction. */
function versant(ligne: Point[], direction: Point, seuil: number): { point: Point; normale: Point }[] {
  const k = ligne.length
  let aire = 0
  for (let i = 0; i < k; i++) aire += ligne[i][0] * ligne[(i + 1) % k][1] - ligne[(i + 1) % k][0] * ligne[i][1]
  const sens = aire > 0 ? 1 : -1
  const faces = ligne.map((p, i) => {
    const a = ligne[(i - 1 + k) % k]
    const b = ligne[(i + 1) % k]
    const d = distance(a, b) || 1
    const normale: Point = [(sens * (b[1] - a[1])) / d, (-sens * (b[0] - a[0])) / d]
    return { point: p, normale, tourne: normale[0] * direction[0] + normale[1] * direction[1] > seuil }
  })
  let meilleur: typeof faces = []
  for (let depart = 0; depart < k; depart++) {
    if (!faces[depart].tourne || faces[(depart - 1 + k) % k].tourne) continue
    const suite: typeof faces = []
    for (let i = 0; i < k && faces[(depart + i) % k].tourne; i++) suite.push(faces[(depart + i) % k])
    if (suite.length > meilleur.length) meilleur = suite
  }
  if (meilleur.length === 0 && faces.every((f) => f.tourne)) meilleur = faces
  return meilleur
}

// --- Rendu d'un croquis -------------------------------------------------------------------------

/** Texte en capitales Permanent Marker, lettres converties en tracés (41, 42). Unités libres. */
function ecrire(texte: string, cx: number, cy: number, capitale: number, largeurMax: number, teinte: string): string {
  const lettres = Array.from(texte.toLocaleUpperCase('fr-FR'))
  const avance = (l: string) => (LETTRES[l] ?? LETTRES[' '])[0]
  const largeur = lettres.reduce((s, l) => s + avance(l), 0)
  const echelle = Math.min(capitale / CAPITALE, largeurMax / Math.max(1, largeur))
  let x = cx - (largeur * echelle) / 2
  const base = cy + (CAPITALE * echelle) / 2
  let sortie = ''
  for (const lettre of lettres) {
    const trace = LETTRES[lettre]?.[1]
    if (trace) sortie += `<path d="${trace}" transform="translate(${n(x)} ${n(base)}) scale(${Math.round(echelle * 10000) / 10000})" fill="${teinte}"/>`
    x += avance(lettre) * echelle
  }
  return sortie
}

/** Largeur d'un texte en capitales pour une hauteur de capitale donnée. */
function largeurDuTexte(texte: string, capitale: number): number {
  return Array.from(texte.toLocaleUpperCase('fr-FR')).reduce((s, l) => s + (LETTRES[l] ?? LETTRES[' '])[0], 0) * (capitale / CAPITALE)
}

/** Zone du sujet sur la grille : de 18 à 152, et pas plus bas que 146 pour laisser la place au ruban (2, 3). */
const ZONE = { gauche: 18, droite: 152, haut: 18, bas: 146 }

/**
 * Recale le croquis dans la zone du sujet : ce qui déborde est ramené dedans, ce qui est trop
 * petit est agrandi pour occuper la plus grande surface (5). Les proportions sont gardées.
 */
export function cadrer(croquis: Croquis): Croquis {
  const coins: Point[] = []
  for (const f of croquis.formes) {
    switch (f.type) {
      case 'contour':
      case 'trait':
      case 'fleche':
        coins.push(...f.points)
        break
      case 'bulle':
        coins.push(f.queue)
      // la bulle a aussi l'emprise de son ellipse
      case 'ellipse':
        coins.push([f.cx - f.rx, f.cy - f.ry], [f.cx + f.rx, f.cy + f.ry])
        break
      case 'rectangle':
        coins.push([f.x, f.y], [f.x + f.l, f.y + f.h])
        break
      case 'coche':
      case 'croix':
        coins.push([f.x - f.taille / 2, f.y - f.taille / 2], [f.x + f.taille / 2, f.y + f.taille / 2])
        break
      case 'profil':
        coins.push([f.x - 0.2 * f.hauteur, f.y], [f.x + 0.3 * f.hauteur, f.y + f.hauteur])
        break
      case 'personnage':
        coins.push([f.x - 0.4 * f.hauteur, f.y], [f.x + 0.4 * f.hauteur, f.y + f.hauteur])
        break
      case 'texte': {
        const demi = largeurDuTexte(f.texte, f.taille) / 2
        coins.push([f.x - demi, f.y - f.taille / 2], [f.x + demi, f.y + f.taille / 2])
        break
      }
    }
  }
  if (coins.length === 0) return croquis
  const xs = coins.map((c) => c[0])
  const ys = coins.map((c) => c[1])
  const [gauche, droite, haut, bas] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const [largeur, hauteur] = [Math.max(1, droite - gauche), Math.max(1, bas - haut)]
  const ajuste = Math.min((ZONE.droite - ZONE.gauche) / largeur, (ZONE.bas - ZONE.haut) / hauteur)
  const deborde = gauche < ZONE.gauche || droite > ZONE.droite || haut < ZONE.haut || bas > ZONE.bas
  // On ne touche à rien si le dessin tient dans la zone et la remplit déjà raisonnablement.
  if (!deborde && ajuste < 1.15) return croquis
  const k = Math.min(1.6, Math.max(0.4, ajuste))
  const [cx, cy] = [(gauche + droite) / 2, (haut + bas) / 2]
  const [zx, zy] = [(ZONE.gauche + ZONE.droite) / 2, (ZONE.haut + ZONE.bas) / 2]
  const p = (q: Point): Point => [zx + (q[0] - cx) * k, zy + (q[1] - cy) * k]
  const formes = croquis.formes.map((f): Forme => {
    switch (f.type) {
      case 'contour':
      case 'trait':
      case 'fleche':
        return { ...f, points: f.points.map(p) }
      case 'ellipse': {
        const [x, y] = p([f.cx, f.cy])
        return { ...f, cx: x, cy: y, rx: f.rx * k, ry: f.ry * k }
      }
      case 'bulle': {
        const [x, y] = p([f.cx, f.cy])
        return { ...f, cx: x, cy: y, rx: f.rx * k, ry: f.ry * k, queue: p(f.queue) }
      }
      case 'rectangle': {
        const [x, y] = p([f.x, f.y])
        return { ...f, x, y, l: f.l * k, h: f.h * k }
      }
      case 'coche':
      case 'croix':
      case 'texte': {
        const [x, y] = p([f.x, f.y])
        return { ...f, x, y, taille: f.taille * k }
      }
      case 'profil':
      case 'personnage': {
        const [x, y] = p([f.x, f.y])
        return { ...f, x, y, hauteur: f.hauteur * k }
      }
    }
  })
  return { ...croquis, formes }
}

/** Étincelle : étoile à quatre branches (37). */
function etincelle(x: number, y: number, r: number, teinte: string): string {
  const c = r * 0.2
  return `<path d="M${n(x)} ${n(y - r)} L${n(x + c)} ${n(y - c)} L${n(x + r)} ${n(y)} L${n(x + c)} ${n(y + c)} L${n(x)} ${n(y + r)} L${n(x - c)} ${n(y + c)} L${n(x - r)} ${n(y)} L${n(x - c)} ${n(y - c)} Z" fill="${teinte}"/>`
}

function dessiner(croquis: Croquis, alea: Alea): { svg: string; occupes: Point[] } {
  const tons = TONS[croquis.couleur]
  const encre = (e: Encre) => (e === 'couleur' ? tons.fonce : e === 'gris' ? GRIS.fonce : ENCRE)
  const teinteDuFond = (f: Fond) => (f === 'couleur' ? tons.clair : f === 'vif' ? tons.fonce : f === 'gris' ? GRIS.clair : PAPIER)
  const largeurDe = (niveau: Niveau) => entre(alea, NIVEAUX[niveau][0], NIVEAUX[niveau][1])
  const occupes: Point[] = []
  let decoupes = 0
  let svg = ''

  const trait = (pts: Point[], o: { lisse: boolean; largeur: number; teinte: string; debut?: number; fin?: number; opacite?: number }) => {
    const ligne = densifier(trembler(alea, pts), false, o.lisse)
    occupes.push(...ligne)
    const attributs = `fill="${o.teinte}"${o.opacite ? ` opacity="${o.opacite}"` : ''}`
    return plein(ligne, epaisseur(alea, o.largeur, { ferme: false, lisse: o.lisse, debut: o.debut, fin: o.fin }), false, attributs)
  }

  /** Forme fermée : aplat décalé (26), ombre et reflet (27, 28), puis contour à l'encre. */
  const fermee = (pts: Point[], o: { lisse: boolean; niveau: Niveau; fond: Fond | null; volume: boolean }) => {
    const ligne = densifier(trembler(alea, pts), true, o.lisse)
    occupes.push(...ligne)
    const xs = ligne.map((p) => p[0])
    const ys = ligne.map((p) => p[1])
    const petitCote = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    let sortie = ''
    if (o.fond) {
      const decalage = o.fond === 'papier' ? 0 : entre(alea, 2, 3)
      sortie += `<path d="${polygone(ligne, decalage, decalage)}" fill="${teinteDuFond(o.fond)}"/>`
    }
    if (o.volume && o.fond && o.fond !== 'papier' && petitCote > 14) {
      const id = `d${++decoupes}`
      sortie += `<clipPath id="${id}"><path d="${polygone(ligne, 1.5, 1.5)}"/></clipPath>`
      // L'ombre : un second passage du ton foncé, large, côté bas droit. La lumière vient d'en haut à gauche (29).
      const large = Math.min(entre(alea, 8, 12), petitCote * 0.24)
      const ombre = versant(ligne, [Math.SQRT1_2, Math.SQRT1_2], 0.2)
      if (ombre.length > 3) {
        const dedans = ombre.map((f) => [f.point[0] - f.normale[0] * (large / 2 + 1), f.point[1] - f.normale[1] * (large / 2 + 1)] as Point)
        const teinte = o.fond === 'gris' ? GRIS.fonce : o.fond === 'vif' ? '#B5650B' : tons.fonce
        sortie += `<g clip-path="url(#${id})">${plein(dedans, epaisseur(alea, large, { ferme: false, lisse: true }), false, `fill="${teinte}" opacity="${n(entre(alea, 0.85, 0.9))}"`)}</g>`
      }
      // Le reflet : un trait couleur papier, en haut à gauche.
      const reflet = versant(ligne, [-Math.SQRT1_2, -Math.SQRT1_2], 0.55)
      if (reflet.length > 5 && petitCote > 24) {
        const retrait = Math.min(6.5, petitCote * 0.16)
        const milieu = reflet.slice(Math.floor(reflet.length * 0.2), Math.ceil(reflet.length * 0.75))
        const dedans = milieu.map((f) => [f.point[0] - f.normale[0] * retrait, f.point[1] - f.normale[1] * retrait] as Point)
        sortie += plein(dedans, epaisseur(alea, entre(alea, 3, 4), { ferme: false, lisse: true }), false, `fill="${PAPIER}"`)
      }
    }
    return sortie + plein(ligne, epaisseur(alea, largeurDe(o.niveau), { ferme: true, lisse: o.lisse }), true, `fill="${ENCRE}"`)
  }

  for (const forme of croquis.formes) {
    switch (forme.type) {
      case 'contour':
        svg += fermee(forme.points, forme)
        break
      case 'ellipse':
        svg += fermee(ellipse(forme.cx, forme.cy, forme.rx, forme.ry), { lisse: true, niveau: forme.niveau, fond: forme.fond, volume: forme.volume })
        break
      case 'bulle': {
        // Une ellipse ouverte, fermée par une queue en pointe (34).
        const angle = Math.atan2((forme.queue[1] - forme.cy) / forme.ry, (forme.queue[0] - forme.cx) / forme.rx)
        const ouverture = 0.42
        const tour: Point[] = []
        for (let i = 0; i <= 13; i++) {
          const t = angle + ouverture + ((Math.PI * 2 - 2 * ouverture) * i) / 13
          tour.push([forme.cx + forme.rx * Math.cos(t), forme.cy + forme.ry * Math.sin(t)])
        }
        const ligne = [...densifier(trembler(alea, tour), false, true), forme.queue]
        occupes.push(...ligne)
        if (forme.fond) {
          const d = forme.fond === 'papier' ? 0 : entre(alea, 2, 3)
          svg += `<path d="${polygone(ligne, d, d)}" fill="${teinteDuFond(forme.fond)}"/>`
        }
        if (forme.volume && forme.fond && forme.fond !== 'papier') {
          const large = Math.min(entre(alea, 8, 12), Math.min(forme.rx, forme.ry) * 0.5)
          const arc: Point[] = []
          for (let i = 0; i <= 8; i++) {
            const t = -0.25 + (1.9 * i) / 8
            arc.push([forme.cx + (forme.rx - large / 2 - 1) * Math.cos(t), forme.cy + (forme.ry - large / 2 - 1) * Math.sin(t)])
          }
          svg += plein(densifier(arc, false, true), epaisseur(alea, large, { ferme: false, lisse: true }), false, `fill="${forme.fond === 'gris' ? GRIS.fonce : tons.fonce}" opacity="${n(entre(alea, 0.85, 0.9))}"`)
          const reflet: Point[] = []
          for (let i = 0; i <= 5; i++) {
            const t = Math.PI * 1.08 + (0.75 * i) / 5
            reflet.push([forme.cx + forme.rx * 0.72 * Math.cos(t), forme.cy + forme.ry * 0.72 * Math.sin(t)])
          }
          svg += plein(densifier(reflet, false, true), epaisseur(alea, entre(alea, 3, 4), { ferme: false, lisse: true }), false, `fill="${PAPIER}"`)
        }
        svg += plein(ligne, epaisseur(alea, largeurDe('principal'), { ferme: true, lisse: true }), true, `fill="${ENCRE}"`)
        break
      }
      case 'rectangle': {
        // Quatre traits séparés qui dépassent et se croisent aux angles (15).
        const coins = trembler(alea, [[forme.x, forme.y], [forme.x + forme.l, forme.y], [forme.x + forme.l, forme.y + forme.h], [forme.x, forme.y + forme.h]], 0.8)
        occupes.push(...densifier(coins, true, false, 4))
        // Un objet plat a une ombre grise décalée de 3,5 unités (30).
        if (forme.plat) svg += `<path d="${polygone(coins, 3.5, 3.5)}" fill="${GRIS.ombre}" opacity="0.6"/>`
        const remplissage = forme.fond ?? (forme.plat ? 'papier' : null)
        if (remplissage) {
          const d = remplissage === 'papier' ? 0 : entre(alea, 2, 3)
          svg += `<path d="${polygone(coins, d, d)}" fill="${teinteDuFond(remplissage)}"/>`
        }
        const large = largeurDe(forme.niveau)
        for (let i = 0; i < 4; i++) {
          const [a, b] = [coins[i], coins[(i + 1) % 4]]
          const d = distance(a, b) || 1
          const u: Point = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
          const [avant, apres] = [entre(alea, 1.2, 3), entre(alea, 1.2, 3)]
          const cote: Point[] = [[a[0] - u[0] * avant, a[1] - u[1] * avant], [b[0] + u[0] * apres, b[1] + u[1] * apres]]
          svg += plein(densifier(cote, false, false), epaisseur(alea, large, { ferme: false, lisse: false, debut: 0.7, fin: 0.7 }), false, `fill="${ENCRE}"`)
        }
        break
      }
      case 'trait':
        svg += trait(forme.points, { lisse: forme.lisse, largeur: largeurDe(forme.niveau), teinte: encre(forme.encre) })
        break
      case 'fleche': {
        // Une tige qui s'épaissit vers la pointe, et deux barbes courtes (35).
        const large = largeurDe('accent')
        const ligne = densifier(trembler(alea, forme.points), false, forme.lisse)
        occupes.push(...ligne)
        const teinte = `fill="${encre(forme.encre)}"`
        const pointe = ligne[ligne.length - 1]
        let i = ligne.length - 2
        while (i > 0 && distance(ligne[i], pointe) < 6) i--
        const direction = Math.atan2(pointe[1] - ligne[i][1], pointe[0] - ligne[i][0])
        svg += plein(ligne, (t) => large * (0.5 + 0.5 * doux(Math.min(1, t * 1.15))), false, teinte)
        for (const cote of [-1, 1]) {
          const angle = direction + Math.PI + cote * 0.62
          const longueur = large * 1.6 + 4
          const barbe: Point[] = [pointe, [pointe[0] + Math.cos(angle) * longueur, pointe[1] + Math.sin(angle) * longueur]]
          svg += plein(densifier(barbe, false, false), epaisseur(alea, large * 0.85, { ferme: false, lisse: false, debut: 1, fin: 0.45 }), false, teinte)
        }
        break
      }
      case 'coche': {
        // Un trait en deux segments, plus fin à l'arrivée (36).
        const s = forme.taille
        const large = Math.min(largeurDe('accent'), s * 0.26)
        svg += trait([[forme.x - 0.45 * s, forme.y + 0.02 * s], [forme.x - 0.14 * s, forme.y + 0.38 * s], [forme.x + 0.5 * s, forme.y - 0.42 * s]], { lisse: false, largeur: large, teinte: encre(forme.encre), debut: 0.85, fin: 0.4 })
        break
      }
      case 'croix': {
        const s = forme.taille / 2
        const large = Math.min(largeurDe('accent'), forme.taille * 0.24)
        svg += trait([[forme.x - s, forme.y - s], [forme.x + s, forme.y + s]], { lisse: false, largeur: large, teinte: encre(forme.encre) })
        svg += trait([[forme.x + s, forme.y - s], [forme.x - s, forme.y + s]], { lisse: false, largeur: large, teinte: encre(forme.encre) })
        break
      }
      case 'profil': {
        // Toujours le même profil anguleux, avec un œil en chevron (32).
        const h = forme.hauteur
        const miroir = forme.regard === 'gauche' ? -1 : 1
        const p = (x: number, y: number): Point => [forme.x + miroir * x * h, forme.y + y * h]
        svg += trait([p(0.02, 0), p(0.1, 0.3), p(0.3, 0.52), p(0.1, 0.56), p(0.17, 0.66), p(0.07, 0.7), p(0.15, 0.78), p(0.05, 0.83), p(0.1, 0.9), p(-0.16, 1)], { lisse: false, largeur: largeurDe('principal'), teinte: ENCRE, debut: 0.8, fin: 0.7 })
        svg += trait([p(-0.2, 0.32), p(-0.07, 0.37), p(-0.2, 0.43)], { lisse: false, largeur: largeurDe('secondaire'), teinte: ENCRE, debut: 0.8, fin: 0.8 })
        break
      }
      case 'personnage': {
        // Un buste : tête ronde et épaules en arche, rempli de gris clair (33).
        const h = forme.hauteur
        const [x, y] = [forme.x, forme.y]
        const epaules: Point[] = [[x - 0.4 * h, y + h], [x - 0.39 * h, y + 0.7 * h], [x - 0.24 * h, y + 0.51 * h], [x, y + 0.46 * h], [x + 0.24 * h, y + 0.51 * h], [x + 0.39 * h, y + 0.7 * h], [x + 0.4 * h, y + h]]
        const arche = densifier(trembler(alea, epaules), false, true)
        occupes.push(...arche)
        const d = entre(alea, 2, 3)
        svg += `<path d="${polygone(arche, d, d)}" fill="${GRIS.clair}"/>`
        svg += plein(arche, epaisseur(alea, largeurDe('principal'), { ferme: false, lisse: true, debut: 0.75, fin: 0.75 }), false, `fill="${ENCRE}"`)
        svg += fermee(ellipse(x, y + 0.21 * h, 0.2 * h, 0.21 * h), { lisse: true, niveau: 'principal', fond: 'gris', volume: false })
        break
      }
      case 'texte': {
        // Un mot trop grand pour sa place est réduit : il ne sort pas de la zone du dessin.
        const place = 2 * Math.min(forme.x - 10, GRILLE - 10 - forme.x)
        const largeur = Math.min(largeurDuTexte(forme.texte, forme.taille), Math.max(10, place))
        occupes.push([forme.x - largeur / 2, forme.y - forme.taille / 2], [forme.x + largeur / 2, forme.y + forme.taille / 2], [forme.x, forme.y])
        svg += ecrire(forme.texte, forme.x, forme.y, forme.taille, Math.max(10, place), encre(forme.encre))
        break
      }
    }
  }

  // Un objet posé debout a un trait gris à demi transparent au sol (31).
  if (croquis.sol && occupes.length > 0) {
    const xs = occupes.map((p) => p[0])
    const bas = Math.min(150, Math.max(...occupes.map((p) => p[1])) + 5)
    const [gauche, droite] = [Math.min(...xs), Math.max(...xs)]
    const milieu = (gauche + droite) / 2
    const demi = (droite - gauche) * 0.34
    const sol: Point[] = [[milieu - demi, bas], [milieu, bas + 0.8], [milieu + demi, bas - 0.3]]
    svg += plein(densifier(sol, false, true), epaisseur(alea, 2.8, { ferme: false, lisse: true }), false, `fill="${GRIS.ombre}" opacity="0.5"`)
  }
  return { svg, occupes }
}

/** Deux à quatre étincelles, dans les coins vides, jamais sur le sujet, noir et jaune foncé alternés (37 à 39). */
function etincelles(occupes: Point[], alea: Alea): string {
  const candidats: { p: Point; libre: number }[] = []
  for (const x of [20, 47, 85, 123, 150]) {
    for (const y of [20, 47, 85, 118, 140]) {
      const p: Point = [x + (alea() - 0.5) * 8, y + (alea() - 0.5) * 8]
      const libre = occupes.reduce((m, o) => Math.min(m, distance(o, p)), Infinity)
      // Un coin vaut mieux qu'un bord : on préfère ce qui est loin du centre.
      candidats.push({ p, libre: libre + distance(p, [85, 80]) * 0.08 })
    }
  }
  candidats.sort((a, b) => b.libre - a.libre)
  const voulu = 2 + Math.floor(alea() * 3)
  const choisis: Point[] = []
  for (const seuil of [15, 9]) {
    for (const c of candidats) {
      if (choisis.length >= voulu || c.libre < seuil) break
      if (choisis.every((autre) => distance(autre, c.p) > 38)) choisis.push(c.p)
    }
    if (choisis.length >= 2) break
  }
  return choisis.map((p, i) => etincelle(p[0], p[1], entre(alea, 2.2, 3.6) * (i === 0 ? 1.15 : 1), i % 2 === 0 ? JAUNE_FONCE : ENCRE)).join('')
}

/** Cadre : quatre traits rouges qui se croisent aux angles, doublés d'une ombre grise à droite et en bas (43, 44). */
function cadre(alea: Alea): string {
  const bord = (a: Point, b: Point, large: number, attributs: string) => {
    const milieu: Point = [(a[0] + b[0]) / 2 + (alea() - 0.5) * 3, (a[1] + b[1]) / 2 + (alea() - 0.5) * 3]
    return plein(densifier(trembler(alea, [a, milieu, b], 1.2), false, true, 6), epaisseur(alea, large, { ferme: false, lisse: false, debut: 0.6, fin: 0.6 }), false, attributs)
  }
  const ombre = `fill="${GRIS.ombre}" opacity="0.6"`
  const rouge = `fill="${ROUGE_CADRE}"`
  return (
    bord([337, 24], [337, 338], 4.6, ombre) +
    bord([24, 337.5], [338, 337.5], 4.6, ombre) +
    bord([6, 13.5], [334, 13.5], 6.5, rouge) +
    bord([328, 6], [328.5, 334], 6.5, rouge) +
    bord([334, 329.5], [6, 330], 6.5, rouge) +
    bord([12, 334], [13, 6], 6.5, rouge)
  )
}

/** Ruban : il chevauche le bas du cadre et porte le titre en capitales (45, 46). */
function ruban(titre: string, alea: Alea): string {
  const [haut, bas] = [300, 348]
  const queue = (miroir: 1 | -1) => {
    const x = (v: number) => (miroir === 1 ? v : LARGEUR - v)
    const forme: Point[] = [[x(14), haut + 13], [x(50), haut + 13], [x(50), bas + 9], [x(14), bas + 9], [x(27), (haut + bas) / 2 + 11]]
    return (
      `<path d="${polygone(forme)}" fill="${GRIS.clair}"/>` +
      // Le pli, plus foncé, là où la queue passe derrière la bande.
      `<path d="${polygone([[x(40), bas - 1], [x(50), bas - 1], [x(50), bas + 9]])}" fill="${GRIS.fonce}"/>` +
      plein(densifier(trembler(alea, forme, 0.6), true, false, 5), epaisseur(alea, 3.6, { ferme: true, lisse: false }), true, `fill="${ENCRE}"`)
    )
  }
  const bande: Point[] = trembler(alea, [[40, haut], [308, haut + 1.5], [307, bas], [41, bas - 1.5]], 0.9)
  let svg = queue(1) + queue(-1)
  svg += `<path d="${polygone(bande)}" fill="#F6E9BC"/>`
  svg += plein(densifier(bande, true, false, 5), epaisseur(alea, 4.2, { ferme: true, lisse: false }), true, `fill="${ENCRE}"`)

  // Le libellé rétrécit pour tenir sur une ligne ; trop petit, il passe sur deux lignes.
  const place = 244
  const milieu = (haut + bas) / 2
  const capitaleMax = 20
  const surUneLigne = Math.min(capitaleMax, (capitaleMax * place) / largeurDuTexte(titre, capitaleMax))
  const mots = titre.trim().split(/\s+/)
  if (surUneLigne >= 12.5 || mots.length < 2) {
    return svg + ecrire(titre, 174, milieu, surUneLigne, place, ENCRE)
  }
  // Coupure la plus équilibrée entre deux mots.
  let coupe = 1
  let ecart = Infinity
  for (let i = 1; i < mots.length; i++) {
    const difference = Math.abs(largeurDuTexte(mots.slice(0, i).join(' '), 10) - largeurDuTexte(mots.slice(i).join(' '), 10))
    if (difference < ecart) [ecart, coupe] = [difference, i]
  }
  const lignes = [mots.slice(0, coupe).join(' '), mots.slice(coupe).join(' ')]
  const capitale = Math.min(14, ...lignes.map((l) => (14 * place) / largeurDuTexte(l, 14)))
  return svg + ecrire(lignes[0], 174, milieu - capitale * 0.72, capitale, place, ENCRE) + ecrire(lignes[1], 174, milieu + capitale * 0.72, capitale, place, ENCRE)
}

/**
 * Dessine le pictogramme. Avec un `titre`, un ruban le porte en bas : c'est la version « avec
 * libellé ». Sans titre, rien ne nomme le dessin : c'est la version des quiz (47).
 */
export function rendreSketchnote(croquis: Croquis, options: { graine: string; titre?: string }): string {
  const alea = hasard(options.graine)
  const titre = options.titre?.trim()
  const hauteur = titre ? HAUTEUR_AVEC_RUBAN : LARGEUR
  // Le dessin et le cadre sont tracés d'abord, dans le même ordre : ils sont identiques avec ou sans ruban.
  const { svg, occupes } = dessiner(cadrer(croquis), alea)
  const eclats = etincelles(occupes, alea)
  const bordure = cadre(alea)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LARGEUR} ${hauteur}">` +
    // Fond : un papier crème uni, aux coins arrondis (4).
    `<rect x="3" y="3" width="342" height="342" rx="12" fill="${PAPIER}"/>` +
    bordure +
    `<g transform="translate(${MARGE} ${MARGE}) scale(${ECHELLE})">${eclats}${svg}</g>` +
    (titre ? ruban(titre, alea) : '') +
    `</svg>`
  )
}
